import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtemp, mkdir, readFile, writeFile, rm, realpath, unlink, symlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";
import { generationEvidence, validateAcceptanceEvidence } from "../scripts/deadline-evidence.mjs";
import reviewSchema from "../contracts/review.schema.json" with { type: "json" };
import { deadlineCommand } from "../scripts/deadline-supervisor.mjs";
import { sourceIdentity, planFor } from "../scripts/verify.mjs";

const repository = fileURLToPath(new URL("../", import.meta.url));
const sha = x => createHash("sha256").update(x).digest("hex");
const digest = x => sha(JSON.stringify(x));
const canonical = x => JSON.stringify(x, (_,v)=>v&&typeof v==="object"&&!Array.isArray(v)?Object.fromEntries(Object.entries(v).sort(([a],[b])=>a.localeCompare(b))):v);
const documentDigest = x => sha(canonical(x));
const source = { head: "a".repeat(40), dirty: false, patch_sha256: sha("") };

// All contents below are authored software fixtures, not provider observations.
// Actual mode never permits this temporary campaign location.
async function fixture(t) {
  const root = await realpath(await mkdtemp(resolve(tmpdir(), "ail-acceptance-")));
  t.after(()=>rm(root,{recursive:true,force:true}));
  async function put(path,value) { await mkdir(dirname(resolve(root,path)),{recursive:true}); await writeFile(resolve(root,path),typeof value === "string" ? value : JSON.stringify(value,null,2)+"\n"); }
  async function ref(path,scope="campaign") { return {scope,path:scope==="campaign"?path.slice("campaign/".length):path,sha256:sha(await readFile(resolve(root,path)))}; }
  for (const path of ["web/lib/server/document-context.ts","config/demo-policy-v1.json","data/demo/quality-regression.json","evaluation/campaign.v1.json"]) await put(path,await readFile(resolve(repository,path),"utf8"));
  const config=JSON.parse(await readFile(resolve(root,"evaluation/campaign.v1.json"),"utf8")), policy=JSON.parse(await readFile(resolve(root,"config/demo-policy-v1.json"),"utf8")), packet=JSON.parse(await readFile(resolve(root,"data/demo/quality-regression.json"),"utf8"));
  await put("campaign/campaign.json",config);
  const code=await readFile(resolve(root,"web/lib/server/document-context.ts"),"utf8");
  const dimensions=[...code.matchAll(/\{\s*id:\s*"([^"]+)",\s*question:\s*"([^"]+)",?\s*\}/g)].map(([,id,question])=>({id,question}));
  const instructions=code.match(/DOCUMENT_INSTRUCTIONS = `([\s\S]*?)`;/)[1], correction=JSON.parse(code.match(/DOCUMENT_CORRECTION_INSTRUCTIONS =\s*("[^\n]+");/)[1]);
  const locator={kind:"pdf_page",document_id:"software-source",document_version:"1",document_sha256:sha("software PDF"),physical_page:1};
  const passage={passage_id:`passage-${documentDigest({locator,text:"Controlled source; unknown remains unknown."})}`,pack_id:"software-pack",locator,text:"Controlled source; unknown remains unknown."};
  const contextBody={mode:"retrieved_documents",corpus_version:"software-1",index_digest:sha("software index"),pack_id:"software-pack",query:"What remains unknown?",retrieval_config:{version:"lexical-tfidf-1",top_k:1,excluded_passage_ids:[],max_context_bytes:128000},ranked_passages:[],passage_ids:[passage.passage_id],passages:[passage],unavailable_document_ids:[],status:"supplied"};
  const context={...contextBody,context_digest:documentDigest(contextBody)};
  const fields=["findings","proposed_action","action_rationale","next_evidence","unresolved_questions"];
  const projected={review_question:context.query,review_dimensions:dimensions,evidence_identity:{mode:context.mode,corpus_version:context.corpus_version,index_digest:context.index_digest,pack_id:context.pack_id,context_digest:context.context_digest},supplied_passages:[{passage_id:passage.passage_id,locator,text:passage.text}],trusted_policy:policy};
  const payload={model:config.model,store:false,service_tier:"default",reasoning:{effort:"medium"},max_output_tokens:4000,instructions,input:[{role:"user",content:[{type:"input_text",text:JSON.stringify(projected)}]}],text:{format:{type:"json_schema",name:"evidence_review_draft",strict:true,schema:{type:"object",additionalProperties:false,required:fields,properties:Object.fromEntries(fields.map(k=>[k,reviewSchema.properties[k]]))}}}};
  const {input,...generation}=payload;
  const binding={case_id:"quality-regression",case_digest:digest({packet,policy}),pack_id:context.pack_id,corpus_version:context.corpus_version,index_digest:context.index_digest,context_digest:context.context_digest,prompt_version:"document-review-1.0",configuration_digest:digest({provider:"openai-responses-v1",enabled:true,configured:true,timeout_ms:30000,max_calls:2,generation,correction_instructions:correction,review_dimensions:dimensions,trusted_policy:policy})};
  const trialId="doc-controlled",batchId="document-smoke-controlled",request={request_id:trialId,binding};
  const draft={findings:dimensions.map(({id})=>({id:`finding-${id}`,claim_id:id,status:"incomplete",materiality:"material",explanation:`Controlled ${id} observation.`,supports:[{source_id:locator.document_id,span_id:passage.passage_id}],contradicts:[],missing_evidence:["Additional evidence is unknown."]})),proposed_action:"test_more",action_rationale:"Controlled limited next step.",next_evidence:{uncertainty:"Unknown",evidence_needed:"Additional observations",decision_change_condition:"Human inspection",owner_role:"Test role"},unresolved_questions:["What is unknown?"]};
  const review={schema_version:"1.0",packet_id:context.pack_id,packet_version:context.corpus_version,...draft,provenance:{mode:"live_model",model_id:config.model,prompt_version:binding.prompt_version,run_id:"controlled-run"}};
  const checks={schema:"valid",references:"resolved",policy:"not_checked",semantic_support:"not_evaluated",errors:[]};
  const usage={input_tokens:100,output_tokens:50,total_tokens:150},raw=JSON.stringify(draft);
  const attempt={kind:"initial",raw_output:raw,review,checks,provider_response_id:"controlled-response",model_id:config.model,usage,elapsed_ms:100,error_code:null};
  const run={schema_version:"1.0",run_id:"controlled-run",request_id:trialId,binding,provider:"openai",requested_model:config.model,started_at:"2026-12-02T12:00:00.000Z",ended_at:"2026-12-02T12:00:00.100Z",elapsed_ms:100,max_calls:2,max_output_tokens:4000,timeout_ms:30000,attempts:[attempt],status:"ready"};
  const result={request_id:trialId,binding,status:"ready",review,checks,run,error:null,content_digest:digest({binding,review,run}),limits:"Controlled structural fixture only."};
  const capture={schema_version:1,kind:"smoke",batch_id:batchId,trial_id:trialId,execution_mode:"controlled",campaign_id:config.campaign_id,source_before:source,source_after:source,comparison_valid:true,request,context,result,dispatch_ids:["call-001","call-002"],semantic_support:"not_evaluated",human_observations:0};
  const plan={schema_version:1,kind:"smoke",execution_mode:"controlled",batch_id:batchId,source,study_plan_digest:sha("software study"),campaign_id:config.campaign_id,trials:[{trial_id:trialId,request,context}]};
  const requestReceipt={schema_version:1,execution_mode:"controlled",binding,context_digest:context.context_digest,payload_digest:digest(payload),generation_payload:payload,counting_payload:{model:payload.model,input:payload.input,instructions:payload.instructions,reasoning:payload.reasoning,text:payload.text}};
  const reservations=[{version:"2",kind:"count",dispatch_id:"call-001",trial_id:trialId,attempt:1,sequence:1,created_at:"2026-12-02T12:00:00.000Z",input_bound:null,reserved_microusd:0,payload_digest:digest(payload),count_request_id:null},{version:"2",kind:"generation",dispatch_id:"call-002",trial_id:trialId,attempt:1,sequence:2,created_at:"2026-12-02T12:00:00.020Z",input_bound:100,reserved_microusd:40200,payload_digest:digest(payload),count_request_id:"call-001"}];
  const observations=[{version:"2",dispatch_id:"call-001",ended_at:"2026-12-02T12:00:00.010Z",outcome:"completed",usage:{input_tokens:null,output_tokens:null,total_tokens:null},estimated_microusd:0,error_code:null,output:null,count:{payload_digest:digest(payload),input_tokens:100,counted_at:"2026-12-02T12:00:00.009Z",request_id:null},diagnostic:null,accounting_violation:null},{version:"2",dispatch_id:"call-002",ended_at:"2026-12-02T12:00:00.100Z",outcome:"completed",usage,estimated_microusd:700,error_code:null,output:{raw,model:config.model,responseId:"controlled-response",usage},count:null,diagnostic:null,accounting_violation:null}];
  const summary={schema_version:1,batch_id:batchId,kind:"smoke",execution_mode:"controlled",source_before:source,completed_trial_ids:[trialId],unattempted_trial_ids:[],stopped:null,ledger:{total_provider_requests:2,committed_microusd:40200,observed_estimate_microusd:700,reservations,observations,unresolved_dispatch_ids:[],accounting_violation_dispatch_ids:[]}};
  const inspection={schema_version:1,kind:"document_cited_claim_inspection",review_type:"agent_assisted_developer_semantic_review",status:"supported_at_inspected_scope",capture_path:`${batchId}/${trialId}.result.json`,capture_sha256:"",scope:"all_findings_action_and_next_evidence",source,claims:[...draft.findings.map(f=>({target:`finding:${f.id}`,claim:f.explanation,judgment:"supported",passage_ids:[passage.passage_id],model_cited_passage_ids:[passage.passage_id],reviewer_added_support_passage_ids:[],citation_locality:"supplied_reference",observation:"Controlled manual judgment, not proof.",missing_evidence_review:{items:f.missing_evidence,basis:"Not supplied."}})),{target:"action_rationale",claim:draft.action_rationale,judgment:"supported",passage_ids:[passage.passage_id],observation:"Controlled proposed step."},{target:"next_evidence",claim:JSON.stringify(draft.next_evidence),judgment:"appropriate_missing_evidence",passage_ids:[],observation:"Controlled request for evidence."}],retained_output_issues:["Controlled locality limitation"],limits:["No model evidence."]};
  let manifest;
  async function save() {
    const base=`campaign/${batchId}`;
    await put("campaign/document-study-plan.json",{study_plan_digest:plan.study_plan_digest,source,configuration_digest:binding.configuration_digest});
    await put("campaign/document-smoke.claimed.json",{batch_id:batchId,source,claimed_at:run.started_at});
    await put(`${base}/plan.json`,plan);await put(`${base}/summary.json`,summary);
    await put(`${base}/${trialId}.intent.json`,{request,context,source,case_identity_only:binding.case_digest});
    await put(`${base}/${trialId}.request-1.json`,requestReceipt);await put(`${base}/${trialId}.result.json`,capture);
    inspection.capture_sha256=sha(await readFile(resolve(root,base,`${trialId}.result.json`)));await put(`${base}/inspection.json`,inspection);
    for(const r of reservations)await put(`campaign/dispatches/${r.dispatch_id}.reservation.json`,r);
    for(const o of observations)await put(`campaign/dispatches/${o.dispatch_id}.observation.json`,o);
    manifest={schema_version:1,kind:"thursday_acceptance_evidence",stage:"document_smoke",execution_mode:"controlled",model_source:source,study:await ref("campaign/document-study-plan.json"),batches:[{claim:await ref("campaign/document-smoke.claimed.json"),plan:await ref(`${base}/plan.json`),summary:await ref(`${base}/summary.json`),trials:[{capture:await ref(`${base}/${trialId}.result.json`),intent:await ref(`${base}/${trialId}.intent.json`),requests:[await ref(`${base}/${trialId}.request-1.json`)],inspection:await ref(`${base}/inspection.json`)}]}]};
    await put("manifest.json",manifest);return manifest;
  }
  await save();
  const options={root,stage:"document_smoke",evidence:"manifest.json",source,campaign:{root,path:"campaign",config_path:"evaluation/campaign.v1.json"}};
  return {root,put,ref,save,options,get manifest(){return manifest;},capture,plan,summary,inspection,requestReceipt,reservations,observations};
}

