import { layerOf } from "../../../fixtures";
import { boolCheck } from "../../check";
import { aboveCheck } from "../../check.placement";
import { boxesOf } from "../../check.page";
import type { FlowContext } from "../../flow";

// FX-27 (issue 3008): the offline note (SG-STATE-05, SG-FEED-02) stands in the flow of the content: at the top of a page under the
// top bar, and under the title of an open sheet or layer, where it is one line. The note covers no control and no title. The
// flows open their screen online, then set the browser offline; a page is never loaded while offline, the tabs and the layers
// are reached inside the app. The browser is online again at the end of every flow (finally).

const SHORT_MS = 10_000;
/** The end of the offline reason of a control (`shared/ui/button.de.json`), the one line a sheet with such a control shows. */
const REASON = "Das geht erst wieder mit Verbindung.";

/** The full note at the top of the content: its title (the top banner, "Du bist offline"). */
export function topNoteOf(ctx: FlowContext) {
  return ctx.page.getByText("Du bist offline", { exact: true }).first();
}

/**
 * Judges the full note at the top of a page: it is shown, and it does not overlap the page heading. A tab page has its heading in
 * the content, so the note stands above it; a sub-page has its heading in the top bar (`bar`), so the note stands under the bar.
 */
export async function topNoteAbove(
  ctx: FlowContext,
  heading: string,
  name: string,
  bar = false,
): Promise<void> {
  const { page, check } = ctx;
  const note = topNoteOf(ctx);
  const shown = await note.isVisible().catch(() => false);
  check(
    boolCheck(
      `${name}: the offline note is shown at the top of the content`,
      shown,
      shown ? "shown" : "not shown",
    ),
  );
  const boxes = await boxesOf({
    note,
    heading: page.getByRole("heading", { level: 1, name: heading, exact: true }),
  });
  check(
    bar
      ? aboveCheck(
          `${name}: the top bar heading sits above the offline note, no overlap`,
          boxes.heading,
          boxes.note,
        )
      : aboveCheck(
          `${name}: the offline note sits above the page heading, no overlap`,
          boxes.note,
          boxes.heading,
        ),
  );
}

/**
 * Judges the reason of a sheet or layer whose form writes at once: it is shown under the title of the layer, and the two do
 * not overlap. Such a layer carries no offline note: the line under its bar is its one offline sentence (SG-BTN-05).
 */
export async function layerReasonUnder(ctx: FlowContext, layerName: string): Promise<void> {
  const { page, check } = ctx;
  const layer = layerOf(page, layerName);
  // By its role: the bar keeps a second copy of the reason for assistive technology, which is no line that anyone sees.
  const reason = layer.getByRole("status").filter({ hasText: REASON });
  await reason.waitFor({ timeout: SHORT_MS }).catch(() => undefined);
  const shown = await reason.isVisible().catch(() => false);
  check(
    boolCheck(
      `${layerName}: the offline reason is shown in the layer`,
      shown,
      shown ? "shown" : "not shown",
    ),
  );
  const boxes = await boxesOf({ title: layer.getByRole("heading").first(), reason });
  check(
    aboveCheck(
      `${layerName}: the offline reason sits under the layer title, no overlap`,
      boxes.title,
      boxes.reason,
    ),
  );
}

/** Judges the short note of a sheet or layer: it is shown under the title of the layer, and the two do not overlap. */
export async function layerNoteUnder(ctx: FlowContext, layerName: string): Promise<void> {
  const { page, check } = ctx;
  const layer = layerOf(page, layerName);
  const note = layer.getByRole("note");
  const shown = await note.isVisible({ timeout: SHORT_MS }).catch(() => false);
  check(
    boolCheck(
      `${layerName}: the offline note is shown in the layer`,
      shown,
      shown ? "shown" : "not shown",
    ),
  );
  const boxes = await boxesOf({ title: layer.getByRole("heading").first(), note });
  check(
    aboveCheck(
      `${layerName}: the offline note sits under the layer title, no overlap`,
      boxes.title,
      boxes.note,
    ),
  );
}
