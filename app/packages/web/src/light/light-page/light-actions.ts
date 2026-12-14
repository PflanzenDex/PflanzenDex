import {
  createKey,
  entityKey,
  newRepeatKey,
  SIGN_IN as KERNEL_SIGN_IN,
  type KeyScope,
  type useRepeatKey,
  withConflictDismiss,
} from "../../shared/data";
import type { LightActions } from "../views/light-view/light-view";
import {
  createWrite,
  loadDerivation,
  loadLocationUsers,
  type ApiError,
  type DerivationRequest,
} from "../shared/light-api/light-api";
import { texts } from "@/shared/lib/text-rules/texts";
import table from "../light.de.json";

const ui = texts(table);

/** The refusal of a missing sign-in, typed for this module. */
const SIGN_IN: ApiError = { code: KERNEL_SIGN_IN.code, text: KERNEL_SIGN_IN.text };

type Token = () => Promise<string | undefined>;

async function derive(api: string, token: Token, a: DerivationRequest) {
  const t = await token();
  if (t) return loadDerivation(api, t, a);
  return { ok: false as const, error: SIGN_IN };
}

/**
 * One write's options: its body and its repeat-guard key (US-QS-03). `clearNote` removes the form's refusal; a create gets
 * it, so its key conflict comes back with a dismiss that frees the key (a set-state conflict frees it at once).
 */
type WriteOptions = {
  body?: unknown;
  scope?: KeyScope;
  clearNote?: () => void;
  /**
   * Runs once the write worked, before the reload, with the answer of the API: the view holds the changed row in its place for
   * the undo (SG-FEED-03).
   */
  held?: (answer: unknown) => void;
};

type Write = (
  method: "POST" | "PUT" | "DELETE",
  path: string,
  message: string,
  options: WriteOptions,
) => Promise<ApiError | null>;

type Deps = { api: string; token: Token; keys: ReturnType<typeof useRepeatKey> };

/** The one write of the page: sends with the repeat key, reloads the page data, then says `message` once. */
function writeOf(
  { api, token, keys }: Deps,
  load: () => Promise<void>,
  setLastError: (f: ApiError | undefined) => void,
  say: (message: string) => void,
): Write {
  return async (method, path, message, { body, scope, clearNote, held }) => {
    const t = await token();
    if (!t) return SIGN_IN;
    // The key belongs to the write's target and operation (US-QS-03); the body is never part of it. A write without a scope
    // is a background write (the zone defaults): its own key, it frees no held key of the page.
    const send = (key: string) => createWrite(api, t, { key })(method, path, body);
    const r = scope ? await keys.run(send, scope) : await send(newRepeatKey());
    if (!r.ok) return scope && clearNote ? withConflictDismiss(r.error, scope, clearNote) : r.error;
    setLastError(undefined);
    held?.(r.value);
    await load();
    // A write whose view holds the result says it itself (the hold announces it); this one then says nothing.
    if (message) say(message);
    return null;
  };
}

const saidRestored = (name: string) => ui("locationDelete.restored", { name });

/** The IDs of the archived plants that a delete named as released (US-LIC-05); an answer without the list names none. */
const releasedOf = (answer: unknown): readonly string[] =>
  ((answer as { released?: readonly { id: string }[] }).released ?? []).map((p) => p.id);

/**
 * The writes on the light zones. A delete and its undo hand the view a `held` callback: the row stays in its place for the
 * undo window and the hold says the result, so these writes say nothing themselves (SG-FEED-03, SG-FEED-04).
 */
