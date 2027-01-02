// @vitest-environment jsdom
import { composeStories, setProjectAnnotations } from "@storybook/react-vite";
import { afterEach, beforeAll, describe, it } from "vitest";
import preview from "../../../../.storybook/preview";
import { unmountStoryRuns } from "@/shared/testing/story-teardown/story-teardown";
import { setViewportWidth } from "@/shared/testing/viewport-mock";
import * as stories from "./deck-fit.stories";

// US-ENT-01 (issue 3316): the stories that judge the fit of the deck run with their play in jsdom, which has no layout: the play
// returns before its first measure. The browser run (`make sb-test STORY=discover-deckview-deckfit--fits-at-360-x-640`, the
// conformance) judges the real boxes.
setProjectAnnotations([preview]);
const catalog = composeStories(stories);

beforeAll(() => setViewportWidth(360));

afterEach(unmountStoryRuns);

describe("US-ENT-01 · the Entdecken deck in the frame of a phone", () => {
  for (const [name, Story] of Object.entries(catalog))
    it(`US-ENT-01 · story ${name} renders and its play passes`, async () => {
      await Story.run();
    });
});
