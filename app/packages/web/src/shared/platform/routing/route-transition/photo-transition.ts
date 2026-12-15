// The photo as a shared element between its thumbnail and the viewer (US-QS-14, SG-MOTION-04), loaded with the route transition.
import {
  PHOTO_PICTURE_ATTR,
  PHOTO_THUMB_ATTR,
  PHOTO_VIEWER_STATE,
} from "@/shared/patterns/display/photo-viewer/photo-viewer.names";

type Where = { pathname: string; state: unknown };
/** Which photo the history change opens or closes, and in which direction. */
type PhotoChange = { key: string; opening: boolean };

const viewerKey = (state: unknown): string | undefined => {
  const key = (state as Record<string, unknown> | null)?.[PHOTO_VIEWER_STATE];
  return typeof key === "string" ? key : undefined;
};

/**
 * The photo that a change of the history opens or closes: two entries at the same address, one with the viewer's state and one
 * without (`usePhotoViewer`); the push of the thumbnail's tap, the close control, a swipe down and Back all end up here.
 */
export function photoChange(from: Where, to: Where): PhotoChange | null {
  if (from.pathname !== to.pathname) return null;
  const was = viewerKey(from.state);
  const now = viewerKey(to.state);
  if (now !== undefined && was === undefined) return { key: now, opening: true };
  if (was !== undefined && now === undefined) return { key: was, opening: false };
  return null;
}

/** A name that one photo carries on both sides: a valid, unique CSS identifier (the key can hold any character of an id). */
const nameOf = (key: string) => `vt-${key.replace(/[^a-zA-Z0-9_-]/g, "_")}`;
const NAME = "view-transition-name";

const thumbOf = (key: string) =>
  document.querySelector<HTMLElement>(`[${PHOTO_THUMB_ATTR}="${key.replace(/["\\]/g, "\\$&")}"]`);
const pictureOfViewer = () => document.querySelector<HTMLImageElement>(`[${PHOTO_PICTURE_ATTR}]`);
const nextTask = () => new Promise<void>((resolve) => setTimeout(resolve, 0));
/** Longest wait for the picture to be decoded before the new state is captured anyway (starting value, assumption). */
const DECODE_WAIT_MS = 150;
async function decoded(image: Partial<HTMLImageElement> | null): Promise<void> {
  if (!image?.decode) return;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<void>((resolve) => void (timer = setTimeout(resolve, DECODE_WAIT_MS)));
  // A photo that cannot be decoded just does not grow: the transition goes on without it.
  await Promise.race([image.decode().catch(() => undefined), late]);
  clearTimeout(timer);
}
/** The viewer's picture, also when the viewer commits a task after the router (a portal mounts in a layout effect). */
const pictureAfterMount = async () => pictureOfViewer() ?? (await nextTask(), pictureOfViewer());

/**
 * Prepares the shared element of a photo change, or returns `null` when there is none to share: no thumbnail on the page, or
 * no picture in the viewer that closes. The element of the old state carries the name from now on, so call it right before
 * the view transition starts. `update` runs in the update callback of the transition: it takes the name off, lets `wait` render
 * the new view and names the element of the new state; `end` clears what the transition left on the page.
 */
export function sharedPhoto(change: PhotoChange) {
  const { key, opening } = change;
  const thumb = thumbOf(key);
  const old = opening ? thumb : pictureOfViewer();
  if (!thumb || !old) return null;
  const name = nameOf(key);
  old.style.setProperty(NAME, name);
  let next: HTMLElement | null = null;
  return {
    async update(wait: () => Promise<void>): Promise<void> {
      // The old state is captured by now. A name must be unique per state, so it leaves the old element first.
      old.style.removeProperty(NAME);
      await wait();
      next = opening ? await pictureAfterMount() : thumbOf(key);
      next?.style.setProperty(NAME, name);
      // The thumbnail is part of the page below the viewer; hidden, it does not show twice while the picture flies.
      if (opening && next) thumb.style.visibility = "hidden";
      // The new state shows the photo only when it is painted.
      await decoded(next);
    },
    end(): void {
      thumb.style.visibility = "";
      thumb.style.removeProperty(NAME);
      next?.style.removeProperty(NAME);
    },
  };
}
