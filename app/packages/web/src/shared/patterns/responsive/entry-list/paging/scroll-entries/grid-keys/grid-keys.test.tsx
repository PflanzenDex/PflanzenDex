// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ScrollEntries } from "../scroll-entries";
import type { EntriesPaging } from "../../paging";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

type Plant = { name: string; actions?: readonly string[] | undefined };

const plants: Plant[] = Array.from({ length: 6 }, (_, i) => ({ name: `Pflanze ${i + 1}` }));

/** A row of a list: the link that opens the plant and the buttons of its actions (a friend request, a wish). */
function Row({ plant }: { plant: Plant }) {
  return (
    <div>
      <a href={`#${plant.name}`}>{plant.name}</a>
      {(plant.actions ?? []).map((action) => (
        <button key={action} type="button">
          {`${action} ${plant.name}`}
        </button>
      ))}
    </div>
  );
}

function page(items: readonly Plant[], paging?: EntriesPaging, more: { pageSize?: number } = {}) {
  return (
    <MemoryRouter>
      <button type="button">Davor</button>
      <ScrollEntries
        items={items}
        pageSize={more.pageSize ?? 4}
        label="Pflanzen"
        getKey={(plant) => plant.name}
        renderItem={(plant) => <Row plant={plant} />}
        {...(paging ? { paging } : {})}
      />
      <nav>
        <a href="#unten">Unten</a>
      </nav>
    </MemoryRouter>
  );
}

function serverPaging(total: number, over: Partial<EntriesPaging> = {}): EntriesPaging {
  return {
    total,
    loading: false,
    onMore: vi.fn(),
    onRetry: vi.fn(),
    loadingText: "Pflanzen werden geladen …",
    retryText: "Erneut versuchen",
    ...over,
  };
}

/** An IntersectionObserver that never reports: only the keys can ask for the next part. */
function silentObserver() {
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
      takeRecords() {
        return [];
      }
    },
  );
}

const grid = () => screen.getByRole("grid", { name: "Pflanzen" });
const link = (name: string) => within(grid()).getByRole("link", { name });
const focused = () => document.activeElement?.textContent ?? "";

/** Puts the focus on the link of a row the way a keeper does: one Tab into the list from the button before it. */
async function enter(user: ReturnType<typeof userEvent.setup>) {
  screen.getByRole("button", { name: "Davor" }).focus();
  await user.tab();
}

describe("US-QS-08 · SG-LIST-01 an endless list is a layout grid, not a listbox", () => {
  it("US-QS-08 the list has the grid role and its accessible name, and is neither a list nor a listbox", () => {
    render(page(plants));
    expect(screen.getByRole("grid", { name: "Pflanzen" })).toBeTruthy();
    expect(screen.queryByRole("list")).toBeNull();
    expect(screen.queryByRole("listbox")).toBeNull();
    expect(screen.queryAllByRole("listitem")).toHaveLength(0);
  });

  it("US-QS-08 each row is a grid row with its position and holds the entry in one grid cell", () => {
    render(page(plants));
    const rows = within(grid()).getAllByRole("row");
    expect(rows).toHaveLength(6);
    expect(rows.map((row) => row.getAttribute("aria-rowindex"))).toEqual([
      "1",
      "2",
      "3",
      "4",
      "5",
      "6",
    ]);
    for (const row of rows) expect(within(row).getAllByRole("gridcell")).toHaveLength(1);
  });

  it("US-QS-08 the total is named only when the count is known; an unknown count is -1", () => {
    const view = render(page(plants.slice(0, 3), serverPaging(20)));
    expect(grid().getAttribute("aria-rowcount")).toBe("20");
    view.unmount();
    const unknown = serverPaging(20);
    delete unknown.total;
    render(page(plants.slice(0, 3), unknown));
    expect(grid().getAttribute("aria-rowcount")).toBe("-1");
  });

  it("US-QS-08 the rows of a list that is not on a server keep their count", () => {
    render(page(plants));
    expect(grid().getAttribute("aria-rowcount")).toBe("6");
  });
});

