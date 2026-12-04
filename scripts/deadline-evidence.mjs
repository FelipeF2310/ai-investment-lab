import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { lstat, readFile, readdir, realpath } from "node:fs/promises";
import { dirname, isAbsolute, relative, resolve } from "node:path";
import reviewSchema from "../contracts/review.schema.json" with { type: "json" };
import { validateAgainstSchema } from "../core/schema-validation.mjs";
import { readCountReconciliations } from "./count-reconciliation.mjs";

const CANONICAL_ROOT = "/Users/felipefurtado/Projects/ai-investment-lab";
const CAMPAIGN_PATH = "evaluation/runs/campaign-felipe-ail-2026-12-01";
const CONFIG_PATH = "evaluation/campaign.v1.json";
const STAGES = Object.freeze({
  document_smoke: ["actual_document_smoke", "cited_claim_inspection"],
  development_comparison: ["same_corpus_comparison", "passage_removal"],
  assessment: ["frozen_candidate", "reserved_assessment"],
  retrieval: ["document_context"], corpus: ["six_plus_two_packs"],
});
const GENERATION_SCOPE = ["core/", "config/", "contracts/", "prompts/", "web/lib/domain/", "web/lib/server/", "web/evaluation/", "scripts/evaluate-documents.mjs", "scripts/count-reconciliation.mjs", "web/package.json", "web/package-lock.json", "package.json"];
const withinScope = path => GENERATION_SCOPE.some(scope => scope.endsWith("/") ? path.startsWith(scope) : path === scope);
const sha = bytes => createHash("sha256").update(bytes).digest("hex");
const digest = value => sha(JSON.stringify(value));
const hashPattern = /^[a-f0-9]{64}$/;
const check = (condition, message) => { if (!condition) throw new Error(`Acceptance evidence: ${message}`); };
const text = value => typeof value === "string" && value.trim().length > 0 && value.length < 128_000;
const integer = (value, max = Number.MAX_SAFE_INTEGER) => Number.isSafeInteger(value) && value >= 0 && value <= max;
const canonical = value => {
  if (typeof value === "number" && value !== 0 && Math.abs(value) < 0.0001) {
    const [mantissa, exponent] = value.toExponential().split("e"), power = Number(exponent);
    return `${mantissa}e${power < 0 ? "-" : "+"}${Math.abs(power).toString().padStart(2, "0")}`;
  }
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  if (value && typeof value === "object") return `{${Object.keys(value).sort().map(key => `${JSON.stringify(key)}:${canonical(value[key])}`).join(",")}}`;
  return JSON.stringify(value);
};
const same = (a, b) => canonical(a) === canonical(b);
const documentDigest = value => sha(canonical(value));
const unique = values => Array.isArray(values) && new Set(values).size === values.length;
const cleanSource = source => source && /^[a-f0-9]{40}$/.test(source.head) && source.dirty === false && source.patch_sha256 === sha("");
const git = (root, ...args) => execFileSync("git", args, { cwd: root, timeout: 10_000, maxBuffer: 32 * 1024 * 1024 });

// The caller cannot shrink the historical generation boundary to hide edits.
export async function generationEvidence(root, frozenHead, expected) {
  check(/^[a-f0-9]{40}$/.test(frozenHead), "invalid frozen head");
  const historical = git(root, "ls-tree", "-r", "--name-only", "-z", frozenHead).toString().split("\0").filter(withinScope).sort();
  const current = git(root, "ls-files", "-z").toString().split("\0").filter(withinScope).sort();
  const untracked = git(root, "ls-files", "--others", "--exclude-standard", "-z").toString().split("\0").filter(withinScope);
  check(historical.length > 0 && same(historical, current) && !untracked.length, "generation file set changed");
  const files = [];
  for (const path of historical) {
    const frozen = sha(git(root, "show", `${frozenHead}:${path}`));
    check(sha(await readFile(resolve(root, path))) === frozen, `generation source changed: ${path}`);
    files.push({ path, sha256: frozen });
  }
  if (expected !== undefined) check(same(files, expected), "generation receipt scope is incomplete or changed");
  return files;
}

async function file(root, path) {
  check(typeof path === "string" && path.length < 800 && !isAbsolute(path) && !path.includes("\\") && !path.split("/").some(part => !part || part === "." || part === ".."), "unsafe receipt path");
  const full = resolve(root, path), actual = await realpath(full);
  check(actual === full && !relative(root, actual).startsWith(".."), "receipt escapes its root or uses a symlink");
  const stat = await lstat(full);
  check(stat.isFile() && stat.size <= 32 * 1024 * 1024, "receipt is not a bounded file");
  return readFile(full);
}

