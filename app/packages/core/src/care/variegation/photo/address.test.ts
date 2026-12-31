import { describe, expect, it } from "vitest";
import { variegationPhotoPath } from "./address";

const SPECIMEN = "00000000-0000-4000-8000-000000000001";
const EVENT = "00000000-0000-4000-8000-0000000000bb";

describe("US-VAR-07 NFR-12 the address of an event photo carries the version of the stored object", () => {
  it("US-VAR-07 a replaced photo gets a new address", () => {
    const at = (photo: string) =>
      variegationPhotoPath({ specimenId: SPECIMEN, eventId: EVENT, photo });
    expect(at("first.webp")).toBe(
      `/specimens/${SPECIMEN}/variegation-events/${EVENT}/photo?v=first`,
    );
    expect(at("second.webp")).not.toBe(at("first.webp"));
  });
});
