// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { TodaySkeletonBody } from "./today-skeleton-body";

afterEach(cleanup);

describe("TodaySkeletonBody (US-QS-32, US-QS-14, DS-52, DS-53, DS-57, issues 1697 and 2230)", () => {
  it("US-QS-32 · a fast load shows no status, the blocks show after the delay as exactly one loading status", async () => {
    render(<TodaySkeletonBody />);
    expect(screen.queryByRole("status")).toBeNull();
    expect(await screen.findByRole("status")).toBeTruthy();
    expect(screen.getAllByRole("status")).toHaveLength(1);
    expect(screen.getByRole("status").textContent).toContain("Heute wird geladen …");
  });

  it("US-QS-32 · the shape has the summary line, the 'Jetzt dran' card and two tiles, all decorative", async () => {
    const { container } = render(<TodaySkeletonBody />);
    await screen.findByRole("status");
    expect(container.querySelectorAll('[aria-hidden="true"]')).toHaveLength(4);
    expect(container.querySelector(".grid-cols-2")?.children).toHaveLength(2);
  });

  it("US-QS-32 · the body has no heading, because the title stands in the top bar or in the page", async () => {
    render(<TodaySkeletonBody />);
    await screen.findByRole("status");
    expect(screen.queryByRole("heading")).toBeNull();
  });
});
