// @vitest-environment jsdom
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Suspense, lazy, useEffect } from "react";
import {
  Link,
  MemoryRouter,
  Navigate,
  Route,
  Routes,
  useLocation,
  useNavigate,
  useSearchParams,
} from "react-router";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { AnnouncerProvider } from "@/shared/platform/announcer/announcer";
import { LIST_PARTS, type ListPart } from "@/shared/patterns/responsive/entry-list/paging/address";
import { RouteFocus } from "./route-focus";
import { createFocusMover } from "./focus-moves";
import { quietFrom } from "./quiet-steps";
import { mainHeading } from "./view-start";

afterEach(() => {
  cleanup();
  document.title = "";
});

const TITLES: Record<string, string> = { "/": "Erste", "/b": "Zweite", "/slow": "Langsame" };
const titleOf = (pathname: string) => `${TITLES[pathname] ?? "Ohne"} – PflanzenDéx`;

/** A page that shows its heading only after it has "loaded", like a lazy page behind a skeleton. */
const Slow = lazy(async () => {
  await new Promise((r) => setTimeout(r, 30));
  return { default: () => <h1>Langsame Seite</h1> };
});

function First() {
  const navigate = useNavigate();
  return (
    <>
      <h1>Erste Seite</h1>
      <button type="button" onClick={() => void navigate("/b")}>
        Öffnen
      </button>
    </>
  );
}

function Second() {
  const navigate = useNavigate();
  return (
    <>
      <h1>Zweite Seite</h1>
      <button type="button" onClick={() => void navigate(-1)}>
        Zurück
      </button>
    </>
  );
}

function Harness() {
  return (
    <>
      <nav>
        <Link to="/">Erste</Link>
        <Link to="/b">Zweite</Link>
        <Link to="/slow">Langsame</Link>
        <Link to="/none">Ohne</Link>
        <Link to="/?sheet=zones">Mit Ebene</Link>
        <Link to="/?from=6">Mit Seite</Link>
      </nav>
      <main id="inhalt" tabIndex={-1}>
        <RouteFocus titleOf={titleOf} />
        <Suspense fallback={<p>Lädt</p>}>
          <Routes>
            <Route path="/" element={<First />} />
            <Route path="/b" element={<Second />} />
            <Route path="/slow" element={<Slow />} />
            <Route path="/none" element={<p>Ohne Überschrift</p>} />
          </Routes>
        </Suspense>
      </main>
    </>
  );
}

const view = () =>
  render(
    <AnnouncerProvider>
      <MemoryRouter initialEntries={["/"]}>
        <Harness />
      </MemoryRouter>
    </AnnouncerProvider>,
  );

describe("US-QS-19 · RouteFocus leaves layers and pages alone (US-QS-15)", () => {
  it("US-QS-19 opening a layer or turning a page does not move the focus to the heading", async () => {
    view();
    const link = screen.getByRole("link", { name: "Erste" });
    link.focus();
    await userEvent.click(screen.getByRole("link", { name: "Mit Ebene" }));
    await userEvent.click(screen.getByRole("link", { name: "Mit Seite" }));
    await new Promise((r) => setTimeout(r, 60));
    expect(document.activeElement).not.toBe(screen.getByRole("heading", { level: 1 }));
    expect(document.title).toBe("Erste – PflanzenDéx");
  });
});

describe("FR-BES-23 · RouteFocus and the first entry of a list (issue 1492)", () => {
  function Convert() {
    const navigate = useNavigate();
    return (
      <button type="button" onClick={() => void navigate("/?from=6", { replace: true })}>
        Umrechnen
      </button>
    );
  }

  it("FR-BES-23 an old page address converted to its first entry (?page=2 to ?from=6) moves no focus", async () => {
    render(
      <MemoryRouter initialEntries={["/?page=2"]}>
        <AnnouncerProvider>
          <main id="inhalt" tabIndex={-1}>
            <RouteFocus titleOf={titleOf} />
            <h1>Erste Seite</h1>
            <Convert />
          </main>
        </AnnouncerProvider>
      </MemoryRouter>,
    );
    const button = screen.getByRole("button", { name: "Umrechnen" });
    button.focus();
    await userEvent.click(button);
    await new Promise((r) => setTimeout(r, 50));
    expect(document.activeElement).toBe(button);
  });
});

