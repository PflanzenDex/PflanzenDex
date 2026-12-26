// @vitest-environment jsdom
import type { ReactNode } from "react";
import { QueryClientProvider } from "@tanstack/react-query";
import { renderHook, waitFor } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { createQueryClient } from "@/shared/data";
import { useCollectionFollowsCare } from "./collection-follows-care";

// US-QS-32 · P-10: the tiles of the plants follow a measurement that "Messen" saved above the list.
function setup() {
  const client = createQueryClient();
  client.setQueryData(["collection", "overview", "cards", {}], { cards: [] });
  client.setQueryData(["collection", "hints"], { hints: [] });
  client.setQueryData(["light", "zones"], { zones: [] });
  client.setQueryData(["care", "measurements", "e1"], { measurements: [] });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  renderHook(() => useCollectionFollowsCare(), { wrapper });
  const stale = (key: readonly unknown[]) => client.getQueryState(key)?.isInvalidated === true;
  return { client, stale };
}

describe("US-QS-32 the collection follows the writes of the care data", () => {
  it("US-QS-32 a measurement that invalidates the care data invalidates the cards and the hints of the collection", async () => {
    const { client, stale } = setup();
    await client.invalidateQueries({ queryKey: ["care", "measurements", "e1"] });
    await waitFor(() => expect(stale(["collection", "overview", "cards", {}])).toBe(true));
    expect(stale(["collection", "hints"])).toBe(true);
  });

  it("US-QS-32 a write of another module leaves the collection as it is, and the collection does not call the care data again (no loop)", async () => {
    const { client, stale } = setup();
    await client.invalidateQueries({ queryKey: ["light", "zones"] });
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(stale(["collection", "overview", "cards", {}])).toBe(false);
    await client.invalidateQueries({ queryKey: ["collection", "hints"] });
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(stale(["care", "measurements", "e1"])).toBe(false);
  });
});