// This is deliberately read-only and never calls acquire()/initializes a ledger.
async function ledgerSnapshot(directory, config, receipts) {
  const names = (await readdir(resolve(directory, "dispatches"))).sort();
  check(names.every(name => /^call-\d{3}\.(reservation|observation)\.json$/.test(name)), "unexpected ledger entry");
  const reservations = [], observations = [];
  for (const name of names) {
    const bytes = await file(directory, `dispatches/${name}`), value = JSON.parse(bytes);
    check(name.startsWith(`${value.dispatch_id}.`), "ledger filename identity changed");
    receipts.push({ scope: "campaign", path: `dispatches/${name}`, sha256: sha(bytes) });
    (name.endsWith("reservation.json") ? reservations : observations).push(value);
  }
  const byId = new Map(observations.map(o => [o.dispatch_id, o]));
  check(unique(observations.map(o => o.dispatch_id)) && observations.every(o=>reservations.some(r=>r.dispatch_id===o.dispatch_id)), "foreign ledger observation");
  let reserved = 0, estimate = 0;
  const unresolved = [];
  for (const [i, r] of reservations.entries()) {
    const o = byId.get(r.dispatch_id);
    check(r.version === "2" && r.sequence === i + 1 && r.dispatch_id === `call-${String(i + 1).padStart(3, "0")}` && ["count", "generation"].includes(r.kind) && hashPattern.test(r.payload_digest) && text(r.trial_id) && integer(r.attempt, 2) && r.attempt > 0, "invalid reservation");
    check(r.attempt === reservations.slice(0, i).filter(p => p.trial_id === r.trial_id && p.kind === r.kind).length + 1, "duplicate trial dispatch");
    check(Number.isFinite(Date.parse(r.created_at)) && (r.kind === "count" ? r.reserved_microusd === 0 && r.input_bound === null && r.count_request_id === null : integer(r.input_bound, config.max_input_tokens) && r.reserved_microusd === Math.ceil(r.input_bound * 2 + config.max_output_tokens * 10)), "reservation bounds changed");
    reserved += r.reserved_microusd;
    if (!o) { unresolved.push(r.dispatch_id); continue; }
    check(o.version === "2" && ["completed", "failed"].includes(o.outcome) && Number.isFinite(Date.parse(o.ended_at)) && Date.parse(o.ended_at) >= Date.parse(r.created_at) && !o.accounting_violation, "invalid observation or accounting violation");
    if (r.kind === "count") {
      check(r.reserved_microusd === 0 && r.input_bound === null && r.count_request_id === null && o.estimated_microusd === 0 && o.output === null, "count accounting changed");
      check(o.outcome === "completed" ? o.count?.payload_digest === r.payload_digest && integer(o.count.input_tokens) && Date.parse(o.count.counted_at) >= Date.parse(r.created_at) && Date.parse(o.count.counted_at) <= Date.parse(o.ended_at) && Date.parse(o.count.counted_at) - Date.parse(r.created_at) <= config.timeout_ms : o.count === null, "invalid count observation");
      if (o.outcome !== "completed" && o.diagnostic?.http_status == null) unresolved.push(r.dispatch_id);
    } else {
      const c = reservations.find(x => x.dispatch_id === r.count_request_id), co = byId.get(r.count_request_id), u = o.usage;
      check(c?.kind === "count" && c.sequence < r.sequence && c.trial_id === r.trial_id && c.attempt === r.attempt && c.payload_digest === r.payload_digest && co?.outcome === "completed" && co.count.input_tokens === r.input_bound && integer(r.input_bound, config.max_input_tokens), "generation/count binding mismatch");
      check(Date.parse(r.created_at) >= Date.parse(co.ended_at) && Date.parse(r.created_at) - Date.parse(c.created_at) <= config.timeout_ms, "count was stale at dispatch");
      check(u && [u.input_tokens,u.output_tokens,u.total_tokens].every(v=>v===null||integer(v)) && (u.input_tokens===null||u.input_tokens===r.input_bound) && (u.output_tokens===null||u.output_tokens<=config.max_output_tokens) && ([u.input_tokens,u.output_tokens,u.total_tokens].includes(null)||u.input_tokens+u.output_tokens===u.total_tokens), "conflicting usage");
      const known = u.input_tokens !== null && u.output_tokens !== null;
      check(o.count === null && (!o.output || o.output.model === config.model) && o.estimated_microusd === (known ? Math.ceil(u.input_tokens * 2 + u.output_tokens * 10) : null), "accounting estimate mismatch");
      if (!known) unresolved.push(r.dispatch_id);
    }
    estimate += o.estimated_microusd ?? 0;
  }
  check(reservations.length <= config.max_calls && reserved <= config.budget_microusd, "campaign limit exceeded");
  const reconciled = await readCountReconciliations(directory, config, reservations, observations);
  for (const entry of reconciled.records) receipts.push({ scope: "campaign", path: entry.path, sha256: entry.sha256 });
  return { reservations, observations,
    unresolved_dispatch_ids: unresolved.filter(id => !reconciled.dispatchIds.includes(id)),
    unknown_count_outcome_ids: unresolved.filter(id => reservations.find(r => r.dispatch_id === id)?.kind === "count"),
    reconciled_count_dispatch_ids: reconciled.dispatchIds,
    abandoned_trial_ids: reconciled.trialIds,
    total_provider_requests: reservations.length, committed_microusd: reserved, observed_estimate_microusd: estimate };
}

