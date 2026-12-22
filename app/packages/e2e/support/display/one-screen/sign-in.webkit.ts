import type { BrowserContext, Route } from "@playwright/test";

// WebKit drops a Secure cookie that comes from http://localhost, Chromium keeps it (issue 2918). The local stack serves Keycloak over
// plain http, so its sign-in sets Secure auth cookies that a WebKit context never stores, and the login page answers "the cookie was
// not found". Production runs over https, where the cookies are Secure and kept. For a WebKit context only, the Set-Cookie lines of
// the realm answers lose Secure and SameSite=None becomes Lax (same site, the realm is on localhost too), so the login continues.

/** The realm paths of Keycloak: the sign-in pages and their redirects (static theme files are not routed). */
const REALM_PATH = /\/realms\//;

/** One Set-Cookie line without Secure and with SameSite=Lax in place of None (issue 2918). */
export function httpCookieOf(setCookie: string): string {
  return setCookie
    .split(";")
    .map((part) => part.trim())
    .filter((part) => part.toLowerCase() !== "secure")
    .map((part) => (part.toLowerCase() === "samesite=none" ? "SameSite=Lax" : part))
    .join("; ");
}

/**
 * The page that sends the browser on to a redirect target (issue 2918). Playwright cannot fulfill a redirect status, so a 302 of
 * the realm becomes a 200 page with the same cookies that moves to the target: the POST of the login is not sent twice.
 */
export function bounceBodyOf(target: string): string {
  const quoted = JSON.stringify(target).replace(/</g, "\\u003c");
  return `<!doctype html><script>location.replace(${quoted});</script>`;
}

/** The headers the rewritten answer keeps: the body is decoded and rewritten, so the original length and encoding are dropped (issue 2918). */
const DROPPED_HEADERS = new Set(["content-length", "content-encoding"]);

/**
 * The headers of a rewritten realm answer: names in lower case, repeated headers joined with ", ", the Set-Cookie lines rewritten by
 * `httpCookieOf` and joined with a newline (fulfill splits them into cookies again).
 */
export function answerHeadersOf(
  entries: readonly { name: string; value: string }[],
): Record<string, string> {
  const headers: Record<string, string> = {};
  const cookies: string[] = [];
  for (const { name, value } of entries) {
    const key = name.toLowerCase();
    if (DROPPED_HEADERS.has(key)) continue;
    if (key === "set-cookie") cookies.push(httpCookieOf(value));
    else headers[key] = headers[key] === undefined ? value : `${headers[key]}, ${value}`;
  }
  if (cookies.length > 0) headers["set-cookie"] = cookies.join("\n");
  return headers;
}

/**
 * Routes the realm answers of a WebKit context through the rewrite above. The answers are not followed (maxRedirects 0), so each
 * Set-Cookie stays on the answer that sets it. The route covers every page of the context, a sign-in on a flow's own page included.
 */
export async function keepRealmCookiesOnHttp(context: BrowserContext): Promise<void> {
  await context.route(REALM_PATH, async (route: Route) => {
    const response = await route.fetch({ maxRedirects: 0 });
    const headers = answerHeadersOf(response.headersArray());
    const location = headers["location"];
    const status = response.status();
    if (status >= 300 && status < 400 && location !== undefined) {
      delete headers["location"];
      const target = new URL(location, route.request().url()).href;
      await route.fulfill({
        status: 200,
        headers: { ...headers, "content-type": "text/html; charset=utf-8" },
        body: bounceBodyOf(target),
      });
      return;
    }
    await route.fulfill({ status, headers, body: await response.body() });
  });
}
