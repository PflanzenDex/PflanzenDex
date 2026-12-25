// @vitest-environment jsdom
// Issue 3216 (US-QS-32, SG-NAV-02, SG-NAV-05): a tab that is chosen again also opens the page that was open above it. The
// history, the router, the focus and the announcer are real; jsdom has no layout, so the offset of the page is a plain value.
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { Link, useLocation } from "react-router";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { AccountIdProvider } from "@/shared/data/client/account-id/account-id";
import { PHOTO_VIEWER_STATE } from "@/shared/patterns/display/photo-viewer/photo-viewer.names";
import { LOCK_ORIGIN } from "@/shared/patterns/navigation/lock-origin";
import type { NavItem } from "@/shared/patterns/navigation/nav-item";
import { ReselectLink } from "@/shared/patterns/navigation/navigation/reselect-link/reselect-link";
import { BackControl } from "@/shared/patterns/navigation/page-header/header-row/back-control/back-control";
import { pushedFrom, pushedState } from "@/shared/patterns/navigation/pushed-page/pushed-page";
import { AnnouncerProvider } from "@/shared/platform/announcer/announcer";
import { TransitionRouter } from "@/shared/platform/routing/route-transition/transition-router/transition-router";
import { RouteFocus } from "../route-focus/route-focus";
import { ScrollMemory } from "../scroll-memory/scroll-memory";

await import("@/shared/platform/routing/route-transition/view-transitions");

const TABS: NavItem[] = [
  { href: "/today", label: "Heute", icon: null },
  { href: "/collection", label: "Sammlung", icon: null, start: "/collection?view=plants" },
  { href: "/account", label: "Konto", icon: null, alsoOn: ["/review"] },
  { href: "/discover", label: "Entdecken", icon: null, leadsTo: "/account/functions" },
];

const PLANT = "/collection/plant/p7";

/** The pages a test opens from where it is. */
const PAGES: [string, string, Record<string, unknown>][] = [
  ["Pflanze", PLANT, pushedState()],
  ["Notizen", `${PLANT}?sheet=notes`, pushedState()],
  ["Gießen", `${PLANT}?form=water&plant=p7&origin=plant`, pushedState()],
  ["Foto groß", PLANT, pushedState({ [PHOTO_VIEWER_STATE]: "1" })],
  ["Geräte", "/collection/devices", pushedState()],
  ["Gerät", "/collection/devices/d1", pushedFrom("/collection/devices")],
  ["Verlauf", `${PLANT}?page=verlauf`, pushedState()],
  ["Sammlerkarten", "/collection/cards", pushedState()],
  ["Karte", "/collection/card/Aloe", pushedFrom("/collection/cards")],
  ["Prüfliste", "/review", pushedState()],
  ["Prüffall", "/review/c1", pushedState()],
  ["Einstellungen", "/account/settings", {}],
  ["Datenschutz", "/account/settings/privacy", pushedFrom("/account/settings")],
  ["Sperre", "/unlock/soz", pushedState({ [LOCK_ORIGIN]: "/collection" })],
];

/** The chevrons of a section of "Konto" and of one of its topics. */
const KONTO_PARENTS: Record<string, { label: string; to: string }> = {
  "/account/settings": { label: "Zu Konto", to: "/account" },
  "/account/settings/privacy": { label: "Zu den Einstellungen", to: "/account/settings" },
};

/** The page at the address: what it shows, and its chevron. */
function Page({ gone }: { gone: boolean }) {
  const { pathname, search, state } = useLocation();
  const viewer = (state as Record<string, unknown> | null)?.[PHOTO_VIEWER_STATE] !== undefined;
  const parent =
    pathname === PLANT && search === "?page=verlauf"
      ? { label: "Zur Pflanze", to: PLANT }
      : pathname === PLANT
        ? { label: "Zur Liste", to: "/collection?view=plants" }
        : pathname === "/collection/devices/d1"
          ? { label: "Zu den Geräten", to: "/collection/devices" }
          : pathname.startsWith("/collection/card/")
            ? { label: "Zu den Karten", to: "/collection/cards" }
            : KONTO_PARENTS[pathname];
  return (
    <>
      <p data-testid="where">{pathname + search}</p>
      <p data-testid="viewer">{viewer ? "offen" : "zu"}</p>
      {parent ? <BackControl back={parent} title={null} /> : null}
      <h1>{gone && pathname === PLANT ? "Diese Pflanze gibt es nicht mehr." : "Seite"}</h1>
    </>
  );
}

