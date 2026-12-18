// The three demo accounts of the test host (US-ACC-07). Their subjects are synthetic: no identity exists for them at the
// sign-in service, so they cannot sign in there, and no request ever asks it about them.

/** Issuer of the demo session tokens; it is not the sign-in service's issuer, so no other verifier accepts them. */
export const DEMO_ISSUER = "pflanzendex-demo";
/** Audience of the demo session tokens: the API only (the AI interface has its own audience and verifier). */
export const DEMO_AUDIENCE = "pflanzendex-api";
/** Lifetime of a demo session (starting value, assumption, US-ACC-07). */
export const DEMO_SESSION_SECONDS = 12 * 60 * 60;

export const DEMO_ACCOUNTS = [
  { key: "anna", subject: "demo-anna", name: "Anna", email: "demo-anna@example.test" },
  { key: "ben", subject: "demo-ben", name: "Ben", email: "demo-ben@example.test" },
  { key: "clara", subject: "demo-clara", name: "Clara", email: "demo-clara@example.test" },
] as const;

/** The account a demo session signs in as. The other two are friends of it, reached through the app only. */
export const DEMO_SESSION = DEMO_ACCOUNTS[0];

/** The subjects of the three demo accounts. */
export const DEMO_SUBJECTS: readonly string[] = DEMO_ACCOUNTS.map((a) => a.subject);

/** Whether a subject belongs to one of the demo accounts. */
export function isDemoSubject(subject: string): boolean {
  return DEMO_SUBJECTS.includes(subject);
}
