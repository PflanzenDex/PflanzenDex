import { expect, test } from "@playwright/test";
import {
  answerHeadersOf,
  bounceBodyOf,
  httpCookieOf,
} from "../../../support/display/one-screen/sign-in.webkit";

// Self-tests of the WebKit sign-in (US-DEV-01, issue 2918): the realm cookies and the redirect page that keep a sign-in over http
// working in WebKit. Pure (no servers); the device check runs them with the other self-tests (playwright.config.ts, testMatch).

test.describe("US-DEV-01 self-test: the realm cookies of a WebKit sign-in (issue 2918)", () => {
  test("US-DEV-01 a realm cookie loses Secure and takes SameSite=Lax, the other attributes stay", () => {
    expect(
      httpCookieOf(
        "AUTH_SESSION_ID=abc; Version=1; Path=/realms/pflanzendex/; SameSite=None; Secure; HttpOnly",
      ),
    ).toBe("AUTH_SESSION_ID=abc; Version=1; Path=/realms/pflanzendex/; SameSite=Lax; HttpOnly");
    expect(
      httpCookieOf("KC_STATE_CHECKER=x; Max-Age=60; Path=/; Secure; HttpOnly; SameSite=None"),
    ).toBe("KC_STATE_CHECKER=x; Max-Age=60; Path=/; HttpOnly; SameSite=Lax");
  });

  test("US-DEV-01 a cookie without Secure or SameSite=None is left as it is", () => {
    expect(httpCookieOf("KC_RESTART=y; Path=/realms/pflanzendex/; HttpOnly; SameSite=Lax")).toBe(
      "KC_RESTART=y; Path=/realms/pflanzendex/; HttpOnly; SameSite=Lax",
    );
  });
});

test.describe("US-DEV-01 self-test: the answer headers of a WebKit sign-in (issue 2918)", () => {
  test("US-DEV-01 the length and the encoding of the original answer are dropped, the cookies rewritten, repeated headers joined", () => {
    expect(
      answerHeadersOf([
        { name: "Content-Length", value: "1234" },
        { name: "Content-Encoding", value: "gzip" },
        { name: "Content-Type", value: "text/html" },
        { name: "Set-Cookie", value: "KC_RESTART=y; Path=/; Secure; SameSite=None" },
        { name: "Set-Cookie", value: "AUTH_SESSION_ID=z; Path=/; Secure; HttpOnly; SameSite=None" },
        { name: "Cache-Control", value: "no-store" },
        { name: "Cache-Control", value: "private" },
      ]),
    ).toEqual({
      "content-type": "text/html",
      "set-cookie":
        "KC_RESTART=y; Path=/; SameSite=Lax\nAUTH_SESSION_ID=z; Path=/; HttpOnly; SameSite=Lax",
      "cache-control": "no-store, private",
    });
  });
});

test.describe("US-DEV-01 self-test: the redirect page of a WebKit sign-in (issue 2918)", () => {
  test("US-DEV-01 the redirect page moves to the target with its query and cannot end the script early", () => {
    const body = bounceBodyOf("http://localhost:56874/?code=a&state=b</script>");
    expect(body).toContain(
      'location.replace("http://localhost:56874/?code=a&state=b\\u003c/script>");',
    );
    expect(body.endsWith("</script>")).toBe(true);
    expect(body.split("</script>")).toHaveLength(2);
  });
});
