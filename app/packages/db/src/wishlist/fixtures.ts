import type { Fixtures } from "../kernel/index.ts";

// Tables of the module `wishlist` (FR-QG-07). A wish needs nothing but its name; the target zone stays unknown.
// A postponement is one "Später" of the stack on a species (US-ENT-12); it holds no wish.
export const FIXTURES_WISHLIST: Fixtures = {
  wish: () => ({ name: "Haworthia fasciata" }),
  discover_postponement: () => ({
    name: "Haworthia fasciata",
    name_key: "haworthia fasciata",
    times: 1,
    postponed_at: "2026-12-23T10:00:00Z",
  }),
};
