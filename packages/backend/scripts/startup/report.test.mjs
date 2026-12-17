import { strict as assert } from "node:assert";
import { test } from "node:test";
import { checkMetric } from "./report.mjs";

test("reports the median and nearest-rank p95 and catches a slow tail", () => {
  const values = Array.from({ length: 20 }, (_, n) => 20 - n);
  assert.deepEqual(checkMetric(values, [12, 19]), { median: 10.5, p95: 19, fail: false });
  assert.equal(checkMetric(values, [12, 18]).fail, true);
  assert.equal(checkMetric(values, [10, 20]).fail, true);
});

test("catches relative regressions and tolerates small timing differences", () => {
  const check = (ms, previous) => checkMetric([ms, ms], [300, 500], previous).fail;
  assert.equal(check(151, 100), true);
  assert.equal(check(140, 80), true);
  assert.equal(check(240, 180), false);
  assert.equal(check(35, 2), false);
  assert.throws(() => check(NaN, 2));
});
