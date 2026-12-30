// The live checks (test/live) call every endpoint, so a new one can't be added without saying who may use it.
import { mock, test } from "node:test";
import assert from "node:assert/strict";
import { ENDPOINT_DICT, SESSION_ENDPOINT_DICT } from "./live/endpoint_list.mjs";

// The agent (and its graph, which needs the built site) is not used here.
mock.module("theboringcode-mcp/src/sparql/sparql_endpoint.js", { namedExports: { getTorahStore: async () => null } });
const { ENDPOINT_STRING_LIST } = await import("../src/account/account_routes.js");

test("the live checks know every endpoint of the account API", () => {
  assert.deepEqual(Object.keys({ ...ENDPOINT_DICT, ...SESSION_ENDPOINT_DICT }).sort(), ENDPOINT_STRING_LIST.toSorted());
});
