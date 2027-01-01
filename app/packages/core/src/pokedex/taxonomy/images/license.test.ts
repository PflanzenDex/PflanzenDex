import { describe, expect, it } from "vitest";
import { isFreeLicense } from "../../../kernel";
import type { ImageLicense } from "../types";
import { commonsLicenseName, imageLicenseOf } from "./license";

// US-ENT-04 (issue 3496): a new wish stores its license in the spelling Commons writes (`LicenseShortName`), the spelling a
// local copy from Commons stores too. The name passes the free-license rule and reads back as the same id.
describe("US-ENT-04 the license of a wish is named the way Commons writes it", () => {
  it.each([
    ["CC-BY-SA-4.0", "CC BY-SA 4.0"],
    ["CC-BY-4.0", "CC BY 4.0"],
    ["CC-BY-SA-3.0-DE", "CC BY-SA 3.0 de"],
    ["CC0-1.0", "CC0"],
    ["PD", "Public domain"],
  ] as const)("US-ENT-04 the id %s is written %s", (id, name) => {
    expect(commonsLicenseName(id)).toBe(name);
  });

  it.each<ImageLicense>([
    "CC-BY-SA-4.0",
    "CC-BY-4.0",
    "CC-BY-SA-2.5",
    "CC-BY-SA-3.0-DE",
    "CC0-1.0",
    "PD",
  ])(
    "US-ENT-04 the name of %s passes the free-license rule and reads back as the same id",
    (id) => {
      const name = commonsLicenseName(id);
      expect(isFreeLicense(name)).toBe(true);
      expect(imageLicenseOf(name)).toBe(id);
    },
  );

  it.each<ImageLicense>(["CC-BY-NC-4.0", "CC-BY-SA-3.0-DE-X", "CC-BY-4.0-de", "CC-BY-SA-4.0-"])(
    "US-ENT-04 the id %s has no Commons name and is refused, never guessed (P-08)",
    (id) => {
      expect(() => commonsLicenseName(id)).toThrow(id);
    },
  );
});