/** On a card page: the step to the next card, which replaces its entry and keeps the state (issue 1855). */
function NextCard() {
  const { pathname, state } = useLocation();
  if (pathname !== "/collection/card/Aloe") return null;
  return (
    <Link to="/collection/card/Haworthia" state={state} replace>
      Nächste Karte
    </Link>
  );
}

/** The signed-in shell: it goes with a sign-out, and it carries the account; the router stays, as in the app. */
function Shell() {
  const [account, setAccount] = useState<string | null>("a");
  const [gone, setGone] = useState(false);
  if (account === null)
    return (
      <button type="button" onClick={() => setAccount("a")}>
        Anmelden
      </button>
    );
  return (
    <AnnouncerProvider>
      <AccountIdProvider account={account}>
        <nav>
          {TABS.map((item) => (
            <ReselectLink key={item.href} item={item} className={() => ""}>
              {item.label}
            </ReselectLink>
          ))}
        </nav>
        <button type="button" onClick={() => setAccount(null)}>
          Abmelden
        </button>
        <button type="button" onClick={() => setAccount("b")}>
          Konto wechseln
        </button>
        <button type="button" onClick={() => setGone(true)}>
          Löschen
        </button>
        <main id="inhalt">
          <RouteFocus titleOf={(path) => `Titel ${path}`} />
          <ScrollMemory />
          <Link to="/collection?view=species&filter=easy" replace>
            Filtern
          </Link>
          {PAGES.map(([name, to, state]) => (
            <Link key={name} to={to} state={state}>
              {name}
            </Link>
          ))}
          <NextCard />
          <Page gone={gone} />
        </main>
      </AccountIdProvider>
    </AnnouncerProvider>
  );
}

function start(at: string) {
  window.history.replaceState(null, "", at);
  return render(
    <TransitionRouter>
      <Shell />
    </TransitionRouter>,
  );
}

let offset = 0;

beforeEach(() => {
  offset = 0;
  Object.defineProperty(window, "scrollY", { configurable: true, get: () => offset });
  window.scrollTo = ((options?: ScrollToOptions | number) => {
    offset = typeof options === "object" ? (options.top ?? 0) : (options ?? 0);
  }) as typeof window.scrollTo;
});

afterEach(() => {
  cleanup();
  window.history.replaceState(null, "", "/");
});

/** The person scrolls the page to `top`. */
function scrollPage(top: number) {
  offset = top;
  fireEvent.scroll(document);
}

const idx = () => (window.history.state as { idx: number }).idx;
const where = () => screen.getByTestId("where").textContent;
const said = () => document.querySelector("[aria-live]")?.textContent;
const tap = (name: string) => userEvent.click(screen.getByRole("link", { name }));
const press = (name: string) => userEvent.click(screen.getByRole("button", { name }));
const back = () => window.history.back();
async function reaches(address: string, at: number) {
  await waitFor(() => expect(where()).toBe(address));
  expect(idx()).toBe(at);
}
/** Opens the plant from the list of "Sammlung" and leaves for "Heute". */
async function leftThePlant() {
  start("/today");
  await tap("Sammlung");
  await tap("Pflanze");
  await reaches(PLANT, 2);
  await tap("Heute");
  await reaches("/today", 0);
}