describe("US-QS-08 · SG-LIST-01 the whole list is one tab stop", () => {
  it("US-QS-08 Tab goes from the control before the list to its first row, and on to the element after it", async () => {
    const user = userEvent.setup();
    render(page(plants));
    await enter(user);
    expect(focused()).toBe("Pflanze 1");
    await user.tab();
    expect(focused()).toBe("Unten");
  });

  it("US-QS-08 Shift+Tab from the element after the list lands on the list, one stop, and on to the control before it", async () => {
    const user = userEvent.setup();
    render(page(plants));
    screen.getByRole("link", { name: "Unten" }).focus();
    await user.tab({ shift: true });
    expect(focused()).toBe("Pflanze 1");
    await user.tab({ shift: true });
    expect(focused()).toBe("Davor");
  });

  it("US-QS-08 only one control of the list has a tab stop, whatever the number of rows and controls", () => {
    const many = plants.map((plant) => ({ ...plant, actions: ["Annehmen", "Ablehnen"] }));
    render(page(many));
    const stops = Array.from(grid().querySelectorAll<HTMLElement>("a, button")).filter(
      (control) => control.tabIndex === 0,
    );
    expect(stops).toHaveLength(1);
    expect(stops[0]?.textContent).toBe("Pflanze 1");
  });

  it("US-QS-08 a control that appears in a row later is no extra tab stop", async () => {
    const user = userEvent.setup();
    const view = render(page(plants));
    view.rerender(
      page(plants.map((plant, i) => (i === 2 ? { ...plant, actions: ["Löschen"] } : plant))),
    );
    await Promise.resolve();
    await enter(user);
    await user.tab();
    expect(focused()).toBe("Unten");
    const stops = Array.from(grid().querySelectorAll<HTMLElement>("a, button")).filter(
      (control) => control.tabIndex === 0,
    );
    expect(stops).toHaveLength(1);
  });

  it.each(["hidden", "inert"])(
    "US-QS-08 a list built in a closed area (%s) is one tab stop at once, and still one when the area opens",
    async (closed) => {
      const user = userEvent.setup();
      const view = render(<div {...{ [closed]: true }}>{page(plants)}</div>);
      const stops = () =>
        Array.from(view.container.querySelectorAll<HTMLElement>('[role="row"] a'))
          .filter((control) => control.tabIndex === 0)
          .map((control) => control.textContent);
      expect(stops()).toEqual(["Pflanze 1"]);
      (view.container.firstElementChild as HTMLElement).removeAttribute(closed);
      expect(stops()).toEqual(["Pflanze 1"]);
      await enter(user);
      expect(focused()).toBe("Pflanze 1");
      await user.tab();
      expect(focused()).toBe("Unten");
    },
  );

  it("US-QS-08 rows that arrive while the list is in a closed area are one tab stop when it opens", async () => {
    const view = render(<div hidden>{page(plants.slice(0, 2))}</div>);
    view.rerender(<div hidden>{page(plants)}</div>);
    await Promise.resolve();
    (view.container.firstElementChild as HTMLElement).removeAttribute("hidden");
    const stops = Array.from(grid().querySelectorAll<HTMLElement>("a")).filter(
      (control) => control.tabIndex === 0,
    );
    expect(stops.map((control) => control.textContent)).toEqual(["Pflanze 1"]);
    expect(grid().querySelectorAll("a[data-grid-tab]")).toHaveLength(6);
  });

  it("US-QS-08 Tab back into the list returns to the last row that had the focus", async () => {
    const user = userEvent.setup();
    render(page(plants));
    await enter(user);
    await user.keyboard("{ArrowDown}{ArrowDown}{ArrowDown}");
    expect(focused()).toBe("Pflanze 4");
    await user.tab();
    expect(focused()).toBe("Unten");
    await user.tab({ shift: true });
    expect(focused()).toBe("Pflanze 4");
  });

  it("US-QS-08 a click on a control makes its row the one the next Tab returns to", async () => {
    const user = userEvent.setup();
    render(page(plants));
    await user.click(link("Pflanze 5"));
    screen.getByRole("link", { name: "Unten" }).focus();
    await user.tab({ shift: true });
    expect(focused()).toBe("Pflanze 5");
  });

  it("US-QS-08 the row that was removed gives its place to the next row with a control", async () => {
    const user = userEvent.setup();
    const view = render(page(plants));
    await enter(user);
    await user.keyboard("{ArrowDown}{ArrowDown}");
    expect(focused()).toBe("Pflanze 3");
    view.rerender(page(plants.filter((plant) => plant.name !== "Pflanze 3")));
    await Promise.resolve();
    screen.getByRole("link", { name: "Unten" }).focus();
    await user.tab({ shift: true });
    expect(focused()).toBe("Pflanze 4");
  });
});

