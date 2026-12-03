import type { RegistrationNotice } from "@pflanzendex/core";

// Startup sync of the registration mode (US-ACC-05, issue 2077): the sign-in service keeps its own copy of the mode, so the
// API writes the stored value again at each start (a restart of the service, a realm import, a failed switch).

const reason = (cause: unknown) => (cause instanceof Error ? cause.message : String(cause));

/**
 * Reads the stored mode and publishes it. Never throws: a failed read or publish is logged with its reason, and the API
 * starts anyway; the next start or the next switch writes the value again (P-10).
 */
export async function syncRegistrationNotice(deps: {
  read: () => Promise<boolean>;
  notice: RegistrationNotice;
  log: (line: string) => void;
}): Promise<void> {
  try {
    const invitationOnly = await deps.read();
    const published = await deps.notice.publish(invitationOnly);
    if (!published.ok)
      deps.log(
        `Registration mode not published at start: ${published.error.code}. The stored mode stays; the next start or switch writes it again.`,
      );
  } catch (cause) {
    deps.log(
      `Registration mode not read at start: ${reason(cause)}. The stored mode stays; the next start or switch writes it again.`,
    );
  }
}