test("complete controlled receipts validate mechanics without claiming actual acceptance",async t=>{
  const f=await fixture(t), result=await validateAcceptanceEvidence(f.options);
  assert.deepEqual(result.established,[]);
  assert.deepEqual(result.requirements,["actual_document_smoke","cited_claim_inspection"]);
  assert.ok(result.receipts.length>=10);
  assert.equal(result.limits.find(x=>x?.trial_id)?.retained_output_issues,1);
  assert.ok(!JSON.stringify(result).includes("Controlled source;"));
});

test("actual mode rejects foreign temporary ledgers before reading observations",async t=>{
  const f=await fixture(t);f.manifest.execution_mode="actual_provider";await f.put("manifest.json",f.manifest);
  await assert.rejects(validateAcceptanceEvidence(f.options),/fixed canonical campaign/);
});

test("missing, changed, escaping and symlinked receipts fail closed",async t=>{
  const f=await fixture(t);await f.put("campaign/document-smoke.claimed.json",{tampered:true});
  await assert.rejects(validateAcceptanceEvidence(f.options),/receipt hash changed/);
  await f.save();await unlink(resolve(f.root,"campaign/document-smoke.claimed.json"));
  await assert.rejects(validateAcceptanceEvidence(f.options),/ENOENT/);
  await f.save();f.manifest.batches[0].claim.path="../manifest.json";await f.put("manifest.json",f.manifest);
  await assert.rejects(validateAcceptanceEvidence(f.options),/unsafe receipt path/);
  await f.save();await unlink(resolve(f.root,"campaign/document-smoke.claimed.json"));await symlink(resolve(f.root,"manifest.json"),resolve(f.root,"campaign/document-smoke.claimed.json"));
  await assert.rejects(validateAcceptanceEvidence(f.options),/symlink/);
});

