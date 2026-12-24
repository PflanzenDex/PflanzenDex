import { describe, expect, it } from "vitest";
import type { AccountProfile } from "../../api/account-api";
import { wishlistValue } from "./group-values";

describe("FR-QG-26 the account rows read their German texts from the message table", () => {
  it("FR-QG-26 the wishlist row names the buffer per zone", () => {
    expect(wishlistValue({ replenishBuffer: 2 } as AccountProfile)).toBe("mind. 2 je Zone");
  });
});
