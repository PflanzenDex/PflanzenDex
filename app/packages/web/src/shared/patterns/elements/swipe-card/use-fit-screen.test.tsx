// @vitest-environment jsdom
import { cleanup, render, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fitScreen, useFitScreen } from "./use-fit-screen";

// jsdom measures nothing, so the page is modelled: `rest` px of everything else, a picture that is 320 px wide (240 px high)
// unless `--picture-max` narrows it, and `names` px more for long names that are not cut yet.
let rest = 0;
let names = 0;
let phone = true;

const WINDOW = 700;

function deck(parent: HTMLElement = document.body): HTMLElement {
  const root = document.createElement("div");
  root.innerHTML = "<figure data-card-picture><div></div></figure>";
  parent.append(root);
  return root;
}

const pictureWidth = (root: HTMLElement) =>
  Math.min(320, parseFloat(root.style.getPropertyValue("--picture-max") || "320"));

function measure(root: HTMLElement): void {
  const box = root.querySelector("figure")?.firstElementChild as HTMLElement;
  box.getBoundingClientRect = () => ({ height: (pictureWidth(root) * 3) / 4 }) as DOMRect;
  Object.defineProperty(document.body, "offsetHeight", {
    configurable: true,
    get: () => rest + (pictureWidth(root) * 3) / 4 + (root.hasAttribute("data-tight") ? 0 : names),
  });
}

const fit = (parent?: HTMLElement) => {
  const root = deck(parent);
  measure(root);
  fitScreen(root);
  return root;
};

beforeEach(() => {
  rest = 400;
  names = 0;
  phone = true;
  vi.stubGlobal("innerHeight", WINDOW);
  vi.stubGlobal("matchMedia", () => ({ matches: phone }));
});

afterEach(() => {
  cleanup();
  document.body.innerHTML = "";
  delete (document.body as { offsetHeight?: number }).offsetHeight;
  vi.unstubAllGlobals();
});

describe("US-ENT-01 · US-TAU-01 a swipe deck fits the window of a phone (issue 3316)", () => {
  it("US-ENT-01 leaves the picture and the names as they are where the page does not scroll", () => {
    const root = fit();
    expect(root.style.getPropertyValue("--picture-max")).toBe("");
    expect(root.hasAttribute("data-tight")).toBe(false);
  });

  it("US-ENT-01 makes the picture smaller first, by no more than what is over", () => {
    rest = 500;
    names = 0;
    const root = fit();
    expect(root.style.getPropertyValue("--picture-max")).toBe("266px");
    expect(root.hasAttribute("data-tight")).toBe(false);
    expect(document.body.offsetHeight).toBeLessThanOrEqual(WINDOW);
  });

  it("US-ENT-01 cuts long names only when the smallest picture is not enough, and the picture stays 7.5 rem wide", () => {
    rest = 600;
    names = 40;
    const root = fit();
    expect(root.style.getPropertyValue("--picture-max")).toBe("120px");
    expect(root.hasAttribute("data-tight")).toBe(true);
    expect(document.body.offsetHeight).toBeLessThanOrEqual(WINDOW);
  });

  it("US-ENT-01 keeps the names whole where cutting them would not save the scroll (WCAG 1.4.10)", () => {
    rest = 700;
    names = 40;
    const root = fit();
    expect(root.hasAttribute("data-tight")).toBe(false);
  });

  it("US-ENT-01 changes nothing on a wide window", () => {
    rest = 600;
    phone = false;
    const root = fit();
    expect(root.style.getPropertyValue("--picture-max")).toBe("");
  });

  it("US-TAU-01 changes nothing in a deck that is hidden behind the page of a card", () => {
    rest = 600;
    const hidden = document.createElement("div");
    hidden.hidden = true;
    document.body.append(hidden);
    const root = fit(hidden);
    expect(root.style.getPropertyValue("--picture-max")).toBe("");
  });
});

function Deck() {
  const ref = useFitScreen<HTMLDivElement>();
  return (
    <div
      ref={(node) => {
        ref.current = node;
        if (node) measure(node);
      }}
    >
      <figure data-card-picture="">
        <div />
      </figure>
    </div>
  );
}

describe("US-ENT-01 · US-TAU-01 useFitScreen fits again when the window changes (issue 3316)", () => {
  it("US-ENT-01 fits the deck when it appears and when the window is resized", async () => {
    rest = 500;
    const { container } = render(<Deck />);
    const root = container.firstElementChild as HTMLElement;
    expect(root.style.getPropertyValue("--picture-max")).toBe("266px");
    rest = 400;
    window.dispatchEvent(new Event("resize"));
    await waitFor(() => expect(root.style.getPropertyValue("--picture-max")).toBe(""));
  });
});
