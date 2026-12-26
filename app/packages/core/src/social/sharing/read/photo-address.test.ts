import { describe, expect, it } from "vitest";
import { friendPhotoPath, previewPhotoPath } from "./photo-address";

const FRIENDSHIP = "00000000-0000-4000-8000-0000000000f1";
const SPECIMEN = "00000000-0000-4000-8000-000000000001";

describe("US-SOZ-04 US-WAC-05 NFR-12 the address of a shared photo carries the version", () => {
  it("US-SOZ-04 the friend's address names the friendship and the specimen, never an object name", () => {
    expect(
      friendPhotoPath({ friendshipId: FRIENDSHIP, specimenId: SPECIMEN, photo: "0a1b2c" }),
    ).toBe(`/friends/${FRIENDSHIP}/shared/${SPECIMEN}/photo?v=0a1b2c`);
  });

  it("US-SOZ-04 the preview's address names the specimen only", () => {
    expect(previewPhotoPath({ specimenId: SPECIMEN, photo: "0a1b2c" })).toBe(
      `/sharing/preview/${SPECIMEN}/photo?v=0a1b2c`,
    );
  });

  it("NFR-12 a replaced photo gets a new address; a stored object name gives the version too", () => {
    const a = previewPhotoPath({ specimenId: SPECIMEN, photo: "first" });
    const b = previewPhotoPath({ specimenId: SPECIMEN, photo: "second.webp" });
    expect(a).not.toBe(b);
    expect(b.endsWith("?v=second")).toBe(true);
  });

  it("US-SOZ-04 an id with a slash cannot leave its path segment", () => {
    expect(friendPhotoPath({ friendshipId: "a/b", specimenId: "c?d", photo: "v" })).toBe(
      "/friends/a%2Fb/shared/c%3Fd/photo?v=v",
    );
  });
});
