import { readFile, readdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import assert from 'node:assert/strict';
import { validatePacket, validateReview, computeQuality, computeHumanWork, computeEconomics, runPolicyChecks, assessReview } from '../core/index.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const readJson = async relative => JSON.parse(await readFile(path.join(root, relative), 'utf8'));
const policy = await readJson('config/demo-policy-v1.json');
const packets = (await readdir(path.join(root, 'data/demo'))).filter(name => name.endsWith('.json')).sort();
assert.equal(packets.length, 3);
const expectedPolicy = { 'quality-regression': 'hold', 'supported-pilot': 'pass', 'missing-evidence': 'hold' };

for (const name of packets) {
  const packet = await readJson(`data/demo/${name}`);
  const review = await readJson(`data/example-reviews/${name}`);
  const input = validatePacket(packet);
  assert.equal(input.valid, true, `${name}: ${JSON.stringify(input.errors)}`);
  const checkedReview = validateReview(review, packet);
  assert.equal(checkedReview.valid, true, `${name}: ${JSON.stringify(checkedReview.errors)}`);
  assert.equal(review.provenance.mode, 'scripted_example');
  assert.equal(runPolicyChecks(packet, policy).status, expectedPolicy[packet.packet_id]);
  const q = computeQuality(packet); const work = computeHumanWork(packet); const money = computeEconomics(packet.economics);
  assert.notEqual(q.status, 'invalid'); assert.notEqual(work.status, 'invalid'); assert.notEqual(money.status, 'invalid');
  assert.equal(assessReview(review, packet, policy).status, 'ready_for_human_review');
  console.log(`PASS ${packet.packet_id}: packet, references, example review, calculations, demo gates`);
}

const development = await readJson('evaluation/development.json');
const acceptance = await readJson('evaluation/acceptance.json');
const rubric = await readJson('evaluation/expected.private.json');
assert.equal(development.length, 18); assert.equal(acceptance.length, 12);
const all = [...development, ...acceptance];
const caseIds = new Set(all.map(item => item.case_id));
assert.equal(caseIds.size, 30);
const expected = new Map(rubric.cases.map(item => [item.case_id, item]));
assert.equal(expected.size, 30);
let intentionallyInvalid = 0;
for (const entry of all) {
  const label = expected.get(entry.case_id);
  assert.ok(label, `${entry.case_id} missing evaluator entry`);
  const valid = validatePacket(entry.packet).valid;
  assert.equal(valid, label.validation_expected === 'valid', `${entry.case_id}: validity disagrees with evaluator manifest`);
  if (!valid) intentionallyInvalid++;
}
assert.equal(intentionallyInvalid, 2);
console.log('PASS evaluation assets: 18 development + 12 candidate acceptance cases; 2 intentionally invalid inputs correctly rejected.');
console.log('These checks do not run a model or assess semantic claim support, decision accuracy, usability, causal effects, or ROI.');
