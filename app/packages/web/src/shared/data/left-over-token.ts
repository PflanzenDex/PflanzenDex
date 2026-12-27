// The access token that ran out while its renewal got no answer (US-ACC-01, issue 3343). The sign-in service is down and the API
// is up: the API refuses that token with 401. That refusal is the network, not a sign-in to renew, so the stored copy stays and
// the writes wait (the 401 mappings ask this). One slot is enough: a renewal that succeeds hands out another token.

let leftOver: string | undefined;

/** Remembers the token that a renewal left unrenewed; `undefined` forgets it. */
export function setLeftOverToken(token: string | undefined): void {
  leftOver = token;
}

/** Whether `token` is the one a renewal left unrenewed. */
export const isLeftOverToken = (token: string): boolean => token === leftOver;
