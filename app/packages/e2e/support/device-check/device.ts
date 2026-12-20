import { devices as presets } from "@playwright/test";

// The devices of the device check (US-DEV-01, issue 2504; the emulated set since issue 2908): three emulated phones in the pinned
// browser, the emulated tablet (`tablet`, issue 2937: it runs only when DEVICE names it), and the real phone (`phone`, local only
// and optional; none is attached on the devbox). The sizes are CSS widths: 360 px is the narrowest width of the reflow rule, and
// the heights are the usual ones.

export const DEVICE_IDS = [
  "iphone16",
  "oneplus15r",
  "small-android",
  "phone-360x640",
  "tablet",
  "phone",
] as const;
export type DeviceId = (typeof DEVICE_IDS)[number];
export const THEMES = ["light", "dark"] as const;
export type Theme = (typeof THEMES)[number];
export const TEXT_SIZES = ["100", "200"] as const;
export type TextSize = (typeof TEXT_SIZES)[number];
// The browser engine of a run (ENGINE, issue 2911): Chromium (the default) or Playwright's WebKit build.
export const ENGINES = ["chromium", "webkit"] as const;
export type Engine = (typeof ENGINES)[number];

/** A device of the matrix: an emulated context, or the real phone (`phone: true`). */
export interface Device {
  id: DeviceId;
  label: string;
  width: number;
  height: number;
  deviceScaleFactor: number;
  userAgent: string;
  phone: boolean;
}

const IPHONE_UA = presets["iPhone 16"].userAgent ?? "";
const ANDROID_UA = presets["Pixel 7"].userAgent ?? "";
const IPAD_UA = presets["iPad Mini"].userAgent ?? "";

export const EMULATED_DEVICES: readonly Device[] = [
  {
    id: "iphone16",
    label: "iPhone 16",
    width: 393,
    height: 852,
    deviceScaleFactor: 3,
    userAgent: IPHONE_UA,
    phone: false,
  },
  {
    id: "oneplus15r",
    label: "OnePlus 15R",
    width: 424,
    height: 919,
    deviceScaleFactor: 2.625,
    userAgent: ANDROID_UA,
    phone: false,
  },
  {
    id: "small-android",
    label: "Small Android phone",
    width: 360,
    height: 780,
    deviceScaleFactor: 3,
    userAgent: ANDROID_UA,
    phone: false,
  },
  // The older 360 x 640 phone (issue 3008): the short screen, where the sheets' action rows and the fixed footers meet the on-screen
  // keyboard. Only on request: a blank DEVICE runs the three phones above (`ON_REQUEST_DEVICES`).
  {
    id: "phone-360x640",
    label: "Phone 360 x 640",
    width: 360,
    height: 640,
    deviceScaleFactor: 3,
    userAgent: ANDROID_UA,
    phone: false,
  },
  // The tablet (issue 2937, FX-41 and FX-44): the portrait iPad mini, 744 px wide, so the tab bar of the band below 1024 px is
  // rechecked on a tablet. Only on request: a blank DEVICE runs the three phones (`DEFAULT_DEVICES`).
  {
    id: "tablet",
    label: "iPad mini",
    width: 744,
    height: 1133,
    deviceScaleFactor: 2,
    userAgent: IPAD_UA,
    phone: false,
  },
];

/** The devices that run only when DEVICE names them (issue 2937): not part of a blank DEVICE, so a default run stays the phones. */
export const ON_REQUEST_DEVICES: readonly DeviceId[] = ["phone-360x640", "tablet"];

/**
 * The devices of a blank DEVICE: the emulated devices, the tablet excepted (`ON_REQUEST_DEVICES`). The real phone has no size of its
 * own, so it is never a default: it reports its own.
 */
export const DEFAULT_DEVICES: readonly DeviceId[] = EMULATED_DEVICES.map((d) => d.id).filter(
  (id) => !ON_REQUEST_DEVICES.includes(id),
);

/** The devices each engine runs (issue 2911): Chromium the whole matrix, WebKit the iPhone 16 size only. `defaults` is a blank DEVICE. */
export const ENGINE_DEVICES: Record<
  Engine,
  { allowed: readonly DeviceId[]; defaults: readonly DeviceId[] }
> = {
  chromium: { allowed: DEVICE_IDS, defaults: DEFAULT_DEVICES },
  webkit: { allowed: ["iphone16"], defaults: ["iphone16"] },
};

/** The emulated device of an id, or undefined for `phone` (which the spec connects to). */
export function emulatedOf(id: DeviceId): Device | undefined {
  return EMULATED_DEVICES.find((d) => d.id === id);
}

/** A matrix cell: one screen or flow on one device in one theme at one text size. */
export interface Cell {
  kind: "screen" | "flow";
  /** The register id of the screen, or the name of the flow. */
  id: string;
  /** The register id of the screen the cell opens. */
  screen: string;
  device: DeviceId;
  theme: Theme;
  text: TextSize;
  forced: boolean;
}

/** The file-name part of a cell: `<id>-<device>-<theme>-<text>` (plus `-forced`), as the screenshots are named. */
export function cellName(cell: Pick<Cell, "id" | "device" | "theme" | "text" | "forced">): string {
  const forced = cell.forced ? "-forced" : "";
  return `${cell.id}-${cell.device}-${cell.theme}-${cell.text}${forced}`;
}

/** The name of a cell in the test list and in the log: its kind, id, device, theme, text size and forced colors. */
export function titleOf(cell: Cell): string {
  return `${cell.kind} ${cell.id} ${cell.device} ${cell.theme} ${cell.text} %${cell.forced ? " forced" : ""}`;
}
