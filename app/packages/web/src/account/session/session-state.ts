// The changes of the sign-in state that a press of the account actions makes (US-ACC-01, US-QS-32). Kept apart from the actions
// so each module stays within its size.
import type { State } from "./session";

// The error of a press sits on the screen the person pressed the button on; a state without that field stays as it is.
export function withError(z: State, error: string | undefined): State {
  if (z.kind === "signedIn" || z.kind === "signedOut" || z.kind === "invitationNeeded")
    return { ...z, error };
  return z;
}

// The busy mark of "Auf allen Geräten abmelden" sits on the signed-in state only (US-ACC-01).
export function withBusy(z: State, busy: boolean): State {
  return z.kind === "signedIn" ? { ...z, everywhereBusy: busy } : z;
}

// The failure of "Auf allen Geräten abmelden" has its own field, so only its alert offers the retry that repeats it (US-QS-32).
export function withEverywhereError(z: State, error: string | undefined): State {
  return z.kind === "signedIn" ? { ...z, everywhereError: error } : z;
}
