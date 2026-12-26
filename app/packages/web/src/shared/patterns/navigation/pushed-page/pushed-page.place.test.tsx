// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes, useLocation, type InitialEntry } from "react-router";
import { afterEach, describe, expect, it } from "vitest";
import { pushedState, useAccountBack, usePlaceBack } from "./pushed-page";

afterEach(cleanup);

function AccountChevron() {
  const back = useAccountBack();
  return (
    <button type="button" onClick={back.onBack}>
      {back.label}
    </button>
  );
}

function PlaceChevron() {
  const back = usePlaceBack("Zurück zur Prüfliste", "/review");
  return (
    <button type="button" onClick={back.onBack}>
      {back.label}
    </button>
  );
}

function Where() {
  const { pathname } = useLocation();
  return <p data-testid="where">{pathname}</p>;
}

const app = (entries: InitialEntry[], index?: number) => (
  <MemoryRouter {...(index === undefined ? {} : { initialIndex: index })} initialEntries={entries}>
    <Routes>
      <Route path="/review" element={<AccountChevron />} />
      <Route path="/review/:caseId" element={<PlaceChevron />} />
      <Route path="/account" element={<p>Konto</p>} />
    </Routes>
    <Where />
  </MemoryRouter>
);

const where = () => screen.getByTestId("where").textContent;

describe("US-BES-10 · US-ACC-05 · SG-NAV-05 the chevron of a page that leads back to a fixed place", () => {
  it("US-BES-10 the chevron of the Prüfliste is named after Konto", () => {
    render(app(["/review"]));
    expect(screen.getByRole("button", { name: "Zurück zu Konto" })).toBeTruthy();
  });

  it("US-BES-10 a direct link has no entry of the app below: the chevron replaces the page by Konto", async () => {
    render(app(["/review"]));
    await userEvent.click(screen.getByRole("button", { name: "Zurück zu Konto" }));
    expect(where()).toBe("/account");
  });

  it("US-BES-10 a page the app pushed: the chevron goes one entry back", async () => {
    render(app(["/account", { pathname: "/review/c1", state: pushedState() }], 1));
    await userEvent.click(screen.getByRole("button", { name: "Zurück zur Prüfliste" }));
    expect(where()).toBe("/account");
  });

  it("US-BES-10 a case opened by a direct link: the chevron leads to the Prüfliste, never out of the app", async () => {
    render(app(["/review/c1"]));
    await userEvent.click(screen.getByRole("button", { name: "Zurück zur Prüfliste" }));
    expect(where()).toBe("/review");
  });
});
