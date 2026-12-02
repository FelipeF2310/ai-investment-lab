import { open, mkdir, readFile, readdir, unlink } from "node:fs/promises";
import { resolve } from "node:path";
import { digest } from "../lib/server/approved-packet";
import type { LiveUsage } from "../lib/domain/live-review";

export type CampaignConfig = {
  campaign_id: string;
  authorized: boolean;
  model: string;
  service_tier: "default";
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
  token_accounting: {
    method: "utf8_bytes_plus_envelope";
    overhead_tokens: number;
    verified: boolean;
  };
};
const integer = (v: unknown, min: number, max: number): v is number =>
  Number.isSafeInteger(v) && Number(v) >= min && Number(v) <= max;
export function validateCampaign(value: CampaignConfig): CampaignConfig {
  if (
    !value ||
    !/^[a-z0-9-]{1,80}$/.test(value.campaign_id) ||
    value.authorized !== true ||
    value.model !== "gpt-5.4-mini-2026-03-17" ||
    value.service_tier !== "default" ||
    !integer(value.max_calls, 1, 200) ||
    !integer(value.budget_microusd, 1, 10_000_000) ||
    !integer(value.max_input_tokens, 1, 20_000) ||
    !integer(value.max_output_tokens, 1, 4_000) ||
    value.max_calls_per_review !== 2 ||
    !integer(value.timeout_ms, 1, 30_000) ||
    !value.pricing ||
    value.pricing.input_usd_per_million !== 0.75 ||
    value.pricing.output_usd_per_million !== 4.5 ||
    !value.pricing.version ||
    !Number.isFinite(Date.parse(value.pricing.verified_at)) ||
    value.pricing.source_url !==
      "https://developers.openai.com/api/docs/models/gpt-5.4-mini" ||
    value.token_accounting?.method !== "utf8_bytes_plus_envelope" ||
    !integer(value.token_accounting.overhead_tokens, 1024, 20_000) ||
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
  version: "1";
  dispatch_id: string;
  trial_id: string;
  attempt: number;
  sequence: number;
  created_at: string;
  input_bound: number;
  reserved_microusd: number;
  payload_digest: string;
};
export type Observation = {
  version: "1";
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
      | "trial_identity",
    message: string,
  ) {
    super(message);
  }
}
export const inputTokenBound = (payload: unknown, config: CampaignConfig) =>
  Buffer.byteLength(JSON.stringify(payload), "utf8") +
  config.token_accounting.overhead_tokens;
