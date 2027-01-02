import {
  DECK_NUMBER_MAX,
  ZONE_FILTER_MAX,
  ZONE_FILTER_MIN,
  aiDiscoverDecide,
  aiDiscoverStream,
  aiDiscoverSuggestions,
  isTimeZone,
  appError,
  type AiLogStore,
  type DiscoverSource,
  type DraftStore,
  type StreamRequest,
} from "@pflanzendex/core";
import { Hono, type Context } from "hono";
import { body, errorBody, keyMissing, reply, statusFor, streamQuery } from "../../kernel";
import { textLimit } from "../guard/message-size";
import {
  aiCall,
  clientAuthentication,
  type AiEnv,
  type ClientGuardOptions,
} from "../guard/client-auth";

/** The decision's fields: `species`, `decision` and `timeZone` (core `discoverDecideSchema`, US-ENT-04, US-ENT-12). */
const DECISION_FIELDS = ["species", "decision", "timeZone"] as const;

const bad = (field: string) =>
  errorBody(appError("input.invalid", { details: [{ field, code: "input.invalid" }] }));

/**
 * Discover for the AI client (US-ENT-08, AI token): `GET /mcp/discover/suggestions?timeZone=&deck=&zone=` returns the
 * deck of the view (read right); with `limit` (1 to 10) or `hold` (the Latin names of the held cards, repeated) it
 * returns one page of the stack instead (US-ENT-12), with the same checks; `POST /mcp/discover/decisions`
 * `{species, decision, timeZone}` is "Yes"/"No"/"Later": with the right "write" it runs `discover.decide` at once (a
 * "Later" stores the postponement), with "create drafts" a Yes or No arrives as a draft and a Later writes nothing
 * (KI-R3, KI-R8).
 */
export function clientDiscoverRoutes(
  guard: ClientGuardOptions,
  stores: { discover: DiscoverSource; drafts: DraftStore; log: AiLogStore },
  clock: () => Date,
): Hono<AiEnv> {
  const client = new Hono<AiEnv>();
  client.get("/mcp/discover/suggestions", clientAuthentication(guard, "read"), async (c) => {
    const { timeZone, stream } = streamQuery(c);
    const deck = Number(c.req.query("deck") ?? "1");
    const zoneQuery = c.req.query("zone");
    const zone = zoneQuery === undefined ? undefined : Number(zoneQuery);
    if (!isTimeZone(timeZone)) return c.json(bad("timeZone"), 400);
    if (stream !== null) {
      if (!stream.ok) return c.json(errorBody(stream.error), statusFor(stream.error));
      return streamAnswer(c, stores, clock, { timeZone, request: stream.value, zone });
    }
    if (!Number.isInteger(deck) || deck < 1 || deck > DECK_NUMBER_MAX)
      return c.json(bad("deck"), 400);
    if (
      zone !== undefined &&
      !(Number.isInteger(zone) && zone >= ZONE_FILTER_MIN && zone <= ZONE_FILTER_MAX)
    )
      return c.json(bad("zone"), 400);
    const r = await aiDiscoverSuggestions(stores, {
      ...aiCall(c, clock()),
      timeZone,
      deck,
      ...(zone === undefined ? {} : { zone }),
    });
    return reply(c, r);
  });
  client.post(
    "/mcp/discover/decisions",
    clientAuthentication(guard, "drafts"),
    textLimit,
    async (c) => {
      const key = c.req.header("idempotency-key");
      if (!key) return keyMissing(c);
      // The fields of the swipe decision (core discoverDecideSchema, which the validator reads); others are refused (US-QS-32).
      const input = await body(c, DECISION_FIELDS);
      const r = await aiDiscoverDecide(stores, {
        ...aiCall(c, clock()),
        input,
        key,
      });
      if (!r.ok) return c.json(errorBody(r.error), statusFor(r.error));
      return c.json(r.value, r.value.mode === "draft" && r.value.created ? 201 : 200);
    },
  );
  return client;
}

/** One page of the continuous stream for the client (US-ENT-12); the zone is checked as for the deck (US-ENT-07). */
async function streamAnswer(
  c: Context<AiEnv>,
  stores: { discover: DiscoverSource; drafts: DraftStore; log: AiLogStore },
  clock: () => Date,
  query: { timeZone: string; request: StreamRequest; zone: number | undefined },
) {
  const { zone } = query;
  if (
    zone !== undefined &&
    !(Number.isInteger(zone) && zone >= ZONE_FILTER_MIN && zone <= ZONE_FILTER_MAX)
  )
    return c.json(bad("zone"), 400);
  const r = await aiDiscoverStream(stores, {
    ...aiCall(c, clock()),
    timeZone: query.timeZone,
    stream: zone === undefined ? query.request : { ...query.request, zone },
  });
  return reply(c, r);
}