function validateInspection(inspection, capture, captureRef, requests) {
  const review = capture.result.review, targets = new Map(review.findings.map(f => [`finding:${f.id}`, { claim: f.explanation, refs: [...f.supports, ...f.contradicts].map(ref => ref.span_id) }]));
  targets.set("action_rationale", { claim: review.action_rationale, refs: [] });
  targets.set("next_evidence", { claim: JSON.stringify(review.next_evidence), refs: [] });
  check(inspection.kind === "document_cited_claim_inspection" && inspection.review_type === "agent_assisted_developer_semantic_review" && ["supported_at_inspected_scope", "issues_identified"].includes(inspection.status) && inspection.scope === "all_findings_action_and_next_evidence", "typed semantic inspection required");
  check(inspection.capture_path === captureRef.path && inspection.capture_sha256 === captureRef.sha256 && same(inspection.source, capture.source_before) && (!inspection.binding || same(inspection.binding, capture.request.binding)) && (!inspection.request_sha256 || inspection.request_sha256 === requests[0].sha256), "semantic inspection binding mismatch");
  check(Array.isArray(inspection.claims) && inspection.claims.length === 6 && unique(inspection.claims.map(c => c.target)), "six exact semantic targets required");
  for (const claim of inspection.claims) {
    const target = targets.get(claim.target);
    check(target && claim.claim === target.claim && ["supported", "appropriate_missing_evidence", "partially_supported", "unsupported", "contradicted"].includes(claim.judgment) && text(claim.observation) && unique(claim.passage_ids) && claim.passage_ids.every(id => capture.context.passage_ids.includes(id)) && target.refs.every(id => claim.passage_ids.includes(id)) && (claim.judgment !== "supported" || claim.passage_ids.length), "semantic claim/evidence target mismatch");
    if (claim.model_cited_passage_ids) check(same([...new Set(target.refs)].sort(), [...claim.model_cited_passage_ids].sort()), "model citation locality changed");
    if (claim.reviewer_added_support_passage_ids) check(claim.reviewer_added_support_passage_ids.every(id => claim.passage_ids.includes(id) && !target.refs.includes(id)), "reviewer citation locality changed");
    const finding = review.findings.find(f => `finding:${f.id}` === claim.target);
    if (finding?.missing_evidence.length) check(same(claim.missing_evidence_review?.items, finding.missing_evidence) && text(claim.missing_evidence_review?.basis), "missing-evidence inspection omitted");
  }
  return { status: inspection.status, claims: inspection.claims, consequential_findings: inspection.consequential_findings ?? [], retained_output_issues: inspection.retained_output_issues ?? [], limits: inspection.limits ?? [] };
}

function validateCapture(capture, trial, intent, plan, config, instructions, policy) {
  const { result, context, request } = capture, binding = request?.binding, run = result?.run, review = result?.review;
  check(capture.schema_version === 1 && capture.execution_mode === plan.execution_mode && capture.campaign_id === config.campaign_id && capture.batch_id === plan.batch_id && capture.kind === plan.kind && capture.trial_id === trial.trial_id && capture.comparison_valid === true && same(capture.source_before, plan.source) && same(capture.source_after, plan.source), "capture identity/source mismatch");
  check(same(request, trial.request) && same(context, trial.context) && same(intent, { request, context, source: plan.source, case_identity_only: binding.case_digest }), "trial/context/intent mismatch");
  const { context_digest, ...body } = context;
  check(documentDigest(body) === context_digest && same(context.passage_ids, context.passages.map(p => p.passage_id)) && unique(context.passage_ids), "context identity mismatch");
  for (const p of context.passages) check(p.pack_id === context.pack_id && p.passage_id === `passage-${documentDigest({ locator: p.locator, text: p.text })}` && hashPattern.test(p.locator.document_sha256), "passage identity mismatch");
  check(["full_documents", "retrieved_documents"].includes(context.mode) && ["pack_id", "corpus_version", "index_digest", "context_digest"].every(key => binding[key] === context[key]), "bound document identity mismatch");
  check(result.status === "ready" && result.error === null && result.request_id === request.request_id && request.request_id === trial.trial_id && same(binding, result.binding) && same(binding, run?.binding) && run.request_id === request.request_id && run.status === "ready" && run.provider === "openai" && run.requested_model === config.model, "accepted execution binding mismatch");
  check(validateAgainstSchema(review, reviewSchema).length === 0 && review.findings.length === 4 && unique(review.findings.map(f => f.id)) && same(review.findings.map(f => f.claim_id).sort(), ["economics", "human-work", "quality", "scope"]), "review schema/dimensions invalid");
  check(review.packet_id === binding.pack_id && review.packet_version === binding.corpus_version && same(review.provenance, { mode: "live_model", model_id: config.model, prompt_version: binding.prompt_version, run_id: run.run_id }) && result.content_digest === digest({ binding, review, run }), "review/provenance/content binding mismatch");
  check(same(result.checks, { schema: "valid", references: "resolved", policy: "not_checked", semantic_support: "not_evaluated", errors: [] }) && capture.semantic_support === "not_evaluated" && capture.human_observations === 0, "structural checks must not assert semantics or approval");
  for (const finding of review.findings) {
    check([...finding.supports, ...finding.contradicts].every(ref => context.passages.some(p => p.passage_id === ref.span_id && p.locator.document_id === ref.source_id)), "reference outside supplied context");
    check((finding.status !== "supported" || finding.supports.length) && (finding.status !== "contradicted" || finding.contradicts.length), "required source reference missing");
  }
  check(run.max_calls === 2 && run.max_output_tokens === config.max_output_tokens && run.timeout_ms === config.timeout_ms && integer(run.elapsed_ms, config.timeout_ms) && run.attempts.length >= 1 && run.attempts.length <= 2 && Number.isFinite(Date.parse(run.started_at)) && Date.parse(run.ended_at) >= Date.parse(run.started_at), "execution bounds invalid");
  check(Date.parse(run.ended_at) - Date.parse(run.started_at) === run.elapsed_ms, "execution duration differs from timestamps");
  check(same(run.attempts.at(-1).review, review) && same(run.attempts.at(-1).checks, result.checks) && run.attempts.at(-1).error_code === null, "final accepted attempt changed");
  return { context, request, binding, run, review, instructions, policy };
}