for(const [name,change,pattern] of [
  ["partial batch",f=>f.summary.unattempted_trial_ids.push("doc-missing"),/partial or stopped/],
  ["stopped batch",f=>{f.summary.stopped="timeout";},/partial or stopped/],
  ["missing semantic target",f=>f.inspection.claims.pop(),/six exact/],
  ["changed semantic claim",f=>{f.inspection.claims[0].claim="A different claim";},/semantic claim/],
  ["wrong source",f=>{f.capture.source_after={...source,head:"b".repeat(40)};},/identity\/source/],
  ["foreign reference",f=>{f.capture.result.review.findings[0].supports[0].span_id="passage-foreign";},/content binding|outside supplied/],
  ["model observation mismatch",f=>{f.observations[1].output.raw="another output";},/provider observation/],
  ["missing-evidence review omitted",f=>{delete f.inspection.claims[0].missing_evidence_review;},/missing-evidence inspection/],
])test(`rejects ${name} even after caller refreshes file hashes`,async t=>{
  const f=await fixture(t);change(f);await f.save();await assert.rejects(validateAcceptanceEvidence(f.options),pattern);
});

test("serialized input cannot add canonical answers despite refreshed request and ledger digests",async t=>{
  const f=await fixture(t), p=f.requestReceipt.generation_payload;
  const value=JSON.parse(p.input[0].content[0].text);value.authored_answer="hidden";p.input[0].content[0].text=JSON.stringify(value);
  f.requestReceipt.payload_digest=digest(p);
  for(const r of f.reservations)r.payload_digest=digest(p);
  f.observations[0].count.payload_digest=digest(p);
  await f.save();await assert.rejects(validateAcceptanceEvidence(f.options),/provider input differs/);
});

