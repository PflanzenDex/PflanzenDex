// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { expectWholeParts } from "@/shared/testing/meta-parts";
import { plain } from "@/shared/testing/plain-text";
import { setViewportWidth } from "@/shared/testing/viewport-mock";
import { LargePicture } from "./large-picture";

const TITLE = "Geigenfeige (Ficus lyrata)";
const ACCESS = { api: "http://api", token: async () => "tok" };
const PATH = "/wishes/w1/image";
const SOURCE = "Quelle: Anna Beispiel · Lizenz: CC BY-SA 4.0";

/** The source line: its text is split in parts, so it reads as one text only through its element. */
const sourceLine = () =>
  screen.getByText((_, el) => el?.tagName === "P" && plain(el.textContent) === SOURCE);

describe("US-WUN-06 the large view of a stored picture", () => {
  beforeEach(() => {
    URL.createObjectURL = vi.fn(() => "blob:full");
    URL.revokeObjectURL = vi.fn();
  });
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  const view = (onClose = vi.fn()) => (
    <LargePicture
      access={ACCESS}
      path={PATH}
      title={TITLE}
      sourceLine={SOURCE}
      opener={{ current: null }}
      onClose={onClose}
    />
  );

  it("says that the full copy is loading while it is requested (P-10)", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>(() => new Promise<Response>(() => undefined)),
    );
    render(view());
    await screen.findByRole("dialog", { name: `Bild von ${TITLE}` });
    // The status shows after the delay of DS-57 (issue 1726); the request never answers, so it stays.
    expect((await screen.findByRole("status")).textContent).toBe("Bild wird geladen …");
  });

  it("US-QS-32 the viewer says at once that the picture is on its way, never an empty window while it waits for the delay of the skeleton (P-10)", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>(() => new Promise<Response>(() => undefined)),
    );
    render(view());
    // No wait: the dialog and its status are there in the first paint of the viewer.
    expect(screen.getByRole("dialog", { name: `Bild von ${TITLE}` })).toBeTruthy();
    expect(screen.getByRole("status").textContent).toBe("Bild wird geladen …");
    expect(screen.queryByRole("img")).toBeNull();
  });

  it("names the failure with the German text of its code (P-10)", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>(
        async () =>
          new Response(JSON.stringify({ error: { code: "wish.image_not_found", text: "raw" } }), {
            status: 404,
          }),
      ),
    );
    render(view());
    expect(await screen.findByRole("alert")).toBeTruthy();
    expect(screen.getByRole("alert").textContent).toMatch(/gibt es bei Wikimedia Commons nicht/);
    expect(screen.queryByText("raw")).toBeNull();
  });

  it("shows the full copy with its alternative text and keeps the source and license under it", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>(async () => new Response(new Uint8Array([2]))),
    );
    render(view());
    const img = await screen.findByRole("img", { name: `Bild von ${TITLE}` });
    expect(img.getAttribute("src")).toBe("blob:full");
    expect(sourceLine()).toBeTruthy();
  });

  it("US-QS-15 SG-TYPE-05 at 360 px the source and the license are one part each (issue 2675)", async () => {
    setViewportWidth(360);
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>(async () => new Response(new Uint8Array([2]))),
    );
    render(view());
    await screen.findByRole("img", { name: `Bild von ${TITLE}` });
    expectWholeParts(sourceLine(), ["Quelle: Anna Beispiel ·", "Lizenz: CC BY-SA 4.0"], SOURCE);
  });

  it("the close button calls onClose, so the owner can unmount the view", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>(async () => new Response(new Uint8Array([2]))),
    );
    const onClose = vi.fn();
    render(view(onClose));
    await screen.findByRole("dialog");
    await userEvent.click(screen.getByRole("button", { name: "Foto schließen" }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});

describe("US-QS-15 the large view keeps a long source address inside the window (issue 1903)", () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("US-QS-15 the source line breaks anywhere, so an address without a break opportunity wraps at 200 % text", async () => {
    URL.createObjectURL = vi.fn(() => "blob:full");
    URL.revokeObjectURL = vi.fn();
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>(async () => new Response(new Uint8Array([2]))),
    );
    render(
      <LargePicture
        access={ACCESS}
        path={PATH}
        title={TITLE}
        sourceLine={SOURCE}
        opener={{ current: null }}
        onClose={vi.fn()}
      />,
    );
    await screen.findByRole("img", { name: `Bild von ${TITLE}` });
    const line = sourceLine();
    expect((line.getAttribute("class") ?? "").split(" ")).toContain("[overflow-wrap:anywhere]");
  });
});