function validateRequest(requestReceipt, execution, attempt, index, config) {
  const { binding, context, instructions, policy, run } = execution, payload = requestReceipt.generation_payload;
  check(requestReceipt.schema_version === 1 && same(requestReceipt.binding, binding) && requestReceipt.context_digest === context.context_digest && requestReceipt.payload_digest === digest(payload), "request payload binding mismatch");
  check(payload.model === config.model && payload.store === false && payload.service_tier === config.service_tier && same(payload.reasoning, { effort: config.reasoning_effort }) && payload.max_output_tokens === config.max_output_tokens && same(Object.keys(payload).sort(), ["model", "store", "service_tier", "reasoning", "max_output_tokens", "instructions", "input", "text"].sort()), "provider controls changed");
  check(payload.instructions === instructions.initial + (index ? `\n${instructions.correction}` : "") && same(payload.input.map(x => ({ role: x.role, content: x.content.map(c => c.type) })), [{ role: "user", content: ["input_text"] }]), "provider instructions/input changed");
  const input = JSON.parse(payload.input[0].content[0].text);
  const expected = { review_question: context.query, review_dimensions: instructions.dimensions, evidence_identity: { mode: context.mode, corpus_version: context.corpus_version, index_digest: context.index_digest, pack_id: context.pack_id, context_digest: context.context_digest }, supplied_passages: context.passages.map(p => ({ passage_id: p.passage_id, locator: p.locator, text: p.text })), trusted_policy: policy };
  if (index) expected.correction = { original_output: run.attempts[index - 1].raw_output, errors: run.attempts[index - 1].checks.errors };
  check(same(input, expected), "provider input differs from supplied context or adds hidden fields");
  check(same(requestReceipt.counting_payload, { model: payload.model, input: payload.input, instructions: payload.instructions, reasoning: payload.reasoning, text: payload.text }), "count/generation projection mismatch");
  const fields = ["findings", "proposed_action", "action_rationale", "next_evidence", "unresolved_questions"];
  check(same(payload.text, { format: { type: "json_schema", name: "evidence_review_draft", strict: true, schema: { type: "object", additionalProperties: false, required: fields, properties: Object.fromEntries(fields.map(key => [key, reviewSchema.properties[key]])) } } }), "structured output schema changed");
  const { input: ignored, ...generation } = payload;
  if (!index) check(binding.configuration_digest === digest({ provider: "openai-responses-v1", enabled: true, configured: true, timeout_ms: config.timeout_ms, max_calls: 2, generation, correction_instructions: instructions.correction, review_dimensions: instructions.dimensions, trusted_policy: policy }), "configuration digest mismatch");
  check(attempt.kind === (index ? "correction" : "initial") && attempt.model_id === config.model && text(attempt.provider_response_id), "attempt provenance mismatch");
  if (attempt.review) {
    const draft = JSON.parse(attempt.raw_output), { schema_version, packet_id, packet_version, provenance, ...accepted } = attempt.review;
    check(same(draft, accepted), "raw output differs from retained review");
  }
  return requestReceipt.payload_digest;
}

