// Hourly registered-user count: one STATS_ANALYTICS data point with the count.
import { test } from "node:test";
import assert from "node:assert/strict";
import { addRegisteredUserCountDataPoint } from "../src/stats/registered_users.js";

test("the users count is written as double1 under registered_users", async () => {
  const dataPointList = [];
  const testWorkerEnvironment = { DB: { prepare: () => ({ first: async () => ({ userCountInteger: 3 }) }) }, STATS_ANALYTICS: { writeDataPoint: (dataPoint) => dataPointList.push(dataPoint) } };
  assert.equal(await addRegisteredUserCountDataPoint(testWorkerEnvironment), 3);
  assert.deepEqual(dataPointList, [{ indexes: ["registered_users"], blobs: ["registered_users"], doubles: [3] }]);
});
