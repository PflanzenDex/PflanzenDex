// @vitest-environment jsdom
import { composeStories, setProjectAnnotations } from "@storybook/react-vite";
import { afterEach, beforeAll, describe, it } from "vitest";
import preview from "../../../../../../.storybook/preview";
import { unmountStoryRuns } from "@/shared/testing/story-teardown/story-teardown";
import { setViewportWidth } from "@/shared/testing/viewport-mock";
import * as stories from "./over-card.stories";

// US-ENT-04: every story of the line over a card stack runs in jsdom.
setProjectAnnotations([preview]);
const catalog = composeStories(stories);

beforeAll(() => setViewportWidth(360));

afterEach(unmountStoryRuns);

describe("US-ENT-04 · the stories of the line over a card stack", () => {
  for (const [name, Story] of Object.entries(catalog))
    it(`US-ENT-04 · story ${name} renders`, async () => {
      await Story.run();
    });
});
