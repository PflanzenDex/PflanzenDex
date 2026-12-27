// @vitest-environment jsdom
import { act, cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import {
  MemoryRouter,
  Route,
  Routes,
  useLocation,
  useNavigate,
  useNavigationType,
  useParams,
  type NavigateFunction,
} from "react-router";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { LayerHost } from "@/shared/patterns/responsive/layer-sheet/layer-sheet";
import {
  closed,
  discardInput,
  keepEditing,
  question,
} from "@/shared/patterns/responsive/unsaved-input-dialog/unsaved-input-dialog.test-helpers";
import { setViewportWidth } from "@/shared/testing/viewport-mock";
import { SpeciesPage } from "./species-page";

const response = (status: number, body: unknown) =>
  Promise.resolve(new Response(JSON.stringify(body), { status }));
const species = {
  id: "a1",
  latinName: "Dracaena trifasciata",
  genus: "Dracaena",
  germanName: "Bogenhanf",
  synonyms: [],
  difficulty: 1,
  standardLevel: 2,
  growthMeasure: "height",
  etiolationSigns: "Blätter kippen.",
  successCriteria: "Aufrecht.",
  reviewStatus: "reviewed",
  own: false,
  version: 1,
};
const LAYER = "Art vorschlagen";

beforeAll(() => {
  Element.prototype.setPointerCapture ??= () => undefined;
  Element.prototype.releasePointerCapture ??= () => undefined;
});
beforeEach(() => setViewportWidth(360));
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

/** The server of the catalog; `refuse` answers a proposal with a duplicate of the existing species. */
function server(refuse = false) {
  vi.stubGlobal(
    "fetch",
    vi.fn<typeof fetch>(async (url, init) => {
      if (init?.method === "POST" && refuse)
        return response(409, {
          error: {
            code: "species.duplicate",
            text: "Diese Art gibt es schon.",
            details: [{ field: "latinName", code: "species.duplicate" }],
            data: { existing: species },
          },
        });
      if (init?.method === "POST") return response(201, species);
      if (new URL(String(url)).pathname === "/species") return response(200, { species: [] });
      return response(200, species);
    }),
  );
}

let go: NavigateFunction = () => undefined;
function Address() {
  go = useNavigate();
  const l = useLocation();
  return <p data-testid="address">{`${l.pathname}${l.search} ${useNavigationType()}`}</p>;
}
const address = () => screen.getByTestId("address").textContent;

const base = { api: "http://api", token: async () => "tok", onChoose: vi.fn() };
function ProfileRoute() {
  const { pageId } = useParams();
  return <SpeciesPage {...base} openId={pageId ?? null} tab="discover" />;
}

/** The catalog at `/discover` and the species page as the app routes them, with the proposal layer open. */
async function open() {
  render(
    <MemoryRouter initialEntries={["/discover?view=catalog"]}>
      <LayerHost>
        <Routes>
          <Route path="/discover" element={<SpeciesPage {...base} />} />
          <Route path="/discover/species/:pageId" element={<ProfileRoute />} />
        </Routes>
      </LayerHost>
      <Address />
    </MemoryRouter>,
  );
  await userEvent.click(await screen.findByRole("button", { name: LAYER }));
  const dialog = await screen.findByRole("dialog", { name: LAYER });
  const latin = within(dialog).getByLabelText(/Lateinischer Name/) as HTMLInputElement;
  return { dialog, latin };
}

async function toStepTwo(dialog: HTMLElement, latin: HTMLInputElement) {
  await userEvent.type(latin, "Dracaena trifasciata");
  await userEvent.selectOptions(within(dialog).getByLabelText(/Wachstumsmaß/), "height");
  await userEvent.click(within(dialog).getByRole("button", { name: "Weiter" }));
  await within(dialog).findByText(/Schritt 2 von 2/);
  return within(dialog).getByLabelText(/Vergeilungsanzeichen/) as HTMLTextAreaElement;
}

/** Both steps filled, then "Vorschlag sichern". */
async function send(dialog: HTMLElement, latin: HTMLInputElement) {
  await userEvent.type(await toStepTwo(dialog, latin), "x");
  await userEvent.type(within(dialog).getByLabelText(/Erfolgskriterien/), "y");
  await userEvent.selectOptions(await within(dialog).findByLabelText(/Schwierigkeit/), "1");
  await userEvent.selectOptions(within(dialog).getByLabelText(/Standard-Lichtzone/), "2");
  await userEvent.type(within(dialog).getByLabelText(/Lichtbedarf/), "15000");
  await userEvent.click(within(dialog).getByRole("button", { name: "Vorschlag sichern" }));
}

const escape = () => userEvent.keyboard("{Escape}");
const back = () => act(async () => void go(-1));

describe("US-QS-32 · SG-FORM-06 the proposal of a species asks before typed input is dropped", () => {
  it("US-QS-32 · SG-FORM-06 a typed name and Escape ask; Weiter bearbeiten keeps it", async () => {
    server();
    const { latin } = await open();
    await userEvent.type(latin, "Aloe");
    await escape();
    await keepEditing(latin, "Aloe");
    expect(address()).toContain("sheet=propose");
  });

  it("US-QS-32 · SG-FORM-06 a typed name and Abbrechen ask; Eingabe verwerfen closes", async () => {
    server();
    const { dialog, latin } = await open();
    await userEvent.type(latin, "Aloe");
    await userEvent.click(within(dialog).getByRole("button", { name: "Abbrechen" }));
    await discardInput();
    await closed(LAYER);
    expect(address()).toContain("/discover?view=catalog ");
  });

  it("US-QS-32 · SG-FORM-06 an untouched proposal closes without a question", async () => {
    server();
    await open();
    await escape();
    await closed(LAYER);
    expect(address()).toContain("/discover?view=catalog ");
  });

  it("US-QS-32 · SG-NAV-05 the system Back on step 2 goes to step 1 and asks nothing, the next Back asks", async () => {
    server();
    const { dialog, latin } = await open();
    await toStepTwo(dialog, latin);
    await back();
    expect(await within(dialog).findByText(/Schritt 1 von 2/)).toBeTruthy();
    expect(question()).toBeNull();
    await back();
    expect(await screen.findByRole("dialog", { name: "Eingabe verwerfen?" })).toBeTruthy();
  });

  it("US-QS-32 · SG-FORM-06 the existing species of a duplicate asks before it leaves; Verwerfen opens it", async () => {
    server(true);
    const { dialog, latin } = await open();
    await send(dialog, latin);
    const existing = await within(dialog).findByRole("button", { name: /Vorhandene Art ansehen/ });
    await userEvent.click(existing);
    await discardInput();
    expect(await screen.findByRole("heading", { name: "Bogenhanf" })).toBeTruthy();
    await closed(LAYER);
    expect(address()).toContain("/discover/species/a1 ");
    // No entry of the layer stays behind: one step back is the catalog.
    await back();
    expect(address()).toBe("/discover?view=catalog POP");
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("US-QS-32 · SG-FORM-06 a saved proposal opens its page without a question and leaves no entry", async () => {
    server();
    const { dialog, latin } = await open();
    await send(dialog, latin);
    expect(await screen.findByRole("heading", { name: "Bogenhanf" })).toBeTruthy();
    await closed(LAYER);
    await back();
    expect(address()).toBe("/discover?view=catalog POP");
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});
