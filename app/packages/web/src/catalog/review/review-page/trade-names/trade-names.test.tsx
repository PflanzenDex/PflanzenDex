// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ERROR_TEXTS } from "@pflanzendex/core";
import { setViewportWidth } from "@/shared/testing/viewport-mock";
import {
  NOW,
  decidedList,
  entry,
  list,
  response,
  server,
  token,
  tradeName,
} from "../../review.test-helpers";
import { ReviewPage } from "../review-page";

const show = () =>
  render(
    <MemoryRouter initialEntries={["/review"]}>
      <ReviewPage api="http://api" token={token} now={() => NOW} />
    </MemoryRouter>,
  );

const SECTION = "Vorschläge für Handelsnamen";
const card = (name = "Thai Constellation Gold") => screen.findByRole("article", { name });
const reasonInput = (article: HTMLElement) =>
  within(article).getByRole("textbox", { name: "Grund für die Zurückweisung" });
const button = (article: HTMLElement, name: string) =>
  within(article).getByRole<HTMLButtonElement>("button", { name });

beforeEach(() => setViewportWidth(360));
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("US-VAR-01 the Prüfliste holds the open trade-name proposals", () => {
  it("US-VAR-01 a proposal shows the entry, the proposed name, where it is known from and its age", async () => {
    server(list([], 0), undefined, decidedList([]), [tradeName()]);
    show();
    const article = await card();
    expect(within(article).getByText("Monstera deliciosa 'Thai Constellation'")).toBeTruthy();
    expect(within(article).getByText("Etikett im Gartencenter")).toBeTruthy();
    expect(within(article).getByText("vor 2 Tagen", { exact: false })).toBeTruthy();
    expect(screen.getByRole("region", { name: SECTION })).toBeTruthy();
    // The page must not say that nothing waits while a name does.
    expect(screen.queryByText("Keine offenen Vorschläge")).toBeNull();
  });

  it("US-VAR-01 species cases and trade names stand side by side; other corrections are not listed here", async () => {
    server(list([entry()]), undefined, decidedList([]), [
      tradeName(),
      tradeName({ id: "f1", field: "germanName", proposedValue: "Fensterblatt" }),
    ]);
    show();
    await card();
    expect(screen.getByRole("link", { name: /Echeveria elegans/ })).toBeTruthy();
    expect(screen.queryByText("Fensterblatt")).toBeNull();
  });

  it("US-VAR-01 a duplicate hint names the entries that hold the name already", async () => {
    server(list([], 0), undefined, decidedList([]), [
      tradeName({
        duplicates: [{ speciesId: "s2", latinName: "Monstera deliciosa 'Albo Variegata'" }],
      }),
    ]);
    show();
    const article = await card();
    expect(article.textContent).toContain(
      "Diesen Namen führt schon: Monstera deliciosa 'Albo Variegata'.",
    );
  });

  it("US-VAR-01 approving sends accept, the proposal leaves the list and the page says so", async () => {
    const { posts } = server(list([], 0), undefined, decidedList([]), [tradeName()]);
    const user = userEvent.setup();
    show();
    await user.click(button(await card(), "Freigeben"));
    expect(await screen.findByText("Keine offenen Vorschläge")).toBeTruthy();
    expect(posts.map((p) => p.path)).toEqual(["/catalog/corrections/t1/accept"]);
    expect(screen.queryByRole("article")).toBeNull();
    expect(screen.getAllByText("„Thai Constellation Gold“ ist freigegeben.")).not.toHaveLength(0);
  });

  it("US-VAR-01 rejecting needs a reason, which the proposer will see", async () => {
    const { posts } = server(list([], 0), undefined, decidedList([]), [tradeName()]);
    const user = userEvent.setup();
    show();
    const article = await card();
    expect(button(article, "Zurückweisen").disabled).toBe(true);
    await user.type(reasonInput(article), "  Kein Beleg für den Namen  ");
    await user.click(button(article, "Zurückweisen"));
    await screen.findByText("Keine offenen Vorschläge");
    expect(posts[0]).toMatchObject({
      path: "/catalog/corrections/t1/reject",
      body: { reason: "Kein Beleg für den Namen" },
    });
  });

  it.each(["correction.name_taken", "correction.no_change"] as const)(
    "US-VAR-01 an accept refused with %s shows its text at the proposal, which stays open",
    async (code) => {
      server(
        list([], 0),
        () => response(409, { error: { code, text: ERROR_TEXTS[code] } }),
        decidedList([]),
        [tradeName()],
      );
      const user = userEvent.setup();
      show();
      const article = await card();
      await user.type(reasonInput(article), "Notiz");
      await user.click(button(article, "Freigeben"));
      expect(await within(article).findByText(ERROR_TEXTS[code])).toBeTruthy();
      expect((reasonInput(article) as HTMLTextAreaElement).value).toBe("Notiz");
    },
  );

  it("US-VAR-01 names that fail to load are said with a retry, and the page does not claim to be empty", async () => {
    const { fetchFn } = server(list([], 0), undefined, decidedList([]), [tradeName()]);
    const answer = fetchFn.getMockImplementation() as typeof fetch;
    let fail = true;
    fetchFn.mockImplementation(async (url, init) =>
      fail && new URL(String(url)).pathname === "/catalog/corrections"
        ? response(500, { error: { code: "internal.unexpected", text: "Fehler" } })
        : answer(url, init),
    );
    const user = userEvent.setup();
    show();
    expect(
      await screen.findByText("Die Vorschläge für Handelsnamen konnten nicht geladen werden."),
    ).toBeTruthy();
    expect(screen.queryByText("Keine offenen Vorschläge")).toBeNull();
    fail = false;
    await user.click(screen.getByRole("button", { name: "Erneut laden" }));
    expect(await card()).toBeTruthy();
  });

  it("US-VAR-01 the decided cases have no trade-name section", async () => {
    server(list([], 0), undefined, decidedList([]), [tradeName()]);
    const user = userEvent.setup();
    show();
    await card();
    await user.click(screen.getByRole("button", { name: "Entschieden" }));
    expect(await screen.findByText("Noch nichts entschieden")).toBeTruthy();
    expect(screen.queryByRole("region", { name: SECTION })).toBeNull();
  });
});