test("run duration and dispatch times cannot contradict the accepted review window", async t => {
  const f = await fixture(t), result = f.capture.result;
  result.run.ended_at = "2026-12-02T13:00:00.000Z";
  result.content_digest = digest({ binding: result.binding, review: result.review, run: result.run });
  await f.save();
  await assert.rejects(validateAcceptanceEvidence(f.options), /duration differs/);
  result.run.ended_at = "2026-12-02T12:00:00.100Z";
  result.content_digest = digest({ binding: result.binding, review: result.review, run: result.run });
  f.observations[1].ended_at = "2026-12-02T13:00:00.000Z";
  await f.save();
  await assert.rejects(validateAcceptanceEvidence(f.options), /outside review execution window/);
  f.observations[1].ended_at = "2026-12-02T11:00:00.000Z";
  await f.save();
  await assert.rejects(validateAcceptanceEvidence(f.options), /invalid observation/);
  f.observations[1].ended_at = "2026-12-02T12:00:00.100Z";
  f.observations[0].count.counted_at = "2026-12-02T12:00:00.015Z";
  await f.save();
  await assert.rejects(validateAcceptanceEvidence(f.options), /invalid count observation/);
});

test("later unresolved count blocks dispatch without erasing an earlier clean observation",async t=>{
  const f=await fixture(t);
  await f.put("campaign/dispatches/call-003.reservation.json",{...f.reservations[0],dispatch_id:"call-003",sequence:3,trial_id:"doc-later"});
  const result=await validateAcceptanceEvidence(f.options), status=result.limits.find(x=>x?.current_dispatch_eligibility);
  assert.equal(status.current_dispatch_eligibility,"blocked");assert.deepEqual(status.unresolved_dispatch_ids,["call-003"]);
  assert.deepEqual(result.established,[]);
});

