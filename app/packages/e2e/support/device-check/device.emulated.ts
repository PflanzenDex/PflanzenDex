import { devices as presets } from "@playwright/test";
import type { DeviceId } from "./device";

// The emulated devices of the device check (issue 2504; the tablet of issue 2937; the tablets and the desktops of issue 3009):
// the size, scale, user agent and touch flag of each context. Split out of device.ts to keep each file under the size limit.

/** A device of the matrix: an emulated context, or the real phone (`phone: true`). */
export interface Device {
  id: DeviceId;
  label: string;
  width: number;
  height: number;
  deviceScaleFactor: number;
  userAgent: string;
  phone: boolean;
  /** Touch input and the mobile mode of the context (issue 3009): true for the phones and the tablets, false for the desktops. */
  touch: boolean;
}

const IPHONE_UA = presets["iPhone 16"].userAgent ?? "";
const ANDROID_UA = presets["Pixel 7"].userAgent ?? "";
const IPAD_UA = presets["iPad Mini"].userAgent ?? "";
const DESKTOP_UA = presets["Desktop Chrome"].userAgent ?? "";

export const EMULATED_DEVICES: readonly Device[] = [
  {
    id: "iphone16",
    label: "iPhone 16",
    width: 393,
    height: 852,
    deviceScaleFactor: 3,
    userAgent: IPHONE_UA,
    phone: false,
    touch: true,
  },
  {
    id: "oneplus15r",
    label: "OnePlus 15R",
    width: 424,
    height: 919,
    deviceScaleFactor: 2.625,
    userAgent: ANDROID_UA,
    phone: false,
    touch: true,
  },
  {
    id: "small-android",
    label: "Small Android phone",
    width: 360,
    height: 780,
    deviceScaleFactor: 3,
    userAgent: ANDROID_UA,
    phone: false,
    touch: true,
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
    touch: true,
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
    touch: true,
  },
  // The three tablets of issue 3009 (sizes chosen by the owner, decision 2026-12-19): the supported portrait and landscape sizes of
  // US-QS-15 and the iPad Air. The landscape one is the `lg` breakpoint, where the side pane starts (FX-44). On request only.
  {
    id: "tablet-portrait",
    label: "iPad 768 x 1024",
    width: 768,
    height: 1024,
    deviceScaleFactor: 2,
    userAgent: IPAD_UA,
    phone: false,
    touch: true,
  },
  {
    id: "tablet-air",
    label: "iPad Air 820 x 1180",
    width: 820,
    height: 1180,
    deviceScaleFactor: 2,
    userAgent: IPAD_UA,
    phone: false,
    touch: true,
  },
  {
    id: "tablet-landscape",
    label: "iPad landscape 1024 x 768",
    width: 1024,
    height: 768,
    deviceScaleFactor: 2,
    userAgent: IPAD_UA,
    phone: false,
    touch: true,
  },
  // The three desktops of issue 3009: no touch, a desktop Chrome user agent. The laptop is the `xl` breakpoint; the wide one is the
  // 1920 px cap, where the app stays centred (DS-67, US-QS-14). On request only.
  {
    id: "laptop",
    label: "Laptop 1280 x 800",
    width: 1280,
    height: 800,
    deviceScaleFactor: 2,
    userAgent: DESKTOP_UA,
    phone: false,
    touch: false,
  },
  {
    id: "desktop",
    label: "Desktop 1920 x 1080",
    width: 1920,
    height: 1080,
    deviceScaleFactor: 1,
    userAgent: DESKTOP_UA,
    phone: false,
    touch: false,
  },
  {
    id: "wide",
    label: "Wide 2560 x 1440",
    width: 2560,
    height: 1440,
    deviceScaleFactor: 1,
    userAgent: DESKTOP_UA,
    phone: false,
    touch: false,
  },
];
