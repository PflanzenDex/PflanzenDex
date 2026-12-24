import { EMULATED_DEVICES, type Device } from "./device.emulated";
export { EMULATED_DEVICES, type Device } from "./device.emulated";

// The devices of the device check (US-DEV-01, issue 2504; the emulated set since issue 2908): three emulated phones in the pinned
// browser, the emulated tablets (`tablet`, issue 2937, and the three tablets of issue 3009) and the desktops (issue 3009), all on
// request, and the real phone (`phone`, local only and optional; none is attached on the devbox). The sizes are CSS widths: 360 px
// is the narrowest width of the reflow rule, and the heights are the usual ones.

export const DEVICE_IDS = [
  "iphone16",
  "oneplus15r",
  "small-android",
  "phone-360x640",
  "tablet",
  "tablet-portrait",
  "tablet-air",
  "tablet-landscape",
  "laptop",
  "desktop",
  "wide",
  "phone",
] as const;
export type DeviceId = (typeof DEVICE_IDS)[number];
// The groups of DEVICE (issue 3009): `DEVICE=tablets` is its three ids, `DEVICE=desktops` its three, and a list mixes them with the ids.
export const DEVICE_GROUPS = {
  tablets: ["tablet-portrait", "tablet-air", "tablet-landscape"],
  desktops: ["laptop", "desktop", "wide"],
} as const satisfies Record<string, readonly DeviceId[]>;
export type DeviceGroup = keyof typeof DEVICE_GROUPS;
export const THEMES = ["light", "dark"] as const;
export type Theme = (typeof THEMES)[number];
export const TEXT_SIZES = ["100", "200"] as const;
export type TextSize = (typeof TEXT_SIZES)[number];
// The browser engine of a run (ENGINE, issue 2911): Chromium (the default) or Playwright's WebKit build.
export const ENGINES = ["chromium", "webkit"] as const;
export type Engine = (typeof ENGINES)[number];

/** The names of the device groups (`DEVICE=tablets`, `DEVICE=desktops`, issue 3009), in their order. */
export const GROUP_NAMES: readonly string[] = Object.keys(DEVICE_GROUPS);

/** A group name of DEVICE (issue 3009): `tablets` and `desktops`. `Object.hasOwn`, so `constructor` is no group. */
function isGroup(value: string): value is DeviceGroup {
  return Object.hasOwn(DEVICE_GROUPS, value);
}

/** The values with each group name replaced by its ids (issue 3009): `tablets` becomes its three ids, the other values stay. */
export function expandGroups(values: readonly string[]): string[] {
  return values.flatMap((value) => (isGroup(value) ? [...DEVICE_GROUPS[value]] : [value]));
}

/**
 * The devices that run only when DEVICE names them (issues 2937 and 3009, and 3008 for the 360 x 640 phone): not part of a blank
 * DEVICE, so a default run stays the three phones. A group name (`DEVICE_GROUPS`) names on-request devices too.
 */
export const ON_REQUEST_DEVICES: readonly DeviceId[] = [
  "phone-360x640",
  "tablet",
  "tablet-portrait",
  "tablet-air",
  "tablet-landscape",
  "laptop",
  "desktop",
  "wide",
];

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
