// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { BESIDE_LIST } from "@/shared/patterns/navigation/pushed-page/pushed-page.state";
import { createTransitions } from "./view-transitions";

const doc = document as unknown as { startViewTransition?: unknown };

/** The marker on the root at the moment a transition starts: the CSS picks the keyframes by it. */
const markers: (string | undefined)[] = [];

function setup(opts: { supported: boolean; reduced: boolean }) {
  window.matchMedia = ((q: string) => ({
    matches: opts.reduced && q.includes("reduce"),
  })) as typeof window.matchMedia;
  markers.length = 0;
  const started = vi.fn((update: () => Promise<void>) => {
    markers.push(document.documentElement.dataset.routeTransition);
    void update();
    return {
      ready: Promise.resolve(),
      finished: Promise.resolve(),
      updateCallbackDone: Promise.resolve(),
    };
  });
  if (opts.supported) doc.startViewTransition = started;
  else delete doc.startViewTransition;
  return started;
}
const a = { pathname: "/a", state: null };
const b = { pathname: "/b", state: null };

afterEach(() => {
  delete doc.startViewTransition;
  delete document.documentElement.dataset.routeTransition;
});

describe("US-QS-14 · route transition (progressive enhancement, ADR 0011 decision 5)", () => {
  it("US-QS-14 a view change runs inside a view transition and the new view is rendered by it", () => {
    const started = setup({ supported: true, reduced: false });
    const apply = vi.fn();
    expect(createTransitions().run(a, b, apply)).toBe(true);
    expect(started).toHaveBeenCalledOnce();
    expect(apply).toHaveBeenCalledOnce();
    expect(markers).toEqual(["push"]);
    expect(document.documentElement.dataset.routeTransition).toBe("push");
  });

  it("US-QS-14 with reduced motion no transition starts and the caller renders the change itself", () => {
    const started = setup({ supported: true, reduced: true });
    const apply = vi.fn();
    expect(createTransitions().run(a, b, apply)).toBe(false);
    expect(started).not.toHaveBeenCalled();
    expect(apply).not.toHaveBeenCalled();
    expect(document.documentElement.dataset.routeTransition).toBeUndefined();
  });

  it("US-QS-14 without browser support nothing changes", () => {
    setup({ supported: false, reduced: false });
    expect(createTransitions().run(a, b, vi.fn())).toBe(false);
  });

  it("US-QS-14 a switch inside a view or a change of the query alone does not cross-fade", () => {
    const started = setup({ supported: true, reduced: false });
    const t = createTransitions();
    expect(t.run(a, { ...a }, vi.fn())).toBe(false);
    expect(t.run(a, { pathname: "/b", state: { keepFocus: true } }, vi.fn())).toBe(false);
    expect(started).not.toHaveBeenCalled();
  });

  it("US-QS-32 · SG-NAV-02 the page a tab brings back comes without a transition, Back out of it has one", () => {
    const started = setup({ supported: true, reduced: false });
    const page = { pathname: "/b", state: { resumePlace: true } };
    const t = createTransitions();
    expect(t.run(a, page, vi.fn(), { action: "PUSH", delta: 1 })).toBe(false);
    expect(started).not.toHaveBeenCalled();
    expect(t.run(page, a, vi.fn(), { action: "POP", delta: -1 })).toBe(true);
    expect(started).toHaveBeenCalledOnce();
  });

  it("US-QS-14 the marker goes when the transition has finished", async () => {
    setup({ supported: true, reduced: false });
    createTransitions().run(a, b, vi.fn());
    await Promise.resolve();
    await Promise.resolve();
    expect(document.documentElement.dataset.routeTransition).toBeUndefined();
  });

  it("US-QS-14 a skipped transition (ready rejects with AbortError) leaves no unhandled rejection and the marker goes", async () => {
    const unhandled = vi.fn();
    process.on("unhandledRejection", unhandled);
    try {
      doc.startViewTransition = () => ({
        ready: Promise.reject(new DOMException("Transition was skipped", "AbortError")),
        finished: Promise.resolve(),
        updateCallbackDone: Promise.resolve(),
      });
      createTransitions().run(a, b, vi.fn());
      await new Promise((resolve) => setTimeout(resolve, 0));
      expect(unhandled).not.toHaveBeenCalled();
      expect(document.documentElement.dataset.routeTransition).toBeUndefined();
    } finally {
      process.off("unhandledRejection", unhandled);
    }
  });
});

