// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it } from "vitest";
import { ownsHeader, useAreaView } from "./area-view";

afterEach(cleanup);

function Probe() {
  const { view, onPlant, onWish, onDevice, onReference } = useAreaView();
  return (
    <>
      <output>{`${view}|${onPlant}|${onWish}|${onDevice}`}</output>
      <span data-testid="reference">{String(onReference)}</span>
    </>
  );
}

const at = (path: string) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <Probe />
    </MemoryRouter>,
  );
const read = () => screen.getByRole("status", { hidden: true }).textContent;

describe("US-QS-32 · US-EQU-01 the mode of the Sammlung follows the page that is open", () => {
  it("US-QS-32 the page of a device is a page of the devices, whatever mode the device remembers", () => {
    window.localStorage.clear();
    at("/collection/device/d1");
    expect(read()).toBe("equipment|false|false|true");
  });

  it.each(["costs", "needs", "lamps", "sensors", "equipment-wishes", "substrate"])(
    "US-QS-32 · US-EQU-09 the page /collection/%s is a page of the devices, whatever mode the device remembers",
    (page) => {
      window.localStorage.clear();
      at(`/collection/${page}`);
      expect(read()).toBe("equipment|false|false|true");
    },
  );

  it("US-QS-32 · US-LIC-06 the page of the light requirement is one of the plants and no page of the devices", () => {
    window.localStorage.clear();
    at("/collection/light-reference");
    expect(read()).toBe("plants|false|false|false");
    expect(screen.getByTestId("reference").textContent).toBe("true");
  });

  it("US-QS-32 the page of a plant is one of the plants and the page of a wish one of the wishes", () => {
    at("/collection/plant/p1");
    expect(read()).toBe("plants|true|false|false");
    cleanup();
    at("/collection/wish/w1");
    expect(read()).toBe("wishlist|false|true|false");
  });
});

describe("US-QS-32 · US-EQU-01 who owns the header of the area", () => {
  const base = {
    view: "equipment",
    onPlant: false,
    onWish: false,
    onDevice: false,
    onArchive: false,
    onReference: false,
    fullView: false,
    managing: false,
  } as const;

  it("US-BES-07 the archive page brings its own header (issue 1855)", () => {
    expect(ownsHeader({ ...base, view: "plants", onArchive: true })).toBe(true);
  });

  it("US-QS-32 · US-LIC-06 the page of the light requirement brings its own header", () => {
    expect(ownsHeader({ ...base, view: "plants", onReference: true })).toBe(true);
  });

  it("US-QS-32 the page of a device brings its own header, the list of the devices keeps the one of the area", () => {
    expect(ownsHeader({ ...base, onDevice: true })).toBe(true);
    expect(ownsHeader(base)).toBe(false);
  });
});