export class CampaignLedger {
  private closed = false;
  private busy = false;
  private configurationDigest: string;
  private constructor(
    readonly directory: string,
    readonly config: CampaignConfig,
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
    const ledger = new CampaignLedger(directory, checked);
    try {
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
  async close() {
    if (!this.closed) {
      this.closed = true;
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
        r.version !== "1" ||
        r.dispatch_id !== name.slice(0, -17) ||
        r.sequence !== reservations.length + 1 ||
        !/^[A-Za-z0-9-]{1,100}$/.test(r.trial_id) ||
        !integer(r.attempt, 1, 2) ||
        !Number.isFinite(Date.parse(r.created_at)) ||
        !integer(r.input_bound, 1, this.config.max_input_tokens) ||
        r.reserved_microusd !== this.reservationCost(r.input_bound) ||
        !/^[a-f0-9]{64}$/.test(r.payload_digest)
      )
        throw new Error("Invalid campaign reservation; dispatch disabled.");
      if (
        r.attempt !==
        reservations.filter((p) => p.trial_id === r.trial_id).length + 1
      )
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
        o.version !== "1" ||
        name !== `${o.dispatch_id}.observation.json` ||
        !["completed", "failed"].includes(o.outcome) ||
        !Number.isFinite(Date.parse(o.ended_at)) ||
        this.usageAssessment(o.usage).estimate !== o.estimated_microusd ||
        this.usageAssessment(o.usage).violation !== o.accounting_violation
      )
        throw new Error("Invalid campaign observation; dispatch disabled.");
      observations.push(o);
      if (
        o.accounting_violation ||
        (o.usage.input_tokens !== null &&
          o.usage.input_tokens > r.input_bound) ||
        (o.usage.output_tokens !== null &&
          o.usage.output_tokens > this.config.max_output_tokens)
      )
        throw new Error(
          "Provider usage exceeded reservation bounds; observation preserved, campaign stopped.",
        );
    }
    const reserved = reservations.reduce((n, r) => n + r.reserved_microusd, 0);
    if (
      reservations.length > this.config.max_calls ||
      reserved > this.config.budget_microusd
    )
      throw new Error("Campaign allowance exceeded; dispatch disabled.");
    return {
      dispatches: reservations.length,
      committed_microusd: reserved,
      observed_estimate_microusd: observations.reduce(
        (n, o) => n + (o.estimated_microusd ?? 0),
        0,
      ),
      unknown_usage_reservation_microusd: reservations
        .filter(
          (r) =>
            !observations.find(
              (o) =>
                o.dispatch_id === r.dispatch_id &&
                o.estimated_microusd !== null,
            ),
        )
        .reduce((n, r) => n + r.reserved_microusd, 0),
      unresolved_dispatch_ids: reservations
        .filter(
          (r) => !observations.some((o) => o.dispatch_id === r.dispatch_id),
        )
        .map((r) => r.dispatch_id),
      reservations,
      observations,
      invoice_confirmed_microusd: null,
    };
  }
  reservationCost(inputBound: number) {
    return Math.ceil(
      inputBound * this.config.pricing.input_usd_per_million +
        this.config.max_output_tokens *
          this.config.pricing.output_usd_per_million,
    );
  }
  estimate(usage: LiveUsage): number | null {
    if (
      !usage ||
      ![usage.input_tokens, usage.output_tokens, usage.total_tokens].every(
        (v) => v === null || integer(v, 0, Number.MAX_SAFE_INTEGER),
      )
    )
      throw new Error("Invalid usage observation.");
    if (usage.input_tokens === null || usage.output_tokens === null)
      return null;
    return Math.ceil(
      usage.input_tokens * this.config.pricing.input_usd_per_million +
        usage.output_tokens * this.config.pricing.output_usd_per_million,
    );
  }
  async reserve(trialId: string, attempt: number, payload: unknown) {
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
          "Conservative token accounting is not verified; dispatch disabled.",
        );
      const inputBound = inputTokenBound(payload, this.config);
      if (inputBound > this.config.max_input_tokens)
        throw new CampaignRefusal(
          "input_ceiling",
          "Input exceeds the conservative token ceiling; evidence was not truncated.",
        );
      const s = await this.summary();
      if (s.unresolved_dispatch_ids.length)
        throw new CampaignRefusal(
          "unresolved_dispatch",
          "Unresolved dispatched attempt requires reconciliation; never blindly repeat it.",
        );
      const prior = s.reservations.filter((r) => r.trial_id === trialId);
      if (
        !/^[A-Za-z0-9-]{1,100}$/.test(trialId) ||
        attempt !== prior.length + 1 ||
        attempt > 2
      )
        throw new CampaignRefusal(
          "trial_identity",
          "Duplicate or invalid trial attempt.",
        );
      const cost = this.reservationCost(inputBound);
      if (
        s.dispatches >= this.config.max_calls ||
        s.committed_microusd + cost > this.config.budget_microusd
      )
        throw new CampaignRefusal(
          "allowance_ceiling",
          "Campaign call or dollar ceiling reached.",
        );
      const id = `call-${String(s.dispatches + 1).padStart(3, "0")}`;
      const reservation: Reservation = {
        version: "1",
        dispatch_id: id,
        trial_id: trialId,
        attempt,
        sequence: s.dispatches + 1,
        created_at: new Date().toISOString(),
        input_bound: inputBound,
        reserved_microusd: cost,
        payload_digest: digest(payload),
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
  async observe(
    reservation: Reservation,
    observation: Omit<
      Observation,
      | "version"
      | "dispatch_id"
      | "ended_at"
      | "estimated_microusd"
      | "accounting_violation"
    >,
  ) {
    const value = {
      version: "1",
      dispatch_id: reservation.dispatch_id,
      ended_at: new Date().toISOString(),
      ...observation,
      estimated_microusd: this.usageAssessment(observation.usage).estimate,
      accounting_violation: this.usageAssessment(observation.usage).violation,
    };
    await writeExclusive(
      resolve(
        this.directory,
        "dispatches",
        `${reservation.dispatch_id}.observation.json`,
      ),
      value,
    );
  }
}
