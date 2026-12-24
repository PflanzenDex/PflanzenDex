// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Account } from "@/account";
import { SectionContent } from "./account-sections";

const LOADING = "Erfolge und Rückblick werden geladen …";
const account = { id: "a1" } as Account;

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

/** Answers the achievement settings with `settings` and every other request with 404; returns the asked paths. */
function server(settings: () => Promise<Response>) {
  const asked: string[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn<typeof fetch>(async (url) => {
      const path = new URL(String(url)).pathname;
      asked.push(path);
      return path === "/achievements/settings" ? settings() : json(404, {});
    }),
  );
  return asked;
}

const show = () =>
  render(
    <MemoryRouter>
      <SectionContent
        section="achievements"
        api="http://api"
        token={async () => "tok"}
        account={account}
      />
    </MemoryRouter>,
  );

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("US-QS-32 · issue 3207 the section 'Erfolge und Rückblick' and its setting", () => {
  it("US-QS-32 · issue 3207 says that it loads while the achievement settings are on their way", async () => {
    server(() => new Promise<Response>(() => {}));
    show();
    const status = await screen.findByRole("status", undefined, { timeout: 2000 });
    expect(status.textContent).toBe(LOADING);
    expect(screen.getAllByRole("status")).toHaveLength(1);
  });

  it("US-QS-32 · P-10 · issue 3207 settings that cannot be loaded show the error with 'Erneut versuchen', which loads them again", async () => {
    let fails = true;
    const asked = server(async () =>
      fails
        ? json(500, { error: { code: "server.error", text: "x" } })
        : json(200, { calmMode: false }),
    );
    show();
    const retry = await screen.findByRole("button", { name: "Erneut versuchen" });
    expect(asked).toEqual(["/achievements/settings"]);
    fails = false;
    await userEvent.click(retry);
    await waitFor(() => expect(asked).toContain("/achievements"));
  });

  it("US-ACH-08 · issue 3207 calm mode shows no game part and asks for none", async () => {
    const asked = server(async () => json(200, { calmMode: true }));
    const { container } = show();
    await waitFor(() => expect(asked).toEqual(["/achievements/settings"]));
    await waitFor(() => expect(container.textContent).toBe(""));
    expect(asked).toEqual(["/achievements/settings"]);
  });
});
