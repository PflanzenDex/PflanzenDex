// @vitest-environment jsdom
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SKELETON_DELAY_MS } from "@/shared/ui/skeleton.delayed";
import { Skeleton, SkeletonGroup } from "@/shared/ui/skeleton";
import type { Response } from "@/shared/request/response";
import { LoadFrame } from "./load-frame/load-frame";
import { RequestState } from "./request-state";

// US-QS-32, SG-STATE-02 (issue 1932): a view that the keeper opens (a sheet, a pushed page) shows its skeleton at once; the
// delay of DS-57 stays for the parts of a page that load behind it.

const shaped = (
  <SkeletonGroup label="Liste wird geladen …">
    <Skeleton className="h-8 w-full" />
  </SkeletonGroup>
);

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("US-QS-32 RequestState · the skeleton of a view the keeper opened shows at once (SG-STATE-02)", () => {
  it("US-QS-32 with skeletonAtOnce the skeleton shows in the first render, without the delay of DS-57", () => {
    render(
      <RequestState status="pending" onRetry={() => undefined} skeleton={shaped} skeletonAtOnce />,
    );
    expect(screen.getAllByRole("status")).toHaveLength(1);
    expect(screen.getByRole("status").textContent).toContain("Liste wird geladen …");
  });

  it("US-QS-32 without it the skeleton still waits for the delay, so a page part that arrives sooner shows nothing", () => {
    render(<RequestState status="pending" onRetry={() => undefined} skeleton={shaped} />);
    expect(screen.queryByRole("status")).toBeNull();
    act(() => {
      vi.advanceTimersByTime(SKELETON_DELAY_MS);
    });
    expect(screen.getAllByRole("status")).toHaveLength(1);
  });

  it("US-QS-32 the skeleton goes as soon as the content is there, and is not held", () => {
    const { rerender } = render(
      <RequestState status="pending" onRetry={() => undefined} skeleton={shaped} skeletonAtOnce>
        <p>Inhalt</p>
      </RequestState>,
    );
    rerender(
      <RequestState status="ready" onRetry={() => undefined} skeleton={shaped} skeletonAtOnce>
        <p>Inhalt</p>
      </RequestState>,
    );
    expect(screen.queryByRole("status")).toBeNull();
    expect(screen.getByText("Inhalt")).toBeTruthy();
  });
});

describe("US-QS-32 LoadFrame · skeletonAtOnce reaches the skeleton of the load", () => {
  const never = (): Promise<Response<string[]>> => new Promise(() => undefined);
  const frame = (atOnce: boolean) => (
    <LoadFrame
      queryKey={["at-once", String(atOnce)]}
      token={async () => "tok"}
      load={never}
      loadingText="Liste wird geladen …"
      loadingFallback={shaped}
      {...(atOnce ? { skeletonAtOnce: true } : {})}
    >
      {(rows: string[]) => <p>{rows.length}</p>}
    </LoadFrame>
  );

  it("US-QS-32 a frame of a sheet shows its skeleton at once", async () => {
    render(frame(true));
    // The query starts in an effect; the skeleton is the first thing the frame shows once it is pending.
    await act(async () => {
      await Promise.resolve();
    });
    expect(screen.getAllByRole("status")).toHaveLength(1);
  });

  it("US-QS-32 a frame of a page part waits for the delay", async () => {
    render(frame(false));
    await act(async () => {
      await Promise.resolve();
    });
    expect(screen.queryByRole("status")).toBeNull();
    act(() => {
      vi.advanceTimersByTime(SKELETON_DELAY_MS);
    });
    expect(screen.getAllByRole("status")).toHaveLength(1);
  });
});
