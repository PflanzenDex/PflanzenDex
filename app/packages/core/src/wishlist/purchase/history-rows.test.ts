import { beforeEach, describe, expect, it } from "vitest";
import { wishBought, wishDiscarded } from "../index";
import { InMemoryWishes } from "../test-helpers";

// US-QS-32 (SG-LIST-03): a row of "Gekauft" and "Verworfen" is an object row with the picture of the wish and its German
// name, so the entries carry both. A picture comes with its source (DM-WUN-01); a stored copy is the only one a viewer loads.
const STORED = "00000000-0000-4000-8000-00000000a001";
const REMOTE = "00000000-0000-4000-8000-00000000a002";
const PLAIN = "00000000-0000-4000-8000-00000000a003";
const NO_SOURCE = "00000000-0000-4000-8000-00000000a004";
const GONE = "00000000-0000-4000-8000-00000000a005";

let wishes: InMemoryWishes;

beforeEach(() => {
  wishes = new InMemoryWishes();
  const image = {
    imageUrl: "https://upload.example/aloe.jpg",
    imageSource: "Wikimedia Commons",
    license: "CC BY-SA 4.0",
  };
  wishes.seed("anna", {
    id: STORED,
    name: "Aloe vera",
    german: "Echte Aloe",
    status: "bought",
    ...image,
    imageObject: "obj-1.webp",
  });
  wishes.seed("anna", { id: REMOTE, name: "Cereus", status: "bought", ...image });
  wishes.seed("anna", { id: PLAIN, name: "Haworthia", status: "bought" });
  wishes.seed("anna", {
    id: NO_SOURCE,
    name: "Sedum",
    status: "bought",
    imageUrl: "https://upload.example/sedum.jpg",
  });
  wishes.seed("anna", {
    id: GONE,
    name: "Crassula",
    german: "Pfennigbaum",
    status: "discarded",
    ...image,
    imageObject: "obj-2.webp",
  });
  wishes.seed("ben", { id: "b1", name: "Bens Wunsch", status: "bought", ...image });
});

describe("US-QS-32 the bought wishes carry the German name and the picture", () => {
  it("US-QS-32 a bought wish names its German name apart from the title (P-08: null while unknown)", async () => {
    const { bought } = await wishBought({ wishes }, "anna");
    expect(bought.map((w) => [w.name, w.german])).toEqual([
      ["Aloe vera", "Echte Aloe"],
      ["Cereus", null],
      ["Haworthia", null],
      ["Sedum", null],
    ]);
  });

  it("US-QS-32 a bought wish carries its picture with the source and whether a stored copy exists", async () => {
    const { bought } = await wishBought({ wishes }, "anna");
    const image = (id: string) => bought.find((w) => w.id === id)?.image;
    expect(image(STORED)).toEqual({
      url: "https://upload.example/aloe.jpg",
      source: "Wikimedia Commons",
      license: "CC BY-SA 4.0",
      stored: true,
    });
    expect(image(REMOTE)).toMatchObject({ stored: false });
  });

  it("US-QS-32 a bought wish without a picture, or with a picture without a source, has none (DM-WUN-01)", async () => {
    const { bought } = await wishBought({ wishes }, "anna");
    expect(bought.find((w) => w.id === PLAIN)?.image).toBeNull();
    expect(bought.find((w) => w.id === NO_SOURCE)?.image).toBeNull();
  });

  it("US-QS-32 the picture of another account never flows in (P-05)", async () => {
    const { bought } = await wishBought({ wishes }, "anna");
    expect(bought.map((w) => w.id)).not.toContain("b1");
  });
});

describe("US-QS-32 the discarded wishes carry the German name and the picture", () => {
  it("US-QS-32 a discarded wish carries its German name and its stored picture", async () => {
    const { discarded } = await wishDiscarded({ wishes }, "anna");
    expect(discarded).toEqual([
      {
        id: GONE,
        name: "Crassula",
        title: "Pfennigbaum (Crassula)",
        german: "Pfennigbaum",
        image: {
          url: "https://upload.example/aloe.jpg",
          source: "Wikimedia Commons",
          license: "CC BY-SA 4.0",
          stored: true,
        },
      },
    ]);
  });
});
