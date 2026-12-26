// @vitest-environment jsdom
import { composeStories, setProjectAnnotations } from "@storybook/react-vite";
import { afterEach, beforeAll, describe, it } from "vitest";
import preview from "../../../../.storybook/preview";
import { unmountStoryRuns } from "@/shared/testing/story-teardown/story-teardown";
import { setViewportWidth } from "@/shared/testing/viewport-mock";
import * as stories from "./deck-fit.stories";

// US-ENT-04, US-QS-15 · F-0231: the stories of the result line run with their play in jsdom, which has no layout: the play
// returns before its first measure. The browser run (`make sb-test STORY=discover-deckview-deckfit--result-line-at-normal-text`,
// the conformance) judges the real boxes at 360 x 640 px.
setProjectAnnotations([preview]);
const catalog = composeStories(stories);

beforeAll(() => setViewportWidth(360));

afterEach(unmountStoryRuns);

describe("US-ENT-04 · US-QS-15 · the result line of the Entdecken deck in its frame", () => {
  for (const [name, Story] of Object.entries(catalog))
    it(`US-ENT-04 · US-QS-15 · story ${name} renders and its play passes`, async () => {
      await Story.run();
    });
});