describe("US-QS-09 · RouteFocus (2.4.2, 2.4.3)", () => {
  it("US-QS-09 sets the German page title of the view, without stealing the focus on first load", () => {
    view();
    expect(document.title).toBe("Erste – PflanzenDéx");
    expect(document.activeElement).toBe(document.body);
  });

  it("US-QS-09 when the view changes the focus moves to its main heading and the new title is announced", async () => {
    view();
    await userEvent.click(screen.getByRole("link", { name: "Zweite" }));
    const heading = await screen.findByRole("heading", { level: 1, name: "Zweite Seite" });
    await waitFor(() => expect(document.activeElement).toBe(heading));
    expect(heading.getAttribute("tabindex")).toBe("-1");
    expect(document.title).toBe("Zweite – PflanzenDéx");
    await waitFor(() =>
      expect(document.querySelector("[aria-live=polite]")?.textContent).toBe(
        "Zweite – PflanzenDéx",
      ),
    );
  });

  it("US-QS-09 keyboard only: Enter on a link moves the focus to the new heading", async () => {
    view();
    await userEvent.tab();
    await userEvent.tab();
    expect(document.activeElement).toBe(screen.getByRole("link", { name: "Zweite" }));
    await userEvent.keyboard("{Enter}");
    const heading = await screen.findByRole("heading", { name: "Zweite Seite" });
    await waitFor(() => expect(document.activeElement).toBe(heading));
  });

  it("US-QS-09 it waits until a lazy view has loaded before it moves the focus", async () => {
    view();
    await userEvent.click(screen.getByRole("link", { name: "Langsame" }));
    expect(screen.queryByRole("heading", { name: "Langsame Seite" })).toBeNull();
    const heading = await screen.findByRole("heading", { name: "Langsame Seite" });
    await waitFor(() => expect(document.activeElement).toBe(heading));
  });

  it("US-QS-09 going back restores the focus to the element that opened the view (2.4.3)", async () => {
    view();
    await userEvent.click(screen.getByRole("button", { name: "Öffnen" }));
    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByRole("heading", { name: "Zweite Seite" })),
    );
    await userEvent.click(screen.getByRole("button", { name: "Zurück" }));
    // The first view is rendered anew: the opener is found again by what the user sees.
    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByRole("button", { name: "Öffnen" })),
    );
  });

  it("US-QS-09 a view without a heading gets the focus on the main region instead of nowhere", async () => {
    view();
    await userEvent.click(screen.getByRole("link", { name: "Ohne" }));
    await waitFor(() => expect(document.activeElement).toBe(document.getElementById("inhalt")), {
      timeout: 4000,
    });
  });

  it("US-QS-09 a key press while it waits keeps the focus where the person put it", async () => {
    view();
    await userEvent.click(screen.getByRole("link", { name: "Langsame" }));
    await userEvent.keyboard("{Tab}");
    const focused = document.activeElement;
    await screen.findByRole("heading", { name: "Langsame Seite" });
    await new Promise((r) => setTimeout(r, 50));
    expect(document.activeElement).toBe(focused);
  });

  it("US-QS-09 a rerender at the same address moves no focus, the keeper's control keeps it", async () => {
    const { rerender } = view();
    await userEvent.click(screen.getByRole("link", { name: "Zweite" }));
    const heading = await screen.findByRole("heading", { level: 1, name: "Zweite Seite" });
    await waitFor(() => expect(document.activeElement).toBe(heading));
    const back = screen.getByRole("button", { name: "Zurück" });
    back.focus();
    rerender(
      <AnnouncerProvider>
        <MemoryRouter initialEntries={["/"]}>
          <Harness />
        </MemoryRouter>
      </AnnouncerProvider>,
    );
    await new Promise((r) => setTimeout(r, 50));
    expect(document.activeElement).toBe(back);
    expect(document.title).toBe("Zweite – PflanzenDéx");
  });

  it("US-QS-08 the tab or part of a layer (?ltab, ?tab, ?teil) is no new view: the focus stays (issue 1315)", async () => {
    function Tabs() {
      const [, setParams] = useSearchParams();
      return (
        <button type="button" onClick={() => setParams({ ltab: "texts", tab: "b", teil: "c" })}>
          Reiter
        </button>
      );
    }
    render(
      <MemoryRouter initialEntries={["/b"]}>
        <AnnouncerProvider>
          <main id="inhalt" tabIndex={-1}>
            <RouteFocus titleOf={titleOf} />
            <h1>Zweite Seite</h1>
            <Tabs />
          </main>
        </AnnouncerProvider>
      </MemoryRouter>,
    );
    const tab = screen.getByRole("button", { name: "Reiter" });
    tab.focus();
    await userEvent.click(tab);
    await new Promise((r) => setTimeout(r, 50));
    expect(document.activeElement).toBe(tab);
  });

  it("US-QS-18 · US-QS-15 opening a layer or turning a page (?sheet, ?from) is no new view: the focus stays", async () => {
    function Opener() {
      const [, setParams] = useSearchParams();
      return (
        <button type="button" onClick={() => setParams({ sheet: "tasks", from: "6" })}>
          Ebene
        </button>
      );
    }
    render(
      <MemoryRouter initialEntries={["/b"]}>
        <AnnouncerProvider>
          <main id="inhalt" tabIndex={-1}>
            <RouteFocus titleOf={titleOf} />
            <h1>Zweite Seite</h1>
            <Opener />
          </main>
        </AnnouncerProvider>
      </MemoryRouter>,
    );
    const opener = screen.getByRole("button", { name: "Ebene" });
    await userEvent.click(opener);
    await new Promise((r) => setTimeout(r, 400));
    expect(document.activeElement).toBe(opener);
  });

  it("US-WAC-07 · US-QS-15 turning a page of the leaf log (?blfrom) is no new view: the focus stays", async () => {
    function Turner() {
      const [, setParams] = useSearchParams();
      return (
        <button type="button" onClick={() => setParams({ blfrom: "6" }, { replace: true })}>
          Weiter
        </button>
      );
    }
    render(
      <MemoryRouter initialEntries={["/b"]}>
        <AnnouncerProvider>
          <main id="inhalt" tabIndex={-1}>
            <RouteFocus titleOf={titleOf} />
            <h1>Zweite Seite</h1>
            <Turner />
          </main>
        </AnnouncerProvider>
      </MemoryRouter>,
    );
    const turner = screen.getByRole("button", { name: "Weiter" });
    await userEvent.click(turner);
    await new Promise((r) => setTimeout(r, 400));
    expect(document.activeElement).toBe(turner);
  });

  it("US-WAC-07 · US-QS-15 choosing the list of the course (?course) is no new view: the focus stays on the switch", async () => {
    function Chooser() {
      const [, setParams] = useSearchParams();
      return (
        <button type="button" onClick={() => setParams({ course: "leaves" }, { replace: true })}>
          Blätter
        </button>
      );
    }
    render(
      <MemoryRouter initialEntries={["/b"]}>
        <AnnouncerProvider>
          <main id="inhalt" tabIndex={-1}>
            <RouteFocus titleOf={titleOf} />
            <h1>Zweite Seite</h1>
            <Chooser />
          </main>
        </AnnouncerProvider>
      </MemoryRouter>,
    );
    const chooser = screen.getByRole("button", { name: "Blätter" });
    await userEvent.click(chooser);
    await new Promise((r) => setTimeout(r, 400));
    expect(document.activeElement).toBe(chooser);
  });
});

