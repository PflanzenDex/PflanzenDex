// @vitest-environment jsdom
import { composeStories, setProjectAnnotations } from "@storybook/react-vite";
import { afterEach, beforeAll, describe, it } from "vitest";
import preview from "../../../../../../.storybook/preview";
import { unmountStoryRuns } from "@/shared/testing/story-teardown/story-teardown";
import { setViewportWidth } from "@/shared/testing/viewport-mock";
import * as stories from "./decision-row.stories";

// US-QS-15: every story of the decision row of the decks runs in jsdom.
setProjectAnnotations([preview]);
const catalog = composeStories(stories);

beforeAll(() => setViewportWidth(360));

afterEach(unmountStoryRuns);

describe("US-QS-15 · the stories of the decision row of the decks", () => {
  for (const [name, Story] of Object.entries(catalog))
    it(`US-QS-15 · story ${name} renders`, async () => {
      await Story.run();
    });
});
