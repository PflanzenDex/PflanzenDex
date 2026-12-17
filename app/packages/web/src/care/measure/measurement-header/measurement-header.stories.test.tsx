// @vitest-environment jsdom
import { composeStories, setProjectAnnotations } from "@storybook/react-vite";
import { afterEach, beforeAll, describe, it } from "vitest";
import preview from "../../../../.storybook/preview";
import { unmountStoryRuns } from "@/shared/testing/story-teardown/story-teardown";
import { setViewportWidth } from "@/shared/testing/viewport-mock";
import * as stories from "./measurement-header.stories";

// US-QS-32 · issue 2940: the story of the fact line of the measure sheet runs with its play in jsdom, which has no layout: the
// play returns before its first measure. The browser run (`make sb-test STORY=care-measurementheader-factline--stays-put-after-a-save`,
// the conformance) judges the real boxes at 360 px: the fact line and the line of the link under it keep their height and their
// place with an old date and with "heute", with and without the badge "Steckling", with a value of 3 and of 4 digits.
setProjectAnnotations([preview]);
const catalog = composeStories(stories);

beforeAll(() => setViewportWidth(360));

afterEach(unmountStoryRuns);

describe("US-QS-32 · issue 2940 · the fact line of the measure sheet in its frame", () => {
  for (const [name, Story] of Object.entries(catalog))
    it(`US-QS-32 · story ${name} renders and its play passes`, async () => {
      await Story.run();
    });
});
