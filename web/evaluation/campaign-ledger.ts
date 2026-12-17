import {
  open,
  mkdir,
  readFile,
  readdir,
  unlink,
  lstat,
  realpath,
} from "node:fs/promises";
import { createHash } from "node:crypto";
import { resolve } from "node:path";
import { digest } from "../lib/server/approved-packet";
import type { LiveUsage } from "../lib/domain/live-review";
import type { SourceIdentity } from "../lib/domain/live-evaluation";
import type { ProviderInputCount } from "../lib/server/provider-readiness";
import type { ProviderDiagnostic } from "../lib/server/provider-diagnostics";
import {
  planCountReconciliation as planCountReceipt,
  readCountReconciliations,
} from "../../scripts/count-reconciliation.mjs";

export type CountReconciliation = Awaited<ReturnType<typeof planCountReceipt>>;

// An explicit, narrowly bounded permission to proceed despite one retained
// unknown generation. This is not a usage reconciliation or a retry permit.
export type GenerationContinuation = {
  schema_version: 1;
  purpose: "two_targeted_reviews_with_retained_unknown_usage";
  campaign_id: string;
  campaign_config_digest: string;
  authorization_basis: string;
  authorized_at: string;
  source: SourceIdentity;
  plan_digest: string;
  dispatch_id: string;
  reservation_sha256: string;
  observation_sha256: string;
  baseline_requests: number;
  approved_trials: [
    { trial_id: string; case_id: string; context_digest: string },
    { trial_id: string; case_id: string; context_digest: string },
  ];
  max_additional_requests: 8;
  max_additional_generations: 4;
  max_additional_reserved_microusd: 320000;
};

// This one amendment inherits the unattempted slot of an existing, immutable
// allocation. It cannot introduce another input or extend a later timeout.
export type RemainingReview = Omit<
  GenerationContinuation,
  | "schema_version"
  | "purpose"
  | "approved_trials"
  | "max_additional_requests"
  | "max_additional_generations"
  | "max_additional_reserved_microusd"
> & {
  schema_version: 2;
  purpose: "remaining_retrieval_smoke";
  previous_dispatch_id: string;
  previous_receipt_sha256: string;
  timeout_ms: 90000;
  approved_trials: [GenerationContinuation["approved_trials"][1]];
  max_additional_requests: 4;
  max_additional_generations: 2;
  max_additional_reserved_microusd: 160000;
};
type Approval = GenerationContinuation | RemainingReview;
function retained(approval: Approval, id: string) {
  return (
    id === approval.dispatch_id ||
    (approval.schema_version === 2 && id === approval.previous_dispatch_id)
  );
}

export type CampaignConfig = {
  campaign_id: string;
  authorized: boolean;
  model: string;
  service_tier: "default";
  reasoning_effort: "medium";
  max_calls: number;
  budget_microusd: number;
  max_input_tokens: number;
  max_output_tokens: number;
  max_calls_per_review: number;
  timeout_ms: number;
  pricing: {
    version: string;
    input_usd_per_million: number;
    output_usd_per_million: number;
    verified_at: string;
    source_url: string;
  };
  token_accounting: { method: "provider_input_tokens"; verified: boolean };
};
const integer = (
  v: unknown,
  min: number,
  max = Number.MAX_SAFE_INTEGER,
): v is number =>
  Number.isSafeInteger(v) && Number(v) >= min && Number(v) <= max;
