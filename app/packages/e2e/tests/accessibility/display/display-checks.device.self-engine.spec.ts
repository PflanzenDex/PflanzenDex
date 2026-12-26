import { expect, test } from "@playwright/test";
import { SCREENS } from "../../../support/display/one-screen/register";
import { DEFAULT_DEVICES, ENGINE_DEVICES } from "../../../support/device-check/device";
import {
  cellCount,
  engineOf,
  parseFilters,
  runLimitOf,
  WEBKIT_CI_RUN_MS,
  type RawFilters,
} from "../../../support/device-check/device.filters";
import {
  summaryJson,
  summaryMarkdown,
  type RunMeta,
} from "../../../support/device-check/report.render";
import {
  cookieShapeOf,
  pageOf,
  signInFailureMessage,
  textOf,
} from "../../../support/display/one-screen/sign-in.diagnose";

// Self-tests of the device check (US-DEV-01, issue 2911): the browser engine. ENGINE picks Chromium (the default, the whole matrix)
// or WebKit (the iPhone 16 size only). Pure: no browser, no server. The other filters are in display-checks.device.self.spec.ts.

const SCREEN_IDS = SCREENS.map((s) => s.id);
const filtersOf = (raw: RawFilters) => parseFilters(raw, { screens: SCREEN_IDS, flows: [] });
const refusalOf = (raw: RawFilters): string => {
  try {
    filtersOf(raw);
  } catch (error) {
    return (error as Error).message;
  }
  return "";
};

test.describe("US-DEV-01 self-test: the engine of the run (issue 2911)", () => {
  test("US-DEV-01 a blank ENGINE is Chromium, and Chromium keeps the defaults of the matrix", () => {
    expect(engineOf(undefined)).toBe("chromium");
    expect(engineOf("   ")).toBe("chromium");
    const f = filtersOf({ DEVICE_CHECK_SCREEN: "today" });
    expect(f.engine).toBe("chromium");
    expect(f.devices).toEqual(DEFAULT_DEVICES);
  });

  test("US-DEV-01 ENGINE=webkit runs the iPhone 16 size only: one screen is 1 device x 2 themes x 1 text size = 2 cells", () => {
    const f = filtersOf({ DEVICE_CHECK_SCREEN: " today ", DEVICE_CHECK_ENGINE: "webkit" });
    expect(f.engine).toBe("webkit");
    expect(ENGINE_DEVICES.webkit.defaults).toEqual(["iphone16"]);
    expect(f.devices).toEqual(["iphone16"]);
    expect(cellCount(f)).toBe(2);
  });

  test("US-DEV-01 an unknown ENGINE is refused by name, with the closest engine and the valid values", () => {
    const message = refusalOf({ DEVICE_CHECK_SCREEN: "today", DEVICE_CHECK_ENGINE: "webkt" });
    expect(message).toContain('unknown engine "webkt"');
    expect(message).toContain('did you mean "webkit"');
    expect(message).toContain("the valid values are: chromium, webkit");
  });

  test("US-DEV-01 a list of engines is refused: one engine per run", () => {
    const message = refusalOf({
      DEVICE_CHECK_SCREEN: "today",
      DEVICE_CHECK_ENGINE: "chromium,webkit",
    });
    expect(message).toContain('unknown engine "chromium,webkit"');
  });

  test("US-DEV-01 WebKit refuses a device other than the iPhone 16 by name, and accepts DEVICE=iphone16", () => {
    const message = refusalOf({
      DEVICE_CHECK_SCREEN: "today",
      DEVICE_CHECK_ENGINE: "webkit",
      DEVICE_CHECK_DEVICE: "oneplus15r,iphone16",
    });
    expect(message).toContain("engine webkit runs only iphone16");
    expect(message).toContain('DEVICE "oneplus15r" is refused with webkit');
    expect(
      refusalOf({
        DEVICE_CHECK_SCREEN: "today",
        DEVICE_CHECK_ENGINE: "webkit",
        DEVICE_CHECK_DEVICE: "phone",
      }),
    ).toContain('DEVICE "phone" is refused with webkit');
    expect(
      filtersOf({
        DEVICE_CHECK_SCREEN: "today",
        DEVICE_CHECK_ENGINE: "webkit",
        DEVICE_CHECK_DEVICE: "iphone16",
      }).devices,
    ).toEqual(["iphone16"]);
  });
});

test.describe("US-DEV-01 self-test: the summaries name the engine (issue 2911)", () => {
  test("US-DEV-01 the Markdown and JSON summaries carry the engine of the run", () => {
    const meta: RunMeta = {
      startedAt: "2026-12-15T10-00-00",
      engine: "webkit",
      filters: "SCREEN=today",
      phone: "not asked",
      notes: [],
    };
    expect(summaryMarkdown([], meta)).toContain("Engine: webkit.");
    expect((JSON.parse(summaryJson([], meta)) as { engine: string }).engine).toBe("webkit");
  });
});

