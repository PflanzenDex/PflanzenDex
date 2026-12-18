import { settle } from "../../../display/one-screen/fit";
import type { FlowContext } from "../../flow";

// Shared by the auth flows of issue 2878 (item 5): each one starts on the welcome page and reaches the sign-in form by keyboard.
const SHORT_MS = 10_000;
const LONG_MS = 20_000;

// Opens the welcome page, moves focus to its Anmelden button, presses Enter, and waits until the username field shows.
export async function openSignIn(ctx: FlowContext): Promise<void> {
  const { page, base } = ctx;
  await page.goto(`${base}/`);
  await settle(page);
  await page
    .getByRole("button", { name: /anmelden/i })
    .first()
    .focus({ timeout: SHORT_MS });
  await page.keyboard.press("Enter");
  await page.locator("#username").waitFor({ state: "visible", timeout: LONG_MS });
}