export function validateCampaign(value: CampaignConfig): CampaignConfig {
  if (
    !value ||
    !/^[a-z0-9-]{1,80}$/.test(value.campaign_id) ||
    value.authorized !== true ||
    value.model !== "gpt-6.2-sol" ||
    value.service_tier !== "default" ||
    value.reasoning_effort !== "medium" ||
    !integer(value.max_calls, 1, 200) ||
    !integer(value.budget_microusd, 1, 10_000_000) ||
    !integer(value.max_input_tokens, 1, 20_000) ||
    !integer(value.max_output_tokens, 1, 4_000) ||
    value.max_calls_per_review !== 2 ||
    !integer(value.timeout_ms, 1, 30_000) ||
    value.pricing?.input_usd_per_million !== 2 ||
    value.pricing?.output_usd_per_million !== 10 ||
    !value.pricing.version ||
    !Number.isFinite(Date.parse(value.pricing.verified_at)) ||
    value.pricing.source_url !==
      "https://developers.openai.com/api/docs/models/gpt-6.2-sol" ||
    value.token_accounting?.method !== "provider_input_tokens" ||
    typeof value.token_accounting.verified !== "boolean"
  )
    throw new Error("Invalid or unauthorized campaign configuration.");
  return structuredClone(value);
}
export async function durableMkdir(path: string) {
  const first = await mkdir(path, { recursive: true, mode: 0o700 });
  if (!first) return;
  let current = resolve(path);
  const boundary = resolve(first, "..");
  for (;;) {
    const handle = await open(current, "r");
    try {
      await handle.sync();
    } finally {
      await handle.close();
    }
    if (current === boundary) break;
    const parent = resolve(current, "..");
    if (parent === current) break;
    current = parent;
  }
}
export async function writeExclusive(path: string, value: unknown) {
  const handle = await open(path, "wx", 0o600);
  try {
    await handle.writeFile(JSON.stringify(value, null, 2) + "\n");
    await handle.sync();
  } finally {
    await handle.close();
  }
  const parent = await open(resolve(path, ".."), "r");
  try {
    await parent.sync();
  } finally {
    await parent.close();
  }
}
export type Reservation = {
  version: "2";
  kind: "count" | "generation";
  dispatch_id: string;
  trial_id: string;
  attempt: number;
  sequence: number;
  created_at: string;
  input_bound: number | null;
  reserved_microusd: number;
  payload_digest: string;
  count_request_id: string | null;
};
export type Observation = {
  version: "2";
  dispatch_id: string;
  ended_at: string;
  outcome: "completed" | "failed";
  usage: LiveUsage;
  estimated_microusd: number | null;
  error_code: string | null;
  output: {
    raw: string | null;
    model: string | null;
    responseId: string | null;
    usage: LiveUsage;
  } | null;
  count: ProviderInputCount | null;
  diagnostic: ProviderDiagnostic | null;
  accounting_violation: string | null;
};
export class CampaignRefusal extends Error {
  constructor(
    readonly code:
      | "accounting_unverified"
      | "input_ceiling"
      | "allowance_ceiling"
      | "unresolved_dispatch"
      | "ownership"
      | "trial_identity"
      | "count_binding",
    message: string,
  ) {
    super(message);
  }
}
export class CampaignLedger {
  private closed = false;
  private busy = false;
  private configurationDigest: string;
  private ownerLockDigest: string | null = null;
  private activeGenerationContinuation: {
    approval: Approval;
    receipt_sha256: string;
  } | null = null;
  private constructor(
    readonly directory: string,
    readonly config: CampaignConfig,
    private readonly owned = false,
  ) {
    this.configurationDigest = digest(config);
  }
  static async acquire(directory: string, config: CampaignConfig) {
    const checked = validateCampaign(config);
    await durableMkdir(directory);
    await writeExclusive(resolve(directory, "owner.lock"), {
      pid: process.pid,
      acquired_at: new Date().toISOString(),
    });
    const ledger = new CampaignLedger(directory, checked, true);
    try {
      ledger.ownerLockDigest = createHash("sha256")
        .update(await readFile(resolve(directory, "owner.lock")))
        .digest("hex");
      const header = resolve(directory, "campaign.json");
      try {
        await writeExclusive(header, checked);
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
      }
      if (
        digest(JSON.parse(await readFile(header, "utf8"))) !== digest(checked)
      )
        throw new Error(
          "Campaign configuration changed; reconcile the original ledger, do not reset it.",
        );
      await durableMkdir(resolve(directory, "dispatches"));
      await ledger.summary();
      return ledger;
    } catch (error) {
      await ledger.close();
      throw error;
    }
  }
  static async inspect(directory: string, config: CampaignConfig) {
    // Read-only: never creates or resets the campaign. Caller handles ENOENT.
    return new CampaignLedger(directory, validateCampaign(config)).summary();
  }
  async planCountReconciliation(
    dispatchId: string,
  ): Promise<CountReconciliation> {
    // Planning never initializes a directory or acquires/replaces ownership.
    const summary = await this.summary();
    if (summary.accounting_violation_dispatch_ids.length)
      throw new Error(
        "Accounting violations must be resolved before count reconciliation.",
      );
    return planCountReceipt(
      this.directory,
      this.config,
      summary.reservations,
      summary.observations,
      dispatchId,
    );
  }
  async reconcileCount(dispatchId: string): Promise<CountReconciliation> {
    if (this.closed || this.busy)
      throw new CampaignRefusal(
        "ownership",
        "Campaign has no exclusive reconciliation ownership.",
      );
    this.busy = true;
    try {
      // The shared planner requires a settled failed free count, an elapsed
      // trial deadline, no unobserved reservation and no linked generation.
      const receipt = await this.planCountReconciliation(dispatchId);
      const directory = resolve(this.directory, "reconciliations");
      await durableMkdir(directory);
      await writeExclusive(resolve(directory, `${dispatchId}.json`), receipt);
      // Re-read every receipt and its immutable inputs before exposing success.
      const summary = await this.summary();
      if (!summary.reconciled_count_dispatch_ids.includes(dispatchId))
        throw new Error(
          "Count reconciliation was not validated after writing.",
        );
      return receipt;
    } finally {
      this.busy = false;
    }
  }
  private validateGenerationApproval(approval: Approval) {
    const remaining = approval?.schema_version === 2;
    const slots = remaining ? 1 : 2;
    const exact = (value: unknown, keys: string[]) =>
      !!value &&
      typeof value === "object" &&
      !Array.isArray(value) &&
      Object.keys(value).sort().join() === [...keys].sort().join();
    const hash = (value: unknown) =>
      typeof value === "string" && /^[a-f0-9]{64}$/.test(value);
    if (
      !exact(approval, [
        "schema_version",
        "purpose",
        "campaign_id",
        "campaign_config_digest",
        "authorization_basis",
        "authorized_at",
        "source",
        "plan_digest",
        "dispatch_id",
        "reservation_sha256",
        "observation_sha256",
        "baseline_requests",
        "approved_trials",
        "max_additional_requests",
        "max_additional_generations",
        "max_additional_reserved_microusd",
        ...(remaining
          ? ["previous_dispatch_id", "previous_receipt_sha256", "timeout_ms"]
          : []),
      ]) ||
      (remaining
        ? approval.purpose !== "remaining_retrieval_smoke" ||
          approval.timeout_ms !== 90_000 ||
          typeof approval.previous_dispatch_id !== "string" ||
          !/^call-\d{3}$/.test(approval.previous_dispatch_id) ||
          approval.previous_dispatch_id === approval.dispatch_id ||
          !hash(approval.previous_receipt_sha256)
        : approval.schema_version !== 1 ||
          approval.purpose !==
            "two_targeted_reviews_with_retained_unknown_usage") ||
      approval.campaign_id !== this.config.campaign_id ||
      approval.campaign_config_digest !== this.configurationDigest ||
      typeof approval.authorization_basis !== "string" ||
      approval.authorization_basis.trim().length < 20 ||
      approval.authorization_basis.length > 4_000 ||
      typeof approval.authorized_at !== "string" ||
      !Number.isFinite(Date.parse(approval.authorized_at)) ||
      Date.parse(approval.authorized_at) > Date.now() ||
      !exact(approval.source, ["head", "dirty", "patch_sha256"]) ||
      typeof approval.source.head !== "string" ||
      !/^[a-f0-9]{40}$/.test(approval.source.head) ||
      approval.source.dirty !== false ||
      !hash(approval.source.patch_sha256) ||
      !hash(approval.plan_digest) ||
      typeof approval.dispatch_id !== "string" ||
      !/^call-\d{3}$/.test(approval.dispatch_id) ||
      !hash(approval.reservation_sha256) ||
      !hash(approval.observation_sha256) ||
      !integer(approval.baseline_requests, 1, this.config.max_calls) ||
      !Array.isArray(approval.approved_trials) ||
      approval.approved_trials.length !== slots ||
      approval.approved_trials.some(
        (trial) =>
          !exact(trial, ["trial_id", "case_id", "context_digest"]) ||
          typeof trial.trial_id !== "string" ||
          !/^[A-Za-z0-9-]{1,100}$/.test(trial.trial_id) ||
          typeof trial.case_id !== "string" ||
          !/^[a-z0-9-]{1,100}$/.test(trial.case_id) ||
          !hash(trial.context_digest),
      ) ||
      new Set(approval.approved_trials.map((trial) => trial.trial_id)).size !==
        slots ||
      approval.max_additional_requests !== slots * 4 ||
      approval.max_additional_generations !== slots * 2 ||
      approval.max_additional_reserved_microusd !== slots * 160_000
    )
      throw new Error(
        "Invalid explicit generation continuation authorization.",
      );
  }
  private async continuationBytes(path: string) {
    if ((await realpath(path)) !== resolve(path))
      throw new Error("Generation continuation rejects symlinked evidence.");
    const stat = await lstat(path);
    if (!stat.isFile() || stat.size > 65_536)
      throw new Error("Invalid generation continuation evidence file.");
    return readFile(path);
  }
  private async assertContinuationOwnership() {
    const bytes = await this.continuationBytes(
      resolve(this.directory, "owner.lock"),
    );
    if (
      !this.owned ||
      this.closed ||
      !this.ownerLockDigest ||
      createHash("sha256").update(bytes).digest("hex") !== this.ownerLockDigest
    )
      throw new CampaignRefusal(
        "ownership",
        "Generation continuation owner changed.",
      );
  }
  private async validateGenerationBasis(
    approval: Approval,
    reservations: Reservation[],
    observations: Observation[],
  ) {
    this.validateGenerationApproval(approval);
    const reservation = reservations.find(
      (r) => r.dispatch_id === approval.dispatch_id,
    );
    const observation = observations.find(
      (o) => o.dispatch_id === approval.dispatch_id,
    );
    const trial = reservations.filter(
      (r) => r.trial_id === reservation?.trial_id,
    );
    if (
      !reservation ||
      reservation.version !== "2" ||
      reservation.kind !== "generation" ||
      !observation ||
      observation.version !== "2" ||
      observation.outcome !== "failed" ||
      observation.error_code !== "cancelled" ||
      observation.output !== null ||
      observation.count !== null ||
      observation.estimated_microusd !== null ||
      observation.accounting_violation !== null ||
      observation.usage?.input_tokens !== null ||
      observation.usage?.output_tokens !== null ||
      observation.usage?.total_tokens !== null ||
      reservation.reserved_microusd !==
        this.reservationCost(reservation.input_bound!) ||
      Date.parse(observation.ended_at) < Date.parse(reservation.created_at) ||
      Date.parse(approval.authorized_at) < Date.parse(observation.ended_at) ||
      trial.some(
        (r) =>
          r.sequence > reservation.sequence ||
          !observations.some((o) => o.dispatch_id === r.dispatch_id),
      ) ||
      Date.now() <
        Math.max(
          Date.parse(trial[0]?.created_at) + this.config.timeout_ms,
          Date.parse(reservation.created_at),
          Date.parse(observation.ended_at),
        ) ||
      approval.baseline_requests < reservation.sequence ||
      approval.baseline_requests > reservations.length
    )
      throw new Error(
        "Only an elapsed, settled failed generation with retained unknown usage is eligible.",
      );
    const originalReservation = await this.continuationBytes(
      resolve(
        this.directory,
        "dispatches",
        `${approval.dispatch_id}.reservation.json`,
      ),
    );
    const originalObservation = await this.continuationBytes(
      resolve(
        this.directory,
        "dispatches",
        `${approval.dispatch_id}.observation.json`,
      ),
    );
    if (
      createHash("sha256").update(originalReservation).digest("hex") !==
        approval.reservation_sha256 ||
      createHash("sha256").update(originalObservation).digest("hex") !==
        approval.observation_sha256 ||
      digest(JSON.parse(originalReservation.toString())) !==
        digest(reservation) ||
      digest(JSON.parse(originalObservation.toString())) !== digest(observation)
    )
      throw new Error("Original unknown-generation evidence changed.");
    // Existing summary validation verifies the exact fresh successful count
    // binding. Read its files without following symlinks as well.
    await this.continuationBytes(
      resolve(
        this.directory,
        "dispatches",
        `${reservation.count_request_id}.reservation.json`,
      ),
    );
    await this.continuationBytes(
      resolve(
        this.directory,
        "dispatches",
        `${reservation.count_request_id}.observation.json`,
      ),
    );
    if (approval.schema_version === 2) {
      const bytes = await this.continuationBytes(
        resolve(
          this.directory,
          "continuations",
          approval.previous_dispatch_id + ".json",
        ),
      );
      const previous = JSON.parse(bytes.toString()) as Approval;
      if (
        createHash("sha256").update(bytes).digest("hex") !==
          approval.previous_receipt_sha256 ||
        previous.schema_version !== 1 ||
        previous.dispatch_id !== approval.previous_dispatch_id
      )
        throw new Error("Previous continuation receipt changed.");
      // Validate both retained observations and the first allocation every
      // time, including before each count, generation and correction.
      await this.validateGenerationBasis(previous, reservations, observations);
      const first = previous.approved_trials[0];
      const second = previous.approved_trials[1];
      if (
        approval.plan_digest !== previous.plan_digest ||
        digest(approval.approved_trials[0]) !== digest(second) ||
        second.context_digest === first.context_digest ||
        approval.baseline_requests !== previous.baseline_requests + 2 ||
        reservation.sequence !== approval.baseline_requests ||
        reservation.trial_id !== first.trial_id ||
        trial.length !== 2 ||
        trial[0].sequence !== previous.baseline_requests + 1 ||
        trial[0].dispatch_id !== reservation.count_request_id ||
        trial[0].attempt !== 1 ||
        reservation.attempt !== 1
      )
        throw new Error("Only the original unused second input can proceed.");
    }
    const allowed = new Set(
      approval.approved_trials.map((item) => item.trial_id),
    );
    const earlier = reservations.slice(0, approval.baseline_requests);
    const additional = reservations.slice(approval.baseline_requests);
    if (
      allowed.has(reservation.trial_id) ||
      earlier.some((r) => allowed.has(r.trial_id)) ||
      additional.some((r) => !allowed.has(r.trial_id)) ||
      additional.length > approval.max_additional_requests ||
      additional.filter((r) => r.kind === "generation").length >
        approval.max_additional_generations ||
      additional.reduce((sum, r) => sum + r.reserved_microusd, 0) >
        approval.max_additional_reserved_microusd
    )
      throw new Error(
        "Generation continuation scope or retained allowance changed.",
      );
  }
  async authorizeGenerationContinuation(approval: Approval): Promise<void> {
    if (!this.owned || this.closed || this.busy)
      throw new CampaignRefusal(
        "ownership",
        "Campaign has no exclusive continuation ownership.",
      );
    approval = structuredClone(approval);
    this.busy = true;
    try {
      await this.assertContinuationOwnership();
      this.validateGenerationApproval(approval);
      const s = await this.summary();
      if (
        s.accounting_violation_dispatch_ids.length ||
        s.unresolved_dispatch_ids.length !==
          (approval.schema_version === 2 ? 2 : 1) ||
        s.unresolved_dispatch_ids.some((id) => !retained(approval, id))
      )
        throw new Error(
          "Other unresolved requests or accounting violations block continuation.",
        );
      await this.validateGenerationBasis(
        approval,
        s.reservations,
        s.observations,
      );
      const directory = resolve(this.directory, "continuations");
      const path = resolve(directory, `${approval.dispatch_id}.json`);
      const expected = Buffer.from(JSON.stringify(approval, null, 2) + "\n");
      let bytes: Buffer;
      try {
        bytes = await this.continuationBytes(path);
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
        if (approval.baseline_requests !== s.total_provider_requests)
          throw new Error(
            "First continuation activation requires the current request baseline.",
          );
        await durableMkdir(directory);
        if (
          (await realpath(directory)) !== directory ||
          !(await lstat(directory)).isDirectory()
        )
          throw new Error("Invalid generation continuation directory.");
        await writeExclusive(path, approval);
        bytes = await this.continuationBytes(path);
      }
      if (
        !bytes.equals(expected) ||
        (this.activeGenerationContinuation &&
          digest(this.activeGenerationContinuation.approval) !==
            digest(approval))
      )
        throw new Error("Immutable generation continuation receipt changed.");
      this.activeGenerationContinuation = {
        approval: structuredClone(approval),
        receipt_sha256: createHash("sha256").update(bytes).digest("hex"),
      };
      await this.summary();
    } finally {
      this.busy = false;
    }
  }
  async close() {
    if (this.busy)
      throw new CampaignRefusal(
        "ownership",
        "Cannot release campaign ownership during a ledger write.",
      );
    if (!this.closed) {
      this.closed = true;
      this.activeGenerationContinuation = null;
      await unlink(resolve(this.directory, "owner.lock"));
    }
  }
  async summary() {
    if (
      digest(this.config) !== this.configurationDigest ||
      digest(
        JSON.parse(
          await readFile(resolve(this.directory, "campaign.json"), "utf8"),
        ),
      ) !== this.configurationDigest
    )
      throw new Error("Campaign configuration mutated; dispatch disabled.");
    const paths = await readdir(resolve(this.directory, "dispatches"));
    if (
      paths.some(
        (name) => !/^call-\d{3}\.(reservation|observation)\.json$/.test(name),
      )
    )
      throw new Error("Unexpected campaign ledger entry.");
    const reservations: Reservation[] = [];
    const observations: Observation[] = [];
    for (const name of paths
      .filter((n) => n.endsWith(".reservation.json"))
      .sort()) {
      const r: Reservation = JSON.parse(
        await readFile(resolve(this.directory, "dispatches", name), "utf8"),
      );
      if (
        r.version !== "2" ||
        !["count", "generation"].includes(r.kind) ||
        r.dispatch_id !== name.slice(0, -17) ||
        r.sequence !== reservations.length + 1 ||
        !/^[A-Za-z0-9-]{1,100}$/.test(r.trial_id) ||
        !integer(r.attempt, 1, 2) ||
        !Number.isFinite(Date.parse(r.created_at)) ||
        !/^[a-f0-9]{64}$/.test(r.payload_digest) ||
        (r.kind === "count"
          ? r.input_bound !== null ||
            r.count_request_id !== null ||
            r.reserved_microusd !== 0
          : !integer(r.input_bound, 0, this.config.max_input_tokens) ||
            r.reserved_microusd !== this.reservationCost(r.input_bound) ||
            typeof r.count_request_id !== "string")
      )
        throw new Error("Invalid campaign reservation; dispatch disabled.");
      const prior = reservations.filter(
        (p) => p.trial_id === r.trial_id && p.kind === r.kind,
      );
      if (r.attempt !== prior.length + 1)
        throw new Error("Duplicate or out-of-order trial dispatch.");
      reservations.push(r);
    }
    for (const name of paths.filter((n) => n.endsWith(".observation.json"))) {
      const o: Observation = JSON.parse(
        await readFile(resolve(this.directory, "dispatches", name), "utf8"),
      );
      const r = reservations.find((r) => r.dispatch_id === o.dispatch_id);
      if (
        !r ||
        o.version !== "2" ||
        name !== `${o.dispatch_id}.observation.json` ||
        !["completed", "failed"].includes(o.outcome) ||
        !Number.isFinite(Date.parse(o.ended_at))
      )
        throw new Error("Invalid campaign observation; dispatch disabled.");
      if (r.kind === "count") {
        if (
          o.estimated_microusd !== 0 ||
          o.output !== null ||
          o.accounting_violation !== null ||
          (o.outcome === "completed"
            ? !this.validCount(o.count, r)
            : o.count !== null)
        )
          throw new Error("Invalid count observation; dispatch disabled.");
      } else if (
        o.count !== null ||
        this.usageAssessment(o.usage).estimate !== o.estimated_microusd ||
        this.usageAssessment(o.usage).violation !== o.accounting_violation
      )
        throw new Error("Invalid campaign observation; dispatch disabled.");
      observations.push(o);
    }
    for (const r of reservations.filter((r) => r.kind === "generation")) {
      const c = reservations.find((c) => c.dispatch_id === r.count_request_id);
      const o = observations.find((o) => o.dispatch_id === r.count_request_id);
      if (
        !c ||
        c.kind !== "count" ||
        c.sequence >= r.sequence ||
        c.trial_id !== r.trial_id ||
        c.attempt !== r.attempt ||
        c.payload_digest !== r.payload_digest ||
        o?.outcome !== "completed" ||
        o.count?.input_tokens !== r.input_bound ||
        Date.parse(r.created_at) < Date.parse(o.ended_at) ||
        Date.parse(r.created_at) - Date.parse(c.created_at) >
          this.config.timeout_ms
      )
        throw new Error("Invalid persisted count binding; dispatch disabled.");
    }
    const reserved = reservations.reduce((n, r) => n + r.reserved_microusd, 0);
    if (
      reservations.length > this.config.max_calls ||
      reserved > this.config.budget_microusd
    )
      throw new Error("Campaign allowance exceeded; dispatch disabled.");
    const violations = observations
      .filter((o) => {
        const r = reservations.find((r) => r.dispatch_id === o.dispatch_id)!;
        return (
          r.kind === "generation" &&
          (o.accounting_violation ||
            (o.usage.input_tokens !== null &&
              o.usage.input_tokens !== r.input_bound) ||
            (o.usage.output_tokens !== null &&
              o.usage.output_tokens > this.config.max_output_tokens) ||
            (o.output?.model != null && o.output.model !== this.config.model))
        );
      })
      .map((o) => o.dispatch_id);
    const reconciliations = await readCountReconciliations(
      this.directory,
      this.config,
      reservations,
      observations,
    );
    const unknownCountOutcomes = reservations
      .filter(
        (r) =>
          r.kind === "count" &&
          !observations.some(
            (o) =>
              o.dispatch_id === r.dispatch_id &&
              (o.outcome === "completed" || o.diagnostic?.http_status != null),
          ),
      )
      .map((r) => r.dispatch_id);
    const unresolved = reservations
      .filter(
        (r) =>
          !reconciliations.dispatchIds.includes(r.dispatch_id) &&
          !observations.some(
            (o) =>
              o.dispatch_id === r.dispatch_id &&
              (r.kind === "count"
                ? o.outcome === "completed" || o.diagnostic?.http_status != null
                : o.estimated_microusd !== null),
          ),
      )
      .map((r) => r.dispatch_id);
    const active = this.activeGenerationContinuation;
    if (active) {
      await this.assertContinuationOwnership();
      await this.validateGenerationBasis(
        active.approval,
        reservations,
        observations,
      );
      const bytes = await this.continuationBytes(
        resolve(
          this.directory,
          "continuations",
          `${active.approval.dispatch_id}.json`,
        ),
      );
      if (
        createHash("sha256").update(bytes).digest("hex") !==
        active.receipt_sha256
      )
        throw new Error("Immutable generation continuation receipt changed.");
    }
    return {
      dispatches: reservations.length,
      total_provider_requests: reservations.length,
      count_requests: reservations.filter((r) => r.kind === "count").length,
      generation_requests: reservations.filter((r) => r.kind === "generation")
        .length,
      committed_microusd: reserved,
      observed_estimate_microusd: observations.reduce(
        (n, o) => n + (o.estimated_microusd ?? 0),
        0,
      ),
      unknown_usage_reservation_microusd: reservations
        .filter(
          (r) =>
            !observations.some(
              (o) =>
                o.dispatch_id === r.dispatch_id &&
                o.estimated_microusd !== null,
            ),
        )
        .reduce((n, r) => n + r.reserved_microusd, 0),
      unresolved_dispatch_ids: unresolved,
      dispatch_blocker_ids: unresolved.filter(
        (id) => !active || !retained(active.approval, id),
      ),
      active_generation_continuation: active
        ? {
            ...structuredClone(active.approval),
            receipt_sha256: active.receipt_sha256,
          }
        : null,
      unknown_count_outcome_ids: unknownCountOutcomes,
      reconciled_count_dispatch_ids: reconciliations.dispatchIds,
      abandoned_trial_ids: reconciliations.trialIds,
      accounting_violation_dispatch_ids: violations,
      reservations,
      observations,
      invoice_confirmed_microusd: null,
    };
  }
  private validCount(
    count: ProviderInputCount | null,
    r: Reservation,
  ): count is ProviderInputCount {
    return (
      !!count &&
      integer(count.input_tokens, 0) &&
      count.payload_digest === r.payload_digest &&
      Number.isFinite(Date.parse(count.counted_at)) &&
      Date.parse(count.counted_at) >= Date.parse(r.created_at) &&
      Date.parse(count.counted_at) <= Date.now() &&
      Date.parse(count.counted_at) - Date.parse(r.created_at) <=
        this.config.timeout_ms &&
      (count.request_id === null ||
        /^req_[A-Za-z0-9]{1,96}$/.test(count.request_id))
    );
  }
  reservationCost(tokens: number) {
    return Math.ceil(
      tokens * this.config.pricing.input_usd_per_million +
        this.config.max_output_tokens *
          this.config.pricing.output_usd_per_million,
    );
  }
  estimate(usage: LiveUsage): number | null {
    if (
      !usage ||
      ![usage.input_tokens, usage.output_tokens, usage.total_tokens].every(
        (v) => v === null || integer(v, 0),
      ) ||
      (usage.input_tokens !== null &&
        usage.output_tokens !== null &&
        usage.total_tokens !== null &&
        usage.input_tokens + usage.output_tokens !== usage.total_tokens)
    )
      throw new Error("Invalid usage observation.");
    return usage.input_tokens === null || usage.output_tokens === null
      ? null
      : Math.ceil(
          usage.input_tokens * this.config.pricing.input_usd_per_million +
            usage.output_tokens * this.config.pricing.output_usd_per_million,
        );
  }
  reserveCount(trial: string, attempt: number, payload: unknown) {
    return this.reserveRequest("count", trial, attempt, payload);
  }
  reserve(trial: string, attempt: number, payload: unknown, countId?: string) {
    return this.reserveRequest("generation", trial, attempt, payload, countId);
  }
  private async reserveRequest(
    kind: Reservation["kind"],
    trialId: string,
    attempt: number,
    payload: unknown,
    countId?: string,
  ) {
    if (this.closed || this.busy)
      throw new CampaignRefusal(
        "ownership",
        "Campaign has no exclusive dispatch ownership.",
      );
    this.busy = true;
    try {
      if (!this.config.token_accounting.verified)
        throw new CampaignRefusal(
          "accounting_unverified",
          "Provider token accounting is not verified; dispatch disabled.",
        );
      const s = await this.summary();
      if (s.accounting_violation_dispatch_ids.length)
        throw new Error(
          "Provider usage or provenance disagrees with counted reservation; observation preserved, campaign stopped.",
        );
      if (s.abandoned_trial_ids.includes(trialId))
        throw new CampaignRefusal(
          "trial_identity",
          "This trial was abandoned by explicit count reconciliation and cannot dispatch again.",
        );
      if (s.dispatch_blocker_ids.length)
        throw new CampaignRefusal(
          "unresolved_dispatch",
          "Unresolved dispatched request requires reconciliation; never blindly repeat it.",
        );
      const prior = s.reservations.filter(
        (r) => r.trial_id === trialId && r.kind === kind,
      );
      if (
        !/^[A-Za-z0-9-]{1,100}$/.test(trialId) ||
        attempt !== prior.length + 1 ||
        attempt > 2
      )
        throw new CampaignRefusal(
          "trial_identity",
          "Duplicate or invalid trial attempt.",
        );
      const payloadDigest = digest(payload);
      let inputBound: number | null = null;
      if (kind === "generation") {
        const c = s.reservations.find((r) => r.dispatch_id === countId);
        const o = s.observations.find((o) => o.dispatch_id === countId);
        if (
          !c ||
          c.kind !== "count" ||
          c.trial_id !== trialId ||
          c.attempt !== attempt ||
          c.payload_digest !== payloadDigest ||
          o?.outcome !== "completed" ||
          !this.validCount(o.count, c) ||
          Date.now() - Date.parse(c.created_at) > this.config.timeout_ms
        )
          throw new CampaignRefusal(
            "count_binding",
            "A fresh successful provider count bound to this exact request is required.",
          );
        inputBound = o.count.input_tokens;
        if (inputBound > this.config.max_input_tokens)
          throw new CampaignRefusal(
            "input_ceiling",
            "Input exceeds the provider-counted token ceiling; evidence was not truncated.",
          );
      } else {
        const generations = s.reservations.filter(
          (r) => r.trial_id === trialId && r.kind === "generation",
        );
        if (generations.length !== attempt - 1)
          throw new CampaignRefusal(
            "trial_identity",
            "Correction counting requires the prior generation.",
          );
      }
      const cost = inputBound === null ? 0 : this.reservationCost(inputBound);
      const continuation = this.activeGenerationContinuation?.approval;
      if (continuation) {
        const additional = s.reservations.slice(continuation.baseline_requests);
        if (
          !continuation.approved_trials.some(
            (trial) => trial.trial_id === trialId,
          ) ||
          additional.length + 1 > continuation.max_additional_requests ||
          additional.filter((r) => r.kind === "generation").length +
            (kind === "generation" ? 1 : 0) >
            continuation.max_additional_generations ||
          additional.reduce((sum, r) => sum + r.reserved_microusd, 0) + cost >
            continuation.max_additional_reserved_microusd
        )
          throw new CampaignRefusal(
            "allowance_ceiling",
            "Generation continuation trial scope or request/reservation ceiling reached.",
          );
      }
      if (
        s.dispatches >= this.config.max_calls ||
        s.committed_microusd + cost > this.config.budget_microusd
      )
        throw new CampaignRefusal(
          "allowance_ceiling",
          "Campaign request or dollar ceiling reached.",
        );
      const id = `call-${String(s.dispatches + 1).padStart(3, "0")}`;
      const reservation: Reservation = {
        version: "2",
        kind,
        dispatch_id: id,
        trial_id: trialId,
        attempt,
        sequence: s.dispatches + 1,
        created_at: new Date().toISOString(),
        input_bound: inputBound,
        reserved_microusd: cost,
        payload_digest: payloadDigest,
        count_request_id: countId ?? null,
      };
      await writeExclusive(
        resolve(this.directory, "dispatches", `${id}.reservation.json`),
        reservation,
      );
      return reservation;
    } finally {
      this.busy = false;
    }
  }
  usageAssessment(usage: LiveUsage) {
    try {
      return { estimate: this.estimate(usage), violation: null };
    } catch {
      return { estimate: null, violation: "invalid_provider_usage" };
    }
  }
  async observeCount(
    reservation: Reservation,
    count: ProviderInputCount | null,
    diagnostic: ProviderDiagnostic | null = null,
  ) {
    if (
      reservation.kind !== "count" ||
      (count && !this.validCount(count, reservation))
    )
      throw new Error("Invalid count binding.");
    return this.writeObservation(reservation, {
      outcome: count ? "completed" : "failed",
      usage: { input_tokens: null, output_tokens: null, total_tokens: null },
      estimated_microusd: 0,
      error_code: count ? null : "count_failed",
      output: null,
      count,
      diagnostic,
      accounting_violation: null,
    });
  }
  async observe(
    reservation: Reservation,
    observation: Pick<
      Observation,
      "outcome" | "usage" | "error_code" | "output"
    > & { diagnostic?: ProviderDiagnostic | null },
  ) {
    if (reservation.kind !== "generation")
      throw new Error(
        "Generation observation requires a generation reservation.",
      );
    return this.writeObservation(reservation, {
      ...observation,
      diagnostic: observation.diagnostic ?? null,
      count: null,
      estimated_microusd: this.usageAssessment(observation.usage).estimate,
      accounting_violation: this.usageAssessment(observation.usage).violation,
    });
  }
  private async writeObservation(
    reservation: Reservation,
    observation: Omit<Observation, "version" | "dispatch_id" | "ended_at">,
  ) {
    if (this.closed || this.busy)
      throw new CampaignRefusal(
        "ownership",
        "Campaign has no exclusive observation ownership.",
      );
    this.busy = true;
    try {
      const stored = JSON.parse(
        await readFile(
          resolve(
            this.directory,
            "dispatches",
            `${reservation.dispatch_id}.reservation.json`,
          ),
          "utf8",
        ),
      );
      if (digest(stored) !== digest(reservation))
        throw new Error("Observation reservation changed.");
      await writeExclusive(
        resolve(
          this.directory,
          "dispatches",
          `${reservation.dispatch_id}.observation.json`,
        ),
        {
          version: "2",
          dispatch_id: reservation.dispatch_id,
          ended_at: new Date().toISOString(),
          ...observation,
        },
      );
    } finally {
      this.busy = false;
    }
  }
}
