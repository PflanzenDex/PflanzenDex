// @vitest-environment jsdom
import { cleanup, render } from "@testing-library/react";
import type { Species } from "@pflanzendex/core";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CreateForm } from "./create-form";

// Records the edit callback that each render hands to `useEdited`; the real hook runs unchanged.
const edits = vi.hoisted(() => ({ callbacks: [] as unknown[] }));
vi.mock("../../model/refusal", async (importOriginal) => {
  const real = await importOriginal<typeof import("../../model/refusal")>();
  return {
    ...real,
    useEdited: (...args: Parameters<typeof real.useEdited>) => {
      edits.callbacks.push(args[1]);
      return real.useEdited(...args);
    },
  };
});

const species = { id: "a1", latinName: "Dracaena trifasciata", germanName: "Bogenhanf" } as Species;
const props = {
  species,
  siblings: [],
  locations: [],
  zones: { items: [], failed: false },
  onSend: vi.fn(async () => null),
  onCancel: vi.fn(),
};

afterEach(() => {
  cleanup();
  edits.callbacks.length = 0;
});

describe("US-QS-03 · the create form watches its fields with one edit callback", () => {
  it("US-QS-03 an unrelated rerender hands the same edit callback to the form, so the watch is not set up again", () => {
    const { rerender } = render(<CreateForm {...props} />);
    rerender(<CreateForm {...props} />);
    rerender(<CreateForm {...props} />);
    expect(edits.callbacks.length).toBeGreaterThanOrEqual(3);
    expect(new Set(edits.callbacks).size).toBe(1);
  });
});