test("frozen generation scope includes all relevant tracked files and cannot be caller-truncated",async()=>{
  const head=execFileSync("git",["rev-parse","HEAD"],{cwd:repository}).toString().trim();
  const files=await generationEvidence(repository,head);
  assert.ok(files.some(x=>x.path==="web/evaluation/document-runner.ts"));
  assert.ok(files.some(x=>x.path==="web/lib/server/document-context.ts"));
  assert.ok(files.some(x=>x.path==="web/package-lock.json"));
  assert.ok(!files.some(x=>x.path.includes("deadline-evidence")));
  await assert.rejects(generationEvidence(repository,head,files.slice(1)),/scope is incomplete/);
  await assert.rejects(generationEvidence(repository,head,files.map((x,i)=>i?x:{...x,sha256:"0".repeat(64)})),/scope is incomplete/);
});

test("human and delivery gates remain explicitly unsupported",async t=>{
  const f=await fixture(t);await assert.rejects(validateAcceptanceEvidence({...f.options,stage:"human_walkthrough"}),/not implemented/);
});

for(const stage of ["development_comparison","assessment"])test(`${stage} cannot accept a single completed smoke as its denominator`,async t=>{
  const f=await fixture(t);f.manifest.stage=stage;await f.put("manifest.json",f.manifest);
  await assert.rejects(validateAcceptanceEvidence({...f.options,stage}),/paired output denominator incomplete/);
});