describe("US-QS-32 · SG-NAV-02 issue 3216 the page above a tab opens again", () => {
  it("US-QS-32 it opens with its mode, filter and scroll position; the focus stays on the tab and the title is said", async () => {
    start("/today");
    await tap("Sammlung");
    await tap("Filtern");
    scrollPage(200);
    await tap("Pflanze");
    scrollPage(340);
    await tap("Heute");
    await reaches("/today", 0);
    scrollPage(0);
    await tap("Sammlung");
    await reaches(PLANT, 2);
    await waitFor(() => expect(window.scrollY).toBe(340));
    expect(document.activeElement).toBe(screen.getByRole("link", { name: "Sammlung" }));
    await waitFor(() => expect(said()).toBe(`Titel ${PLANT}`));
    back();
    await reaches("/collection?view=species&filter=easy", 1);
    await waitFor(() => expect(window.scrollY).toBe(200));
    back();
    await reaches("/today", 0);
  });

  it("US-QS-32 · SG-NAV-05 a second round trip lands on the same entries: the history does not grow", async () => {
    await leftThePlant();
    await tap("Sammlung");
    await reaches(PLANT, 2);
    const length = window.history.length;
    await tap("Heute");
    await reaches("/today", 0);
    await tap("Sammlung");
    await reaches(PLANT, 2);
    expect(window.history.length).toBe(length);
  });

  it("US-QS-32 · SG-NAV-05 the chevron goes one step back to the list, and from there Back goes to Heute", async () => {
    await leftThePlant();
    await tap("Sammlung");
    await reaches(PLANT, 2);
    await tap("Zur Liste");
    await reaches("/collection", 1);
    back();
    await reaches("/today", 0);
    await tap("Sammlung");
    await reaches("/collection", 1);
  });

  it("US-QS-32 a page that was left with Back is not brought back", async () => {
    start("/today");
    await tap("Sammlung");
    await tap("Pflanze");
    back();
    await reaches("/collection", 1);
    await tap("Heute");
    await reaches("/today", 0);
    await tap("Sammlung");
    await reaches("/collection", 1);
  });

  it("US-QS-32 a page opened from another tab and left with Back is not brought back", async () => {
    start("/today");
    await tap("Pflanze");
    await reaches(PLANT, 1);
    back();
    await reaches("/today", 0);
    await tap("Sammlung");
    await reaches("/collection", 1);
  });

  it("US-QS-32 · SG-NAV-03 a tap on the open tab goes to its list, and after that the tab returns to the list", async () => {
    await leftThePlant();
    await tap("Sammlung");
    await reaches(PLANT, 2);
    await tap("Sammlung");
    await reaches("/collection?view=plants", 1);
    await tap("Heute");
    await reaches("/today", 0);
    await tap("Sammlung");
    await reaches("/collection?view=plants", 1);
  });

  it.each(["Notizen", "Foto groß", "Gießen"])(
    "US-QS-32 a layer or form above the page (%s) is not reopened: the tab returns to the page below it",
    async (above) => {
      start("/today");
      await tap("Sammlung");
      await tap("Pflanze");
      await tap(above);
      await tap("Heute");
      await reaches("/today", 0);
      await tap("Sammlung");
      await reaches(PLANT, 2);
      expect(screen.getByTestId("viewer").textContent).toBe("zu");
      back();
      await reaches("/collection", 1);
    },
  );

  it("US-QS-32 a page that is gone says so with a way back, and then the tab returns to the list", async () => {
    await leftThePlant();
    await press("Löschen");
    await tap("Sammlung");
    await reaches(PLANT, 2);
    expect(screen.getByRole("heading").textContent).toBe("Diese Pflanze gibt es nicht mehr.");
    await tap("Zur Liste");
    await reaches("/collection", 1);
    await tap("Heute");
    await reaches("/today", 0);
    await tap("Sammlung");
    await reaches("/collection", 1);
  });
});

describe("US-QS-32 · P-05 issue 3216 nothing of a tab survives the account", () => {
  it("US-QS-32 nothing is brought back after a sign-out", async () => {
    await leftThePlant();
    await press("Abmelden");
    await press("Anmelden");
    await tap("Sammlung");
    await reaches("/collection", 1);
  });

  it("US-QS-32 neither the page nor the filter is brought back for another account", async () => {
    start("/today");
    await tap("Sammlung");
    await tap("Filtern");
    await tap("Pflanze");
    await tap("Heute");
    await reaches("/today", 0);
    await press("Konto wechseln");
    await tap("Sammlung");
    await reaches("/collection", 1);
  });
});

