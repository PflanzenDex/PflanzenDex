// @vitest-environment jsdom
import { composeStories, setProjectAnnotations } from "@storybook/react-vite";
import { afterEach, beforeAll, describe, it } from "vitest";
import preview from "../../../../../.storybook/preview";
import { unmountStoryRuns } from "@/shared/testing/story-teardown/story-teardown";
import { setViewportWidth } from "@/shared/testing/viewport-mock";
import * as stories from "./swipe-row.stories";

// US-QS-18: every story of the swipe row runs in jsdom (no layout, so the swipe itself is tested in swipe-row.test.tsx).
setProjectAnnotations([preview]);
const catalog = composeStories(stories);

beforeAll(() => setViewportWidth(360));

afterEach(unmountStoryRuns);

describe("US-QS-18 · the stories of the swipe row", () => {
  for (const [name, Story] of Object.entries(catalog))
    it(`US-QS-18 · story ${name} renders and its play passes`, async () => {
      await Story.run();
    });
});
