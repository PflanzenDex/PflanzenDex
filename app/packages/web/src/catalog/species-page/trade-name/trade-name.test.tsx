// @vitest-environment jsdom
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes, useParams } from "react-router";
import { ERROR_TEXTS } from "@pflanzendex/core";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { SpeciesView } from "../../species-api";
import { SpeciesPage } from "../species-page";

// US-VAR-01 (issue 3440): the keeper proposes a trade name on the page of an approved cultivar entry.

const json = (status: number, body: unknown) =>
  Promise.resolve(new Response(JSON.stringify(body), { status }));

const cultivar = {
  id: "c1",
  latinName: "Monstera deliciosa 'Thai Constellation'",
  genus: "Monstera",
  epithet: "deliciosa",
  cultivar: "Thai Constellation",
  germanName: null,
  englishName: null,
  synonyms: [],
  familyGerman: null,
  familyLatin: null,
  difficulty: null,
  standardLevel: 3,
  lightDemandLux: null,
  softLeaf: false,
  dormancyFrom: null,
  dormancyUntil: null,
  locationHint: null,
  growthMeasure: "height",
  etiolationSigns: "Lange Triebe.",
  wateringHint: null,
  substrate: null,
  pruning: null,
  growthHacks: null,
  successCriteria: "Aufrecht.",
  botanicalStory: null,
  source: null,
  reviewStatus: "curated",
  tradeNames: ["Thai Con"],
  parentSpecies: { id: "p1", latinName: "Monstera deliciosa" },
  createdBy: "operator",
  version: 1,
} as unknown as SpeciesView;

/** One proposal of the keeper, as `GET /catalog/corrections/mine` answers it. */
const proposal = (over: Record<string, unknown> = {}) => ({
  id: "k1",
  speciesId: "c1",
  latinName: cultivar.latinName,
  field: "tradeName",
  oldValue: null,
  proposedValue: "Thai Constellation Gold",
  reason: "Etikett im Gartencenter",
  source: null,
  status: "open",
  createdAt: "2027-01-01T10:00:00Z",
  decidedAt: null,
  decisionReason: null,
  ...over,
});

type Post = { path: string; body: Record<string, unknown> };

function server(
  opts: {
    species?: SpeciesView;
    mine?: () => Promise<Response>;
    send?: () => Promise<Response>;
    /** What the keeper's list holds once a proposal was sent. */
    after?: unknown[];
  } = {},
) {
  const posts: Post[] = [];
  const gets: string[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn<typeof fetch>(async (url, init) => {
      const path = new URL(String(url)).pathname;
      if (init?.method === "POST") {
        posts.push({ path, body: JSON.parse(String(init.body)) as Record<string, unknown> });
        return opts.send ? opts.send() : json(201, proposal());
      }
      gets.push(path);
      if (path === "/catalog/corrections/mine") {
        if (opts.mine) return opts.mine();
        return json(200, posts.length > 0 ? (opts.after ?? [proposal()]) : []);
      }
      return json(200, opts.species ?? cultivar);
    }),
  );
  return { posts, gets };
}

function Keeper() {
  const { pageId } = useParams();
  return (
    <SpeciesPage
      api="http://api"
      token={async () => "tok"}
      onChoose={vi.fn()}
      openId={pageId ?? null}
      tab="discover"
    />
  );
}

const show = () =>
  render(
    <MemoryRouter initialEntries={["/discover/species/c1"]}>
      <Routes>
        <Route path="/discover/species/:pageId" element={<Keeper />} />
      </Routes>
    </MemoryRouter>,
  );

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const opener = () => screen.findByRole("button", { name: "Handelsnamen vorschlagen" });
const layer = () => screen.findByRole("dialog", { name: "Handelsnamen vorschlagen" });
const send = async () =>
  userEvent.click(within(await layer()).getByRole("button", { name: "Vorschlag sichern" }));
const name = async () => within(await layer()).getByRole("textbox", { name: "Handelsname" });
const reason = async () =>
  within(await layer()).getByRole("textbox", { name: "Woher kennst du den Namen?" });
const fill = async (value: string, why: string) => {
  await userEvent.type(await name(), value);
  await userEvent.type(await reason(), why);
};

describe("US-VAR-01 the species page of an approved cultivar", () => {
  it("US-VAR-01 offers to propose a trade name, beside the species it belongs to", async () => {
    server();
    show();
    const button = await opener();
    expect(button.getAttribute("aria-haspopup")).toBe("dialog");
    expect(button.getAttribute("aria-expanded")).toBe("false");
    expect(screen.getByRole("link", { name: /Monstera deliciosa/ })).toBeTruthy();
    expect(screen.queryByRole("heading", { name: "Deine Namensvorschläge" })).toBeNull();
  });

  it("US-VAR-01 a plain species offers no proposal and asks for none", async () => {
    const { gets } = server({
      species: { ...cultivar, cultivar: null, tradeNames: [], parentSpecies: undefined },
    } as never);
    show();
    await screen.findByRole("heading", { name: /Monstera/ });
    expect(screen.queryByRole("button", { name: "Handelsnamen vorschlagen" })).toBeNull();
    expect(gets).not.toContain("/catalog/corrections/mine");
  });

  it("US-VAR-01 a cultivar entry that is not approved yet offers none", async () => {
    const { gets } = server({ species: { ...cultivar, reviewStatus: "proposal" } });
    show();
    await screen.findByRole("heading", { name: /Monstera/ });
    expect(screen.queryByRole("button", { name: "Handelsnamen vorschlagen" })).toBeNull();
    expect(gets).not.toContain("/catalog/corrections/mine");
  });
});