describe("US-QS-32 · SG-NAV-02 issue 3216 the other destinations", () => {
  it("US-QS-32 Konto brings back the Prüfliste it also holds", async () => {
    start("/today");
    await tap("Konto");
    await tap("Prüfliste");
    await tap("Heute");
    await reaches("/today", 0);
    await tap("Konto");
    await reaches("/review", 2);
    back();
    await reaches("/account", 1);
  });

  it.each([
    ["system Back", () => back(), () => back()],
    ["the chevron", () => tap("Zu den Einstellungen"), () => tap("Zu Konto")],
  ])(
    "US-QS-17 · US-QS-32 Konto brings back a topic page with its section below, and %s goes down both",
    async (_way, toSection, toKonto) => {
      start("/today");
      await tap("Konto");
      await tap("Einstellungen");
      await tap("Datenschutz");
      await tap("Heute");
      await reaches("/today", 0);
      await tap("Konto");
      await reaches("/account/settings/privacy", 3);
      await toSection();
      await reaches("/account/settings", 2);
      await toKonto();
      await reaches("/account", 1);
      back();
      await reaches("/today", 0);
    },
  );

  it("US-QS-32 · SG-NAV-06 a lock view is brought back on the tab it was opened from", async () => {
    start("/today");
    await tap("Sammlung");
    await tap("Sperre");
    await tap("Heute");
    await reaches("/today", 0);
    await tap("Sammlung");
    await reaches("/unlock/soz", 2);
  });

  it("US-QS-32 a destination that is switched off brings nothing back and leads where it is switched on", async () => {
    start("/discover/card/c1");
    await tap("Heute");
    await reaches("/today", 0);
    await tap("Entdecken");
    await reaches("/account/functions", 1);
  });
});

const DEVICE = "/collection/devices/d1";
const DEVICES = "/collection/devices";
const VERLAUF = `${PLANT}?page=verlauf`;

/** The device d1 is open above the device list, and the tab is left for "Heute". */
async function leftTheDevice() {
  start("/today");
  await tap("Sammlung");
  await tap("Geräte");
  await tap("Gerät");
  await reaches(DEVICE, 3);
  await tap("Heute");
  await reaches("/today", 0);
}

/** A reload keeps the history entries and the page on screen; what the page load knew about the tabs is gone. */
function reload() {
  cleanup();
  render(
    <TransitionRouter>
      <Shell />
    </TransitionRouter>,
  );
}

