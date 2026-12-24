// @vitest-environment jsdom
import { act, renderHook, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { useRequestPages } from "./use-request";

const token = async () => "tok";
type Page = { next: string | null; rows: string[] };

/** A load that answers by key: the pages of "a" are two, the page of "b" is one; "slow" waits for `release`. */
function pagesOf(release?: Promise<void>) {
  return vi.fn(async (_token: string, after: string | undefined, key: string) => {
    if (key === "slow") await release;
    const value: Page =
      key === "a" && after === undefined
        ? { next: "c1", rows: ["a1"] }
        : key === "a"
          ? { next: null, rows: ["a2"] }
          : { next: null, rows: [`${key}1`] };
    return { ok: true as const, value };
  });
}

describe("FR-BES-24 a list read in pages can keep the pages of the last key while a new key loads", () => {
  it("FR-BES-24 keepPrevious: the pages of the old key stay, `placeholder` says so, and no part is asked for until the new key is there", async () => {
    let release!: () => void;
    const held = new Promise<void>((done) => (release = done));
    const load = pagesOf(held);
    const { result, rerender } = renderHook(
      ({ key }: { key: string }) =>
        useRequestPages<Page>({
          queryKey: ["FR-BES-24", "keep-previous", key],
          token,
          keepPrevious: true,
          load: (t, after) => load(t, after, key),
        }),
      { initialProps: { key: "a" } },
    );
    await waitFor(() => expect(result.current.status).toBe("ready"));
    expect(result.current.placeholder).toBe(false);
    expect(result.current.pages.map((p) => p.rows)).toEqual([["a1"]]);

    rerender({ key: "slow" });
    await waitFor(() => expect(result.current.placeholder).toBe(true));
    expect(result.current.status).toBe("ready");
    expect(result.current.pages.map((p) => p.rows)).toEqual([["a1"]]);
    // The old key had a next part; it is not asked for under the new key.
    expect(result.current.hasMore).toBe(false);
    act(() => result.current.loadMore());
    expect(load).not.toHaveBeenCalledWith("tok", "c1", "slow");

    release();
    await waitFor(() => expect(result.current.placeholder).toBe(false));
    expect(result.current.pages.map((p) => p.rows)).toEqual([["slow1"]]);
  });

  it("FR-BES-24 without keepPrevious a new key shows no pages until its first page is there (as before)", async () => {
    let release!: () => void;
    const held = new Promise<void>((done) => (release = done));
    const load = pagesOf(held);
    const { result, rerender } = renderHook(
      ({ key }: { key: string }) =>
        useRequestPages<Page>({
          queryKey: ["FR-BES-24", "no-keep", key],
          token,
          load: (t, after) => load(t, after, key),
        }),
      { initialProps: { key: "a" } },
    );
    await waitFor(() => expect(result.current.status).toBe("ready"));
    rerender({ key: "slow" });
    await waitFor(() => expect(result.current.status).toBe("pending"));
    expect(result.current.pages).toEqual([]);
    expect(result.current.placeholder).toBe(false);
    release();
    await waitFor(() => expect(result.current.status).toBe("ready"));
  });
});
