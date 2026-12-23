// @vitest-environment jsdom
import { cleanup, renderHook } from "@testing-library/react";
import type { Banner } from "@pflanzendex/core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { setMarkFailure } from "./mark-failure";
import { useMarkRead, useMarkReadOnClose } from "./use-mark-read";

const ASOF = "2026-10-06T10:00:00.000Z";
const LATER = "2026-10-06T11:00:00.000Z";
const token = async () => "tok";
const reload = () => undefined;

/** A copy of the news with one new plant, read at `asOf` (the banner the layer shows). */
const copy = (asOf: string): Banner => ({
  firstVisit: false,
  count: 1,
  items: [
    {
      friendId: "f1",
      friendName: "Anna",
      speciesLatin: "Aloe vera",
      speciesGerman: null,
      count: 1,
    },
  ],
  read: [],
  asOf,
});

/** The layer of the news as `FeedBlock` wires it: its mark and the close that sends it (US-SOZ-06). */
function useLayer(props: { open: boolean; banner: Banner }) {
  const mark = useMarkRead({ api: "http://api", token, reload });
  useMarkReadOnClose(mark, props.open, props.banner, false);
}

/** The bodies of the marks the fake API received (`POST /feed/seen`). */
let posts: unknown[] = [];

beforeEach(() => {
  posts = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (_url: unknown, init?: RequestInit) => {
      posts.push(JSON.parse(String(init?.body)));
      return new Response(JSON.stringify({ seenAt: ASOF }), { status: 200 });
    }),
  );
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  setMarkFailure(null);
});

describe("US-SOZ-06 the layer of the news marks what it showed when it closes", () => {
  it("US-SOZ-06 opening the layer marks nothing, and closing it sends the mark up to the copy it showed, not to a later one", async () => {
    const view = renderHook(useLayer, { initialProps: { open: true, banner: copy(ASOF) } });
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(posts).toEqual([]);
    // A copy read later does not move the mark: what became visible after the copy stays new (US-SOZ-06).
    view.rerender({ open: false, banner: copy(LATER) });
    await vi.waitFor(() => expect(posts).toEqual([{ upTo: ASOF }]));
    view.unmount();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(posts).toEqual([{ upTo: ASOF }]);
  });
});