describe("US-QS-32 · SG-NAV-05 issue 3249 a tab brings back every page of its stack", () => {
  it("US-QS-32 · SG-NAV-05 the chevron of a page two levels down steps back to the list, and on to Heute", async () => {
    await leftTheDevice();
    await tap("Sammlung");
    await reaches(DEVICE, 3);
    await tap("Zu den Geräten");
    await reaches(DEVICES, 2);
    back();
    await reaches("/collection", 1);
    back();
    await reaches("/today", 0);
  });

  it("US-QS-32 · SG-NAV-05 system Back goes down the same stack, to the start and on to Heute", async () => {
    await leftTheDevice();
    await tap("Sammlung");
    await reaches(DEVICE, 3);
    back();
    await reaches(DEVICES, 2);
    back();
    await reaches("/collection", 1);
    back();
    await reaches("/today", 0);
  });

  it("US-QS-32 · SG-NAV-05 the stack comes back when two other tabs are chosen in between", async () => {
    await leftTheDevice();
    await tap("Konto");
    await tap("Prüfliste");
    await reaches("/review", 2);
    await tap("Heute");
    await reaches("/today", 0);
    await tap("Sammlung");
    await reaches(DEVICE, 3);
    back();
    await reaches(DEVICES, 2);
  });

  it("US-QS-32 · SG-NAV-05 a tab left and reopened twice keeps the same entries", async () => {
    await leftTheDevice();
    await tap("Sammlung");
    await reaches(DEVICE, 3);
    const length = window.history.length;
    await tap("Heute");
    await reaches("/today", 0);
    await tap("Sammlung");
    await reaches(DEVICE, 3);
    expect(window.history.length).toBe(length);
    await tap("Heute");
    await reaches("/today", 0);
    await tap("Sammlung");
    await reaches(DEVICE, 3);
    back();
    await reaches(DEVICES, 2);
  });

  it("US-QS-32 · SG-NAV-05 a page of the stack that was left with Back is not brought back", async () => {
    await leftTheDevice();
    await tap("Sammlung");
    await reaches(DEVICE, 3);
    back();
    await reaches(DEVICES, 2);
    back();
    await reaches("/collection", 1);
    await tap("Heute");
    await reaches("/today", 0);
    await tap("Sammlung");
    await reaches("/collection", 1);
  });

  it("US-QS-32 · SG-NAV-05 a Verlauf is a page of its own: the chevron goes down one entry, the tab then opens the list", async () => {
    start("/today");
    await tap("Sammlung");
    await tap("Pflanze");
    await tap("Verlauf");
    await reaches(VERLAUF, 3);
    await tap("Heute");
    await reaches("/today", 0);
    await tap("Sammlung");
    await reaches(VERLAUF, 3);
    await tap("Zur Pflanze");
    await reaches(PLANT, 2);
    await tap("Zur Liste");
    await reaches("/collection", 1);
    await tap("Heute");
    await reaches("/today", 0);
    await tap("Sammlung");
    await reaches("/collection", 1);
    back();
    await reaches("/today", 0);
  });

  it("US-QS-32 · SG-NAV-05 a Verlauf is a page of its own: Back goes down one entry at a time", async () => {
    start("/today");
    await tap("Sammlung");
    await tap("Pflanze");
    await tap("Verlauf");
    await reaches(VERLAUF, 3);
    await tap("Heute");
    await reaches("/today", 0);
    await tap("Sammlung");
    await reaches(VERLAUF, 3);
    back();
    await reaches(PLANT, 2);
    back();
    await reaches("/collection", 1);
    back();
    await reaches("/today", 0);
  });

  it("US-QS-32 · SG-NAV-02 a case of the Prüfliste comes back on Konto, and Back goes down to Konto's start", async () => {
    start("/today");
    await tap("Konto");
    await tap("Prüfliste");
    await tap("Prüffall");
    await reaches("/review/c1", 3);
    await tap("Heute");
    await reaches("/today", 0);
    await tap("Konto");
    await reaches("/review/c1", 3);
    back();
    await reaches("/review", 2);
    back();
    await reaches("/account", 1);
    back();
    await reaches("/today", 0);
  });

  it("US-QS-32 · SG-NAV-02 each page of the stack comes back at its own place", async () => {
    start("/today");
    await tap("Sammlung");
    scrollPage(50);
    await tap("Pflanze");
    scrollPage(200);
    await tap("Verlauf");
    scrollPage(340);
    await tap("Heute");
    await reaches("/today", 0);
    scrollPage(0);
    await tap("Sammlung");
    await reaches(VERLAUF, 3);
    await waitFor(() => expect(window.scrollY).toBe(340));
    back();
    await reaches(PLANT, 2);
    await waitFor(() => expect(window.scrollY).toBe(200));
    back();
    await reaches("/collection", 1);
    await waitFor(() => expect(window.scrollY).toBe(50));
  });

  it("US-QS-32 after a reload the tab brings back the page on screen alone, as before the stack was known", async () => {
    await leftTheDevice();
    await tap("Sammlung");
    await reaches(DEVICE, 3);
    reload();
    await reaches(DEVICE, 3);
    await tap("Heute");
    await reaches("/today", 0);
    await tap("Sammlung");
    await reaches(DEVICE, 2);
    await tap("Zu den Geräten");
    await reaches(DEVICES, 2);
  });
});

describe("US-QS-32 · P-05 issue 3249 the stack of a tab does not outlive the account", () => {
  it("US-QS-32 · P-05 no page of the stack is brought back for another account", async () => {
    await leftTheDevice();
    await press("Konto wechseln");
    await tap("Sammlung");
    await reaches("/collection", 1);
    await tap("Pflanze");
    await reaches(PLANT, 2);
    await tap("Heute");
    await reaches("/today", 0);
    await tap("Sammlung");
    await reaches(PLANT, 2);
  });

  it("US-QS-32 · P-05 no page of the stack is brought back after a sign-out", async () => {
    await leftTheDevice();
    await press("Abmelden");
    await press("Anmelden");
    await tap("Sammlung");
    await reaches("/collection", 1);
  });
});

describe("US-QS-32 · SG-NAV-05 issue 1855 a card page above the grid opens again", () => {
  it("US-QS-32 the card stepped to opens again with its tab, and one Back returns to the grid", async () => {
    start("/today");
    await tap("Sammlung");
    await tap("Sammlerkarten");
    await reaches("/collection/cards", 2);
    await tap("Karte");
    await reaches("/collection/card/Aloe", 3);
    await tap("Nächste Karte");
    await reaches("/collection/card/Haworthia", 3);
    await tap("Heute");
    await reaches("/today", 0);
    await tap("Sammlung");
    await reaches("/collection/card/Haworthia", 3);
    back();
    await reaches("/collection/cards", 2);
    back();
    await reaches("/collection", 1);
  });
});
