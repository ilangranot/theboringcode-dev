// Hourly registered-user count: one STATS_ANALYTICS data point with the count, without the owner.
import { test } from "node:test";
import assert from "node:assert/strict";
import { getSqliteD1Dict } from "./sqlite_d1.mjs";
import { addRegisteredUserCountDataPoint } from "../src/stats/registered_users.js";

test("the users count, without the owner, is written as double1 under registered_users", async () => {
  const dataPointList = [];
  const { testDatabase, DB } = getSqliteD1Dict();
  testDatabase.exec("CREATE TABLE users (id INTEGER PRIMARY KEY); INSERT INTO users VALUES (1), (2), (3)");
  const testWorkerEnvironment = { DB, OWNER_USER_ID: "1", STATS_ANALYTICS: { writeDataPoint: (dataPoint) => dataPointList.push(dataPoint) } };
  assert.equal(await addRegisteredUserCountDataPoint(testWorkerEnvironment), 2);
  assert.deepEqual(dataPointList, [{ indexes: ["registered_users"], blobs: ["registered_users"], doubles: [2] }]);
});
