import { describe, expect, it } from "vitest";
import { ABOVE_HOME } from "@/shared/platform/routing/tab-stack/tab-stack";
import { restoreStack } from "./restore-stack";

const above = { [ABOVE_HOME]: true };
const pushed = { pagePushed: true };

describe("US-QS-32 · SG-SYS-02 · SG-NAV-05 the entries a restore builds above Heute", () => {
  it("US-QS-32 Heute needs nothing above it", () => {
    expect(restoreStack("/today")).toEqual([]);
  });

  it("US-QS-32 the start page of a tab is one entry above Heute", () => {
    expect(restoreStack("/discover?view=suggestions")).toEqual([
      { to: "/discover?view=suggestions", state: above },
    ]);
    expect(restoreStack("/collection?view=species")).toEqual([
      { to: "/collection?view=species", state: above },
    ]);
    expect(restoreStack("/friends")).toEqual([{ to: "/friends", state: above }]);
  });

  it("US-QS-32 a pushed page has the start page of its tab below it, so its Back and its chevron lead there", () => {
    expect(restoreStack("/collection/plant/p7")).toEqual([
      { to: "/collection?view=plants", state: above },
      { to: "/collection/plant/p7", state: pushed },
    ]);
    expect(restoreStack("/discover/species/abc?from=x")).toEqual([
      { to: "/discover?view=suggestions", state: above },
      { to: "/discover/species/abc?from=x", state: pushed },
    ]);
  });

  it("US-QS-32 a page of Konto, Prüfliste and Betreiber lie in the stack of Konto", () => {
    expect(restoreStack("/account/settings")).toEqual([
      { to: "/account", state: above },
      { to: "/account/settings", state: pushed },
    ]);
    expect(restoreStack("/review")).toEqual([
      { to: "/account", state: above },
      { to: "/review", state: pushed },
    ]);
    expect(restoreStack("/operator")).toEqual([
      { to: "/account", state: above },
      { to: "/operator", state: pushed },
    ]);
  });

  it("US-QS-32 a list of Heute is a pushed page directly above Heute", () => {
    expect(restoreStack("/today/watering")).toEqual([{ to: "/today/watering", state: pushed }]);
  });

  it("US-BEH-01 · US-QS-32 the page of a treatment lies on the list of treatments", () => {
    expect(restoreStack("/today/treatments/t1")).toEqual([
      { to: "/today/treatments", state: pushed },
      { to: "/today/treatments/t1", state: pushed },
    ]);
  });
});
