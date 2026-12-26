// @vitest-environment jsdom
import { useRef } from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, useLocation, useNavigate, useNavigationType } from "react-router";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { PhotoViewer } from "./photo-viewer";
import { usePhotoViewer } from "./photo-viewer.state";
import { DISMISS_DISTANCE } from "./photo-viewer.swipe";

beforeAll(() => {
  Element.prototype.setPointerCapture ??= () => undefined;
  Element.prototype.releasePointerCapture ??= () => undefined;
  Element.prototype.hasPointerCapture ??= () => false;
});
afterEach(cleanup);

const SRC = "blob:photo";
const ALT = "Foto von Bogenhanf vom 02.12.2026";

function Where() {
  const { pathname, search, state } = useLocation();
  return (
    <p data-testid="where">{`${pathname}${search} ${useNavigationType()} ${JSON.stringify(state)}`}</p>
  );
}

/** A page with one photo: the button that opens the viewer, as `Photo` of the plant overview builds it. */
function Page() {
  const opener = useRef<HTMLButtonElement>(null);
  const viewer = usePhotoViewer("plant-1");
  return (
    <>
      <button ref={opener} {...viewer.thumb} type="button" onClick={viewer.show}>
        Foto groß öffnen
      </button>
      <PhotoViewer open={viewer.open} src={SRC} alt={ALT} opener={opener} onClose={viewer.close} />
    </>
  );
}

const app = (
  entries: Parameters<typeof MemoryRouter>[0]["initialEntries"] = ["/collection?view=plants"],
) => (
  <MemoryRouter
    initialEntries={entries}
    {...(entries && entries.length > 1 ? { initialIndex: entries.length - 1 } : {})}
  >
    <Page />
    <Where />
  </MemoryRouter>
);

const dialog = () => screen.queryByRole("dialog", { name: ALT });
const where = () => screen.getByTestId("where").textContent ?? "";

/** A drag of the picture from `from` to `to` (client y) that takes `ms`, as a finger or a mouse makes it. */
function drag(from: number, to: number, ms = 400) {
  const surface = document.querySelector("[data-photo-viewer-surface]") as HTMLElement;
  const now = vi.spyOn(performance, "now");
  now.mockReturnValue(1000);
  fireEvent.pointerDown(surface, { pointerId: 1, clientY: from, button: 0 });
  fireEvent.pointerMove(surface, { pointerId: 1, clientY: to });
  now.mockReturnValue(1000 + ms);
  fireEvent.pointerUp(surface, { pointerId: 1, clientY: to });
  now.mockRestore();
}

