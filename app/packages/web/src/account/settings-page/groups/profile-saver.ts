import { useCallback, useState, useSyncExternalStore } from "react";
import {
  accountKey,
  SIGN_IN,
  setProfileTimeZone,
  type ApiError,
  type QueryClient,
  useInvalidate,
  useQueryClient,
  useRepeatKey,
} from "../../../shared/data";
import { saveProfile, type AccountProfile } from "../../api/account-api";

type Token = () => Promise<string | undefined>;

/** The key of the stored profile: the pages that read it (the index of "Konto", "Profil") load it again after a save. */
const PROFILE_KEY = ["account", "profile"];

/**
 * The profile saves on their way, one per query client. Every page with a saver waits for it, also one that is opened
 * while the page before it still saves: it would send the profile as it was before (US-QS-17).
 */
const writing = new WeakSet<QueryClient>();
const watchers = new Set<() => void>();

function watch(watcher: () => void) {
  watchers.add(watcher);
  return () => void watchers.delete(watcher);
}

function setWriting(client: QueryClient, on: boolean) {
  if (on) writing.add(client);
  else writing.delete(client);
  watchers.forEach((watcher) => watcher());
}

/** The profile as the pages have it in the cache: a save writes it there, also when its own page is gone. */
function useStoredProfile(client: QueryClient): AccountProfile | undefined {
  const watchCache = useCallback(
    (watcher: () => void) => client.getQueryCache().subscribe(watcher),
    [client],
  );
  return useSyncExternalStore(watchCache, () => client.getQueryData<AccountProfile>(PROFILE_KEY));
}

export type SaveResult = { ok: true; value: AccountProfile } | { ok: false; error: ApiError };

/** The profile as stored and the one validating write that changes it, shared by all groups of the settings. */
export type ProfileSaver = {
  saved: AccountProfile;
  saving: boolean;
  /** Sends the whole profile (the API saves it as a whole); `null` while another save runs (a double tap sends one). */
  save: (next: AccountProfile) => Promise<SaveResult | null>;
};

export function useProfileSaver(api: string, token: Token, initial: AccountProfile): ProfileSaver {
  const client = useQueryClient();
  const stored = useStoredProfile(client);
  const [own, setOwn] = useState(initial);
  const saving = useSyncExternalStore(watch, () => writing.has(client));
  const keys = useRepeatKey();
  const refresh = useInvalidate(PROFILE_KEY);
  const save = useCallback(
    async (next: AccountProfile): Promise<SaveResult | null> => {
      if (writing.has(client)) return null;
      setWriting(client, true);
      try {
        const t = await token();
        const r = t
          ? await keys.run(
              (key) => saveProfile(api, t, next, { key }),
              // Set-state on the whole profile form: the operation only, no body (US-QS-03).
              accountKey("profile"),
            )
          : { ok: false as const, error: SIGN_IN };
        if (r.ok) {
          setOwn(r.value);
          setProfileTimeZone(r.value.timeZone);
          client.setQueryData<AccountProfile>(PROFILE_KEY, (old) => old && r.value);
          refresh();
        }
        return r;
      } finally {
        setWriting(client, false);
      }
    },
    [api, client, token, refresh],
  );
  return { saved: stored ?? own, saving, save };
}