async function corpusEvidence(manifest, read) {
  const corpus = manifest.corpus, allocation = await read(corpus.allocation), reconciliation = await read(corpus.reconciliation);
  check(unique(allocation.development_pack_ids) && allocation.development_pack_ids.length === 6 && unique(allocation.assessment_pack_ids) && allocation.assessment_pack_ids.length === 2 && !allocation.development_pack_ids.some(id => allocation.assessment_pack_ids.includes(id)), "six-plus-two allocation is not disjoint");
  check(corpus.indexes.length === 3 && same(corpus.indexes.map(x => x.kind).sort(), ["assessment", "composite", "development"]), "three separate corpus manifests required");
  const indexes = {};
  for (const entry of corpus.indexes) {
    const index = await read(entry.index), sources = await read(entry.manifest), expected = entry.kind === "development" ? allocation.development_pack_ids : entry.kind === "assessment" ? allocation.assessment_pack_ids : [...allocation.development_pack_ids, ...allocation.assessment_pack_ids];
    const { index_digest, ...body } = index;
    check(index.status === "extracted" && documentDigest(body) === index_digest && index.manifest_sha256 === entry.manifest.sha256 && index.corpus_version === sources.corpus_version && sources.synthetic === true && same(sources.packs.map(p => p.pack_id).sort(), [...expected].sort()), "corpus index/manifest binding mismatch");
    check(index.extraction_config?.empty_work_cells === "null" && index.extraction_config?.ocr === false && index.chunking_config?.truncation === false, "extraction missingness/configuration changed");
    await read({scope:"root",path:"scripts/corpus/extract.py",sha256:index.extraction_config.extractor_sha256},false);
    const allowlist = sources.packs.flatMap(pack => pack.documents.map(doc => ({ ...doc, pack_id: pack.pack_id })));
    check(unique(allowlist.map(d => d.path)) && unique(allowlist.map(d => d.document_id)) && index.documents.length === allowlist.length && index.passages.length > 0, "corpus allowlist incomplete");
    for (const doc of index.documents) {
      const original = allowlist.find(d => d.document_id === doc.document_id);
      check(original && original.pack_id === doc.pack_id && original.sha256 === doc.sha256 && doc.actual_sha256 === doc.sha256 && doc.status === "extracted" && doc.error === null && original.path === doc.path && /^corpus\/[a-z0-9-]+\/[a-z0-9-]+\.(pdf|csv)$/.test(doc.path), "non-allowlisted or failed source");
      const base = dirname(dirname(entry.manifest.path));
      await read({ scope: "root", path: `${base}/${doc.path}`, sha256: doc.sha256 }, false);
    }
    for (const passage of index.passages) {
      const doc = index.documents.find(d => d.document_id === passage.locator.document_id);
      check(doc && doc.pack_id === passage.pack_id && doc.sha256 === passage.locator.document_sha256 && doc.document_version === passage.locator.document_version && passage.passage_id === `passage-${documentDigest({ locator: passage.locator, text: passage.text })}`, "corpus passage not bound to allowlist");
    }
    const checked = reconciliation.indexes?.find(x => x.kind === entry.kind);
    check(checked?.status === "passed" && checked.index_digest === index_digest && checked.index_file_sha256 === entry.index.sha256 && checked.manifest_sha256 === entry.manifest.sha256 && checked.packs === expected.length && checked.documents === index.documents.length && checked.passages === index.passages.length && checked.records === index.records.length, "independent reconciliation is not bound to index");
    indexes[entry.kind] = index;
  }
  check(reconciliation.schema_version === "independent-corpus-reconciliation-1" && reconciliation.status === "passed" && reconciliation.independent_of_asset_author === true && text(reconciliation.reviewer) && reconciliation.raw_pdf_pages_checked === indexes.composite.documents.reduce((n, d) => n + d.pages, 0) && reconciliation.raw_csv_rows_checked === indexes.composite.records.length && reconciliation.numeric_or_null_csv_cells_checked === indexes.composite.records.length * 8 && reconciliation.pdf_csv_measurement_tables === "all_matched" && reconciliation.null_zero_coverage === "preserved" && reconciliation.native_pdf_text_vs_frozen_passages === "exact", "independent raw-source reconciliation incomplete");
  for (const key of ["documents","passages","records"]) {
    const ordered = rows => rows.map(canonical).sort();
    check(same(ordered([...indexes.development[key],...indexes.assessment[key]]),ordered(indexes.composite[key])), "partition contents differ from composite");
  }
  const receiptSet = await read(corpus.receipts);
  check(receiptSet.files?.some(r => r.path === corpus.reconciliation.path && r.sha256 === corpus.reconciliation.sha256), "reconciliation receipt missing");
  for (const receipt of receiptSet.files) await read({ scope: "root", ...receipt }, false);
  return { allocation, indexes, reconciliation, limits: reconciliation.limits ?? [] };
}