function zoneActions(
  write: Write,
  setLastError: (f: ApiError | undefined) => void,
): Pick<LightActions, "zoneCreate" | "zoneUpdate" | "zoneDelete" | "zoneRestore" | "defaults"> {
  return {
    zoneCreate: (e, clearNote) =>
      write("POST", "/light-zones", ui("zone.created"), {
        body: e,
        // A create: the operation only, the zone's fields are the body (US-QS-03).
        scope: createKey("zone", "create"),
        clearNote,
      }),
    zoneUpdate: (id, e) =>
      write("PUT", `/light-zones/${id}`, ui("zone.saved"), {
        body: e,
        // Set-state on the zone form (a whole form): the operation only (US-QS-03).
        scope: entityKey("zone", id, "update"),
      }),
    zoneDelete: (id, held) =>
      write("DELETE", `/light-zones/${id}`, "", { scope: entityKey("zone", id, "delete"), held }),
    // The undo sets the zone up again with its values and a new id: only an unused zone is deleted (US-LIC-05).
    zoneRestore: (id, e, released) =>
      write("POST", "/light-zones", ui("zoneDelete.restored", { name: e.name }), {
        body: e,
        scope: entityKey("zone", id, "restore"),
        held: () => released(),
      }),
    defaults: async () => {
      const f = await write("POST", "/light-zones/defaults", ui("zone.defaultsDone"), { body: {} });
      setLastError(f ?? undefined);
      return f;
    },
  };
}

/**
 * The writes on the locations (US-LIC-05). A delete and its undo hand the view a `held` callback: the row stays in its place
 * for the undo window and the hold says the result, so these writes say nothing themselves (SG-FEED-03, SG-FEED-04).
 */
function locationActions(
  write: Write,
  { api, token }: Deps,
): Omit<LightActions, keyof ReturnType<typeof zoneActions> | "zoneDerive"> {
  return {
    locationCreate: (e, clearNote) =>
      write("POST", "/locations", ui("location.created"), {
        body: e,
        // A create: the operation only, the location's fields are the body (US-QS-03).
        scope: createKey("location", "create"),
        clearNote,
      }),
    locationUpdate: (id, e, held) =>
      write("PUT", `/locations/${id}`, held ? "" : ui("location.saved"), {
        body: e,
        // Set-state on the location form (a whole form): the operation only (US-QS-03).
        scope: entityKey("location", id, "update"),
        ...(held ? { held } : {}),
      }),
    locationDelete: (id, held) =>
      write("DELETE", `/locations/${id}`, "", {
        scope: entityKey("location", id, "delete"),
        // The archived plants that lost the location with it, for the undo (US-LIC-05).
        held: (answer) => held(releasedOf(answer)),
      }),
    // The undo of a delete sets the location up again with its name, zone and kind (a new id), then gives that id to the
    // archived plants that lost the old one. The row stays until both steps worked; a retry skips the first step.
    locationRestore: async (id, e, back) => {
      const plants = back.plants.length > 0;
      let made = back.made;
      if (made === null) {
        const f = await write("POST", "/locations", plants ? "" : saidRestored(e.name), {
          body: e,
          scope: entityKey("location", id, "restore"),
          held: (answer) => {
            made = (answer as { id: string }).id;
            back.setUp(made);
            if (!plants) back.released();
          },
        });
        if (f || !plants) return f;
      }
      const g = await write("POST", "/specimens/reattach-location", saidRestored(e.name), {
        body: { locationId: made, specimenIds: back.plants },
        scope: entityKey("location", id, "reattach"),
      });
      if (!g) back.released();
      return g;
    },
    locationUsers: async (id) => {
      const tok = await token();
      return tok ? loadLocationUsers(api, tok, id) : { ok: false, error: SIGN_IN };
    },
  };
}

/** The actions of the light page: every write goes through `core` on the API; the page reloads after each (never guesses). */
export function buildActions(
  deps: Deps,
  load: () => Promise<void>,
  setLastError: (f: ApiError | undefined) => void,
  say: (message: string) => void,
): LightActions {
  const write = writeOf(deps, load, setLastError, say);
  return {
    ...zoneActions(write, setLastError),
    ...locationActions(write, deps),
    zoneDerive: (a) => derive(deps.api, deps.token, a),
  };
}
