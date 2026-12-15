// @vitest-environment jsdom
import { act, cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AppShell } from "./app-shell";
import { useAnnounce } from "../../../shared/platform/announcer/context";
import {
  BRAND_HREF,
  DISPLAY_NAME,
  destinationHeading,
  pageTitle,
} from "../../../shared/patterns/navigation/nav-item";
import { BRAND_LINK_LABEL } from "../../../shared/patterns/navigation/navigation/navigation";
import {
  CATALOG_ADDRESS,
  DIFFICULTY_ADDRESS,
  MANAGE_ADDRESS,
  PHASES_ADDRESS,
  WISHLIST_MODE_ADDRESS,
  accountAddress,
  navItems,
  PATHS,
  profileAddress,
  todayAddress,
  viewAddress,
  viewTitle,
} from "../../../shared/patterns/navigation/navigation/navigation";

afterEach(cleanup);

type Who = Parameters<typeof navItems>[0];
const labels = (who: Who = {}) => navItems(who).map((i) => i.label);

/** The shell renders the destinations twice (header row and bottom bar); the header row is the full list. */
const headerLinks = (path: string, who: Who = {}) => {
  render(
    <MemoryRouter initialEntries={[path]}>
      <AppShell items={navItems(who)}>
        <p>Inhalt</p>
      </AppShell>
    </MemoryRouter>,
  );
  return within(screen.getByRole("navigation", { name: "Hauptnavigation" }));
};

const setOnline = (online: boolean) =>
  Object.defineProperty(navigator, "onLine", { configurable: true, value: online });

/** Says a buffered write the way the outbox does: an announcement and the text that shows on screen (US-QS-10). */
function SayBuffered() {
  const announcer = useAnnounce();
  return (
    <>
      <button
        type="button"
        onClick={() =>
          announcer?.announce(
            "Du bist offline. Wird gesendet.",
            "Du bist offline. Wird gesendet, sobald du wieder online bist: Gesichert.",
          )
        }
      >
        Puffern
      </button>
      <button type="button" onClick={() => announcer?.announce("", null)}>
        Zurücknehmen
      </button>
    </>
  );
}

const shell = (children: ReactNode = <p>Inhalt</p>) => (
  <MemoryRouter initialEntries={["/"]}>
    <AppShell items={navItems({})}>{children}</AppShell>
  </MemoryRouter>
);

