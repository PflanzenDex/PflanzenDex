import {
  aiClientWrite,
  MEDIA_LIMITS,
  PHOTO_WRITE,
  type AiLogStore,
  type CollectionReadSource,
  type DraftStore,
  type IdempotencyStore,
  type ClientWrite,
  type ClientWriteSource,
  type TreatmentPort,
  type WateringStore,
} from "@pflanzendex/core";
import { Hono, type MiddlewareHandler } from "hono";
import {
  answeredFailure,
  bodyWeight,
  errorBody,
  keyMissing,
  statusFor,
  uploadGate,
} from "../../kernel";
import {
  AI_MESSAGE_WEIGHT_FACTOR,
  PHOTO_MESSAGE_MAX,
  imageLimit,
  textLimit,
} from "../guard/message-size";
import {
  aiCall,
  clientAuthentication,
  type AiEnv,
  type ClientGuardOptions,
} from "../guard/client-auth";
import { digestedKeys } from "./write-keys";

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

const objectOf = (b: unknown): Record<string, unknown> =>
  b && typeof b === "object" && !Array.isArray(b) ? (b as Record<string, unknown>) : {};

/**
 * Keeping the collection and its places through the AI client (US-KI-14, US-KI-15, AI token): `POST` on the paths above with `Idempotency-Key`.
 * With the right "write" the app's own operation runs at once (KI-R10) and the answer shows what changed; with "create
 * drafts" a draft of the same content arises (201) and the answer names the right to request (step-up, US-KI-07). A
 * measurement whose quality the client declares as judged by the AI is a draft with either right (KI-R3). A
 * foreign or unknown reference answers `not_found` (P-04). A retry with the same key and arguments gets the first answer of a
 * write, also when its reference no longer resolves (US-QS-03, issue 3406).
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
    idempotency: IdempotencyStore;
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
    idempotency: digestedKeys(stores.idempotency),
  };
  for (const [write, path] of Object.entries(WRITE_PATHS) as [ClientWrite, string][]) {
    // The photo write holds its message in the upload gate before the body is read (NFR-12, issue 3437).
    const photo = write === PHOTO_WRITE;
    const limit = photo ? imageLimit : textLimit;
    const holds: MiddlewareHandler<AiEnv>[] = photo
      ? [
          uploadGate<AiEnv>((c) =>
            bodyWeight(c, {
              factor: AI_MESSAGE_WEIGHT_FACTOR,
              largest: PHOTO_MESSAGE_MAX,
              minimum: MEDIA_LIMITS.uploadMaxBytes,
            }),
          ),
        ]
      : [];
    client.post(path, clientAuthentication(guard, "drafts"), ...holds, limit, async (c) => {
      const key = c.req.header("idempotency-key");
      if (!key) return keyMissing(c);
      const body = objectOf(await c.req.json().catch(() => null));
      const r = await aiClientWrite(deps, write, {
        ...aiCall(c, clock()),
        input: { ...body, ...c.req.param() },
        key,
      });
      if (!r.ok) {
        const failure = answeredFailure(r.error);
        return c.json(errorBody(failure), statusFor(failure));
      }
      const created = r.value.mode === "draft" ? r.value.created : CREATES.has(write);
      return c.json(r.value, created ? 201 : 200);
    });
  }
  return client;
}
