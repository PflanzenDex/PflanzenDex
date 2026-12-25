// @vitest-environment jsdom
import { act, cleanup, render } from "@testing-library/react";
import { Suspense, use, useLayoutEffect, useState, type ReactNode } from "react";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { setViewportWidth } from "@/shared/testing/viewport-mock";
import { PageHeader } from "../page-header";
import { AppBarSlotProvider, useAppBarSlot } from "./app-bar-slot";

/** The element of the bar that takes the header's row, as the shell's GlobalHeader renders it. */
function Bar() {
  const bar = useAppBarSlot();
  return <div data-app-bar-slot="" ref={bar?.setElement} />;
}

function shell(children: ReactNode) {
  return (
    <MemoryRouter>
      <AppBarSlotProvider>
        <Bar />
        {children}
      </AppBarSlotProvider>
    </MemoryRouter>
  );
}

const bar = () => document.querySelector<HTMLElement>("[data-app-bar-slot]");
const barTitles = () => Array.from(bar()?.querySelectorAll("h1") ?? [], (h) => h.textContent);

afterEach(cleanup);
beforeEach(() => setViewportWidth(360));

describe("US-QS-32 the top bar shows one title while several page headers are mounted (issue 2230)", () => {
  it("US-QS-32 · a skeleton header and the page header of Heute do not both show in the bar", () => {
    // The skeleton of the area stays mounted while the page's own header is there (hidden parts keep their portals).
    render(
      shell(
        <>
          <PageHeader fallback title="Heute" />
          <PageHeader headingId="today-title" title="Heute" />
        </>,
      ),
    );
    expect(barTitles()).toEqual(["Heute"]);
    expect(document.querySelectorAll("h1")).toHaveLength(1);
  });

  it("US-QS-32 · the first header that mounted holds the bar, the next one takes it when that one leaves", () => {
    const { rerender } = render(
      shell(
        <>
          <PageHeader title="Sammlung" />
          <PageHeader title="Heute" />
        </>,
      ),
    );
    expect(barTitles()).toEqual(["Sammlung"]);
    rerender(shell(<PageHeader title="Heute" />));
    expect(barTitles()).toEqual(["Heute"]);
  });

  it("US-QS-32 · a header that does not hold the bar renders no heading below lg", () => {
    render(
      shell(
        <>
          <PageHeader title="Heute" />
          <PageHeader title="Heute" />
        </>,
      ),
    );
    expect(document.querySelectorAll("h1")).toHaveLength(1);
  });
});

describe("US-QS-32 a page that waits for its code leaves no title of the page before it in the bar (issue 3160)", () => {
  const shownTitles = () =>
    Array.from(bar()?.querySelectorAll("h1") ?? [])
      .filter((h) => h.closest("[hidden]") === null)
      .map((h) => h.textContent);

  it("US-QS-32 · the lock page's title is gone as soon as the skeleton's title shows, and the page's title follows", async () => {
    let arrive = () => {};
    const code = new Promise<string>((resolve) => {
      arrive = () => resolve("Passende Angebote");
    });
    const OpenedPage = () => <PageHeader title={use(code)} />;
    let unlock = () => {};
    const Area = () => {
      const [open, setOpen] = useState(false);
      unlock = () => setOpen(true);
      return open ? <OpenedPage /> : <PageHeader title="Tauschbörse" />;
    };
    // What stands in the bar at every change of its claim, before the next paint.
    const seen: (string | null)[][] = [];
    const Watch = () => {
      const owner = useAppBarSlot()?.owner;
      useLayoutEffect(() => void seen.push(shownTitles()), [owner]);
      return null;
    };
    render(
      shell(
        <>
          <Watch />
          <Suspense fallback={<PageHeader fallback title="Angebote laden" />}>
            <Area />
          </Suspense>
        </>,
      ),
    );
    expect(shownTitles()).toEqual(["Tauschbörse"]);
    await act(async () => unlock());
    expect(shownTitles()).toEqual(["Angebote laden"]);
    await act(async () => arrive());
    expect(shownTitles()).toEqual(["Passende Angebote"]);
    expect(seen.filter((titles) => titles.length > 1)).toEqual([]);
  });

  it("US-QS-32 · a page that is hidden and shown again has its title back in the bar", async () => {
    let arrive = () => {};
    const more = new Promise<string>((resolve) => {
      arrive = () => resolve("mehr");
    });
    const More = () => <p>{use(more)}</p>;
    let open = () => {};
    const Area = () => {
      const [wide, setWide] = useState(false);
      open = () => setWide(true);
      return (
        <>
          <PageHeader title="Sammlung" />
          {wide ? <More /> : null}
        </>
      );
    };
    render(
      shell(
        <Suspense fallback={<PageHeader fallback title="Wird geladen" />}>
          <Area />
        </Suspense>,
      ),
    );
    await act(async () => open());
    expect(shownTitles()).toEqual(["Wird geladen"]);
    await act(async () => arrive());
    expect(shownTitles()).toEqual(["Sammlung"]);
  });

  it("US-QS-32 · the title of a waiting page is hidden also when the bar got a new element after the page mounted", async () => {
    const never = new Promise<string>(() => {});
    const More = () => <p>{use(never)}</p>;
    let open = () => {};
    const Area = () => {
      const [wide, setWide] = useState(false);
      open = () => setWide(true);
      return (
        <>
          <PageHeader title="Sammlung" />
          {wide ? <More /> : null}
        </>
      );
    };
    const view = (barKey: string) => (
      <MemoryRouter>
        <AppBarSlotProvider>
          <Bar key={barKey} />
          <Suspense fallback={<PageHeader fallback title="Wird geladen" />}>
            <Area />
          </Suspense>
        </AppBarSlotProvider>
      </MemoryRouter>
    );
    const { rerender } = render(view("first"));
    rerender(view("second"));
    expect(shownTitles()).toEqual(["Sammlung"]);
    await act(async () => open());
    expect(shownTitles()).toEqual(["Wird geladen"]);
  });
});