describe("US-QS-32 · the offline banner at the top of the content (SG-STATE-05, SG-FEED-05, DS-54)", () => {
  afterEach(() => {
    delete (navigator as { onLine?: boolean }).onLine;
  });

  it("US-QS-32 · SG-STATE-05 the offline banner is a status in the flow, between the top bar and `main`, and covers nothing", () => {
    setOnline(false);
    render(shell());
    const title = screen.getByText("Du bist offline");
    const banner = screen.getByRole("status");
    const main = document.querySelector("main");
    const header = document.querySelector("header");
    expect(banner.contains(title)).toBe(true);
    // In the flow of the content column: after the top bar, before `main`, and not inside `main`.
    expect(main?.contains(banner)).toBe(false);
    expect(
      header && banner.compareDocumentPosition(header) & Node.DOCUMENT_POSITION_PRECEDING,
    ).toBeTruthy();
    expect(
      main && banner.compareDocumentPosition(main) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(banner.parentElement?.parentElement).toBe(main?.parentElement);
    // No overlay: nothing is fixed, nothing lets pointer input through, nothing floats above the content (SG-FEED-05).
    expect(document.querySelectorAll(".fixed:not(a), .pointer-events-none")).toHaveLength(0);
    expect(banner.closest(".fixed")).toBeNull();
    expect(banner.textContent).toContain(
      "Manches wird gesendet, sobald du wieder online bist. Anderes geht erst wieder mit Verbindung.",
    );
  });

  it("US-QS-32 · SG-FEED-04 the state is announced once when it begins, not again on a re-render, and not while online", () => {
    setOnline(true);
    const online = render(shell());
    expect(screen.queryByRole("status")).toBeNull();
    expect(document.querySelector('.sr-only[aria-live="polite"]')?.textContent).toBe("");
    online.unmount();
    setOnline(false);
    const offline = render(shell());
    const heard = () => document.querySelector('.sr-only[aria-live="polite"]')?.textContent;
    expect(heard()).toBe(
      "Du bist offline. Manches wird gesendet, sobald du wieder online bist. Anderes geht erst wieder mit Verbindung.",
    );
    offline.rerender(shell(<p>Anderer Inhalt</p>));
    // A second announcement of the same text would carry a trailing no-break space (the announcer's repeat rule).
    expect(heard()).toBe(
      "Du bist offline. Manches wird gesendet, sobald du wieder online bist. Anderes geht erst wieder mit Verbindung.",
    );
  });

  it("US-QS-32 · SG-FEED-02 a note of the announcer shows in the same banner instead of the offline text: one banner, one message", async () => {
    setOnline(false);
    render(shell(<SayBuffered />));
    await userEvent.click(screen.getByRole("button", { name: "Puffern" }));
    const banners = screen.getAllByRole("status");
    expect(banners).toHaveLength(1);
    expect(banners[0]?.textContent).toContain(
      "Du bist offline. Wird gesendet, sobald du wieder online bist: Gesichert.",
    );
    expect(banners[0]?.textContent).not.toContain("Manches wird gesendet");
    expect(document.querySelector("main")?.contains(banners[0] ?? null)).toBe(false);
    // The note is no overlay either (SG-FEED-05).
    expect(document.querySelectorAll(".fixed:not(a), .pointer-events-none")).toHaveLength(0);
    // The sender takes the note away: the banner says "offline" again while the network is away.
    await userEvent.click(screen.getByRole("button", { name: "Zurücknehmen" }));
    expect(screen.getAllByRole("status")).toHaveLength(1);
    expect(screen.getByRole("status").textContent).toContain("Manches wird gesendet");
  });

  it("US-QS-32 · SG-FEED-05 a note while the device is online shows in the banner at the top too, and goes with the note", async () => {
    setOnline(true);
    render(shell(<SayBuffered />));
    expect(screen.queryByRole("status")).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Puffern" }));
    expect(screen.getByRole("status").textContent).toContain("Wird gesendet, sobald du wieder");
    await userEvent.click(screen.getByRole("button", { name: "Zurücknehmen" }));
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("US-QS-32 · SG-STATE-05 the banner gives its place back when the network returns, and `main` keeps its classes", () => {
    setOnline(false);
    render(shell());
    const main = document.querySelector("main");
    const classes = main?.className;
    expect(screen.getByRole("status")).toBeTruthy();
    setOnline(true);
    act(() => void window.dispatchEvent(new Event("online")));
    expect(screen.queryByRole("status")).toBeNull();
    expect(document.querySelector("main")?.className).toBe(classes);
  });
});

describe("US-QS-32 · SG-FEED-01 the shell needs no toast provider", () => {
  it("US-QS-32 · SG-FEED-01 the shell renders without a toast viewport: no live region of a toast exists", () => {
    render(shell());
    // Only the announcer's region is left: one polite region, no assertive one (SG-FEED-04).
    expect(document.querySelectorAll("[aria-live]")).toHaveLength(1);
    expect(document.querySelector('[aria-live="assertive"]')).toBeNull();
  });
});

describe("US-BES-10 navigation", () => {
  it("US-QS-32 · US-BES-10 Prüfliste is no destination: no list entry, and Konto is the current tab on its page (SG-NAV-01)", () => {
    expect(labels()).not.toContain("Prüfliste");
    const nav = headerLinks("/review", { reviewer: true });
    expect(nav.queryByRole("link", { name: "Prüfliste" })).toBeNull();
    expect(nav.getByRole("link", { name: "Konto" }).getAttribute("aria-current")).toBe("page");
    cleanup();
    // A plain keeper cannot open the page: no tab is current there.
    const plain = headerLinks("/review");
    expect(plain.getByRole("link", { name: "Konto" }).getAttribute("aria-current")).toBeNull();
  });
});

describe("US-DEV-06 navigation", () => {
  it("US-ONB-05 a locked destination keeps its place, order and name and carries a text mark", () => {
    const plain = navItems({});
    const marked = navItems({ locks: { friends: "Noch gesperrt" } });
    expect(marked.map((i) => i.label)).toEqual(plain.map((i) => i.label));
    expect(marked.find((i) => i.label === "Freunde")?.note).toBe("Noch gesperrt");
    expect(marked.filter((i) => i.note)).toHaveLength(1);
    render(
      <MemoryRouter>
        <AppShell items={marked}>
          <p>Inhalt</p>
        </AppShell>
      </MemoryRouter>,
    );
    const link = within(screen.getByRole("navigation", { name: "Hauptnavigation" })).getByRole(
      "link",
      { name: /Freunde/ },
    );
    expect(link.textContent).toContain("Noch gesperrt");
  });

  it("US-ONB-05 US-QS-14 in the bottom bar a locked destination carries a lock, not a second line of words (issue 1830)", () => {
    const show = (mark: "Noch gesperrt" | "Bald") =>
      render(
        <MemoryRouter>
          <AppShell items={navItems({ locks: { friends: mark } })}>
            <p>Inhalt</p>
          </AppShell>
        </MemoryRouter>,
      );
    const locked = show("Noch gesperrt");
    const bar = within(screen.getByRole("navigation", { name: "Navigation unten" }));
    // The name still says it; the words are for assistive technology only, so the bar keeps one line of labels.
    const link = bar.getByRole("link", { name: /^Freunde\s*, Noch gesperrt$/ });
    const words = within(link).getByText(/Noch gesperrt/);
    expect(words.classList).toContain("sr-only");
    const mark = link.querySelector("[data-lock-mark]");
    expect(mark?.getAttribute("data-lock-mark")).toBe("locked");
    expect(mark?.getAttribute("aria-hidden")).toBe("true");
    expect(mark?.querySelector("svg")).toBeTruthy();
    // An open destination has no mark.
    expect(bar.getByRole("link", { name: "Heute" }).querySelector("[data-lock-mark]")).toBeNull();
    locked.unmount();
    show("Bald");
    const soon = within(screen.getByRole("navigation", { name: "Navigation unten" })).getByRole(
      "link",
      { name: /^Freunde\s*, Bald$/ },
    );
    expect(soon.querySelector("[data-lock-mark]")?.getAttribute("data-lock-mark")).toBe("soon");
  });

  it("US-QS-32 no destination has a group: the heading Verwaltung left the sidebar with the role entries (SG-NAV-01)", () => {
    expect(navItems({}).filter((i) => "group" in i)).toEqual([]);
  });

  it("US-ONB-05 / FR-ONB-06 without locks (style many) the navigation is exactly as before", () => {
    expect(navItems({ locks: {} })).toEqual(navItems({}));
    expect(navItems({}).some((i) => i.note)).toBe(false);
  });

  it("US-QS-32 · US-DEV-06 with the function group social off Freunde stays in its place and says Aus, and opens its layer in Was die App kann (SG-NAV-01)", () => {
    expect(labels({ social: true })).toEqual(labels({ social: false }));
    expect(labels({ social: false })).toContain("Freunde");
    const off = navItems({ social: false });
    expect(off.map((i) => i.label)).toEqual(["Heute", "Sammlung", "Entdecken", "Freunde", "Konto"]);
    const friends = off.find((i) => i.label === "Freunde");
    expect(friends?.note).toBe("Aus");
    expect(friends?.href).toBe(PATHS.friends);
    expect(friends?.leadsTo).toBe("/account/functions?sheet=fn-friends");
    expect(off.filter((i) => i.note || i.leadsTo)).toHaveLength(1);
    // With the function on, Freunde has neither.
    expect(navItems({ social: true }).find((i) => i.label === "Freunde")?.leadsTo).toBeUndefined();
  });
});

describe("US-ACC-05 navigation", () => {
  it("US-QS-32 · US-ACC-05 Betreiber is no destination either: no list entry, and Konto is the current tab on its page (SG-NAV-01)", () => {
    expect(labels()).not.toContain("Betreiber");
    const nav = headerLinks("/operator", { operator: true });
    expect(nav.queryByRole("link", { name: "Betreiber" })).toBeNull();
    expect(nav.getByRole("link", { name: "Konto" }).getAttribute("aria-current")).toBe("page");
  });
});

describe("US-QS-07 · DS-25 navigation items", () => {
  it("US-QS-07 · DS-25 every destination links to the address of its view; the two role pages are no destinations", () => {
    const items = navItems({});
    const { review, operator, ...destinations } = PATHS;
    expect(review).toBe("/review");
    expect(operator).toBe("/operator");
    expect(items.map((i) => i.href).sort()).toEqual(Object.values(destinations).sort());
  });

  it("US-QS-32 · DS-25 the bottom bar shows the five destinations and nothing else, with no Mehr", () => {
    render(
      <MemoryRouter initialEntries={["/"]}>
        <AppShell items={navItems({})}>
          <p>Inhalt</p>
        </AppShell>
      </MemoryRouter>,
    );
    const bar = within(screen.getByRole("navigation", { name: "Navigation unten" }));
    expect(bar.getAllByRole("link").map((l) => l.textContent)).toEqual([
      "Heute",
      "Sammlung",
      "Entdecken",
      "Freunde",
      "Konto",
    ]);
    expect(bar.queryAllByRole("button")).toEqual([]);
  });
});

describe("US-QS-16 · the brand leads to Heute", () => {
  it("US-QS-16 · the brand link leads to Heute, and on a destination only that one is marked active", () => {
    render(
      <MemoryRouter initialEntries={["/collection"]}>
        <AppShell items={navItems({})}>
          <p>Inhalt</p>
        </AppShell>
      </MemoryRouter>,
    );
    for (const name of ["Navigation unten", "Navigation seitlich", "Hauptnavigation"]) {
      const nav = within(screen.getByRole("navigation", { name }));
      for (const link of nav.getAllByRole("link"))
        expect(link.getAttribute("aria-current") === "page", link.textContent ?? "").toBe(
          link.textContent === "Sammlung",
        );
    }
    const brand = within(screen.getByRole("navigation", { name: "Hauptnavigation" })).getByRole(
      "link",
      { name: "PflanzenDéx, zu Heute" },
    );
    expect(brand.getAttribute("href")).toBe("/today");
  });
});

describe("US-QS-07 · DS-22 navigation icons", () => {
  it("US-QS-07 · DS-22 every destination has a decorative icon", () => {
    const items = navItems({});
    expect(items.length).toBe(Object.values(PATHS).length - 2);
    for (const item of items) expect(item.icon, item.label).not.toBeNull();
  });

  it("US-QS-07 · DS-22 the bottom bar slots show an aria-hidden icon and keep the label as the name", () => {
    render(
      <MemoryRouter initialEntries={["/"]}>
        <AppShell items={navItems({})}>
          <p>Inhalt</p>
        </AppShell>
      </MemoryRouter>,
    );
    const bar = within(screen.getByRole("navigation", { name: "Navigation unten" }));
    for (const el of bar.getAllByRole("link")) {
      const svg = el.querySelector("svg");
      expect(svg, el.textContent ?? "").not.toBeNull();
      expect(svg?.getAttribute("aria-hidden")).toBe("true");
    }
    expect(bar.getByRole("link", { name: "Heute" })).toBeTruthy();
  });

  it("US-QS-32 · DS-25 the bar holds Heute, Sammlung, Entdecken, Freunde and Konto; Start is no destination", () => {
    const items = navItems({});
    expect(items.map((i) => i.label)).toEqual([
      "Heute",
      "Sammlung",
      "Entdecken",
      "Freunde",
      "Konto",
    ]);
    expect(items.map((i) => i.label)).not.toContain("Pokédex");
    expect(items.map((i) => i.label)).not.toContain("Bestand");
    expect(items.map((i) => i.label)).not.toContain("Start");
    expect(items.map((i) => i.href)).not.toContain("/");
  });
});

describe("US-QS-14 Wunschliste and Artenvergleich are modes of the Sammlung", () => {
  it("US-QS-14 · US-WUN-01 · US-BES-05 the navigation lists neither of them and has no path for them", () => {
    const labels = navItems({}).map((i) => i.label);
    expect(labels).not.toContain("Wunschliste");
    expect(labels).not.toContain("Artenvergleich");
    expect(Object.values(PATHS)).not.toContain("/wishlist");
    expect(Object.values(PATHS)).not.toContain("/difficulty");
  });

  it("US-QS-14 the addresses of the two modes are on the Sammlung", () => {
    expect(WISHLIST_MODE_ADDRESS).toBe("/collection?view=wishlist");
    expect(DIFFICULTY_ADDRESS).toBe("/collection?view=species&sort=difficulty");
    expect(viewTitle("/wishlist")).toBe("PflanzenDéx");
  });
});

describe("US-QS-14 Behandlung and Hinweise are sections of Heute", () => {
  it("US-QS-14 the navigation lists neither Behandlung nor Hinweise", () => {
    const labels = navItems({}).map((i) => i.label);
    expect(labels).not.toContain("Behandlung");
    expect(labels).not.toContain("Hinweise");
    expect(Object.values(PATHS)).not.toContain("/treatments");
    expect(Object.values(PATHS)).not.toContain("/hints");
  });

  it("US-QS-14 · US-QS-18 the topics are pages below Heute, and Heute keeps its title", () => {
    expect(todayAddress("treatments")).toBe("/today/treatments");
    expect(todayAddress("hints")).toBe("/today/hints");
    expect(viewTitle("/today/treatments")).toBe("Behandlungen – PflanzenDéx");
    expect(viewTitle("/today")).toBe("Heute – PflanzenDéx");
    expect(viewTitle("/unlock/equipment")).toBe("Funktion freischalten – PflanzenDéx");
  });
});

describe("US-QS-14 · issue 1097 the heading of a destination while it loads", () => {
  it("US-QS-14 · issue 1097 four destinations are named by their entry; Konto and any other address get none", () => {
    expect(["/today", "/collection", "/discover", "/friends"].map(destinationHeading)).toEqual([
      "Heute",
      "Sammlung",
      "Entdecken",
      "Freunde",
    ]);
    for (const other of [
      "/account",
      "/account/settings",
      "/discover/species/x",
      "/collection/species/x",
      "/friends/abc",
      "/review",
      "/operator",
      "/unlock/equipment",
    ])
      expect(destinationHeading(other)).toBeNull();
  });

  it("US-QS-14 · issue 1097 the heading equals the label of the entry, so the start frame and the page agree", () => {
    for (const href of ["/today", "/collection", "/discover", "/friends"]) {
      const entry = navItems({}).find((item) => item.href === href);
      expect(destinationHeading(href)).toBe(entry?.label);
    }
  });
});

describe("US-QS-14 the destination Sammlung", () => {
  it("US-QS-14 the page title is the same for the plants and the species mode", () => {
    expect(viewTitle(PATHS.collection)).toBe("Sammlung – PflanzenDéx");
    expect(navItems({}).find((i) => i.href === "/collection")?.label).toBe("Sammlung");
  });
});

describe("US-QS-32 the pages of the roles keep their page title (US-QS-09)", () => {
  it("US-QS-32 · US-QS-09 /review is Prüfliste and /operator is Betreiber, although neither is a destination any more", () => {
    expect(viewTitle(PATHS.review)).toBe("Prüfliste – PflanzenDéx");
    expect(viewTitle(PATHS.operator)).toBe("Betreiber – PflanzenDéx");
  });
});

describe("display name (US-QS-14)", () => {
  it("US-QS-14: the product is displayed as PflanzenDéx and titles end with it", () => {
    expect(DISPLAY_NAME).toBe("PflanzenDéx");
    expect(BRAND_LINK_LABEL).toBe("PflanzenDéx, zu Heute");
    expect(BRAND_HREF).toBe(PATHS.today);
    expect(pageTitle("X")).toBe("X – PflanzenDéx");
    expect(pageTitle()).toBe("PflanzenDéx");
  });
});

describe("US-QS-14 Konto and Einstellungen are one destination", () => {
  it("US-QS-14 · US-ACC-02 the navigation lists Konto but not Einstellungen, and no path /settings", () => {
    const labels = navItems({}).map((i) => i.label);
    expect(labels).toContain("Konto");
    expect(labels).not.toContain("Einstellungen");
    expect(Object.values(PATHS)).not.toContain("/settings");
    expect(accountAddress("settings")).toBe("/account/settings");
    expect(accountAddress("profile")).toBe("/account/profile");
    expect(viewTitle("/account")).toBe("Konto – PflanzenDéx");
  });
});

describe("US-QS-14 Pflegephasen, Pflegeprofil and Standorte und Licht moved into the Sammlung", () => {
  it("US-QS-14 the navigation lists none of the three and no path for them", () => {
    const names = labels();
    for (const gone of ["Pflegephasen", "Pflegeprofil", "Standorte und Licht"])
      expect(names).not.toContain(gone);
    for (const path of ["/care-phases", "/care-profile", "/light"])
      expect(Object.values(PATHS)).not.toContain(path);
  });

  it("US-QS-14 links to the three open their place in the Sammlung; other views keep their path", () => {
    expect(viewAddress("carePhases")).toBe("/collection?view=plants&group=phase");
    expect(viewAddress("light")).toBe("/collection?view=plants&manage=locations");
    expect(viewAddress("careProfile")).toBe("/collection?view=species");
    expect(PHASES_ADDRESS).toBe(viewAddress("carePhases"));
    expect(MANAGE_ADDRESS).toBe(viewAddress("light"));
    expect(viewAddress("friends")).toBe("/friends");
  });
});

describe("US-QS-14 the catalog is a mode of Entdecken, not a destination", () => {
  it("US-QS-14 the navigation has no entry Arten and the old Arten address leads to the catalog mode", () => {
    expect(labels()).not.toContain("Arten");
    expect(CATALOG_ADDRESS).toBe("/discover?view=catalog");
    expect(viewAddress("species")).toBe(CATALOG_ADDRESS);
  });

  it("US-QS-14 a species profile lives below Entdecken, which stays the current destination, and has its own title", () => {
    expect(profileAddress("a 1")).toBe("/discover/species/a%201");
    expect(viewTitle(profileAddress("a1"))).toBe(pageTitle("Artprofil"));
    const nav = headerLinks(profileAddress("a1"));
    expect(nav.getByRole("link", { name: "Entdecken" }).getAttribute("aria-current")).toBe("page");
  });

  it("US-QS-32 · SG-NAV-08 a species page keeps the tab it was opened from selected, and only that one", () => {
    const opened: [string, string, string][] = [
      ["/collection/species/a1", "Sammlung", "Entdecken"],
      ["/discover/species/a1", "Entdecken", "Sammlung"],
    ];
    for (const [path, selected, other] of opened) {
      const nav = headerLinks(path);
      expect(nav.getByRole("link", { name: selected }).getAttribute("aria-current")).toBe("page");
      expect(nav.getByRole("link", { name: other }).getAttribute("aria-current")).toBeNull();
      cleanup();
    }
  });

  it("US-QS-32 five destinations are the bottom bar, whatever the role of the account (SG-NAV-01)", () => {
    expect(navItems({}).length).toBe(5);
  });
});

describe("US-QS-11 · the desktop navigation shows the key of its destination", () => {
  it("US-QS-11 Heute and Sammlung show their key in the sidebar and tell it to assistive technology; the bottom bar shows none", () => {
    render(
      <MemoryRouter initialEntries={["/today"]}>
        <AppShell items={navItems({})} shortcutMode="plain">
          <p>Inhalt</p>
        </AppShell>
      </MemoryRouter>,
    );
    const sidebar = document.querySelector('[data-side-nav="sidebar"]') as HTMLElement;
    const heute = within(sidebar).getByRole("link", { name: "Heute" });
    expect(heute.getAttribute("aria-keyshortcuts")).toBe("h");
    expect(heute.querySelector("kbd")?.textContent).toBe("h");
    expect(heute.querySelector("kbd")?.getAttribute("aria-hidden")).toBe("true");
    const sammlung = within(sidebar).getByRole("link", { name: "Sammlung" });
    expect(sammlung.getAttribute("aria-keyshortcuts")).toBe("s");
    // The link name stays the destination: the key is hidden from the accessible name.
    expect(heute.textContent).toBe("Heute" + "h");
    const bottom = document.querySelector("nav[data-bottom-bar]") as HTMLElement;
    expect(bottom.querySelector("kbd")).toBeNull();
  });

  it("US-QS-11 with the shortcuts off the navigation shows no key and no keyboard hint", () => {
    render(
      <MemoryRouter initialEntries={["/today"]}>
        <AppShell items={navItems({})} shortcutMode="disabled">
          <p>Inhalt</p>
        </AppShell>
      </MemoryRouter>,
    );
    const sidebar = document.querySelector('[data-side-nav="sidebar"]') as HTMLElement;
    const heute = within(sidebar).getByRole("link", { name: "Heute" });
    expect(heute.getAttribute("aria-keyshortcuts")).toBeNull();
    expect(heute.querySelector("kbd")).toBeNull();
  });
});

describe("US-QS-14 the bars below and from 30 rem of window height", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("US-QS-14 the app bar and the bottom bar are in the flow by default and fixed or sticky only in the tall window", () => {
    render(
      <MemoryRouter initialEntries={["/today"]}>
        <AppShell items={navItems({})}>
          <p>Inhalt</p>
        </AppShell>
      </MemoryRouter>,
    );
    const header = document.querySelector("header") as HTMLElement;
    const bar = document.querySelector("nav[data-bottom-bar]") as HTMLElement;
    const main = screen.getByRole("main");
    // The base classes carry no position; the tall-window variant (from 30 rem of height) adds the sticky and fixed ones.
    expect(header.classList).toContain("tall-window:sticky");
    expect(header.classList).not.toContain("sticky");
    expect(bar.classList).toContain("tall-window:fixed");
    expect(bar.classList).not.toContain("fixed");
    expect(header.compareDocumentPosition(main) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(main.compareDocumentPosition(bar) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("US-QS-14 the shell writes the measured heights as variables, and removes them when it unmounts", () => {
    // jsdom has no layout and no ResizeObserver: a 45 px app bar and a 75 px bottom bar are measured by hand.
    vi.stubGlobal(
      "ResizeObserver",
      class {
        observe() {}
        disconnect() {}
      },
    );
    vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (
      this: Element,
    ) {
      const height = this.matches("nav[data-bottom-bar]") ? 75 : this.tagName === "HEADER" ? 45 : 0;
      return {
        x: 0,
        y: 0,
        width: 320,
        height,
        top: 0,
        left: 0,
        right: 320,
        bottom: height,
      } as DOMRect;
    });
    const { unmount } = render(
      <MemoryRouter initialEntries={["/today"]}>
        <AppShell items={navItems({})}>
          <p>Inhalt</p>
        </AppShell>
      </MemoryRouter>,
    );
    const html = document.documentElement.style;
    const main = screen.getByRole("main");
    // The ring room of 8 px is added to each bar; tokens.css applies these only in the tall window (from 30 rem).
    expect(html.getPropertyValue("--header-clearance")).toBe("53px");
    expect(html.getPropertyValue("--bar-clearance")).toBe("83px");
    // The real bar height without the ring room: the pinned decision row sticks on it (issue 2777).
    expect(html.getPropertyValue("--bar-height")).toBe("75px");
    expect(main.style.getPropertyValue("--bar-reserve")).toBe("83px");
    unmount();
    expect(html.getPropertyValue("--header-clearance")).toBe("");
    expect(html.getPropertyValue("--bar-clearance")).toBe("");
    expect(html.getPropertyValue("--bar-height")).toBe("");
    expect(main.style.getPropertyValue("--bar-reserve")).toBe("");
  });
});

describe("US-BES-17 print of the shell", () => {
  it("US-BES-17 the shell root has no print:hidden, so printing another page keeps its content and margins", () => {
    render(
      <MemoryRouter initialEntries={["/today"]}>
        <AppShell items={navItems({})}>
          <p>Inhalt</p>
        </AppShell>
      </MemoryRouter>,
    );
    // The skip link is the first child of the shell root (app-shell.tsx).
    const root = screen.getByRole("link", { name: "Zum Inhalt springen" }).parentElement;
    expect(root?.className).toContain("md:flex-row");
    expect(root?.className).not.toContain("print:hidden");
  });

  it("US-QS-14 the reserve follows the bar when only its safe-area padding grows (issue 1818)", () => {
    // A phone browser that goes edge to edge raises `env(safe-area-inset-bottom)` from 0 to 16 px: the bar grows by its
    // bottom padding alone. Only an observer of the border box reports that; the content box keeps its size.
    const observed: Array<{ target: Element; box: string | undefined }> = [];
    let notify: () => void = () => {};
    vi.stubGlobal(
      "ResizeObserver",
      class {
        constructor(callback: () => void) {
          notify = callback;
        }
        observe(target: Element, options?: { box?: string }) {
          observed.push({ target, box: options?.box });
        }
        disconnect() {}
      },
    );
    let barHeight = 59;
    vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (
      this: Element,
    ) {
      const height = this.matches("nav[data-bottom-bar]") ? barHeight : 0;
      return {
        x: 0,
        y: 0,
        width: 360,
        height,
        top: 0,
        left: 0,
        right: 360,
        bottom: height,
      } as DOMRect;
    });
    render(
      <MemoryRouter initialEntries={["/today"]}>
        <AppShell items={navItems({})}>
          <p>Inhalt</p>
        </AppShell>
      </MemoryRouter>,
    );
    const main = screen.getByRole("main");
    expect(main.style.getPropertyValue("--bar-reserve")).toBe("67px");
    expect(observed.length).toBeGreaterThan(0);
    expect(observed.some((o) => o.target.matches("nav[data-bottom-bar]"))).toBe(true);
    expect(observed.every((o) => o.box === "border-box")).toBe(true);

    barHeight = 75;
    notify();
    expect(main.style.getPropertyValue("--bar-reserve")).toBe("83px");
    expect(document.documentElement.style.getPropertyValue("--bar-clearance")).toBe("83px");
    expect(document.documentElement.style.getPropertyValue("--bar-height")).toBe("75px");
  });
});