async function corpusFixture(t) {
  const f=await fixture(t), development=Array.from({length:6},(_,i)=>`pack-${i+1}`), assessment=["pack-7","pack-8"], all=[...development,...assessment];
  const extractor=await readFile(resolve(repository,"scripts/corpus/extract.py"),"utf8");await f.put("scripts/corpus/extract.py",extractor);
  await f.put("allocation.json",{development_pack_ids:development,assessment_pack_ids:assessment});
  const indexes=[], checks=[];
  for(const [kind,ids] of [["development",development],["assessment",assessment],["composite",all]]){
    const base=`assets/${kind}`,packs=[],documents=[],passages=[],records=[];
    for(const id of ids){
      const docs=[];
      for(const type of ["pdf","csv"]){
        const path=`corpus/${id}/source.${type}`,bytes=`Controlled ${id} ${type} source`,docId=`${id}-${type}`;
        await f.put(`${base}/${path}`,bytes);
        const metadata={document_id:docId,document_version:"1",path,media_type:type==="pdf"?"application/pdf":"text/csv",sha256:sha(bytes)};
        docs.push(metadata);documents.push({...metadata,pack_id:id,status:"extracted",error:null,pages:type==="pdf"?1:0,rows:type==="csv"?1:0,actual_sha256:sha(bytes)});
        const locator={document_id:docId,document_version:"1",document_sha256:sha(bytes),...(type==="pdf"?{kind:"pdf_page",physical_page:1}:{kind:"csv_row",data_row:1,metric_id:"metric-1",columns:["review"]})};
        passages.push({pack_id:id,locator,text:bytes,passage_id:`passage-${documentDigest({locator,text:bytes})}`});
        if(type==="csv")records.push({pack_id:id,locator,data_row:1,metric_id:"metric-1",review_minutes:null});
      }
      packs.push({pack_id:id,documents:docs});
    }
    await f.put(`${base}/corpus/manifest.json`,{corpus_version:"controlled-corpus",synthetic:true,packs});
    const manifest=await f.ref(`${base}/corpus/manifest.json`,"root");
    const body={corpus_version:"controlled-corpus",manifest_sha256:manifest.sha256,status:"extracted",documents,passages,records,extraction_config:{extractor_sha256:sha(extractor),empty_work_cells:"null",ocr:false},chunking_config:{truncation:false}};
    const index={...body,index_digest:documentDigest(body)};await f.put(`indexes/${kind}.json`,index);
    const indexRef=await f.ref(`indexes/${kind}.json`,"root");indexes.push({kind,index:indexRef,manifest});
    checks.push({kind,index_digest:index.index_digest,index_file_sha256:indexRef.sha256,manifest_sha256:manifest.sha256,packs:ids.length,documents:documents.length,passages:passages.length,records:records.length,status:"passed"});
  }
  const reconciliation={schema_version:"independent-corpus-reconciliation-1",status:"passed",independent_of_asset_author:true,reviewer:"controlled-reconciler",raw_pdf_pages_checked:8,raw_csv_rows_checked:8,numeric_or_null_csv_cells_checked:64,pdf_csv_measurement_tables:"all_matched",null_zero_coverage:"preserved",native_pdf_text_vs_frozen_passages:"exact",indexes:checks,limits:["Controlled corpus receipt mechanics, not native extraction evidence."]};
  await f.put("reconciliation.json",reconciliation);const recon=await f.ref("reconciliation.json","root");
  await f.put("receipts.json",{files:[{path:recon.path,sha256:recon.sha256}]});
  const manifest={schema_version:1,kind:"thursday_acceptance_evidence",stage:"corpus",execution_mode:"controlled",corpus:{allocation:await f.ref("allocation.json","root"),indexes,reconciliation:recon,receipts:await f.ref("receipts.json","root")}};
  await f.put("corpus-manifest.json",manifest);
  return {...f,manifest,reconciliation,options:{...f.options,stage:"corpus",evidence:"corpus-manifest.json"}};
}

test("corpus checks actual allowlists, three indexes, disjoint allocation and raw reconciliation receipts",async t=>{
  const f=await corpusFixture(t), result=await validateAcceptanceEvidence(f.options);
  assert.deepEqual(result.established,[]);assert.deepEqual(result.requirements,["six_plus_two_packs"]);
  assert.ok(result.receipts.some(r=>r.path.endsWith("pack-8/source.csv")));
  await f.put("assets/development/corpus/pack-1/source.pdf","changed source bytes");
  await assert.rejects(validateAcceptanceEvidence(f.options),/receipt hash changed/);
});

test("pack count alone cannot substitute for allocation and independent cell reconciliation",async t=>{
  const f=await corpusFixture(t);
  f.reconciliation.numeric_or_null_csv_cells_checked=0;await f.put("reconciliation.json",f.reconciliation);
  f.manifest.corpus.reconciliation=await f.ref("reconciliation.json","root");
  await f.put("receipts.json",{files:[{path:"reconciliation.json",sha256:f.manifest.corpus.reconciliation.sha256}]});
  f.manifest.corpus.receipts=await f.ref("receipts.json","root");await f.put("corpus-manifest.json",f.manifest);
  await assert.rejects(validateAcceptanceEvidence(f.options),/raw-source reconciliation incomplete/);
  f.manifest.corpus.indexes.pop();await f.put("corpus-manifest.json",f.manifest);
  await assert.rejects(validateAcceptanceEvidence(f.options),/three separate corpus/);
});

test("development and reserved corpus partitions cannot overlap",async t=>{
  const f=await corpusFixture(t);
  await f.put("allocation.json",{development_pack_ids:["pack-1","pack-2","pack-3","pack-4","pack-5","pack-6"],assessment_pack_ids:["pack-6","pack-7"]});
  f.manifest.corpus.allocation=await f.ref("allocation.json","root");await f.put("corpus-manifest.json",f.manifest);
  await assert.rejects(validateAcceptanceEvidence(f.options),/allocation is not disjoint/);
});

