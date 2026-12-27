// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createQueryClient } from "../../../shared/data";
import { OfferForm } from "./offer-form";

const response = (status: number, body: unknown) =>
  Promise.resolve(new Response(JSON.stringify(body), { status }));
const token = async () => "tok";

/** Answers the preview with an open offer as soon as one was created, like the server does. */
function fakeServer() {
  let offered = false;
  const previews: boolean[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn<typeof fetch>(async (url, init) => {
      if (init?.method === "POST") {
        offered = true;
        return response(201, { id: "o1" });
      }
      if (new URL(String(url)).pathname !== "/offers/preview") return response(404, {});
      previews.push(offered);
      return response(200, {
        specimenName: "Haworthia",
        shared: true,
        health: { treatmentOpen: false, lastTreated: null },
        phase: null,
        offered,
        notice: "Manche Arten sind geschützt (CITES).",
      });
    }),
  );
  return previews;
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("US-SOZ-08 · US-QS-32 the offer form while its layer is leaving (issue 1696)", () => {
  it("US-SOZ-08 · US-QS-32 never says that there is an open offer already after its own success", async () => {
    const previews = fakeServer();
    const onCreated = vi.fn();
    const seen: string[] = [];
    const watch = new MutationObserver(() => {
      if (/schon ein offenes Angebot/.test(document.body.textContent ?? "")) seen.push("shown");
    });
    watch.observe(document.body, { childList: true, subtree: true, characterData: true });
    const user = userEvent.setup();
    // The host does not take the form away: it stands as it does while its layer slides out.
    render(
      <QueryClientProvider client={createQueryClient()}>
        <MemoryRouter>
          <OfferForm
            api="http://api"
            token={token}
            specimens={[{ id: "s1", name: "Haworthia", status: "plant" }]}
            onChanged={() => undefined}
            onCreated={onCreated}
          />
        </MemoryRouter>
      </QueryClientProvider>,
    );
    await user.selectOptions(screen.getByLabelText("Pflanze"), "s1");
    await screen.findByText("Keine Behandlung bekannt");
    await user.click(screen.getByRole("button", { name: "Angebot erstellen" }));
    await waitFor(() => expect(onCreated).toHaveBeenCalledOnce());
    // The preview was asked again and answered with the new offer.
    await waitFor(() => expect(previews).toContain(true));
    await new Promise((done) => setTimeout(done, 50));
    watch.disconnect();
    expect(seen).toEqual([]);
    const again = screen.getByRole("button", { name: "Angebot erstellen" });
    expect((again as HTMLButtonElement).disabled).toBe(true);
  });
});
