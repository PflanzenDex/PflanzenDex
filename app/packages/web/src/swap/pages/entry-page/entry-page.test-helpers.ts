// A `.ts` module without JSX: its sample texts are test data (the literal-text rule exempts `*.test-helpers.ts`).
import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createElement, type ReactElement } from "react";
import { Link, Route, Routes } from "react-router";
import { expect } from "vitest";
import { AnnouncerProvider } from "@/shared/platform/announcer/announcer";
import { TransitionRouter } from "@/shared/platform/routing/route-transition/transition-router/transition-router";

/** A page of the exchange under the real router, with a tab link beside it and the list it was opened from. */
type Open = { path: string; route: string; page: ReactElement };

export const LIST = "/friends/exchange";

const route = (path: string, element: ReactElement) =>
  createElement(Route, { key: path, path, element });

function mount(open: Open) {
  const routes = createElement(Routes, {
    key: "routes",
    children: [
      route(open.route, open.page),
      route(LIST, createElement(Link, { to: open.path }, "Eintrag öffnen")),
      route("/today", createElement("p", null, "Heutige Aufgaben")),
    ],
  });
  const app = createElement(AnnouncerProvider, {
    children: [createElement(Link, { key: "tab", to: "/today" }, "Heute"), routes],
  });
  render(createElement(TransitionRouter, { children: app }));
}

/** The page as the keeper reaches it: from the list of `part`, one step above it. */
export async function openFromList(open: Open, part: string) {
  window.history.replaceState(null, "", `${LIST}?part=${part}`);
  mount(open);
  await userEvent.click(screen.getByRole("link", { name: "Eintrag öffnen" }));
}

/** The page by its address: the browser history holds nothing below it. */
export function openDirectly(open: Open) {
  window.history.replaceState(null, "", open.path);
  mount(open);
}

const where = () => window.location.pathname + window.location.search;
export const arrived = (address: string) => waitFor(() => expect(where()).toBe(address));
const tab = () => screen.getByRole("link", { name: "Heute" });
const chevronLink = () => screen.getByRole("link", { name: "Zurück zu Tauschbörse" });

export const systemBack = () => act(async () => window.history.back());
export const tapTab = () => userEvent.click(tab());
export const chevron = () => userEvent.click(chevronLink());

const list = (part: string) => `${LIST}?part=${part}`;

/**
 * The ways off a page that its forms do not offer: where each one leads, and the control that has the focus when it is
 * taken (`null`: system Back leaves the focus in the field), so "Weiter bearbeiten" gives it back there (WCAG 2.4.3).
 */
export const WAYS = [
  { way: "the chevron", leave: chevron, held: chevronLink, to: list },
  { way: "system Back", leave: systemBack, held: null, to: list },
  { way: "a tab", leave: tapTab, held: tab, to: () => "/today" },
] as const;
