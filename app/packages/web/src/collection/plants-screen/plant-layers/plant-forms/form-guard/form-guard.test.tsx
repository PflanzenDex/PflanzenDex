// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { FormSheet } from "@/shared/patterns/responsive/form-sheet/form-sheet";
import { setViewportWidth } from "@/shared/testing/viewport-mock";
import { FormBar } from "@/shared/ui/form-bar";
import { FormGuard } from "./form-guard";

beforeAll(() => {
  Element.prototype.setPointerCapture ??= () => undefined;
  Element.prototype.releasePointerCapture ??= () => undefined;
});

afterEach(cleanup);

describe("US-QS-32 · SG-FORM-06 Abbrechen of a form sheet cannot skip the guard of the form's address", () => {
  it("US-QS-32 · SG-FORM-06 a form's own onCancel runs only through the guard's leave", async () => {
    setViewportWidth(360);
    const own = vi.fn();
    const followLink = vi.fn<(action: () => void) => void>();
    render(
      <FormGuard form={{ changed: () => undefined, followLink }}>
        <FormSheet title="Messen" onClose={() => undefined}>
          <form id="f" aria-label="Messen" onSubmit={(event) => event.preventDefault()}>
            <FormBar formId="f" onCancel={own}>
              Sichern
            </FormBar>
          </form>
        </FormSheet>
      </FormGuard>,
    );
    const dialog = await screen.findByRole("dialog", { name: "Messen" });
    await userEvent.click(within(dialog).getByRole("button", { name: "Abbrechen" }));
    expect(followLink).toHaveBeenCalledTimes(1);
    expect(own).not.toHaveBeenCalled();
    // The guard decides: what it lets through is the form's own step.
    followLink.mock.calls[0]?.[0]();
    expect(own).toHaveBeenCalledTimes(1);
  });
});
