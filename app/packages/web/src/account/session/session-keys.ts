// The sessionStorage keys of the sign-in (US-ACC-01). The actions write them and session.ts reads them.
export const MARKER = "pflanzendex.signed_out";
// Set before the one silent attempt per tab, so a refused attempt (`login_required`) can never loop.
export const SILENT_TRIED = "pflanzendex.silent_tried";
// The intent of a detour to a sign-in form (US-ACC-01), read and cleared by its return in session.ts: "Konto anlegen" sets
// "check" during its silent check and "after_logout" while the session ends; "Konto wechseln" sets "after_switch" while
// its session ends. The key keeps its name, so a detour in flight during a deploy still finds it.
export const REGISTER = "pflanzendex.register";
// Set when this tab knows of a live session at the sign-in service: "Konto wechseln" shows only then (US-QS-32).
export const LIVE = "pflanzendex.live_session";