/** A view with a button that moves the address part `param` on, as the old paged list did: its heading is the view's own. */
function PartView({ param }: { param: ListPart }) {
  const [, setParams] = useSearchParams();
  return (
    <main id="inhalt" tabIndex={-1}>
      <RouteFocus titleOf={titleOf} />
      <h1>Zweite Seite</h1>
      <button type="button" onClick={() => setParams({ [param]: "3" })}>
        Weiter
      </button>
    </main>
  );
}

describe("US-QS-15 · a change of the address part of a list is no view change (issue 1550)", () => {
  // The lists scroll and hold no position now (SG-LIST-01, issue 2418); an old address with a part must not move the focus.
  const change = async (param: ListPart) => {
    const { unmount } = render(
      <MemoryRouter initialEntries={["/b"]}>
        <AnnouncerProvider>
          <PartView param={param} />
        </AnnouncerProvider>
      </MemoryRouter>,
    );
    const button = screen.getByRole("button", { name: "Weiter" });
    await userEvent.click(button);
    await new Promise((r) => setTimeout(r, 400));
    expect(document.activeElement, `?${param}`).toBe(button);
    unmount();
  };

  it("US-QS-15 a change of the measurements part (?vfrom) keeps the focus where it is", async () => {
    await change("vfrom");
  });

  it("US-QS-15 a change of the classification rules part (?rfrom) keeps the focus where it is", async () => {
    await change("rfrom");
  });

  it("US-QS-15 a change of any list part (every address part of LIST_PARTS) keeps the focus where it is", async () => {
    for (const part of LIST_PARTS) await change(part);
  }, 20000);
});

