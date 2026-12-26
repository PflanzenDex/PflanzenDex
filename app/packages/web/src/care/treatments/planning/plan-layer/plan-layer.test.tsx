// @vitest-environment jsdom
import { QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createQueryClient } from "../../../../shared/data";
import { PlanLayer } from "./plan-layer";

// The layer's address decides whether it is open; the planning state is counted by its reset.
const layer = vi.hoisted(() => ({ open: true }));
const planning = vi.hoisted(() => ({ reset: vi.fn() }));
vi.mock("@/shared/patterns/responsive/layer-sheet/layer-sheet", () => ({
  useLayer: () => ({ open: layer.open, closeLayer: () => {} }),
  LayerSheet: () => null,
}));
// A new object on every render, as the real hook returns it; only `reset` is the stable part the effect needs.
vi.mock("../planning", () => ({
  usePlanning: () => ({
    running: false,
    message: null,
    error: null,
    send: async () => false,
    reset: planning.reset,
  }),
}));

const client = createQueryClient();
const page = () => (
  <QueryClientProvider client={client}>
    <PlanLayer api="http://api" token={async () => "tok"} />
  </QueryClientProvider>
);

beforeEach(() => {
  layer.open = true;
  planning.reset.mockClear();
});
afterEach(() => {
  cleanup();
});

describe("US-QS-18 PlanLayer: the planning state is reset when its layer closes", () => {
  it("US-QS-18 resets once when the layer closes, and no rerender or reopening resets it again", () => {
    const { rerender } = render(page());
    expect(planning.reset).not.toHaveBeenCalled();
    rerender(page());
    expect(planning.reset).not.toHaveBeenCalled();

    layer.open = false;
    rerender(page());
    expect(planning.reset).toHaveBeenCalledTimes(1);
    rerender(page());
    expect(planning.reset).toHaveBeenCalledTimes(1);

    layer.open = true;
    rerender(page());
    expect(planning.reset).toHaveBeenCalledTimes(1);
  });
});