describe("US-QS-08 · SG-LIST-01 Up, Down, Home and End move between the rows", () => {
  it("US-QS-08 Down and Up move one row and stop at the last and the first row: no wrap", async () => {
    const user = userEvent.setup();
    render(page(plants));
    await enter(user);
    await user.keyboard("{ArrowUp}");
    expect(focused()).toBe("Pflanze 1");
    await user.keyboard("{ArrowDown}");
    expect(focused()).toBe("Pflanze 2");
    await user.keyboard("{ArrowUp}");
    expect(focused()).toBe("Pflanze 1");
    await user.keyboard("{End}{ArrowDown}");
    expect(focused()).toBe("Pflanze 6");
  });

  it("US-QS-08 Home and End go to the first and the last loaded row", async () => {
    const user = userEvent.setup();
    render(page(plants));
    await enter(user);
    await user.keyboard("{End}");
    expect(focused()).toBe("Pflanze 6");
    await user.keyboard("{Home}");
    expect(focused()).toBe("Pflanze 1");
  });

  it("US-QS-08 a key that moves the focus does not scroll the page", async () => {
    const user = userEvent.setup();
    render(page(plants));
    await enter(user);
    const down = new KeyboardEvent("keydown", {
      key: "ArrowDown",
      bubbles: true,
      cancelable: true,
    });
    act(() => {
      document.activeElement?.dispatchEvent(down);
    });
    expect(down.defaultPrevented).toBe(true);
    expect(focused()).toBe("Pflanze 2");
  });

  it("US-QS-08 a row without a control is skipped", async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <ScrollEntries
          items={["a", "b", "c", "d"]}
          pageSize={4}
          label="Pflanzen"
          renderItem={(t) =>
            t === "b" || t === "c" ? <span>{t}</span> : <a href={`#${t}`}>{t}</a>
          }
        />
      </MemoryRouter>,
    );
    link("a").focus();
    await user.keyboard("{ArrowDown}");
    expect(focused()).toBe("d");
  });

  it("US-QS-08 Up and Down land on the first control of the row, the stop of its row", async () => {
    const user = userEvent.setup();
    const many = plants.map((plant) => ({ ...plant, actions: ["Annehmen", "Ablehnen"] }));
    render(page(many));
    await enter(user);
    await user.keyboard("{ArrowRight}{ArrowRight}");
    expect(focused()).toBe("Ablehnen Pflanze 1");
    await user.keyboard("{ArrowDown}");
    expect(focused()).toBe("Pflanze 2");
  });

  it("US-QS-08 the arrow keys do nothing with Shift, Alt, Ctrl or Cmd held", async () => {
    const user = userEvent.setup();
    render(page(plants));
    await enter(user);
    for (const held of ["Shift", "Alt", "Control", "Meta"]) {
      await user.keyboard(`{${held}>}{ArrowDown}{/${held}}`);
      expect(focused()).toBe("Pflanze 1");
    }
  });
});