/** A view that shows its heading and then redirects to the start view, as a page does after a check. */
function AltView() {
  const navigate = useNavigate();
  useEffect(() => {
    void navigate("/b", { replace: true });
  }, [navigate]);
  return <h1>Alt Seite</h1>;
}

function Third() {
  const navigate = useNavigate();
  return (
    <>
      <h1>Dritte Seite</h1>
      <button type="button" onClick={() => void navigate(-1)}>
        Zurück
      </button>
    </>
  );
}

/** The route table as the app has it: `/` and an old address redirect with `<Navigate replace>` (issue 1423). */
function Arrival() {
  return (
    <>
      <a href="#inhalt">Zum Inhalt springen</a>
      <nav>
        <Link to="/dritte">Dritte</Link>
        <Link to="/alt">Alt</Link>
      </nav>
      <main id="inhalt" tabIndex={-1}>
        <RouteFocus titleOf={titleOf} />
        <Suspense fallback={<p>Lädt</p>}>
          <Routes>
            <Route path="/" element={<Navigate to="/b" replace />} />
            <Route path="/b" element={<Second />} />
            <Route path="/alt" element={<AltView />} />
            <Route path="/dritte" element={<Third />} />
          </Routes>
        </Suspense>
      </main>
    </>
  );
}

const arrive = () =>
  render(
    <AnnouncerProvider>
      <MemoryRouter initialEntries={["/"]}>
        <Arrival />
      </MemoryRouter>
    </AnnouncerProvider>,
  );

describe("US-QS-08 · a first load through a redirect is no view change (issue 1423)", () => {
  it("US-QS-08 the redirect from / on the first load leaves the focus at the top: the first Tab reaches the skip link (2.4.1)", async () => {
    arrive();
    const heading = await screen.findByRole("heading", { level: 1, name: "Zweite Seite" });
    await new Promise((r) => setTimeout(r, 50));
    expect(document.activeElement).not.toBe(heading);
    await userEvent.tab();
    expect(document.activeElement).toBe(screen.getByRole("link", { name: "Zum Inhalt springen" }));
  });

  it("US-QS-08 after such a first load a view change moves the focus to the heading, and going back restores it (2.4.3)", async () => {
    arrive();
    await screen.findByRole("heading", { level: 1, name: "Zweite Seite" });
    await new Promise((r) => setTimeout(r, 50));
    await userEvent.click(screen.getByRole("link", { name: "Dritte" }));
    await waitFor(() =>
      expect(document.activeElement).toBe(
        screen.getByRole("heading", { level: 1, name: "Dritte Seite" }),
      ),
    );
    await userEvent.click(screen.getByRole("button", { name: "Zurück" }));
    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByRole("link", { name: "Dritte" })),
    );
  });

  it("US-QS-08 a redirect after the person has navigated still moves the focus to the heading (2.4.3)", async () => {
    arrive();
    await screen.findByRole("heading", { level: 1, name: "Zweite Seite" });
    await new Promise((r) => setTimeout(r, 50));
    await userEvent.click(screen.getByRole("link", { name: "Alt" }));
    const heading = await screen.findByRole("heading", { level: 1, name: "Zweite Seite" });
    await waitFor(() => expect(document.activeElement).toBe(heading));
  });
});

