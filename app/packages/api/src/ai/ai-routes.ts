import {
  aiAllowAgain,
  aiConnections,
  aiRevoke,
  aiSetRights,
  type AddedNameSource,
  type AppAreaReadSource,
  type CollectionReadSource,
  type ClientWriteSource,
  type DiscoverSource,
  type DraftImages,
  type DraftNameSource,
  type PhotoSource,
  type SourceClient,
  type StatusSource,
  type TreatmentPort,
  type ConnectionStore,
  type WateringStore,
} from "@pflanzendex/core";
import {
  AiLogPostgres,
  ConnectionsPostgres,
  DraftsPostgres,
  IdempotencyPostgres,
  TasksPostgres,
} from "@pflanzendex/db";
import { Hono, type MiddlewareHandler } from "hono";
import type { Pool } from "pg";
import { body, featureGate, write, type AuthEnv, type FeatureAccess } from "../kernel";
import type { TokenVerifier } from "../account";
import { clientRoutes } from "./client-routes";
import { draftRoutes } from "./drafts/draft-routes";
import { draftTypes } from "./drafts/draft-types";
import { taskRoutes } from "./tasks/task-routes";

/** Paths the sign-in guard of the web app (bearer token) must cover: the keeper's list of connections. */
const KEEPER_PATHS = ["/ai/connections", "/ai/log", "/ai/drafts", "/ai/tasks"] as const;
export interface AiAccessOptions {
  /** Verifies the tokens of AI clients (audience = `resource`). */
  readonly verifier: TokenVerifier;
  /** The address of the AI interface (the audience of its tokens, RFC 8707), e.g. `https://example/mcp`. */
  readonly resource: string;
  /** The authorization server (E-03, FR-KI-13): the sign-in service. The app builds none of its own. */
  readonly issuer: string;
  readonly clock?: () => Date;
  /** Calls per AI connection and UTC day (US-KI-06); default 500 (assumption). */
  readonly dailyLimit?: number;
  /** Replaces the PostgreSQL adapter (tests only). */
  readonly connections?: ConnectionStore;
  /** Further browser origins the MCP endpoint accepts besides the interface's own (`AI_ALLOWED_ORIGINS`). */
  readonly allowedOrigins?: readonly string[];
  /** The app version the MCP endpoint reports as its server version. */
  readonly version?: string | undefined;
  /** The feature switch (US-DEV-06): while "ai" is off for the account every route of the interface answers 404. */
  readonly features?: FeatureAccess;
}

/** The ports of the app the client routes read through. */
export interface AiPorts {
  status: StatusSource;
  photo: PhotoSource;
  discover: DiscoverSource;
  /** Also what a photo assessment judges and where a new plant without a location goes (US-KI-09, issue 3410). */
  collection: CollectionReadSource & AddedNameSource;
  /** The account's pots, so the inbox names the pot of a drafted repot (US-KI-09). */
  pots: DraftNameSource["pots"];
  /** What a care draft is called in the inbox: its treatment, and where a move takes the plants (US-KI-14). */
  treatments: TreatmentPort;
  moveTargets: DraftNameSource["moveTargets"];
  /** The photos that wait in a draft (US-KI-14). */
  draftImages: DraftImages;
  /** The write tools (US-KI-14, US-KI-15), over the operations of the app's own routes. */
  writes: ClientWriteSource;
  /** The last watering per specimen, read before and after a write (US-MON-05). */
  watering: Pick<WateringStore, "lastWatered">;
  /** Every other area (US-KI-12), over the same functions as the app's routes. */
  areas: AppAreaReadSource;
  sources?: SourceClient;
}

/**
 * Access of the keeper's AI client (epic KI, US-KI-07), always for one account (P-04, P-05, KI-R6).
 *
 * Keeper side (web token): `GET /ai/connections` lists the connected clients (name, rights, since, last use, a pending
 * request for a higher right, revoked ones included); `PUT /ai/connections/:id/rights`, `POST /ai/connections/:id/revoke`
 * and `POST /ai/connections/:id/allow-again` change them. Managing connections is never released to a connection itself
 * (FR-KI-10): the AI audience has no route here.
 *
 * Client side (AI token): `POST /mcp` is the MCP endpoint (JSON-RPC tools over the routes below); `GET /mcp/session`
 * tells a connected client its name and effective rights; `/.well-known/oauth-protected-resource` (RFC 9728) points the
 * client to the authorization server.
 */
export function aiAccessRoutes(
  pool: Pool,
  auth: MiddlewareHandler<AuthEnv>,
  opt: AiAccessOptions | undefined,
  ports: AiPorts,
): Hono<AuthEnv> {
  if (!opt) return new Hono<AuthEnv>();
  const connections = opt.connections ?? new ConnectionsPostgres(pool);
  const log = new AiLogPostgres(pool);
  const deps = { connections };
  const writes = { idempotency: new IdempotencyPostgres(pool) };
  const routes = new Hono<AuthEnv>();

  for (const path of KEEPER_PATHS) {
    routes.use(`${path}/*`, auth);
    if (opt.features) {
      const gate = featureGate(opt.features, "ai");
      routes.use(`${path}/*`, gate);
    }
  }
  connectionRoutes(routes, deps, writes, opt.clock);

  const clock = opt.clock ?? (() => new Date());
  const drafts = new DraftsPostgres(pool);
  const types = draftTypes(pool, ports.discover, ports.writes);
  const { pots, treatments, moveTargets, draftImages: images } = ports;
  const plants = { ...ports.collection, pots, treatments, moveTargets };
  const { discover } = ports;
  routes.route("/", draftRoutes(pool, { drafts, types, log, plants, discover, images }, clock));
  const tasks = new TasksPostgres(pool);
  routes.route("/", taskRoutes(pool, { tasks, connections }, opt.resource, clock));
  routes.route(
    "/",
    clientRoutes(pool, opt, {
      connections,
      log,
      ...ports,
      drafts,
      types,
      tasks,
    }),
  );
  return routes;
}

/** The keeper's connection routes (US-KI-07, FR-KI-10): the list, the rights, and revoke or allow-again of one connection. */
function connectionRoutes(
  routes: Hono<AuthEnv>,
  deps: { connections: ConnectionStore },
  writes: { idempotency: IdempotencyPostgres },
  clock: (() => Date) | undefined,
): void {
  routes.get("/ai/connections", async (c) =>
    c.json({ connections: await aiConnections(deps, c.get("account").id) }),
  );
  routes.put("/ai/connections/:id/rights", async (c) => {
    const setRights = aiSetRights(deps);
    return write(c, writes, setRights, {
      input: await body(c, setRights, { server: { id: c.req.param("id") } }),
    });
  });
  routes.post("/ai/connections/:id/revoke", async (c) =>
    write(c, writes, aiRevoke(deps, clock), {
      input: await body(c, [], { server: { id: c.req.param("id") } }),
    }),
  );
  routes.post("/ai/connections/:id/allow-again", async (c) =>
    write(c, writes, aiAllowAgain(deps, clock), {
      input: await body(c, [], { server: { id: c.req.param("id") } }),
      success: 201,
    }),
  );
}
