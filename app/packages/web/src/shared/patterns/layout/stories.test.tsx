// @vitest-environment jsdom
import { composeStories, setProjectAnnotations } from "@storybook/react-vite";
import { afterEach, beforeAll, describe, it } from "vitest";
import preview from "../../../../.storybook/preview";
import * as section from "@/shared/patterns/elements/section-label/section/section.stories";
import { unmountStoryRuns } from "@/shared/testing/story-teardown/story-teardown";
import { setViewportWidth } from "@/shared/testing/viewport-mock";
import * as columns from "./columns/columns.stories";
import * as controlRow from "./control-row/control-row.stories";
import * as metaLine from "./meta-line/meta-line.stories";
import * as pageSections from "./page-sections/page-sections.stories";
import * as stack from "./stack/stack.stories";
import * as textList from "./text-list/text-list.stories";
import * as textPair from "./text-pair/text-pair.stories";
import * as titledSections from "./titled-sections/titled-sections.stories";

// US-QS-15: every story of the layout parts runs with its play in jsdom (no layout: a check of a distance passes without a
// box, and `make sb-test` and the conformance run judge the boxes; P-B, issue 2432).
setProjectAnnotations([preview]);

const catalog = {
  PageSections: composeStories(pageSections),
  Section: composeStories(section),
  Stack: composeStories(stack),
  ControlRow: composeStories(controlRow),
  TextPair: composeStories(textPair),
  TextList: composeStories(textList),
  MetaLine: composeStories(metaLine),
  Columns: composeStories(columns),
  TitledSections: composeStories(titledSections),
};

beforeAll(() => setViewportWidth(360));

afterEach(unmountStoryRuns);

describe("US-QS-15 · the stories of the layout parts", () => {
  for (const [component, stories] of Object.entries(catalog))
    for (const [name, Story] of Object.entries(stories))
      it(`US-QS-15 · ${component}/${name} renders and its play passes`, async () => {
        await Story.run();
      });
});
