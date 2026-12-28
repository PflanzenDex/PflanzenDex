import {
  aiClientWrite,
  appError,
  PHOTO_WRITE,
  type AiLogStore,
  type CollectionReadSource,
  type DraftStore,
  type ClientWrite,
  type ClientWriteSource,
  type TreatmentPort,
  type WateringStore,
} from "@pflanzendex/core";
import { Hono, type Context, type MiddlewareHandler } from "hono";
import { bodyLimit } from "hono/body-limit";
import { errorBody, keyMissing, statusFor } from "../../kernel";
import { PHOTO_MESSAGE_MAX } from "../guard/message-size";
import { clientAuthentication, type AiEnv, type ClientGuardOptions } from "../guard/client-auth";

/** The path of each write tool; a parameter is the argument of that name, an id or a readable name (FR-KI-15). */
export const WRITE_PATHS: Readonly<Record<ClientWrite, string>> = {
  create_specimen: "/mcp/specimens",
  set_specimen_marker: "/mcp/specimens/:specimen/marker",
  correct_catch_date: "/mcp/specimens/:specimen/catch-date",
  set_specimen_location: "/mcp/specimens/:specimen/location",
  set_specimen_light_zone: "/mcp/specimens/:specimen/light-zone",
  repot_specimen: "/mcp/specimens/:specimen/repot",
  restore_specimen: "/mcp/specimens/:specimen/restore",
  record_measurement: "/mcp/specimens/:specimen/measurements",
  record_watering: "/mcp/watering",
  plan_treatment: "/mcp/treatments",
  complete_treatment: "/mcp/treatments/:treatment/complete",
  confirm_care_phase_move: "/mcp/care-phases/confirm",
  attach_measurement_photo: "/mcp/specimens/:specimen/measurements/photo",
  create_location: "/mcp/locations",
  update_location: "/mcp/locations/:location/update",
  create_light_zone: "/mcp/light-zones",
  update_light_zone: "/mcp/light-zones/:lightZone/update",
  apply_default_light_zones: "/mcp/defaults/light-zones",
  apply_default_locations: "/mcp/defaults/locations",
};

/** The writes that answer 201 Created when they add something new, as the app's routes do. */
const CREATES: ReadonlySet<ClientWrite> = new Set([
  "create_specimen",
  "record_measurement",
  "plan_treatment",
  "attach_measurement_photo",
  "create_location",
  "create_light_zone",
  "apply_default_light_zones",
  "apply_default_locations",
]);

const imageTooLarge = (c: Context) => {
  const error = appError("media.too_large");
  return c.json(errorBody(error), statusFor(error));
};
const photoLimit = bodyLimit({ maxSize: PHOTO_MESSAGE_MAX, onError: imageTooLarge });
const noLimit: MiddlewareHandler = (_c, next) => next();

/** The limit of a message with an image; it runs behind the guard, so only a signed-in client makes the server read one. */
const sizeLimit = (write: ClientWrite) => (write === PHOTO_WRITE ? photoLimit : noLimit);

const objectOf = (b: unknown): Record<string, unknown> =>
  b && typeof b === "object" && !Array.isArray(b) ? (b as Record<string, unknown>) : {};

/**
 * Keeping the collection and its places through the AI client (US-KI-14, US-KI-15, AI token): `POST` on the paths above with `Idempotency-Key`.
 * With the right "write" the app's own operation runs at once (KI-R10) and the answer shows what changed; with "create
 * drafts" a draft of the same content arises (201) and the answer names the right to request (step-up, US-KI-07). A
 * foreign or unknown reference answers `not_found` (P-04).
 */
export function clientWriteRoutes(
  guard: ClientGuardOptions,
  stores: {
    collection: CollectionReadSource;
    writes: ClientWriteSource;
    watering: Pick<WateringStore, "lastWatered">;
    treatments: TreatmentPort;
    drafts: DraftStore;
    log: AiLogStore;
  },
  clock: () => Date,
): Hono<AiEnv> {
  const client = new Hono<AiEnv>();
  const deps = {
    source: stores.collection,
    writes: stores.writes,
    watering: stores.watering,
    treatments: stores.treatments,
    drafts: stores.drafts,
    log: stores.log,
  };
  for (const [write, path] of Object.entries(WRITE_PATHS) as [ClientWrite, string][])
    client.post(path, clientAuthentication(guard, "drafts"), sizeLimit(write), async (c) => {
      const key = c.req.header("idempotency-key");
      if (!key) return keyMissing(c);
      const { connection, rights } = c.get("ai");
      const body = objectOf(await c.req.json().catch(() => null));
      const r = await aiClientWrite(deps, write, {
        userId: c.get("account").id,
        connectionId: connection.id,
        rights,
        now: clock(),
        input: { ...body, ...c.req.param() },
        key,
      });
      if (!r.ok) return c.json(errorBody(r.error), statusFor(r.error));
      const created = r.value.mode === "draft" ? r.value.created : CREATES.has(write);
      return c.json(r.value, created ? 201 : 200);
    });
  return client;
}