describe("US-QS-32 · SG-PHOTO-05 a photo opens in a full-screen viewer inside the app (F-0045)", () => {
  it("US-QS-32 a tap opens the viewer: a dialog named by the alt text with the photo in it, no new tab", async () => {
    render(app());
    expect(dialog()).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Foto groß öffnen" }));
    const viewer = dialog();
    expect(viewer).not.toBeNull();
    expect(screen.getByRole("img", { name: ALT }).getAttribute("src")).toBe(SRC);
    expect(document.querySelector("a[target='_blank']")).toBeNull();
  });

  it("US-QS-32 opening pushes an entry at the same address, so Back has something to close", async () => {
    render(app());
    await userEvent.click(screen.getByRole("button", { name: "Foto groß öffnen" }));
    expect(where()).toContain("/collection?view=plants PUSH");
    expect(where()).toContain('"photoViewer":"plant-1"');
  });

  it("US-QS-32 the close control (44 px) closes the viewer and goes back to the page it came from", async () => {
    render(app(["/today", "/collection?view=plants"]));
    await userEvent.click(screen.getByRole("button", { name: "Foto groß öffnen" }));
    const close = screen.getByRole("button", { name: "Foto schließen" });
    expect(close.className).toContain("min-h-[44px]");
    expect(close.className).toContain("min-w-[44px]");
    await userEvent.click(close);
    expect(dialog()).toBeNull();
    expect(where()).toContain("/collection?view=plants POP");
    expect(where()).not.toContain("photoViewer");
  });

  it("US-QS-32 Back closes the viewer, as the close control does", async () => {
    function BrowserBack() {
      const navigate = useNavigate();
      return (
        <button type="button" onClick={() => void navigate(-1)}>
          Browser zurück
        </button>
      );
    }
    render(
      <MemoryRouter initialEntries={["/today", "/collection?view=plants"]} initialIndex={1}>
        <Page />
        <Where />
        <BrowserBack />
      </MemoryRouter>,
    );
    await userEvent.click(screen.getByRole("button", { name: "Foto groß öffnen" }));
    expect(dialog()).not.toBeNull();
    // The step back that the system Back button and the gesture make; the open viewer hides the page from the tree.
    fireEvent.click(screen.getByText("Browser zurück"));
    expect(dialog()).toBeNull();
    expect(where()).toContain("/collection?view=plants POP");
  });

  it("US-QS-32 Escape closes the viewer", async () => {
    render(app(["/today", "/collection?view=plants"]));
    await userEvent.click(screen.getByRole("button", { name: "Foto groß öffnen" }));
    await userEvent.keyboard("{Escape}");
    expect(dialog()).toBeNull();
    expect(where()).toContain("/collection?view=plants POP");
  });

  it("US-QS-32 the focus moves into the viewer, to its close control, and back to the opener when it closes", async () => {
    render(app(["/today", "/collection?view=plants"]));
    const opener = screen.getByRole("button", { name: "Foto groß öffnen" });
    await userEvent.click(opener);
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Foto schließen" }));
    await userEvent.keyboard("{Escape}");
    expect(document.activeElement).toBe(opener);
  });

  it("US-QS-32 a swipe down beyond the distance closes the viewer, a short one lets the photo spring back", async () => {
    render(app(["/today", "/collection?view=plants"]));
    await userEvent.click(screen.getByRole("button", { name: "Foto groß öffnen" }));
    drag(100, 100 + DISMISS_DISTANCE / 3);
    expect(dialog()).not.toBeNull();
    expect(dialog()?.style.getPropertyValue("--drag")).toBe("0px");
    drag(100, 100 + DISMISS_DISTANCE + 20);
    expect(dialog()).toBeNull();
    expect(where()).toContain("/collection?view=plants POP");
  });

  it("US-QS-32 a short but quick flick down closes the viewer too, a slow short drag does not", async () => {
    render(app(["/today", "/collection?view=plants"]));
    await userEvent.click(screen.getByRole("button", { name: "Foto groß öffnen" }));
    drag(100, 150, 800);
    expect(dialog()).not.toBeNull();
    drag(100, 150, 50);
    expect(dialog()).toBeNull();
  });

  it("US-QS-32 the photo follows the finger while it is dragged, and an upward drag does not move it", async () => {
    render(app(["/today", "/collection?view=plants"]));
    await userEvent.click(screen.getByRole("button", { name: "Foto groß öffnen" }));
    const surface = document.querySelector("[data-photo-viewer-surface]") as HTMLElement;
    fireEvent.pointerDown(surface, { pointerId: 1, clientY: 200, button: 0 });
    fireEvent.pointerMove(surface, { pointerId: 1, clientY: 230 });
    const offset = () => dialog()?.style.getPropertyValue("--drag");
    expect(offset()).toBe("30px");
    expect(screen.getByRole("img", { name: ALT }).className).toContain("translate-y-(--drag)");
    fireEvent.pointerMove(surface, { pointerId: 1, clientY: 150 });
    expect(offset()).toBe("0px");
    fireEvent.pointerCancel(surface, { pointerId: 1 });
    expect(dialog()).not.toBeNull();
  });

  it("US-QS-32 a reload keeps the viewer: the state of the entry holds it, and Back still goes to the page", async () => {
    render(
      app([
        "/collection?view=plants",
        {
          pathname: "/collection",
          search: "?view=plants",
          state: { photoViewer: "plant-1", pagePushed: true },
        },
      ]),
    );
    expect(dialog()).not.toBeNull();
    await userEvent.keyboard("{Escape}");
    expect(dialog()).toBeNull();
    expect(where()).toContain("/collection?view=plants POP");
  });

  it("US-QS-32 a viewer with no entry of the app below it closes by replacing its entry, and never leaves the app", async () => {
    render(
      app([
        {
          pathname: "/collection",
          search: "?view=plants",
          state: { photoViewer: "plant-1", layerFromApp: true },
        },
      ]),
    );
    expect(dialog()).not.toBeNull();
    await userEvent.keyboard("{Escape}");
    expect(dialog()).toBeNull();
    expect(where()).toContain("/collection?view=plants REPLACE");
    // The flags of the entry stay (a layer below the viewer keeps its own), only the viewer goes.
    expect(where()).toContain('"layerFromApp":true');
    expect(where()).not.toContain("photoViewer");
  });

  it("US-QS-14 SG-MOTION-04 the thumbnail carries the key of its photo and the open viewer marks its picture, so the router can grow one into the other", async () => {
    render(app());
    const thumb = screen.getByRole("button", { name: "Foto groß öffnen" });
    expect(thumb.getAttribute("data-photo-thumb")).toBe("plant-1");
    expect(document.querySelector("[data-photo-picture]")).toBeNull();
    await userEvent.click(thumb);
    const picture = screen.getByRole("img", { name: ALT });
    expect(picture.hasAttribute("data-photo-picture")).toBe(true);
    expect(document.querySelectorAll("[data-photo-picture]")).toHaveLength(1);
  });

  it("US-QS-32 a viewer of another photo is not opened by the state of this one", () => {
    render(
      app([{ pathname: "/collection", search: "?view=plants", state: { photoViewer: "plant-2" } }]),
    );
    expect(dialog()).toBeNull();
  });

  it("US-QS-32 the backdrop is the viewer token in light and dark, the controls are white, and the motion follows the motion token", async () => {
    render(app(["/today", "/collection?view=plants"]));
    await userEvent.click(screen.getByRole("button", { name: "Foto groß öffnen" }));
    const viewer = screen.getByRole("dialog");
    expect(viewer.className).toContain("bg-viewer");
    expect(viewer.className).toContain("text-viewer-foreground");
    const image = screen.getByRole("img", { name: ALT });
    // Under reduced motion `--motion-fast` is 0 ms (tokens.css), so the spring-back is no animation then.
    expect(image.className).toContain("duration-(--motion-fast)");
    expect(image.className).toContain("motion-reduce:transition-none");
  });
});

