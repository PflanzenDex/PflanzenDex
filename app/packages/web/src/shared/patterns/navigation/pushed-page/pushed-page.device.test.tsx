// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it } from "vitest";
import {
  pushedPageAddress,
  pushedPageKindOf,
  pushedPagePattern,
  useDevicePageId,
  useParentBack,
} from "./pushed-page";

afterEach(cleanup);

function Probe() {
  const id = useDevicePageId();
  const back = useParentBack("collection", "device");
  return (
    <output>
      {String(id)}|{back.parent}|{back.label}
    </output>
  );
}

const at = (path: string) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <Probe />
    </MemoryRouter>,
  );

describe("US-QS-32 · US-EQU-01 the page of a device is a pushed page below the list 'Geräte'", () => {
  it("US-QS-32 it has one address for both tabs and a pattern with the id parameter", () => {
    expect(pushedPagePattern("collection", "device")).toBe("/collection/device/:pageId");
    expect(pushedPageAddress("collection", "device", "d 1")).toBe("/collection/device/d%201");
    expect(pushedPageKindOf("/collection/device/d1")).toBe("device");
  });

  it("US-QS-32 the address decides which device the page shows; any other address names none", () => {
    at("/collection/device/d1");
    expect(screen.getByRole("status", { hidden: true }).textContent).toContain("d1|");
    cleanup();
    at("/collection?view=equipment");
    expect(screen.getByRole("status", { hidden: true }).textContent).toContain("null|");
  });

  it("US-QS-32 · SG-NAV-09 an id that does not decode names an empty device, so the page says it is not there", () => {
    at("/collection/device/%E0%A4%A");
    expect(screen.getByRole("status", { hidden: true }).textContent).toMatch(/^\|/);
  });

  it("US-QS-32 · SG-NAV-05 · SG-HEAD-04 the chevron leads to the list of the devices and names it", () => {
    at("/collection/device/d1");
    expect(screen.getByRole("status", { hidden: true }).textContent).toContain(
      "/collection/devices|Zurück zu Geräte",
    );
  });
});
