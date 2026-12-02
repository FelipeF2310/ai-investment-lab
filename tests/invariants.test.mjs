import test from 'node:test';
import assert from 'node:assert/strict';
import packet from '../data/demo/quality-regression.json' with { type: 'json' };
import policy from '../config/demo-policy-v1.json' with { type: 'json' };
import { computeQuality, computeHumanWork, computeEconomics, runPolicyChecks, validatePacket } from '../core/index.mjs';

test('metamorphic: row/source ordering cannot change aggregate results or policy outcomes', () => {
  const altered = structuredClone(packet);
  altered.metrics.reverse(); altered.sources.reverse();
  altered.sources.forEach(source => source.spans.reverse());
  const originalQuality = computeQuality(packet), reordered = computeQuality(altered);
  for (const variant of ['baseline', 'candidate']) {
    for (const field of ['eligible', 'observed', 'successful', 'unresolved', 'quality_rate', 'coverage_rate']) assert.equal(reordered.totals[variant][field], originalQuality.totals[variant][field]);
  }
  assert.deepEqual(computeHumanWork(altered).totals, computeHumanWork(packet).totals);
  const gates = p => runPolicyChecks(p, policy).gates.map(({ id, status }) => ({ id, status }));
  assert.deepEqual(gates(altered), gates(packet));
});
test('generated invariants: scaling complete observations preserves rates, per-case work and gates', () => {
  const baseline = computeQuality(packet), work = computeHumanWork(packet);
  for (let multiplier = 1; multiplier <= 100; multiplier++) {
    const scaled = structuredClone(packet);
    for (const row of scaled.metrics) {
      for (const field of ['eligible', 'observed', 'successful', 'unresolved']) row[field] *= multiplier;
      for (const field of Object.keys(row.human_minutes)) row.human_minutes[field] *= multiplier;
    }
    assert.equal(validatePacket(scaled).valid, true);
    const quality = computeQuality(scaled), scaledWork = computeHumanWork(scaled);
    for (const variant of ['baseline', 'candidate']) {
      assert.equal(quality.totals[variant].quality_rate, baseline.totals[variant].quality_rate);
      assert.equal(quality.totals[variant].coverage_rate, 1);
      assert.equal(scaledWork.totals[variant].minutes_per_eligible_case, work.totals[variant].minutes_per_eligible_case);
    }
    assert.deepEqual(runPolicyChecks(scaled, policy).blocked_actions, ['expand']);
  }
});
test('generated economics: realization is monotonic, cost is linear, and missing is never zero', () => {
  let last = -Infinity;
  for (let percent = 0; percent <= 100; percent++) {
    const inputs = { ...packet.economics, realization_rate: percent / 100 };
    const current = computeEconomics(inputs), higherCost = computeEconomics({ ...inputs, monthly_incremental_cost: inputs.monthly_incremental_cost + 125 });
    assert.equal(current.status, 'available');
    assert.ok(current.value_less_incremental_cost >= last);
    assert.equal(current.value_less_incremental_cost - higherCost.value_less_incremental_cost, 125);
    last = current.value_less_incremental_cost;
    assert.equal(computeEconomics({ ...inputs, minutes_saved_per_case: null }).value_less_incremental_cost, null);
  }
});
