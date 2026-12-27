// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes, useNavigate } from "react-router";
import { afterEach, describe, expect, it } from "vitest";
import { AnnouncerProvider } from "@/shared/platform/announcer/announcer";
import { useSay } from "@/shared/platform/announcer/use-say";
import { RESULT_SAID } from "./quiet-steps";
import { RouteFocus } from "./route-focus";

afterEach(() => {
  cleanup();
  document.title = "";
});

const titleOf = (pathname: string) => `${pathname === "/b" ? "Zweite" : "Erste"} – PflanzenDéx`;
const said = () => document.querySelector("[aria-live=polite]")?.textContent;

function First() {
  const navigate = useNavigate();
  const say = useSay();
  const save = () => {
    say("Pflanze ist angelegt.");
    void navigate("/b", { state: RESULT_SAID });
  };
  // The sheet that saved gives way to the page that shows the result: its entry is replaced (issue 1696, US-QS-32).
  const replaceWithResult = () => {
    say("Auftrag ist angelegt.");
    void navigate("/b", { replace: true, state: RESULT_SAID });
  };
  return (
    <>
      <h1>Erste Seite</h1>
      <button type="button" onClick={save}>
        Sichern
      </button>
      <button type="button" onClick={replaceWithResult}>
        Ersetzen
      </button>
      <button type="button" onClick={() => void navigate(1)}>
        Vor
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

const view = () =>
  render(
    <AnnouncerProvider>
      <MemoryRouter initialEntries={["/"]}>
        <main id="inhalt" tabIndex={-1}>
          <RouteFocus titleOf={titleOf} />
          <Routes>
            <Route path="/" element={<First />} />
            <Route path="/b" element={<Second />} />
          </Routes>
        </main>
      </MemoryRouter>
    </AnnouncerProvider>,
  );

const heading = (name: string) => screen.findByRole("heading", { level: 1, name });

describe("US-QS-09 · US-QS-10 a view that comes with a result already said", () => {
  it("US-QS-10 a view change after a save moves the focus to the heading and says no title over the words of the save", async () => {
    view();
    await userEvent.click(screen.getByRole("button", { name: "Sichern" }));
    const second = await heading("Zweite Seite");
    await waitFor(() => expect(document.activeElement).toBe(second));
    await waitFor(() => expect(said()).toBe("Pflanze ist angelegt."));
    await new Promise((r) => setTimeout(r, 200));
    expect(said()).toBe("Pflanze ist angelegt.");
    expect(document.title).toBe("Zweite – PflanzenDéx");
  });

  it("US-QS-10 a replace of the sheet that saved, on the first view change, says no title either (issue 1696)", async () => {
    view();
    await userEvent.click(screen.getByRole("button", { name: "Ersetzen" }));
    const second = await heading("Zweite Seite");
    await waitFor(() => expect(document.activeElement).toBe(second));
    await new Promise((r) => setTimeout(r, 200));
    expect(said()).toBe("Auftrag ist angelegt.");
  });

  it("US-QS-09 Back and Forward onto that entry are the keeper's own view changes and say the title", async () => {
    view();
    await userEvent.click(screen.getByRole("button", { name: "Sichern" }));
    await waitFor(async () => expect(document.activeElement).toBe(await heading("Zweite Seite")));
    await userEvent.click(screen.getByRole("button", { name: "Zurück" }));
    await waitFor(() => expect(said()).toBe("Erste – PflanzenDéx"));
    await userEvent.click(screen.getByRole("button", { name: "Vor" }));
    await waitFor(() => expect(said()).toBe("Zweite – PflanzenDéx"));
  });
});