describe("US-QS-08 · SG-LIST-01 Left and Right move between the controls of a row", () => {
  const actions = plants.map((plant) => ({ ...plant, actions: ["Annehmen", "Ablehnen"] }));

  it("US-QS-08 Right and Left move between the controls of a row and stop at its first and its last control", async () => {
    const user = userEvent.setup();
    render(page(actions));
    await enter(user);
    await user.keyboard("{ArrowLeft}");
    expect(focused()).toBe("Pflanze 1");
    await user.keyboard("{ArrowRight}");
    expect(focused()).toBe("Annehmen Pflanze 1");
    await user.keyboard("{ArrowRight}");
    expect(focused()).toBe("Ablehnen Pflanze 1");
    await user.keyboard("{ArrowRight}");
    expect(focused()).toBe("Ablehnen Pflanze 1");
    await user.keyboard("{ArrowLeft}");
    expect(focused()).toBe("Annehmen Pflanze 1");
  });

  it("US-QS-08 a row with one control has no second stop: Left and Right do nothing", async () => {
    const user = userEvent.setup();
    render(page(plants));
    await enter(user);
    await user.keyboard("{ArrowRight}");
    expect(focused()).toBe("Pflanze 1");
    await user.keyboard("{ArrowLeft}");
    expect(focused()).toBe("Pflanze 1");
  });

  it("US-QS-08 Tab leaves the row from any of its controls, to the element after the list", async () => {
    const user = userEvent.setup();
    render(page(actions));
    await enter(user);
    await user.keyboard("{ArrowRight}");
    await user.tab();
    expect(focused()).toBe("Unten");
    await user.tab({ shift: true });
    expect(focused()).toBe("Annehmen Pflanze 1");
  });

  it("US-QS-08 Enter starts the focused control, a link or a button", async () => {
    const user = userEvent.setup();
    const onAccept = vi.fn();
    render(
      <MemoryRouter>
        <ScrollEntries
          items={["a", "b"]}
          pageSize={4}
          label="Pflanzen"
          renderItem={(t) => (
            <div>
              <a href={`#${t}`}>{t}</a>
              <button type="button" onClick={() => onAccept(t)}>
                {`Annehmen ${t}`}
              </button>
            </div>
          )}
        />
      </MemoryRouter>,
    );
    link("a").focus();
    await user.keyboard("{ArrowDown}{ArrowRight}{Enter}");
    expect(onAccept).toHaveBeenCalledWith("b");
  });

  it("US-QS-08 a disabled control has no stop", async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <ScrollEntries
          items={["a"]}
          pageSize={4}
          label="Pflanzen"
          renderItem={(t) => (
            <div>
              <a href={`#${t}`}>{t}</a>
              <button type="button" disabled>
                Aus
              </button>
              <button type="button">An</button>
            </div>
          )}
        />
      </MemoryRouter>,
    );
    link("a").focus();
    await user.keyboard("{ArrowRight}");
    expect(focused()).toBe("An");
  });

  it("US-QS-08 the arrow keys stay with a text field, a select and a text area in a row", async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <ScrollEntries
          items={["a", "b"]}
          pageSize={4}
          label="Pflanzen"
          renderItem={(t) => (
            <div>
              <input aria-label={`Name ${t}`} defaultValue="abc" />
              <button type="button">{`Ok ${t}`}</button>
            </div>
          )}
        />
      </MemoryRouter>,
    );
    const input = screen.getByRole("textbox", { name: "Name a" });
    input.focus();
    await user.keyboard("{ArrowRight}{ArrowDown}{Home}");
    expect(document.activeElement).toBe(input);
  });

  it("US-QS-08 Tab reaches the button beside a select in a row, then leaves the list", async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <button type="button">Davor</button>
        <ScrollEntries
          items={["a", "b"]}
          pageSize={4}
          label="Pflanzen"
          getKey={(t) => t}
          renderItem={(t) => (
            <div>
              <select aria-label={`Standort ${t}`}>
                <option>Fensterbank</option>
              </select>
              <button type="button">{`Setzen ${t}`}</button>
            </div>
          )}
        />
        <a href="#unten">Unten</a>
      </MemoryRouter>,
    );
    screen.getByRole("button", { name: "Davor" }).focus();
    await user.tab();
    expect(document.activeElement).toBe(screen.getByRole("combobox", { name: "Standort a" }));
    await user.tab();
    expect(focused()).toBe("Setzen a");
    await user.tab();
    expect(focused()).toBe("Unten");
    await user.tab({ shift: true });
    expect(focused()).toBe("Setzen a");
  });
});

describe("US-QS-08 · SG-LIST-01 the last loaded row asks for the next part", () => {
  it("US-QS-08 the focus on the last loaded row loads the next part, as scrolling does, and stays on its row", async () => {
    silentObserver();
    const user = userEvent.setup();
    const onMore = vi.fn();
    const items = plants;
    const view = render(page(items, serverPaging(12, { onMore })));
    await enter(user);
    await user.keyboard("{ArrowDown}{ArrowDown}{ArrowDown}{ArrowDown}");
    expect(onMore).not.toHaveBeenCalled();
    await user.keyboard("{ArrowDown}");
    expect(focused()).toBe("Pflanze 6");
    expect(onMore).toHaveBeenCalledTimes(1);
    view.rerender(page(items, serverPaging(12, { onMore, loading: true })));
    expect(focused()).toBe("Pflanze 6");
    const more = [...items, { name: "Pflanze 7" }, { name: "Pflanze 8" }];
    view.rerender(page(more, serverPaging(12, { onMore })));
    expect(focused()).toBe("Pflanze 6");
    await user.keyboard("{ArrowDown}");
    expect(focused()).toBe("Pflanze 7");
  });

  it("US-QS-08 End on a list with more parts asks for the next part too", async () => {
    silentObserver();
    const user = userEvent.setup();
    const onMore = vi.fn();
    render(page(plants, serverPaging(12, { onMore })));
    await enter(user);
    await user.keyboard("{End}");
    expect(onMore).toHaveBeenCalledTimes(1);
  });

  it("US-QS-08 a list without more parts asks for nothing", async () => {
    silentObserver();
    const user = userEvent.setup();
    const onMore = vi.fn();
    render(page(plants, serverPaging(6, { onMore })));
    await enter(user);
    await user.keyboard("{End}");
    expect(onMore).not.toHaveBeenCalled();
  });

  it("US-QS-08 a part that is on its way keeps the focus on its row: the loader is no row and takes no focus", async () => {
    const user = userEvent.setup();
    render(page(plants, serverPaging(12, { loading: true })));
    const status = await screen.findByRole("status");
    expect(status.textContent).toBe("Weitere werden geladen …");
    expect(grid().contains(status)).toBe(false);
    expect(within(grid()).getAllByRole("row")).toHaveLength(plants.length);
    expect(grid().querySelectorAll("[data-list-end] a, [data-list-end] button")).toHaveLength(0);
    expect(grid().querySelectorAll("[tabindex='0']")).toHaveLength(1);
    link("Pflanze 6").focus();
    await user.keyboard("{ArrowDown}");
    expect(focused()).toBe("Pflanze 6");
  });
});