describe("US-QS-33 · 'Bewegung aus' stops the route transition like the device setting", () => {
  it("US-QS-33 with the account choice 'Bewegung aus' no transition starts, also when the device does not ask for it", () => {
    const started = setup({ supported: true, reduced: false });
    document.documentElement.dataset.motion = "reduced";
    const apply = vi.fn();
    expect(createTransitions().run(a, b, apply)).toBe(false);
    expect(started).not.toHaveBeenCalled();
    delete document.documentElement.dataset.motion;
  });
});

const PUSH = { action: "PUSH", delta: 1 };
const BACK = { action: "POP", delta: -1 };
const at = (pathname: string, state: unknown = null) => ({ pathname, state });

describe("US-QS-14 · the direction marker on the root (SG-MOTION-09, d-222)", () => {
  it("US-QS-14 a step into a page below the tab sets the marker push for the transition", () => {
    const started = setup({ supported: true, reduced: false });
    const t = createTransitions();
    expect(t.run(at("/collection"), at("/collection/plant/p1"), vi.fn(), PUSH)).toBe(true);
    expect(started).toHaveBeenCalledOnce();
    expect(markers).toEqual(["push"]);
  });

  it("US-QS-14 the Back out of that page sets the marker pop, also for a Back in the browser", () => {
    setup({ supported: true, reduced: false });
    const t = createTransitions();
    expect(t.run(at("/collection/plant/p1"), at("/collection"), vi.fn(), BACK)).toBe(true);
    expect(markers).toEqual(["pop"]);
  });

  it("US-QS-14 a forward step in the history slides the page in like a push", () => {
    setup({ supported: true, reduced: false });
    const forward = { action: "POP", delta: 1 };
    createTransitions().run(at("/collection"), at("/collection/plant/p1"), vi.fn(), forward);
    expect(markers).toEqual(["push"]);
  });

  it("US-QS-14 a switch between tabs cuts: no view transition starts, no marker is set, the caller renders it at once", () => {
    const started = setup({ supported: true, reduced: false });
    const apply = vi.fn();
    const t = createTransitions();
    expect(t.run(at("/today"), at("/collection"), apply, PUSH)).toBe(false);
    expect(t.run(at("/collection/plant/p1"), at("/discover"), apply, PUSH)).toBe(false);
    expect(started).not.toHaveBeenCalled();
    expect(apply).not.toHaveBeenCalled();
    expect(document.documentElement.dataset.routeTransition).toBeUndefined();
  });

  it("US-QS-14 a replaced entry (a redirect, a Back without an entry below) has no direction and cuts", () => {
    const started = setup({ supported: true, reduced: false });
    const replace = { action: "REPLACE", delta: 0 };
    expect(createTransitions().run(at("/a"), at("/b"), vi.fn(), replace)).toBe(false);
    expect(started).not.toHaveBeenCalled();
  });

  it("US-QS-14 a push onto a page with keepFocus is a switch inside a view and cuts, and so does the Back out of a page beside its list", () => {
    const started = setup({ supported: true, reduced: false });
    const t = createTransitions();
    const keep = { keepFocus: true };
    expect(t.run(at("/collection"), at("/collection/plant/p1", keep), vi.fn(), PUSH)).toBe(false);
    // Split view from 1024 px: the plant was opened beside its list with the mark, so its Back moves nothing either.
    const beside = { keepFocus: true, [BESIDE_LIST]: true };
    expect(t.run(at("/collection/plant/p1", beside), at("/collection"), vi.fn(), BACK)).toBe(false);
    expect(started).not.toHaveBeenCalled();
  });

  it("US-QS-14 Back from a page with keepFocus alone (a walked card, a changed filter, a closed notice) slides back as a pop", () => {
    const started = setup({ supported: true, reduced: false });
    const walked = at("/collection/card/c2", { keepFocus: true });
    expect(createTransitions().run(walked, at("/collection"), vi.fn(), BACK)).toBe(true);
    expect(started).toHaveBeenCalledOnce();
    expect(markers).toEqual(["pop"]);
  });

  it("US-QS-14 Back onto an entry with keepFocus alone (a filtered review list, a walked card) slides as well", () => {
    setup({ supported: true, reduced: false });
    const filtered = at("/review", { keepFocus: true });
    expect(createTransitions().run(at("/review/case/r1"), filtered, vi.fn(), BACK)).toBe(true);
    expect(markers).toEqual(["pop"]);
  });

  it("US-QS-14 the direction does not depend on the writing direction: the marker is the same in right-to-left, the CSS mirrors it", () => {
    setup({ supported: true, reduced: false });
    document.documentElement.dir = "rtl";
    try {
      createTransitions().run(at("/collection"), at("/collection/plant/p1"), vi.fn(), PUSH);
      expect(markers).toEqual(["push"]);
    } finally {
      document.documentElement.removeAttribute("dir");
    }
  });

  it("US-QS-14 a second transition keeps its marker when the first one ends late (skipped by the second)", async () => {
    let finishFirst: () => void = () => undefined;
    const marks: (string | undefined)[] = [];
    let calls = 0;
    doc.startViewTransition = vi.fn((update: () => Promise<void>) => {
      void update();
      calls += 1;
      const finished =
        calls === 1
          ? new Promise<void>((resolve) => {
              finishFirst = resolve;
            })
          : new Promise<void>(() => undefined);
      return { ready: Promise.resolve(), finished, updateCallbackDone: Promise.resolve() };
    });
    window.matchMedia = (() => ({ matches: false })) as unknown as typeof window.matchMedia;
    const t = createTransitions();
    t.run(at("/collection"), at("/collection/plant/p1"), vi.fn(), PUSH);
    t.run(at("/collection/plant/p1"), at("/collection"), vi.fn(), BACK);
    finishFirst();
    await Promise.resolve();
    await Promise.resolve();
    marks.push(document.documentElement.dataset.routeTransition);
    expect(marks).toEqual(["pop"]);
  });
});