// A photo that is not there yet, or that cannot be read, and a photo with a source line (US-WUN-06, US-WUN-04, P-10): the viewer
// opens at once and says what is going on instead of an empty window, and it keeps the source and the license under the photo.
describe("US-QS-32 · SG-PHOTO-05 the viewer says why there is no photo and keeps the line under it (P-10, US-WUN-04)", () => {
  const withOpen = (props: Partial<React.ComponentProps<typeof PhotoViewer>>) => {
    const opener = { current: null };
    return render(
      <PhotoViewer open src={SRC} alt={ALT} opener={opener} onClose={() => undefined} {...props} />,
    );
  };

  it("US-QS-32 without a photo (`src` null) the viewer shows the message and no picture, and it still closes", () => {
    const onClose = vi.fn();
    withOpen({ src: null, message: <p role="status">Bild wird geladen …</p>, onClose });
    expect(screen.queryByRole("img")).toBeNull();
    expect(screen.getByRole("dialog", { name: ALT })).toBeTruthy();
    expect(screen.getByRole("status").textContent).toBe("Bild wird geladen …");
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("US-QS-32 the message of a failure is read out at once and stays light on the dark backdrop", () => {
    withOpen({ src: null, message: <p role="alert">Das Bild gibt es nicht mehr.</p> });
    const message = screen.getByRole("alert");
    expect(message.textContent).toBe("Das Bild gibt es nicht mehr.");
    expect(screen.getByRole("dialog").className).toContain("text-viewer-foreground");
  });

  it("US-QS-32 the caption stands under the photo, inside the dialog, and wraps inside the window", () => {
    withOpen({ caption: "Quelle: Anna Beispiel · Lizenz: CC BY-SA 4.0" });
    const caption = screen.getByText("Quelle: Anna Beispiel · Lizenz: CC BY-SA 4.0");
    expect(screen.getByRole("dialog").contains(caption)).toBe(true);
    expect(caption.className).toContain("[overflow-wrap:anywhere]");
    const image = screen.getByRole("img", { name: ALT });
    expect(image.compareDocumentPosition(caption) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("US-QS-32 a swipe down on the message closes the viewer too", () => {
    const onClose = vi.fn();
    withOpen({ src: null, message: <p role="status">Bild wird geladen …</p>, onClose });
    drag(100, 400);
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
