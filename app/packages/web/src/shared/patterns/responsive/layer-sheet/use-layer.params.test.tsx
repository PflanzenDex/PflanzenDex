// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, useLocation } from "react-router";
import { afterEach, describe, expect, it } from "vitest";
import { useLayer } from "./use-layer";

afterEach(cleanup);

let seen = "";
function Opener(props: { extra?: Record<string, string | null> }) {
  const location = useLocation();
  seen = location.search;
  const { openLayer } = useLayer("archive");
  return (
    <button type="button" onClick={(event) => openLayer(event.currentTarget, props.extra)}>
      Öffnen
    </button>
  );
}

async function openFrom(entry: string, extra?: Record<string, string | null>) {
  render(
    <MemoryRouter initialEntries={[entry]}>
      <Opener {...(extra ? { extra } : {})} />
    </MemoryRouter>,
  );
  await userEvent.click(screen.getByRole("button", { name: "Öffnen" }));
  return seen;
}

describe("US-QS-32 · useLayer: the parameters of openLayer", () => {
  it("US-QS-32 a string in extra is set, the layer's own parameter wins", async () => {
    expect(await openFrom("/c?view=plants", { tab: "a", sheet: "other" })).toBe(
      "?view=plants&tab=a&sheet=archive",
    );
  });

  it("US-QS-32 a null in extra removes that parameter from the new entry and keeps the others", async () => {
    expect(await openFrom("/c?view=plants&group=phase", { group: null })).toBe(
      "?view=plants&sheet=archive",
    );
  });

  it("US-QS-32 without extra the address is kept as it was", async () => {
    expect(await openFrom("/c?view=plants&group=phase")).toBe(
      "?view=plants&group=phase&sheet=archive",
    );
  });
});

describe("US-QS-15 · a layer opened by a reload closes to a list without its old position (issue 2334)", () => {
  function Closer() {
    seen = useLocation().search;
    const { closeLayer } = useLayer("archive");
    return (
      <button type="button" onClick={closeLayer}>
        Schließen
      </button>
    );
  }

  it("US-QS-15 issue 2334 · lfrom and its old name lpage leave the address with the layer", async () => {
    render(
      <MemoryRouter initialEntries={["/c?view=plants&sheet=archive&lfrom=24&lpage=2"]}>
        <Closer />
      </MemoryRouter>,
    );
    await userEvent.click(screen.getByRole("button", { name: "Schließen" }));
    expect(seen).toBe("?view=plants");
  });
});