describe("US-QS-33 · reduced motion starts no direction transition at all", () => {
  it("US-QS-33 push and pop with the device setting: no transition, no marker, the caller renders the change itself", () => {
    const started = setup({ supported: true, reduced: true });
    const t = createTransitions();
    expect(t.run(at("/collection"), at("/collection/plant/p1"), vi.fn(), PUSH)).toBe(false);
    expect(t.run(at("/collection/plant/p1"), at("/collection"), vi.fn(), BACK)).toBe(false);
    expect(started).not.toHaveBeenCalled();
    expect(document.documentElement.dataset.routeTransition).toBeUndefined();
  });

  it("US-QS-33 Back from a page with keepFocus alone, with the device setting: no transition, as for every step back", () => {
    const started = setup({ supported: true, reduced: true });
    const walked = at("/collection/card/c2", { keepFocus: true });
    expect(createTransitions().run(walked, at("/collection"), vi.fn(), BACK)).toBe(false);
    expect(started).not.toHaveBeenCalled();
  });

  it("US-QS-33 'Bewegung aus' also stops the photo that grows into the viewer", () => {
    const started = setup({ supported: true, reduced: false });
    document.documentElement.dataset.motion = "reduced";
    document.body.innerHTML = '<button data-photo-thumb="photo-p1"></button>';
    try {
      const from = at("/collection");
      const to = at("/collection", { photoViewer: "photo-p1" });
      expect(createTransitions().run(from, to, vi.fn(), PUSH)).toBe(false);
      expect(started).not.toHaveBeenCalled();
    } finally {
      delete document.documentElement.dataset.motion;
      document.body.innerHTML = "";
    }
  });
});

describe("US-QS-14 · SG-MOTION-04 the photo grows from its thumbnail into the viewer and shrinks back", () => {
  const open = at("/collection", { photoViewer: "photo-p1", keepFocus: true });
  const closed = at("/collection", null);
  const thumbHtml = '<button data-photo-thumb="photo-p1"><img alt="" /></button>';
  afterEach(() => {
    document.body.innerHTML = "";
  });

  it("US-QS-14 opening the viewer runs a transition with the marker photo, although the address stays the same", async () => {
    const started = setup({ supported: true, reduced: false });
    document.body.innerHTML = thumbHtml;
    const t = createTransitions();
    const apply = vi.fn(() => {
      const img = document.createElement("img");
      img.setAttribute("data-photo-picture", "");
      document.body.append(img);
      t.settle();
    });
    expect(t.run(closed, open, apply, PUSH)).toBe(true);
    expect(started).toHaveBeenCalledOnce();
    expect(markers).toEqual(["photo"]);
    await Promise.resolve();
    await Promise.resolve();
    expect(apply).toHaveBeenCalledOnce();
  });

  it("US-QS-14 closing it (the close control, Back or a swipe down) runs the same transition in the other direction", () => {
    const started = setup({ supported: true, reduced: false });
    document.body.innerHTML = `${thumbHtml}<img data-photo-picture="" />`;
    expect(createTransitions().run(open, closed, vi.fn(), BACK)).toBe(true);
    expect(started).toHaveBeenCalledOnce();
    expect(markers).toEqual(["photo"]);
  });

  it("US-QS-14 a viewer without a thumbnail on the page (a photo of another kind) opens without a transition", () => {
    const started = setup({ supported: true, reduced: false });
    expect(createTransitions().run(closed, open, vi.fn(), PUSH)).toBe(false);
    expect(started).not.toHaveBeenCalled();
  });
});
