// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClientProvider } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createQueryClient } from "../../../shared/data";
import { filledIn, hasOwnBorder, isTinted } from "@/shared/ui/button.roles";
import { Subscriptions } from "./subscriptions";
import { expectOneLoadingStatus } from "@/shared/ui/skeleton.loading-contract";
import table from "../../monitoring.de.json";
import { SubscriptionsSkeleton } from "./subscriptions.skeleton";
import { hasErrorMark } from "@/shared/testing/refusal-mark";

const response = (status: number, body: unknown) =>
  Promise.resolve(new Response(JSON.stringify(body), { status }));
const token = async () => "tok";

function fakeServer(endpoints: string[]) {
  const removed: unknown[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn<typeof fetch>(async (_url, init) => {
      if (init?.method === "DELETE") {
        const { endpoint } = JSON.parse(String(init.body)) as { endpoint: string };
        removed.push(endpoint);
        endpoints.splice(endpoints.indexOf(endpoint), 1);
        return response(200, { removed: true });
      }
      return response(200, { subscriptions: endpoints.map((endpoint) => ({ endpoint })) });
    }),
  );
  return removed;
}
const show = () =>
  render(
    <QueryClientProvider client={createQueryClient()}>
      <Subscriptions api="http://api" token={token} />
    </QueryClientProvider>,
  );
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("US-MON-08 push subscription management", () => {
  it("US-MON-08 says that no browser is registered and that push sending is not set up yet", async () => {
    fakeServer([]);
    show();
    expect(await screen.findByText("Kein Browser ist für Push angemeldet.")).toBeTruthy();
    expect(screen.getByText(/noch nicht eingerichtet/)).toBeTruthy();
  });

  it("US-MON-08 lists the browsers and removes one", async () => {
    const removed = fakeServer(["https://push.example/abc", "https://other.example/def"]);
    const user = userEvent.setup();
    show();
    await user.click(
      await screen.findByRole("button", { name: "Browser über push.example abmelden" }),
    );
    expect((await screen.findByRole("status")).textContent).toBe("Browser abgemeldet.");
    expect(removed).toEqual(["https://push.example/abc"]);
    expect(screen.queryByText("Browser über push.example")).toBeNull();
    expect(screen.getByText("Browser über other.example")).toBeTruthy();
  });

  it("US-QS-32 · SG-BTN-02 each browser row has one tinted 'Abmelden' without a border, and the list has no filled button", async () => {
    fakeServer(["https://push.example/abc", "https://other.example/def"]);
    const { container } = show();
    const buttons = await screen.findAllByRole("button", { name: /abmelden$/ });
    expect(buttons).toHaveLength(2);
    for (const button of buttons) {
      expect(button.textContent).toBe("Abmelden");
      expect(isTinted(button)).toBe(true);
      expect(hasOwnBorder(button)).toBe(false);
    }
    expect(filledIn(container)).toEqual([]);
  });
});

describe("US-QS-14 issue 1697 · the push devices show their shaped skeleton once", () => {
  it("US-QS-14 issue 1697 · a slow load shows one status with the loading text, and nothing before the delay", () =>
    expectOneLoadingStatus(
      <SubscriptionsSkeleton label={table["subscriptions.loading"]} />,
      table["subscriptions.loading"],
    ));
});

describe("US-QS-32 · SG-STATE-03 a refused removal of a browser", () => {
  it("US-QS-32 · SG-STATE-03 is the error notice with its mark", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>(async (_url, init) =>
        init?.method === "DELETE"
          ? response(500, { error: { code: "internal", text: "x" } })
          : response(200, { subscriptions: [{ endpoint: "https://push.example/abc" }] }),
      ),
    );
    const user = userEvent.setup();
    show();
    await user.click(
      await screen.findByRole("button", { name: "Browser über push.example abmelden" }),
    );
    expect(hasErrorMark(await screen.findByRole("alert"))).toBe(true);
  });
});
