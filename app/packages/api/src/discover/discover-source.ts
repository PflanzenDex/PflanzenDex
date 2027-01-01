import {
  discoverPreview,
  execute,
  suggestions,
  suggestionStream,
  type DiscoverSource,
  type ZoneStockSource,
} from "@pflanzendex/core";
import { IdempotencyPostgres } from "@pflanzendex/db";
import type { Pool } from "pg";
import { discoverDependencies } from "./discover-deps";

/**
 * The suggestions, the stream and the decision of Discover for the AI interface (US-ENT-08, US-ENT-12): the same code as
 * the view. The stock is passed in by the app root: the discover module does not import the zone stock (AB-7, no cycle
 * with it).
 */
export function discoverSourceFor(pool: Pool, stock: ZoneStockSource): DiscoverSource {
  const { deps, streamDeps, decide } = discoverDependencies(pool, stock);
  const writes = { idempotency: new IdempotencyPostgres(pool) };
  return {
    suggestions: (userId, timeZone, options) => suggestions(deps, userId, timeZone, options),
    stream: (userId, timeZone, options) => suggestionStream(streamDeps, userId, timeZone, options),
    schema: decide.schema,
    decide: (userId, input, key) =>
      execute(decide, writes, { context: { userId }, input, idempotencyKey: key }),
    // What an open draft of `decide` writes, for the drafts inbox (US-KI-09): the same candidates and stock.
    previewDecisions: (userId, species) => discoverPreview(deps, userId, species),
  };
}