describe("US-QS-08 · P-10 the retry row is a grid row", () => {
  const failed = (onRetry: () => void) =>
    serverPaging(12, { failure: "Konnte nicht geladen werden", onRetry });

  it("US-QS-08 the retry row is a row with a cell, after the entries, with its button", () => {
    render(page(plants, failed(vi.fn())));
    const rows = within(grid()).getAllByRole("row");
    expect(rows).toHaveLength(plants.length + 1);
    const retry = rows.at(-1) as HTMLElement;
    expect(within(retry).getByRole("gridcell")).toBeTruthy();
    expect(within(retry).getByRole("button", { name: "Erneut versuchen" })).toBeTruthy();
  });

  it("US-QS-08 Down from the last entry reaches 'Erneut versuchen' and Enter starts the load again", async () => {
    const user = userEvent.setup();
    const onRetry = vi.fn();
    render(page(plants, failed(onRetry)));
    await enter(user);
    await user.keyboard("{End}");
    expect(focused()).toBe("Erneut versuchen");
    await user.keyboard("{Enter}");
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it("US-QS-08 the retry row is no entry: the focus on it asks for no part", async () => {
    const user = userEvent.setup();
    const onMore = vi.fn();
    render(page(plants, { ...failed(vi.fn()), onMore }));
    await enter(user);
    await user.keyboard("{End}");
    expect(onMore).not.toHaveBeenCalled();
  });

  it("US-QS-08 a retry that worked puts the focus back on the first control of the list", async () => {
    const user = userEvent.setup();
    const view = render(page(plants, failed(vi.fn())));
    await enter(user);
    await user.keyboard("{End}{Enter}");
    view.rerender(page([...plants, { name: "Pflanze 7" }], serverPaging(7)));
    expect(focused()).toBe("Pflanze 1");
  });
});

describe("US-QS-08 · SG-LIST-01 the end marker is no row", () => {
  it("US-QS-08 the end marker stands in the grid as text, not as a row and not as a list item", () => {
    vi.stubGlobal(
      "ResizeObserver",
      class {
        constructor(private readonly callback: () => void) {}
        observe() {
          this.callback();
        }
        unobserve() {}
        disconnect() {}
      },
    );
    vi.useFakeTimers();
    try {
      vi.spyOn(Element.prototype, "clientHeight", "get").mockReturnValue(100);
      vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (
        this: Element,
      ) {
        const rows = Array.from(this.parentElement?.children ?? []);
        return { top: 0, bottom: (rows.indexOf(this) + 1) * 60 } as DOMRect;
      });
      render(<div data-scroll-region="">{page(plants)}</div>);
      act(() => {
        vi.advanceTimersByTime(500);
      });
      const marker = screen.getByText("Das waren alle 6");
      expect(marker.closest("[role='row']")).toBeNull();
      expect(within(grid()).getAllByRole("row")).toHaveLength(plants.length);
    } finally {
      vi.useRealTimers();
      vi.restoreAllMocks();
    }
  });
});

describe("US-QS-08 the keys of an empty or foreign target", () => {
  it("US-QS-08 a key that comes from outside the list is not the list's", async () => {
    const user = userEvent.setup();
    render(page(plants));
    await user.click(screen.getByRole("button", { name: "Davor" }));
    fireEvent.keyDown(screen.getByRole("button", { name: "Davor" }), { key: "ArrowDown" });
    expect(focused()).toBe("Davor");
  });

  it("US-QS-08 a list without entries has no row and no tab stop", () => {
    render(page([]));
    expect(within(grid()).queryAllByRole("row")).toHaveLength(0);
  });
});