describe("US-VAR-01 the form of a trade-name proposal", () => {
  it("US-VAR-01 asks for the name and where it is known from, and sends nothing without them", async () => {
    const { posts } = server();
    show();
    await userEvent.click(await opener());
    await send();
    const dialog = await layer();
    expect(await within(dialog).findByText("Gib den Handelsnamen ein.")).toBeTruthy();
    expect(within(dialog).getByText("Sag, woher du den Namen kennst.")).toBeTruthy();
    expect(posts).toHaveLength(0);
  });

  it("US-VAR-01 refuses a name without a letter or a digit before anything is sent", async () => {
    const { posts } = server();
    show();
    await userEvent.click(await opener());
    await fill("!!!", "Aus einem Shop");
    await send();
    expect(
      await screen.findByText("Der Name braucht mindestens einen Buchstaben oder eine Ziffer."),
    ).toBeTruthy();
    expect(posts).toHaveLength(0);
  });

  it("US-VAR-01 stores the proposal as open: the entry keeps its names and the keeper sees it waiting", async () => {
    const { posts } = server();
    show();
    await userEvent.click(await opener());
    await fill("  Thai Constellation Gold ", "Etikett im Gartencenter");
    await send();
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(posts).toEqual([
      {
        path: "/catalog/corrections",
        body: {
          speciesId: "c1",
          field: "tradeName",
          value: "Thai Constellation Gold",
          reason: "Etikett im Gartencenter",
        },
      },
    ]);
    const list = await screen.findByRole("region", { name: "Deine Namensvorschläge" });
    expect(within(list).getByText("Thai Constellation Gold")).toBeTruthy();
    expect(within(list).getByText("Wartet auf Prüfung")).toBeTruthy();
    expect(screen.getByText("Auch verkauft als Thai Con")).toBeTruthy();
  });

  it.each(["correction.duplicate_open", "correction.no_change"] as const)(
    "US-VAR-01 a refused send (%s) keeps the input and says why by its code",
    async (code) => {
      server({ send: () => json(409, { error: { code, text: "intern" } }) });
      show();
      await userEvent.click(await opener());
      await fill("Thai Con", "Etikett");
      await send();
      const dialog = await layer();
      expect(await within(dialog).findByText(ERROR_TEXTS[code])).toBeTruthy();
      expect(((await name()) as HTMLInputElement).value).toBe("Thai Con");
      expect(((await reason()) as HTMLTextAreaElement).value).toBe("Etikett");
    },
  );
});

describe("US-VAR-01 my proposals on the page", () => {
  const section = () => screen.findByRole("region", { name: "Deine Namensvorschläge" });

  it("US-VAR-01 a rejected proposal shows the reviewer's reason", async () => {
    server({
      mine: () =>
        json(200, [
          proposal({
            status: "rejected",
            decisionReason: "Das ist ein Handelsname einer anderen.",
          }),
        ]),
    });
    show();
    const list = await section();
    expect(within(list).getByText("Zurückgewiesen")).toBeTruthy();
    expect(within(list).getByText(/Das ist ein Handelsname einer anderen\./)).toBeTruthy();
  });

  it("US-VAR-01 shows only this entry's open and rejected trade names", async () => {
    server({
      mine: () =>
        json(200, [
          proposal({ id: "a", proposedValue: "Mein Name" }),
          proposal({ id: "b", proposedValue: "Anderer Eintrag", speciesId: "c2" }),
          proposal({ id: "c", proposedValue: "Deutscher Name", field: "germanName" }),
          proposal({ id: "d", proposedValue: "Angenommen", status: "accepted" }),
          proposal({ id: "e", proposedValue: "Zurückgezogen", status: "withdrawn" }),
        ]),
    });
    show();
    const list = await section();
    expect(within(list).getByText("Mein Name")).toBeTruthy();
    for (const other of ["Anderer Eintrag", "Deutscher Name", "Angenommen", "Zurückgezogen"])
      expect(within(list).queryByText(other)).toBeNull();
  });

  it("US-VAR-01 says when the proposals could not be loaded and loads them again on request", async () => {
    let calls = 0;
    server({
      mine: () =>
        ++calls === 1
          ? json(500, { error: { code: "internal", text: "intern" } })
          : json(200, [proposal()]),
    });
    show();
    expect(await screen.findByText("Deine Vorschläge konnten nicht geladen werden.")).toBeTruthy();
    expect(await opener()).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Erneut laden" }));
    expect(within(await section()).getByText("Thai Constellation Gold")).toBeTruthy();
  });
});