// US-DEV-01 (issue 2918): a sign-in the browser refuses ends by itself and says why; the log holds names, never a cookie value,
// a session code or a password.
test.describe("US-DEV-01 self-test: a sign-in the browser refuses (issue 2918)", () => {
  test("US-DEV-01 a Set-Cookie line shows the cookie name and the attribute names, never the value", () => {
    const shape = cookieShapeOf(
      "AUTH_SESSION_ID=s3cr3t-value; Path=/realms/pflanzendex/; Secure; HttpOnly; SameSite=None",
    );
    expect(shape).toBe("AUTH_SESSION_ID [Path, Secure, HttpOnly, SameSite]");
    expect(shape).not.toContain("s3cr3t");
  });

  test("US-DEV-01 a page is named by its address without the query and the fragment, where the session codes sit", () => {
    expect(
      pageOf(
        "http://localhost:18081/realms/pflanzendex/login-actions/authenticate?session_code=tok123&tab_id=x#frag",
      ),
    ).toBe("http://localhost:18081/realms/pflanzendex/login-actions/authenticate");
    expect(pageOf("about:blank")).toBe("about:");
    expect(pageOf("not an address")).toBe("(no page)");
  });

  test("US-DEV-01 the visible text is one line of at most 200 characters, and an empty page says so", () => {
    const text = textOf(`Cookie\n  not found  ${"x".repeat(300)}`);
    expect(text.startsWith("Cookie not found xxx")).toBe(true);
    expect(text.length).toBeLessThanOrEqual(203);
    expect(textOf("   \n ")).toBe("(empty)");
  });
});

test.describe("US-DEV-01 self-test: the message of a refused sign-in (issue 2918)", () => {
  test("US-DEV-01 the failure names the account, the step, the reason, the page, the cookies and the Set-Cookie lines", () => {
    const message = signInFailureMessage({
      account: "test2",
      step: "return to the app",
      cause: new Error("Timeout 45000ms exceeded.\nCall log:\n  waiting for url"),
      url: "http://localhost:18081/realms/pflanzendex/login-actions/authenticate?session_code=abc",
      text: "Cookie not found. Cookies are not enabled.",
      cookies: ["KEYCLOAK_IDENTITY_LEGACY"],
      setCookies: ["AUTH_SESSION_ID [Path, Secure, HttpOnly, SameSite]"],
    });
    expect(message).toContain(
      'Sign-in of test2 failed at "return to the app": Timeout 45000ms exceeded.',
    );
    expect(message).toContain(
      "Page: http://localhost:18081/realms/pflanzendex/login-actions/authenticate.",
    );
    expect(message).toContain('Visible text: "Cookie not found. Cookies are not enabled."');
    expect(message).toContain("Cookies held: KEYCLOAK_IDENTITY_LEGACY.");
    expect(message).toContain(
      "Set-Cookie seen: AUTH_SESSION_ID [Path, Secure, HttpOnly, SameSite].",
    );
    expect(message).not.toContain("session_code");
    expect(message).not.toContain("\n");
  });

  test("US-DEV-01 a failure with no cookie and no Set-Cookie line says none", () => {
    const message = signInFailureMessage({
      account: "test",
      step: "press the sign-in button",
      cause: "gone",
      url: "about:blank",
      text: "",
      cookies: [],
      setCookies: [],
    });
    expect(message).toContain('failed at "press the sign-in button": gone.');
    expect(message).toContain("Cookies held: none.");
    expect(message).toContain("Set-Cookie seen: none.");
    expect(message).toContain('Visible text: "(empty)".');
  });
});

test.describe("US-DEV-01 self-test: the time limit of a run (issue 2918)", () => {
  test("US-DEV-01 a WebKit run in CI ends by itself after 18 minutes, below the 25-minute job limit", () => {
    expect(runLimitOf("webkit", true)).toBe(WEBKIT_CI_RUN_MS);
    expect(WEBKIT_CI_RUN_MS).toBe(18 * 60_000);
    expect(WEBKIT_CI_RUN_MS).toBeLessThan(25 * 60_000);
  });

  test("US-DEV-01 a local run and a Chromium run have no run limit, so a full local matrix is not cut", () => {
    expect(runLimitOf("webkit", false)).toBe(0);
    expect(runLimitOf("chromium", true)).toBe(0);
    expect(runLimitOf("chromium", false)).toBe(0);
  });
});
