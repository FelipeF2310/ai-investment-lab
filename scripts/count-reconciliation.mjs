import { createHash } from "node:crypto";
import { lstat, readFile, readdir, realpath } from "node:fs/promises";
import { resolve } from "node:path";

// One narrow accounting disposition, shared by the writer and read-only
// evidence validator. This never recovers a count or claims a provider outcome.
const policy = Object.freeze({
  version: "free-input-count-abandonment-v1",
  endpoint: "https://api.openai.com/v1/responses/input_tokens",
  source_url: "https://help.openai.com/en/articles/4936856-understanding-and-counting-tokens",
  provider_outcome: "unknown",
  usable_count: false,
  retained_request_slots: 1,
  retained_reservation_microusd: 0,
});
const sha = (bytes) => createHash("sha256").update(bytes).digest("hex");
const digest = (value) => sha(JSON.stringify(value));
const check = (condition, message) => {
  if (!condition) throw new Error(`Count reconciliation: ${message}`);
};
const date = (value) => typeof value === "string" && Number.isFinite(Date.parse(value));
const keys = (value) => Object.keys(value).sort().join();

async function bytesAt(directory, path) {
  const full = resolve(directory, path);
  check(await realpath(full) === full, "symlinked evidence is not permitted");
  const stat = await lstat(full);
  check(stat.isFile() && stat.size <= 16_384, "invalid evidence file size or type");
  return readFile(full);
}

async function basis(directory, config, reservations, observations, dispatchId) {
  check(/^call-\d{3}$/.test(dispatchId), "invalid dispatch identity");
  const reservation = reservations.find((r) => r.dispatch_id === dispatchId);
  const observation = observations.find((o) => o.dispatch_id === dispatchId);
  check(reservation?.kind === "count" && reservation.version === "2" &&
    reservation.reserved_microusd === 0 && reservation.input_bound === null &&
    reservation.count_request_id === null, "only a free count is eligible");
  check(observation?.version === "2" && observation.outcome === "failed" &&
    observation.count === null && observation.output === null &&
    observation.estimated_microusd === 0 && observation.accounting_violation === null &&
    observation.error_code === "count_failed" && observation.diagnostic?.http_status == null &&
    observation.usage?.input_tokens === null && observation.usage?.output_tokens === null &&
    observation.usage?.total_tokens === null, "a settled failed count with unknown provider outcome is required");
  check(!reservations.some((r) => r.kind === "generation" &&
    (r.count_request_id === dispatchId ||
      (r.trial_id === reservation.trial_id && r.attempt >= reservation.attempt))),
    "count is linked to generation or the failed trial continued");
  const trial = reservations.filter((r) => r.trial_id === reservation.trial_id);
  check(trial.every((r) => observations.some((o) => o.dispatch_id === r.dispatch_id)),
    "trial has a pending observation");
  check(!trial.some((r) => r.sequence > reservation.sequence), "failed trial continued");
  check(date(reservation.created_at) && date(observation.ended_at) &&
    Date.parse(observation.ended_at) >= Date.parse(reservation.created_at) &&
    Number.isSafeInteger(config.timeout_ms) && config.timeout_ms > 0 && config.timeout_ms <= 30_000,
    "invalid recorded timing");
  // Use the first dispatch's full deadline, not the time remaining when a
  // correction started. The old trial cannot be resumed by this disposition.
  const settledAfter = Math.max(...trial.map((r) => Date.parse(r.created_at)),
    Date.parse(trial[0].created_at) + config.timeout_ms, Date.parse(observation.ended_at));
  const reservationBytes = await bytesAt(directory, `dispatches/${dispatchId}.reservation.json`);
  const observationBytes = await bytesAt(directory, `dispatches/${dispatchId}.observation.json`);
  check(digest(JSON.parse(reservationBytes)) === digest(reservation) &&
    digest(JSON.parse(observationBytes)) === digest(observation), "original evidence changed");
  return {
    settledAfter,
    fields: {
      schema_version: 1,
      disposition: "abandoned_free_count",
      campaign_id: config.campaign_id,
      campaign_config_digest: digest(config),
      dispatch_id: dispatchId,
      trial_id: reservation.trial_id,
      reservation_sha256: sha(reservationBytes),
      observation_sha256: sha(observationBytes),
      policy,
    },
  };
}

/** No writes or transport. Only the existing exclusive ledger owner may persist this plan. */
export async function planCountReconciliation(directory, config, reservations, observations, dispatchId) {
  check(reservations.every((r) => observations.some((o) => o.dispatch_id === r.dispatch_id)),
    "campaign has a pending observation");
  check(!observations.some((o) => o.accounting_violation), "accounting violation remains open");
  const { fields, settledAfter } = await basis(directory, config, reservations, observations, dispatchId);
  check(Date.now() >= settledAfter, "original trial deadline has not elapsed");
  return { ...fields, recorded_at: new Date().toISOString() };
}

/** Reads additive receipts; never initializes, rewrites or reconciles automatically. */
export async function readCountReconciliations(directory, config, reservations, observations) {
  const dir = resolve(directory, "reconciliations");
  let names;
  try {
    const stat = await lstat(dir);
    check(stat.isDirectory() && !stat.isSymbolicLink() && await realpath(dir) === dir,
      "invalid reconciliation directory");
    names = await readdir(dir);
  } catch (error) {
    if (error.code === "ENOENT") return { records: [], dispatchIds: [], trialIds: [] };
    throw error;
  }
  check(names.length <= 200 && names.every((name) => /^call-\d{3}\.json$/.test(name)),
    "unexpected reconciliation entry");
  const records = [];
  for (const name of names.sort()) {
    const path = `reconciliations/${name}`;
    const bytes = await bytesAt(directory, path);
    const record = JSON.parse(bytes);
    const { fields, settledAfter } = await basis(directory, config, reservations, observations, name.slice(0, -5));
    check(record && keys(record) === keys({ ...fields, recorded_at: "" }) &&
      date(record.recorded_at) && Date.parse(record.recorded_at) >= settledAfter &&
      Date.parse(record.recorded_at) <= Date.now() &&
      Object.entries(fields).every(([key, value]) => digest(record[key]) === digest(value)),
      "receipt does not bind the original failed count and policy");
    records.push({ path, sha256: sha(bytes), record });
  }
  return {
    records,
    dispatchIds: records.map(({ record }) => record.dispatch_id),
    trialIds: [...new Set(records.map(({ record }) => record.trial_id))],
  };
}
