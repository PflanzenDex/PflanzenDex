// @vitest-environment jsdom
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes, useLocation, useNavigationType } from "react-router";
import { type InitialEntry } from "react-router";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { AnnouncerProvider } from "@/shared/platform/announcer/announcer";
import { RouteFocus } from "@/shared/platform/routing/route-focus/route-focus";
import { pushedState } from "@/shared/patterns/navigation/pushed-page/pushed-page";
import { walkState } from "@/shared/patterns/navigation/walk/walk-order";
import { LayerHost } from "@/shared/patterns/responsive/layer-sheet/layer-sheet";
import {
  discardInput,
  keepEditing,
  question,
} from "@/shared/patterns/responsive/unsaved-input-dialog/unsaved-input-dialog.test-helpers";
import { swipeSideways } from "@/shared/patterns/elements/side-swipe/side-swipe.test-helpers";
import { setViewportWidth } from "@/shared/testing/viewport-mock";
import { WishlistPage } from "./wishlist-page";
import {
  candidate,
  fallback,
  list,
  response,
  token,
  withoutZone,
} from "./wishlist-page.test-helpers";

// US-QS-34: the neighbours of the wish page, walked in the order of the open wishes as the list showed them. The wish
// page has one inline form (the rename of a duplicate name), so a step asks before its typed text is dropped.

