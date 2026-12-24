import { graphqlIds } from "../../claim/lib/claim-client.mjs";

/**
 * Sets one single-select field of several board items in one request (issue 1929: a release moves more than a hundred items).
 * `moves`: [{ itemId, optionId }]. Each move is one mutation of its own under an alias, so GitHub may do some and refuse others;
 * then the call throws and says nothing about the single moves. The caller names the whole batch, and a rerun finds the rest.
 */
export async function setItemOptions(client, { projectId, fieldId, moves }) {
  const params = moves.map((_, i) => `$i${i}: ID!, $o${i}: String!`).join(", ");
  const calls = moves.map(
    (_, i) => `m${i}: updateProjectV2ItemFieldValue(input: {
    projectId: $project, itemId: $i${i}, fieldId: $field, value: { singleSelectOptionId: $o${i} }
  }) { projectV2Item { id } }`,
  );
  const vars = { project: projectId, field: fieldId };
  moves.forEach((move, i) => {
    vars[`i${i}`] = move.itemId;
    vars[`o${i}`] = move.optionId;
  });
  await graphqlIds(
    client,
    `mutation($project: ID!, $field: ID!, ${params}) {\n  ${calls.join("\n  ")}\n}`,
    vars,
  );
}
