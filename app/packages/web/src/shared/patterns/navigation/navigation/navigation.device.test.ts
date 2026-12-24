import { describe, expect, it } from "vitest";
import { pageTitle } from "../nav-item";
import {
  deviceAddress,
  deviceIdOfPath,
  EQUIPMENT_MODE_ADDRESS,
  legacyDeviceAddress,
  viewTitle,
} from "./navigation";

describe("US-QS-32 · US-EQU-01 the page of a device has an address of its own", () => {
  it("US-QS-32 the address holds the id URI-encoded, and the path gives it back decoded", () => {
    expect(deviceAddress("a b/c")).toBe("/collection/device/a%20b%2Fc");
    expect(deviceIdOfPath("/collection/device/a%20b%2Fc")).toBe("a b/c");
    expect(deviceIdOfPath("/collection/device/d1/extra")).toBe("d1");
    expect(deviceAddress("d1", "?sheet=edit")).toBe("/collection/device/d1?sheet=edit");
  });

  it("US-QS-32 any other path, and an id that does not decode, names no device (SG-NAV-09)", () => {
    for (const other of ["/collection", "/collection/device/", "/collection/wish/d1", "/d1"])
      expect(deviceIdOfPath(other)).toBeNull();
    expect(deviceIdOfPath("/collection/device/%E0%A4%A")).toBeNull();
  });

  it("US-QS-32 the page has its own title in the tab, and its list is the mode Geräte of the Sammlung", () => {
    expect(viewTitle("/collection/device/d1")).toBe(pageTitle("Gerät"));
    expect(EQUIPMENT_MODE_ADDRESS).toBe("/collection?view=equipment");
  });
});

describe("US-QS-32 · US-EQU-01 the old address of a device's layer leads to its page", () => {
  it("US-QS-32 the layer of one device leads to its page and replaces the entry", () => {
    expect(legacyDeviceAddress("/collection", "?view=equipment&sheet=item-d1")).toBe(
      "/collection/device/d1",
    );
    expect(legacyDeviceAddress("/collection", "?sheet=item-d1&view=equipment")).toBe(
      "/collection/device/d1",
    );
  });

  it("US-QS-32 the old sheet of the list leads to its page, filtered when the sheet was (SG-NAV-04)", () => {
    expect(legacyDeviceAddress("/collection", "?view=equipment&sheet=items")).toBe(
      "/collection/devices",
    );
    expect(legacyDeviceAddress("/collection", "?sheet=items")).toBe("/collection/devices");
    expect(legacyDeviceAddress("/collection", "?view=equipment&sheet=items&tab=unpriced")).toBe(
      "/collection/devices?tab=unpriced",
    );
    expect(legacyDeviceAddress("/collection", "?view=equipment&sheet=items&tab=other")).toBe(
      "/collection/devices",
    );
    expect(legacyDeviceAddress("/collection", "?view=plants&sheet=items")).toBeNull();
    expect(legacyDeviceAddress("/today", "?sheet=items")).toBeNull();
  });

  it("US-QS-32 any other address, also the blank form and the other layers, is left alone", () => {
    expect(legacyDeviceAddress("/collection", "?view=equipment&sheet=new")).toBeNull();
    expect(legacyDeviceAddress("/collection", "?view=equipment&sheet=costs")).toBeNull();
    expect(legacyDeviceAddress("/collection", "?view=equipment")).toBeNull();
    expect(legacyDeviceAddress("/collection", "?view=plants&sheet=item-d1")).toBeNull();
    expect(legacyDeviceAddress("/today", "?view=equipment&sheet=item-d1")).toBeNull();
  });
});
