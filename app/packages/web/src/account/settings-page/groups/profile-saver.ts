import { useCallback, useRef, useState } from "react";
import {
  accountKey,
  SIGN_IN,
  setProfileTimeZone,
  type ApiError,
  useInvalidate,
  useRepeatKey,
} from "../../../shared/data";
import { saveProfile, type AccountProfile } from "../../api/account-api";

type Token = () => Promise<string | undefined>;

/** The key of the stored profile: the pages that read it (the index of "Konto", "Profil") load it again after a save. */
const PROFILE_KEY = ["account", "profile"];

export type SaveResult = { ok: true; value: AccountProfile } | { ok: false; error: ApiError };

/** The profile as stored and the one validating write that changes it, shared by all groups of the settings. */
export type ProfileSaver = {
  saved: AccountProfile;
  saving: boolean;
  /** Sends the whole profile (the API saves it as a whole); `null` while another save runs (a double tap sends one). */
  save: (next: AccountProfile) => Promise<SaveResult | null>;
};

export function useProfileSaver(api: string, token: Token, initial: AccountProfile): ProfileSaver {
  const [saved, setSaved] = useState(initial);
  const [saving, setSaving] = useState(false);
  const busy = useRef(false);
  const keys = useRepeatKey();
  const refresh = useInvalidate(PROFILE_KEY);
  const save = useCallback(
    async (next: AccountProfile): Promise<SaveResult | null> => {
      if (busy.current) return null;
      busy.current = true;
      setSaving(true);
      const t = await token();
      const r = t
        ? await keys.run(
            (key) => saveProfile(api, t, next, { key }),
            // Set-state on the whole profile form: the operation only, no body (US-QS-03).
            accountKey("profile"),
          )
        : { ok: false as const, error: SIGN_IN };
      busy.current = false;
      setSaving(false);
      if (r.ok) {
        setSaved(r.value);
        setProfileTimeZone(r.value.timeZone);
        refresh();
      }
      return r;
    },
    [api, token, refresh],
  );
  return { saved, saving, save };
}