describe("US-QS-15 · no frame on the heading after navigation (NFR-13)", () => {
  beforeEach(() => document.documentElement.removeAttribute("data-input"));

  it("US-QS-15 after a click the heading takes the focus, and the page is marked as pointer input", async () => {
    view();
    await userEvent.click(screen.getByRole("link", { name: "Zweite" }));
    const heading = await screen.findByRole("heading", { level: 1, name: "Zweite Seite" });
    await waitFor(() => expect(document.activeElement).toBe(heading));
    expect(document.documentElement.getAttribute("data-input")).toBe("pointer");
  });

  it("US-QS-15 after a key press the heading takes the focus, and the page is marked as keyboard input", async () => {
    view();
    await userEvent.tab();
    await userEvent.tab();
    await userEvent.keyboard("{Enter}");
    const heading = await screen.findByRole("heading", { name: "Zweite Seite" });
    await waitFor(() => expect(document.activeElement).toBe(heading));
    expect(document.documentElement.getAttribute("data-input")).toBe("keyboard");
  });
});

describe("US-QS-09 · issue 1097 the heading of a loading skeleton is not the view's heading", () => {
  it("US-QS-09 · issue 1097 the focus waits past the skeleton's h1 and goes to the page's own heading", async () => {
    const main = document.createElement("main");
    main.id = "inhalt";
    main.innerHTML = '<h1 data-route-fallback="">Freunde</h1>';
    document.body.append(main);
    const mover = createFocusMover();
    let done = false;
    mover.move("a", "b", "PUSH", () => {
      done = true;
    });
    expect(done).toBe(false);
    expect(document.activeElement).not.toBe(main.querySelector("h1"));
    main.innerHTML = "<h1>Freunde</h1>";
    await waitFor(() => expect(done).toBe(true));
    expect(document.activeElement).toBe(main.querySelector("h1"));
    mover.dispose();
    main.remove();
  });
});

describe("US-QS-15 · issue 2165 a listed entry is taken off the list by its first change of entry", () => {
  it("US-QS-15 · issue 2165 a same-view arrival from a listed entry takes it off the list, so the next view change from that entry moves the focus", async () => {
    const at: { key: string; navigate: ReturnType<typeof useNavigate> | null } = {
      key: "",
      navigate: null,
    };
    function Probe() {
      const location = useLocation();
      at.key = location.key;
      at.navigate = useNavigate();
      return null;
    }
    render(
      <AnnouncerProvider>
        <MemoryRouter initialEntries={["/"]}>
          <Probe />
          <Harness />
        </MemoryRouter>
      </AnnouncerProvider>,
    );
    const first = at.key;
    quietFrom(first);
    // The same view (a layer): this arrival moves no focus, and it is the first change of entry from the listed entry.
    await userEvent.click(screen.getByRole("link", { name: "Mit Ebene" }));
    await waitFor(() => expect(at.key).not.toBe(first));
    act(() => at.navigate?.(-1));
    await waitFor(() => expect(at.key).toBe(first));
    // A real view change from that entry: the focus moves to the heading of the new view.
    await userEvent.click(screen.getByRole("link", { name: "Zweite" }));
    await waitFor(() => expect(document.activeElement?.textContent).toBe("Zweite Seite"));
  });
});

