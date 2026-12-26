import type { Page } from "@playwright/test";

// What a sign-in the browser refused looks like (issue 2918, US-DEV-01): the step, the page, the cookies by name and the Set-Cookie
// headers by their name and attribute names. A value, a session code and a password never reach the log. Pure, apart from the
// listener of watchSetCookies, so the self-tests of display-checks.device.self-engine.spec.ts check the text.

const MAX_SET_COOKIES = 12;
const MAX_TEXT = 200;

/** The name and the attribute names of one Set-Cookie header, as `NAME [Attribute, ...]`: the value is never printed. */
export function cookieShapeOf(setCookie: string): string {
  const [pair = "", ...attributes] = setCookie.split(";");
  const name = pair.split("=")[0]?.trim() || "(no name)";
  const names = attributes.map((attribute) => attribute.split("=")[0]?.trim() ?? "");
  return `${name} [${names.filter((attribute) => attribute !== "").join(", ")}]`;
}

/** An address without its query and fragment: the session codes of the sign-in sit there. */
export function pageOf(url: string): string {
  try {
    const address = new URL(url);
    if (address.origin === "null") return address.protocol;
    return `${address.origin}${address.pathname}`;
  } catch {
    return "(no page)";
  }
}

/** The visible text of a page as one line, cut to 200 characters; an empty page says so. */
export function textOf(text: string): string {
  const flat = text.replace(/\s+/g, " ").trim();
  if (flat === "") return "(empty)";
  return flat.length > MAX_TEXT ? `${flat.slice(0, MAX_TEXT)}...` : flat;
}

interface SignInFacts {
  account: string;
  /** The step that failed, in words: "submit the sign-in form". */
  step: string;
  cause: unknown;
  url: string;
  text: string;
  /** The names of the cookies the context holds, never their values. */
  cookies: readonly string[];
  /** The Set-Cookie lines the responses gave (`cookieShapeOf`), oldest first. */
  setCookies: readonly string[];
}

/** The one-line message of a refused sign-in: the step and the reason, the page, the text, the cookies by name. */
export function signInFailureMessage(facts: SignInFacts): string {
  const raw = facts.cause instanceof Error ? facts.cause.message : String(facts.cause);
  const reason = (raw.split("\n")[0] ?? "").replace(/\.$/, "");
  const names = (items: readonly string[]) => (items.length ? items.join(", ") : "none");
  return [
    `Sign-in of ${facts.account} failed at "${facts.step}": ${reason}.`,
    `Page: ${pageOf(facts.url)}.`,
    `Visible text: "${textOf(facts.text)}".`,
    `Cookies held: ${names(facts.cookies)}.`,
    `Set-Cookie seen: ${names(facts.setCookies.slice(-MAX_SET_COOKIES))}.`,
  ].join(" ");
}

// The files of the build set no cookie, and reading the headers of a response is a call to the browser of its own (issue 3309).
const STATIC_FILES: ReadonlySet<string> = new Set(["script", "stylesheet", "font", "image"]);

/**
 * Collects the Set-Cookie headers of every page and data response of the page, by `cookieShapeOf`, in the order they came. The list fills while
 * the sign-in runs; a failure reads it when it ends.
 */
export function watchSetCookies(page: Page): string[] {
  const seen: string[] = [];
  page.on("response", (response) => {
    if (STATIC_FILES.has(response.request().resourceType())) return;
    const where = pageOf(response.url());
    response
      .headersArray()
      .then((headers) => {
        for (const header of headers) {
          if (header.name.toLowerCase() === "set-cookie")
            seen.push(`${cookieShapeOf(header.value)} from ${where}`);
        }
      })
      .catch(() => undefined);
  });
  return seen;
}
