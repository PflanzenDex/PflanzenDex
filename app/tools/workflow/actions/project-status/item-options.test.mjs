// US-DEV-05 (issue 1929): the request that moves several board items at once
import test from "node:test";
import assert from "node:assert/strict";
import { setItemOptions } from "./item-options.mjs";

/** Fake gh that answers every request with `answer` and keeps the command lines. */
function fakeGh(answer) {
  const calls = [];
  return {
    calls,
    async run(cmd, args) {
      calls.push(`${cmd} ${args.join(" ")}`);
      return JSON.stringify(answer);
    },
  };
}

test("US-DEV-05 (issue 1929): several items are moved in one request, one aliased mutation each, ids as strings", async () => {
  const client = fakeGh({ data: {} });
  await setItemOptions(client, {
    projectId: "PROJ",
    fieldId: "F1",
    moves: [
      { itemId: "PVTI_1", optionId: "12345678" },
      { itemId: "PVTI_2", optionId: "O2" },
    ],
  });
  assert.equal(client.calls.length, 1);
  const [call] = client.calls;
  assert.equal(call.match(/updateProjectV2ItemFieldValue/g).length, 2);
  assert.ok(
    call.includes("$project: ID!, $field: ID!, $i0: ID!, $o0: String!, $i1: ID!, $o1: String!"),
  );
  assert.ok(call.includes(" -f i0=PVTI_1 -f o0=12345678 -f i1=PVTI_2 -f o1=O2"));
});

test("US-DEV-05 (issue 1929): a request that GitHub answers with an error throws, also when some moves went through (P-10)", async () => {
  const client = fakeGh({ data: { m0: null }, errors: [{ message: "NOT_FOUND" }] });
  const moves = [{ itemId: "I", optionId: "O" }];
  await assert.rejects(
    setItemOptions(client, { projectId: "P", fieldId: "F", moves }),
    /NOT_FOUND/,
  );
});