describe("US-QS-32 · the view's heading is the one in the top bar below lg (SG-HEAD-01)", () => {
  afterEach(() => {
    document.body.innerHTML = "";
  });

  it("US-QS-32 the heading of the top bar is the view's heading, before the one of the main region", () => {
    document.body.innerHTML =
      '<header><div data-app-bar-slot=""><h1>Tauschbörse</h1></div></header><main id="inhalt"><h1>Inhalt</h1></main>';
    expect(mainHeading()?.textContent).toBe("Tauschbörse");
  });

  it("US-QS-32 the heading of a page that is hidden while its code loads is not the view's heading (issue 3160)", () => {
    document.body.innerHTML =
      '<header><div data-app-bar-slot=""><div hidden><h1>Tauschbörse</h1></div><div><h1 data-route-fallback="">Passende Angebote</h1></div></div></header><main id="inhalt"></main>';
    expect(mainHeading()).toBeNull();
  });

  it("US-QS-32 a loading skeleton's heading in the bar is not the view's heading; the main region's one is taken", () => {
    document.body.innerHTML =
      '<header><div data-app-bar-slot=""><h1 data-route-fallback="">Sammlung</h1></div></header><main id="inhalt"><h1>Sammlung</h1></main>';
    expect(mainHeading()?.parentElement?.closest("main")).not.toBeNull();
  });

  it("US-QS-32 without a heading in the bar (from lg up) the main region's heading is the view's", () => {
    document.body.innerHTML =
      '<header><div data-app-bar-slot=""></div></header><main id="inhalt"><h1>Heute</h1></main>';
    expect(mainHeading()?.textContent).toBe("Heute");
  });
});

describe("US-QS-32 · #1889 a pushed sub-page of a plant is a view of its own (focus follows, Back finds the row)", () => {
  function Plant() {
    const [params] = useSearchParams();
    const navigate = useNavigate();
    if (params.get("page") === "notes")
      return (
        <>
          <h1>Notizen</h1>
          <button type="button" onClick={() => void navigate(-1)}>
            Zurück zu Aloe
          </button>
        </>
      );
    return (
      <>
        <h1>Aloe</h1>
        <Link to="/plant/e1?page=notes">Notizen</Link>
        <Link to="/plant/e1?page=2">Seite 2</Link>
      </>
    );
  }
  const plant = () =>
    render(
      <AnnouncerProvider>
        <MemoryRouter initialEntries={["/plant/e1"]}>
          <main id="inhalt" tabIndex={-1}>
            <RouteFocus titleOf={titleOf} />
            <Routes>
              <Route path="/plant/e1" element={<Plant />} />
            </Routes>
          </main>
        </MemoryRouter>
      </AnnouncerProvider>,
    );

  it("US-QS-32 · WCAG 2.4.3 opening the notes row moves the focus to the heading of the notes page, and Back puts it on the row that opened it", async () => {
    plant();
    // The focus handling is a chunk of its own: it watches the focus once it has loaded (DS-08).
    await new Promise((r) => setTimeout(r, 50));
    const row = screen.getByRole("link", { name: "Notizen" });
    row.focus();
    await userEvent.click(row);
    await waitFor(() => expect(document.activeElement?.textContent).toBe("Notizen"));
    expect(document.activeElement?.tagName).toBe("H1");
    await userEvent.click(screen.getByRole("button", { name: "Zurück zu Aloe" }));
    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByRole("link", { name: "Notizen" })),
    );
  });

  it("US-QS-32 an old page number (?page=2) is still no view of its own: the focus stays where it is", async () => {
    plant();
    const link = screen.getByRole("link", { name: "Seite 2" });
    link.focus();
    await userEvent.click(link);
    await new Promise((r) => setTimeout(r, 60));
    expect(document.activeElement).toBe(link);
  });
});
