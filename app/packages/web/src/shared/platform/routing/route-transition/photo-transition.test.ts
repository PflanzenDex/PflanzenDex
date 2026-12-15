// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { photoChange, sharedPhoto } from "./photo-transition";

const at = (state: unknown, pathname = "/collection") => ({ pathname, state });
const NAME = "view-transition-name";

let thumb: HTMLElement;
beforeEach(() => {
  document.body.innerHTML = '<button data-photo-thumb="photo-p1"><img alt="" /></button>';
  thumb = document.querySelector("[data-photo-thumb]") as HTMLElement;
});
afterEach(() => {
  document.body.innerHTML = "";
});

/** The viewer of the photo, which the router renders in the update of the transition. */
const mountViewer = () => {
  const img = document.createElement("img");
  img.setAttribute("data-photo-picture", "");
  document.body.append(img);
  return img;
};

describe("US-QS-14 · SG-MOTION-04 which history change opens or closes a photo viewer", () => {
  it("US-QS-14 an entry with the viewer state above an entry at the same address opens it, the reverse closes it", () => {
    expect(photoChange(at(null), at({ photoViewer: "photo-p1" }))).toEqual({
      key: "photo-p1",
      opening: true,
    });
    expect(photoChange(at({ photoViewer: "photo-p1" }), at({ keepFocus: true }))).toEqual({
      key: "photo-p1",
      opening: false,
    });
  });

  it("US-QS-14 no viewer on either side, another address or a switch to another photo is no photo change", () => {
    expect(photoChange(at(null), at({ keepFocus: true }))).toBeNull();
    expect(photoChange(at(null, "/a"), at({ photoViewer: "photo-p1" }, "/b"))).toBeNull();
    expect(
      photoChange(at({ photoViewer: "photo-p1" }), at({ photoViewer: "photo-p2" })),
    ).toBeNull();
  });
});

describe("US-QS-14 · SG-MOTION-04 the thumbnail and the viewer share one view-transition-name per photo", () => {
  it("US-QS-14 opening: the thumbnail carries the name for the old state, the viewer's picture for the new one, and the thumbnail is hidden meanwhile", async () => {
    const shared = sharedPhoto({ key: "photo-p1", opening: true });
    expect(shared).not.toBeNull();
    const name = thumb.style.getPropertyValue(NAME);
    expect(name).toMatch(/^vt-photo-p1$/);
    let viewer: HTMLElement | undefined;
    await shared?.update(async () => {
      // The old state is captured by now: the thumbnail no longer carries the name, so the name is unique.
      expect(thumb.style.getPropertyValue(NAME)).toBe("");
      viewer = mountViewer();
    });
    expect(viewer?.style.getPropertyValue(NAME)).toBe(name);
    expect(thumb.style.visibility).toBe("hidden");
    shared?.end();
    expect(thumb.style.visibility).toBe("");
    expect(viewer?.style.getPropertyValue(NAME)).toBe("");
  });

  it("US-QS-14 closing: the viewer's picture carries the name for the old state, the thumbnail for the new one", async () => {
    const viewer = mountViewer();
    const shared = sharedPhoto({ key: "photo-p1", opening: false });
    expect(shared).not.toBeNull();
    const name = viewer.style.getPropertyValue(NAME);
    expect(name).toBe("vt-photo-p1");
    await shared?.update(async () => {
      expect(viewer.style.getPropertyValue(NAME)).toBe("");
      viewer.remove();
    });
    expect(thumb.style.getPropertyValue(NAME)).toBe(name);
    expect(thumb.style.visibility).toBe("");
    shared?.end();
    expect(thumb.style.getPropertyValue(NAME)).toBe("");
  });

  it("US-QS-14 a key that is no valid CSS name still gets a valid, unique name", () => {
    document.body.innerHTML = '<button data-photo-thumb="wish-1b2c 3&quot;d"></button>';
    const odd = document.querySelector("[data-photo-thumb]") as HTMLElement;
    sharedPhoto({ key: 'wish-1b2c 3"d', opening: true });
    expect(odd.style.getPropertyValue(NAME)).toBe("vt-wish-1b2c_3_d");
  });

  it("US-QS-14 without a thumbnail on the page, or without a picture in the viewer to close, nothing is shared", () => {
    document.body.innerHTML = "";
    expect(sharedPhoto({ key: "photo-p1", opening: true })).toBeNull();
    document.body.innerHTML = '<button data-photo-thumb="photo-p1"></button>';
    expect(sharedPhoto({ key: "photo-p1", opening: false })).toBeNull();
  });

  it("US-QS-14 a viewer whose picture is not there yet (still loading) leaves the thumbnail in place and visible", async () => {
    const shared = sharedPhoto({ key: "photo-p1", opening: true });
    await shared?.update(async () => undefined);
    expect(thumb.style.visibility).toBe("");
    shared?.end();
    expect(thumb.style.getPropertyValue(NAME)).toBe("");
  });

  it("US-QS-14 the picture is decoded before the new state is captured, and a failing decode does not stop the transition", async () => {
    const shared = sharedPhoto({ key: "photo-p1", opening: true });
    let decoded = false;
    await shared?.update(async () => {
      const img = mountViewer();
      img.decode = () => {
        decoded = true;
        return Promise.reject(new Error("broken"));
      };
    });
    expect(decoded).toBe(true);
    shared?.end();
  });
});
