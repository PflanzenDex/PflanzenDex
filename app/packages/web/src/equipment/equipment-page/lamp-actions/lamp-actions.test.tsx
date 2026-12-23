// @vitest-environment jsdom
import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useLampActions } from "./lamp-actions";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const answer = (status: number, body: unknown) =>
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => new Response(JSON.stringify(body), { status })),
  );

async function move() {
  const { result } = renderHook(() => useLampActions("http://api", async () => "t", vi.fn(), []));
  let saved: boolean | undefined;
  await act(async () => {
    saved = await result.current.actions.onZone({ id: "l1", name: "Growbox" }, "z3");
  });
  return saved;
}

describe("US-QS-15 a zone move says whether it was saved, so a refused one moves no focus later (issue 3130)", () => {
  it("US-QS-15 resolves true after the server saved the move", async () => {
    answer(200, { id: "l1" });
    expect(await move()).toBe(true);
  });

  it("US-QS-15 resolves false after the server refused the move", async () => {
    answer(404, { error: { code: "light_zone.not_found", text: "Diese Zone gibt es nicht." } });
    expect(await move()).toBe(false);
  });
});