beforeAll(() => {
  Element.prototype.setPointerCapture ??= () => undefined;
  Element.prototype.releasePointerCapture ??= () => undefined;
});
beforeEach(() => {
  setViewportWidth(360);
  vi.spyOn(window, "scrollTo").mockImplementation(() => undefined);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const FIRST = candidate();
const SECOND = candidate({
  id: "w2",
  name: "Pilea peperomioides",
  german: "Ufopflanze",
  title: "Ufopflanze (Pilea peperomioides)",
  image: null,
});
/** The server puts the wish without a zone first here; the list shows it last, in its own section. */
const NO_ZONE = withoutZone("w3", "Lithops");
const duplicateOf = (w: { id: string; name: string; german: string | null; title: string }) => ({
  id: w.id,
  name: w.name,
  german: w.german,
  title: w.title,
});
const DATA = list([NO_ZONE, FIRST, SECOND], {
  duplicates: [duplicateOf(FIRST), duplicateOf(SECOND)],
  duplicateHint: { text: "Zwei Wünsche heißen gleich.", nextAction: "Benenne einen um." },
});

type Post = (path: string) => Promise<Response>;

/** The list and what the page reads; a POST goes to `post`. */
function server(post?: Post) {
  const fetchFn = vi.fn<typeof fetch>(async (url, init) => {
    const path = new URL(String(url)).pathname;
    if (init?.method === "POST" && post) return post(path);
    return path === "/wishes/candidates" ? response(200, DATA) : fallback(url);
  });
  vi.stubGlobal("fetch", fetchFn);
  return fetchFn;
}

const LIST = "/collection?view=wishlist";
const wish = (id: string) => `/collection/wish/${id}`;
const ORDER = ["w1", "w2", "w3"];
const opened = (id: string, order: readonly string[] = ORDER): InitialEntry => ({
  pathname: wish(id),
  state: walkState(order, pushedState()),
});

function Where() {
  const { pathname, search } = useLocation();
  const type = useNavigationType();
  return (
    <>
      <span data-testid="address">{`${pathname}${search}`}</span>
      <span data-testid="step">{type}</span>
    </>
  );
}

function show(at: InitialEntry[] = [LIST, opened("w1")]) {
  const page = <WishlistPage api="http://api" token={token} />;
  return render(
    <MemoryRouter initialEntries={at} initialIndex={at.length - 1}>
      <AnnouncerProvider>
        <LayerHost>
          <main id="inhalt">
            <RouteFocus titleOf={() => "Sammlung"} />
            <Routes>
              <Route path="/collection" element={page} />
              <Route path="/collection/wish/:pageId" element={page} />
            </Routes>
          </main>
        </LayerHost>
      </AnnouncerProvider>
      <Where />
    </MemoryRouter>,
  );
}

const address = () => screen.getByTestId("address").textContent;
const step = () => screen.getByTestId("step").textContent;
const heading = (name: string) => screen.findByRole("heading", { level: 1, name });
const next = () => screen.getByRole("button", { name: "Nächster Wunsch" });
const previous = () => screen.getByRole("button", { name: "Vorheriger Wunsch" });
const atEnd = (control: HTMLElement) => control.getAttribute("aria-disabled") === "true";
const noControls = () => {
  expect(screen.queryByRole("button", { name: "Nächster Wunsch" })).toBeNull();
  expect(screen.queryByRole("button", { name: "Vorheriger Wunsch" })).toBeNull();
};
const said = () =>
  [...document.querySelectorAll('[aria-live="polite"]')].map((node) => node.textContent).join(" ");
const row = (name: RegExp) => screen.findByRole("link", { name });
const renameField = () => screen.getByRole("textbox") as HTMLInputElement;
const text = (name: string) => screen.getByText(name);

describe("US-QS-34 the neighbours of the wish page", () => {
  it("US-QS-34 two controls lead through the open wishes in the order the list showed them", async () => {
    server();
    show([LIST]);
    await userEvent.click(await row(/Korbmarante/));
    await heading("Korbmarante");
    expect(atEnd(previous())).toBe(true);
    await userEvent.click(next());
    expect(address()).toBe(wish("w2"));
    await heading("Ufopflanze");
    await userEvent.click(next());
    await heading("Lithops");
    expect(atEnd(next())).toBe(true);
    await userEvent.click(previous());
    await heading("Ufopflanze");
  });

  it("US-QS-34 a step replaces the entry: one Back returns to the list, on the row of the last shown wish", async () => {
    server();
    show([LIST]);
    await userEvent.click(await row(/Korbmarante/));
    await heading("Korbmarante");
    await userEvent.click(next());
    await userEvent.click(next());
    expect(step()).toBe("REPLACE");
    await userEvent.click(screen.getByRole("button", { name: "Zurück zur Sammlung" }));
    expect(step()).toBe("POP");
    expect(address()).toBe(LIST);
    const last = await row(/Lithops/);
    await waitFor(() => expect(document.activeElement).toBe(last));
  });

  it("US-QS-34 at the ends the control that leads out is disabled and a swipe does nothing", async () => {
    server();
    show();
    await heading("Korbmarante");
    expect(atEnd(previous())).toBe(true);
    swipeSideways(text("Rang 1 von 2"), "right");
    await userEvent.click(previous());
    expect(address()).toBe(wish("w1"));
  });

  it("US-QS-34 a swipe sideways steps, and the live region says which wish shows", async () => {
    server();
    show();
    await heading("Korbmarante");
    swipeSideways(text("Rang 1 von 2"), "left");
    await heading("Ufopflanze");
    expect(address()).toBe(wish("w2"));
    await waitFor(() => expect(said()).toContain("Ufopflanze"));
    swipeSideways(text("Rang 2 von 2"), "right");
    await heading("Korbmarante");
  });

  it("US-QS-34 the focus stays on the control that stepped", async () => {
    server();
    show();
    await heading("Korbmarante");
    await userEvent.click(next());
    await heading("Ufopflanze");
    await waitFor(() => expect(document.activeElement).toBe(next()));
  });

  it("US-QS-34 a direct link has no controls and no swipe", async () => {
    server();
    show([wish("w1")]);
    await heading("Korbmarante");
    noControls();
    swipeSideways(text("Rang 1 von 2"), "left");
    expect(address()).toBe(wish("w1"));
  });

  it("US-QS-34 a neighbour that is not open any more says so and keeps the steps", async () => {
    server();
    show([LIST, opened("w1", ["w1", "gone", "w2"])]);
    await heading("Korbmarante");
    await userEvent.click(next());
    await screen.findByRole("heading", { level: 2, name: "Dieser Wunsch ist nicht offen" });
    expect(atEnd(previous())).toBe(false);
    await userEvent.click(next());
    await heading("Ufopflanze");
  });
});

describe("US-QS-34 typed input on the wish page", () => {
  const type = async () => {
    await heading("Korbmarante");
    const field = renameField();
    await userEvent.clear(field);
    await userEvent.type(field, "Neuer Name");
    return field;
  };

  /** "Weiter bearbeiten" after a control asked: the name stays, and the focus goes back to that control. */
  const keepAt = async (field: HTMLInputElement, control: () => HTMLElement) => {
    const dialog = await screen.findByRole("dialog", { name: "Eingabe verwerfen?" });
    await userEvent.click(within(dialog).getByRole("button", { name: "Weiter bearbeiten" }));
    await waitFor(() => expect(question()).toBeNull());
    expect(field.value).toBe("Neuer Name");
    await waitFor(() => expect(document.activeElement).toBe(control()));
  };

  it("US-QS-34 a step asks first: 'Weiter bearbeiten' keeps it, 'Eingabe verwerfen' steps to an untouched field", async () => {
    server();
    show();
    const field = await type();
    await userEvent.click(next());
    await keepAt(field, next);
    expect(address()).toBe(wish("w1"));
    await userEvent.click(next());
    await discardInput();
    await heading("Ufopflanze");
    expect(renameField().value).toBe("Pilea peperomioides");
    await userEvent.click(previous());
    await heading("Korbmarante");
    expect(question()).toBeNull();
    expect(renameField().value).toBe("Calathea orbifolia");
  });

  it("US-QS-34 a swipe asks too", async () => {
    server();
    show();
    const field = await type();
    swipeSideways(text("Rang 1 von 2"), "left");
    await keepEditing(field, "Neuer Name");
    expect(address()).toBe(wish("w1"));
    swipeSideways(text("Rang 1 von 2"), "left");
    await discardInput();
    await heading("Ufopflanze");
  });

  it("US-QS-34 an unchanged name asks nothing", async () => {
    server();
    show();
    await heading("Korbmarante");
    await userEvent.type(renameField(), "x");
    await userEvent.type(renameField(), "{Backspace}");
    await userEvent.click(next());
    await heading("Ufopflanze");
    expect(question()).toBeNull();
  });

  it.each(["Gekauft", "Wunsch verwerfen"])(
    "US-QS-34 '%s' asks before the typed name is dropped",
    async (action) => {
      const posted = vi.fn<Post>(async () =>
        response(200, { hint: { text: "Ok.", nextAction: "" } }),
      );
      server(posted);
      show();
      const field = await type();
      await userEvent.click(screen.getByRole("button", { name: action }));
      await keepAt(field, () => screen.getByRole("button", { name: action }));
      expect(posted).not.toHaveBeenCalled();
      await userEvent.click(screen.getByRole("button", { name: action }));
      await discardInput();
      await waitFor(() => expect(address()).toBe(LIST));
      expect(posted).toHaveBeenCalledOnce();
    },
  );
});

describe("US-QS-34 writes of one wish stay with it", () => {
  it("US-QS-34 a refused write of one wish does not show at its neighbour", async () => {
    server(async () => response(409, { error: { code: "wish.not_open", text: "raw" } }));
    show();
    await heading("Korbmarante");
    await userEvent.click(screen.getByRole("button", { name: "Gekauft" }));
    await screen.findByRole("alert");
    await userEvent.click(next());
    await heading("Ufopflanze");
    expect(screen.queryByRole("alert")).toBeNull();
    await userEvent.click(previous());
    await heading("Korbmarante");
    expect(screen.queryByRole("alert")).toBeNull();
    await waitFor(() => expect(document.activeElement).toBe(previous()));
  });

  it("US-QS-34 a write that answers after a step does not leave the neighbour's page", async () => {
    let answer: (response: Response) => void = () => undefined;
    server(() => new Promise<Response>((resolve) => (answer = resolve)));
    show();
    await heading("Korbmarante");
    await userEvent.click(screen.getByRole("button", { name: "Gekauft" }));
    await userEvent.click(next());
    await heading("Ufopflanze");
    answer(await response(200, { hint: { text: "Ist gekauft.", nextAction: "" } }));
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Gekauft" }).hasAttribute("disabled")).toBe(false),
    );
    expect(address()).toBe(wish("w2"));
    expect(screen.queryByText("Ist gekauft.")).toBeNull();
  });
});