/** Validates observed receipts, not arbitrary completion flags. Does not dispatch. */
export async function validateAcceptanceEvidence({ root, stage, evidence, source, campaign }) {
  root = await realpath(root);
  const stageId = typeof stage === "string" ? stage : stage.id;
  check(Object.hasOwn(STAGES, stageId), "specialized gate is not implemented");
  const receipts = [], dataRoot = campaign?.root && resolve(campaign.root), directory = dataRoot && resolve(dataRoot, campaign.path ?? "");
  async function read(ref, json = true) {
    check(ref && ["root", "campaign"].includes(ref.scope) && hashPattern.test(ref.sha256), "typed hash receipt required");
    const bytes = await file(ref.scope === "campaign" ? directory : root, ref.path);
    check(sha(bytes) === ref.sha256, "receipt hash changed");
    receipts.push({ scope: ref.scope, path: ref.path, sha256: ref.sha256 });
    return json ? JSON.parse(bytes.toString("utf8")) : bytes;
  }
  const manifestBytes = await file(root, evidence), manifest = JSON.parse(manifestBytes.toString("utf8"));
  receipts.push({ scope: "root", path: evidence, sha256: sha(manifestBytes) });
  const modes = stageId === "corpus" ? ["local_assets", "controlled"] : ["actual_provider", "controlled"];
  check(manifest.schema_version === 1 && manifest.kind === "thursday_acceptance_evidence" && manifest.stage === stageId && modes.includes(manifest.execution_mode), "acceptance manifest identity mismatch");
  const actual = manifest.execution_mode === "actual_provider";
  const requirements = [...STAGES[stageId]], established = [], limits = ["Receipt validation establishes observed execution and recorded developer judgment, not semantic proof, human approval or reliability."];
  if (actual) {
    check(cleanSource(manifest.model_source), "historical model source was not frozen");
    check(dataRoot === CANONICAL_ROOT && directory === resolve(CANONICAL_ROOT, CAMPAIGN_PATH) && campaign.config_path === CONFIG_PATH && await realpath(dataRoot) === dataRoot && await realpath(directory) === directory, "actual mode requires the fixed canonical campaign");
    await generationEvidence(root, manifest.model_source.head, manifest.generation_files);
    limits.push({historical_model_source:manifest.model_source,current_checkpoint_source:source,generation_scope:"fixed exhaustive tracked paths unchanged; unrelated supervisor/docs changes do not require model replay"});
  }
  if (stageId === "corpus") {
    const corpus = await corpusEvidence(manifest, read);
    limits.push(...corpus.limits);
    if (manifest.execution_mode === "local_assets") established.push("six_plus_two_packs");
  } else {
    const config = JSON.parse((await file(dataRoot, campaign.config_path)).toString("utf8"));
    check(config.campaign_id === "felipe-ail-2026-12-01" && config.authorized === true && config.model === "gpt-6.2-sol" && config.max_calls === 200 && config.budget_microusd === 10_000_000 && config.max_input_tokens === 20_000 && config.max_output_tokens === 4000 && config.max_calls_per_review === 2 && config.timeout_ms === 30_000 && config.reasoning_effort === "medium" && config.service_tier === "default" && config.pricing?.input_usd_per_million===2 && config.pricing?.output_usd_per_million===10 && config.token_accounting?.method==="provider_input_tokens" && config.token_accounting?.verified===true, "campaign authorization/bounds mismatch");
    if(actual) check(same(config,JSON.parse((await file(root,CONFIG_PATH)).toString("utf8"))),"local campaign configuration differs from canonical");
    check(same(config, JSON.parse((await file(directory, "campaign.json")).toString("utf8"))), "canonical ledger header changed");
    const ledger = await ledgerSnapshot(directory, config, receipts), study = await read(manifest.study);
    limits.push({ current_dispatch_eligibility: ledger.unresolved_dispatch_ids.length ? "blocked" : "not_granted_by_this_validator", unresolved_dispatch_ids: ledger.unresolved_dispatch_ids, total_provider_requests: ledger.total_provider_requests, committed_microusd: ledger.committed_microusd, observed_estimate_microusd: ledger.observed_estimate_microusd, invoice_confirmed: false });
    check(manifest.study.scope === "campaign" && manifest.study.path === "document-study-plan.json", "canonical frozen study required");
    const prompt = (await file(root, "web/lib/server/document-context.ts")).toString("utf8");
    const dimensions = [...prompt.matchAll(/\{\s*id:\s*"([^"]+)",\s*question:\s*"([^"]+)",?\s*\}/g)].map(([, id, question]) => ({ id, question }));
    const instructions = { initial: prompt.match(/DOCUMENT_INSTRUCTIONS = `([\s\S]*?)`;/)?.[1], correction: JSON.parse(prompt.match(/DOCUMENT_CORRECTION_INSTRUCTIONS =\s*("[^\n]+");/)?.[1] ?? "null"), dimensions };
    check(text(instructions.initial) && text(instructions.correction) && dimensions.length === 4, "document instructions could not be bound");
    const policy = JSON.parse((await file(root, "config/demo-policy-v1.json")).toString("utf8"));
    const observations = [], kinds = [];
    check(Array.isArray(manifest.batches) && manifest.batches.length >= 1 && manifest.batches.length <= 2, "bounded batches required");
    for (const batch of manifest.batches) {
      const plan = await read(batch.plan), claim = await read(batch.claim), summary = await read(batch.summary);
      check(batch.claim.scope === "campaign" && batch.claim.path === `document-${plan.kind}.claimed.json` && batch.plan.scope === "campaign" && batch.plan.path === `${plan.batch_id}/plan.json` && batch.summary.scope === "campaign" && batch.summary.path === `${plan.batch_id}/summary.json`, "noncanonical batch receipt path");
      kinds.push(plan.kind);
      check(plan.schema_version === 1 && plan.execution_mode === manifest.execution_mode && plan.campaign_id === config.campaign_id && same(plan.source, manifest.model_source) && plan.study_plan_digest === study.study_plan_digest && same(study.source, plan.source) && claim.batch_id === plan.batch_id && same(claim.source, plan.source), "batch claim/plan/source mismatch");
      check(summary.batch_id === plan.batch_id && summary.kind === plan.kind && summary.execution_mode === plan.execution_mode && same(summary.source_before, plan.source) && summary.stopped === null && same(summary.unattempted_trial_ids, []) && same(summary.completed_trial_ids, plan.trials.map(t => t.trial_id)) && plan.trials.length === batch.trials.length && unique(plan.trials.map(t => t.trial_id)), "partial or stopped batch cannot satisfy acceptance");
      const prefix = ledger.reservations.filter(r => r.sequence <= summary.ledger.total_provider_requests), prefixIds = prefix.map(r => r.dispatch_id), prefixObservations = ledger.observations.filter(o => prefixIds.includes(o.dispatch_id));
      check(!summary.ledger.unresolved_dispatch_ids.length && !summary.ledger.accounting_violation_dispatch_ids.length && !ledger.unresolved_dispatch_ids.some(id=>prefixIds.includes(id)) && integer(summary.ledger.total_provider_requests, ledger.total_provider_requests) && same(summary.ledger.reservations, prefix) && same([...summary.ledger.observations].sort((a,b)=>a.dispatch_id.localeCompare(b.dispatch_id)), prefixObservations) && summary.ledger.committed_microusd === prefix.reduce((n,r)=>n+r.reserved_microusd,0) && summary.ledger.observed_estimate_microusd === prefixObservations.reduce((n,o)=>n+o.estimated_microusd,0), "batch accounting does not match canonical ledger");
      if (plan.kind !== "smoke") {
        const semantic = await read(batch.semantic_review);
        check(semantic.kind === "agent_assisted_developer_semantic_review" && semantic.summary_digest === digest(summary) && same(semantic.trial_ids, summary.completed_trial_ids) && same(semantic.inspections.map(x=>x.trial_id).sort(), [...summary.completed_trial_ids].sort()) && semantic.inspections.every(x=>batch.trials.some(t=>t.inspection.path===x.path && t.inspection.sha256===x.sha256)), "semantic review index incomplete or stale");
        if (plan.kind === "development") {
          check(semantic.comparison?.sha256 === batch.comparison?.sha256 && semantic.comparison?.path === batch.comparison?.path, "comparison receipt missing");
          const comparison = await read(batch.comparison), n=plan.trials.length;
          check(comparison.schema_version===1 && comparison.batch_id===plan.batch_id && same(comparison.source,plan.source) && comparison.plan_sha256===batch.plan.sha256 && comparison.summary_sha256===batch.summary.sha256 && comparison.denominators.planned_outputs===n && comparison.denominators.captured_outputs===n && comparison.denominators.ready_outputs===n && comparison.denominators.reviewed_finding_explanations===4*n && comparison.denominators.reviewed_action_rationales===n && comparison.denominators.reviewed_next_evidence_objects===n && comparison.denominators.pairs===n/2 && comparison.denominators.failed_outputs===0 && comparison.denominators.human_observations===0, "comparison denominators or binding changed");
          check(unique(comparison.outputs.map(x=>x.trial_id)) && same(comparison.outputs.map(x=>x.trial_id).sort(),[...summary.completed_trial_ids].sort()) && comparison.outputs.every(x=>batch.trials.some(t=>t.capture.path.endsWith(`/${x.trial_id}.result.json`) && t.capture.sha256===x.capture_sha256 && t.inspection.sha256===x.inspection_sha256)), "comparison outputs are not exactly bound");
          limits.push({comparison:batch.comparison,recorded_denominators:comparison.denominators,retained_finding_types:comparison.retained_findings.map(x=>({type:x.type,severity:x.severity,consequential:x.consequential===true}))});
        }
        limits.push(...(semantic.limitations ?? semantic.limits ?? []));
      }
      for (const [i, refs] of batch.trials.entries()) {
        check(refs.capture.scope === "campaign" && refs.intent.scope === "campaign" && refs.requests.every(r => r.scope === "campaign"), "execution must reside in campaign");
        const capture = await read(refs.capture), intent = await read(refs.intent), execution = validateCapture(capture, plan.trials[i], intent, plan, config, instructions, policy);
        check(refs.capture.path === `${plan.batch_id}/${capture.trial_id}.result.json` && refs.intent.path === `${plan.batch_id}/${capture.trial_id}.intent.json` && refs.requests.every((r,n)=>r.path===`${plan.batch_id}/${capture.trial_id}.request-${n+1}.json`), "capture/request paths differ from claimed trial");
        check(["quality-regression", "supported-pilot", "missing-evidence"].includes(capture.request.binding.case_id), "unapproved case binding");
        const packet = JSON.parse((await file(root, `data/demo/${capture.request.binding.case_id}.json`)).toString("utf8"));
        check(capture.request.binding.case_digest === digest({ packet, policy }), "canonical case identity changed");
        check(capture.request.binding.configuration_digest === study.configuration_digest && refs.requests.length === execution.run.attempts.length, "study configuration or attempt count mismatch");
        const dispatches = [];
        for (const [attemptIndex, requestRef] of refs.requests.entries()) {
          const request = await read(requestRef), attempt = execution.run.attempts[attemptIndex];
          check(request.execution_mode === manifest.execution_mode, "request mode mismatch");
          const payload = validateRequest(request, execution, attempt, attemptIndex, config);
          const pair = ledger.reservations.filter(r => r.trial_id === capture.trial_id && r.attempt === attemptIndex + 1);
          check(pair.length === 2 && pair[0].kind === "count" && pair[1].kind === "generation" && pair.every(r => r.payload_digest === payload), "dispatch/request payload mismatch");
          const observed = ledger.observations.find(o => o.dispatch_id === pair[1].dispatch_id);
          check(pair.every(r => Date.parse(r.created_at) >= Date.parse(execution.run.started_at) && Date.parse(ledger.observations.find(o => o.dispatch_id === r.dispatch_id).ended_at) <= Date.parse(execution.run.ended_at)), "dispatch outside review execution window");
          check(observed.outcome === "completed" && observed.output?.raw === attempt.raw_output && observed.output.model === attempt.model_id && observed.output.responseId === attempt.provider_response_id && same(observed.usage, attempt.usage), "capture differs from provider observation");
          dispatches.push(...pair.map(r => r.dispatch_id));
        }
        check(same(capture.dispatch_ids, dispatches), "capture dispatch identities differ");
        const inspected = validateInspection(await read(refs.inspection), capture, refs.capture, refs.requests);
        observations.push({ capture, inspected });
        limits.push({ trial_id: capture.trial_id, inspection: refs.inspection, semantic_status: inspected.status, judgments: inspected.claims.map(c=>({target:c.target,judgment:c.judgment,citation_locality:c.citation_locality ?? "not_separately_recorded",reviewer_added_support_count:c.reviewer_added_support_passage_ids?.length ?? 0})), consequential_findings: inspected.consequential_findings.length, retained_output_issues: inspected.retained_output_issues.length });
      }
    }
    check(unique(observations.map(o => o.capture.trial_id)), "duplicate accepted output");
    if (["document_smoke", "retrieval"].includes(stageId)) {
      check(same(kinds, ["smoke"]) && observations.length === 1 && observations[0].capture.context.mode === "retrieved_documents", "one retrieved document smoke required");
      check(observations[0].inspected.status === "supported_at_inspected_scope" && observations[0].inspected.claims.every(c => ["supported", "appropriate_missing_evidence"].includes(c.judgment)), "smoke consequential claims remain unresolved");
    } else {
      const expectedKind = stageId === "assessment" ? "assessment" : "development", expectedPacks = stageId === "assessment" ? 2 : 6;
      const rows = observations.filter(o => o.capture.kind === expectedKind), packs = [...new Set(rows.map(o => o.capture.context.pack_id))];
      check(rows.length === expectedPacks * 2 && packs.length === expectedPacks && kinds.includes(expectedKind), "paired output denominator incomplete");
      const allocation = await read(manifest.allocation);
      check(same([...packs].sort(), [...allocation[stageId === "assessment" ? "assessment_pack_ids" : "development_pack_ids"]].sort()), "wrong evaluation partition");
      for (const pack of packs) {
        const pair = rows.filter(o => o.capture.context.pack_id === pack).map(o => o.capture.context);
        check(same(pair.map(c => c.mode).sort(), ["full_documents", "retrieved_documents"]) && pair[0].query === pair[1].query && pair[0].index_digest === pair[1].index_digest && pair[0].corpus_version === pair[1].corpus_version, "comparison is not paired on the same corpus/query");
      }
      if (stageId === "development_comparison") {
        const removed = observations.filter(o => o.capture.kind === "ablation");
        check(removed.length === 1 && same(kinds.sort(), ["ablation", "development"]), "one preserved passage-removal observation required");
        const reduced = removed[0].capture.context, original = rows.find(o => o.capture.context.pack_id === reduced.pack_id && o.capture.context.mode === reduced.mode)?.capture.context;
        check(original && reduced.query === original.query && reduced.index_digest === original.index_digest && reduced.retrieval_config.excluded_passage_ids.length > 0 && reduced.retrieval_config.excluded_passage_ids.every(id => original.passage_ids.includes(id) && !reduced.passage_ids.includes(id)), "ablation does not remove supplied evidence");
      } else check(same(kinds, ["assessment"]), "unexpected assessment batch");
    }
    if (actual) established.push(...requirements);
  }
  if (manifest.execution_mode === "controlled") limits.push("Controlled receipt mechanics only: no actual-provider or production acceptance gate established.");
  if (manifest.execution_mode === "local_assets") limits.push("Local asset reconciliation records no provider execution, semantic model evaluation or human walkthrough.");
  return { source, receipts, established, limits, requirements: requirements.filter(gate => !established.includes(gate)) };
}