test("local-assets mode establishes only corpus receipts without accessing a campaign",async t=>{
  const f=await corpusFixture(t);f.manifest.execution_mode="local_assets";await f.put("corpus-manifest.json",f.manifest);
  const result=await validateAcceptanceEvidence({...f.options,campaign:undefined});
  assert.deepEqual(result.established,["six_plus_two_packs"]);assert.deepEqual(result.requirements,[]);
  assert.ok(result.receipts.every(r=>r.scope==="root"));
  f.manifest.execution_mode="actual_provider";await f.put("corpus-manifest.json",f.manifest);
  await assert.rejects(validateAcceptanceEvidence(f.options),/manifest identity mismatch/);
});

test("local-assets mode cannot grant a provider gate",async t=>{
  const f=await fixture(t);f.manifest.execution_mode="local_assets";await f.put("manifest.json",f.manifest);
  await assert.rejects(validateAcceptanceEvidence(f.options),/manifest identity mismatch/);
});

test("supervisor accepts bound corpus evidence only after mechanics and invalidates changed receipts", async t => {
  const f = await corpusFixture(t), session = "receipt-integration", task = "thursday-delivery-2026-12-03";
  const config = JSON.parse(await readFile(resolve(repository, `tasks/${task}.json`), "utf8"));
  config.campaign.root = f.root;
  config.stages = [config.stages.find(stage => stage.id === "corpus")];
  config.goal = config.goal.filter(goal => config.stages[0].acceptance_ids.includes(goal.id));
  await f.put(`tasks/${task}.json`, config);
  for (const path of ["scripts/deadline-supervisor.mjs", "scripts/deadline-evidence.mjs", "scripts/count-reconciliation.mjs", "scripts/deadline-cli.mjs", "scripts/task-hook.mjs", ".codex/hooks.json"]) await f.put(path, "Controlled engine bytes");
  await mkdir(resolve(f.root, config.campaign.path), { recursive: true });
  await f.put(".gitignore", ".artifacts/\nevaluation/runs/\n");
  const git = (...args) => execFileSync("git", args, { cwd: f.root, stdio: "pipe" });
  git("init", "-b", "test"); git("config", "user.email", "test@example.invalid"); git("config", "user.name", "Controlled test"); git("add", "."); git("commit", "-m", "Controlled fixture");
  const command = (command, extra = {}) => deadlineCommand({ cwd: f.root, session, task, command, now: Date.parse("2026-12-02T12:00:00Z"), ...extra });
  await command("init", { transcriptPath: "/tmp/controlled-receipt-session.jsonl" });
  const evidence = ".artifacts/corpus-evidence.json";
  await f.put(evidence, f.manifest);
  await assert.rejects(command("acceptance", { stage: "corpus", evidence }), /mechanical checkpoint/);
  const observed = await sourceIdentity(f.root), steps = [];
  for (const step of planFor("core")) {
    const log = `.artifacts/verification/receipt-test/${step.id}.log`;
    await f.put(log, step.id === "core_tests" ? "# tests 1\n# pass 1\n# fail 0\n# cancelled 0\n# skipped 0\n# todo 0\n" : "Controlled command log\n");
    steps.push({ id: step.id, command: [step.command, ...step.args], directory: step.directory, status: "passed", exit_code: 0, signal: null, started_at: "2026-12-02T11:59:59Z", ended_at: "2026-12-02T12:00:00Z", log });
  }
  await f.put(".artifacts/verification/receipt-test/summary.json", { schema_version: 1, scope: "core", status: "passed", ended_at: "2026-12-02T12:00:00Z", source_before: observed, source_after: observed, steps });
  await command("checkpoint", { stage: "corpus", evidence: ".artifacts/verification/receipt-test/summary.json" });
  await assert.rejects(command("acceptance", { stage: "corpus", evidence }), /actual acceptance evidence/);
  await f.put(evidence, { ...f.manifest, execution_mode: "local_assets" });
  assert.deepEqual((await command("acceptance", { stage: "corpus", evidence })).established, ["six_plus_two_packs"]);
  assert.equal((await command("status")).next.complete, true);
  await f.put(evidence, { ...f.manifest, execution_mode: "controlled" });
  assert.notEqual((await command("status")).next.complete, true);
  await f.put(evidence, { ...f.manifest, execution_mode: "local_assets" });
  assert.equal((await command("status")).next.complete, true);
  await f.put("changed.txt", "A later source edit");
  assert.notEqual((await command("status")).next.complete, true);
});
