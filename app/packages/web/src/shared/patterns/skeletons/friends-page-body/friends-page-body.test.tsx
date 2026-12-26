// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { FriendsPageBody, FriendsPageSkeleton } from "./friends-page-body";

afterEach(cleanup);

describe("FriendsPageBody (US-QS-32, US-QS-14, DS-52, DS-53, DS-57, issue 2243)", () => {
  it("US-QS-32 · a fast load shows no status, the blocks show after the delay as exactly one loading status", async () => {
    render(<FriendsPageBody />);
    expect(screen.queryByRole("status")).toBeNull();
    expect(await screen.findByRole("status")).toBeTruthy();
    expect(screen.getAllByRole("status")).toHaveLength(1);
    expect(screen.getByRole("status").textContent).toContain("Freunde werden geladen …");
  });

  it("US-QS-32 · the shape has the region of the two counted rows, the friends section, an exchange group and two rows, all decorative", async () => {
    const { container } = render(<FriendsPageBody />);
    await screen.findByRole("status");
    expect(container.querySelectorAll('[aria-hidden="true"]')).toHaveLength(6);
    expect(container.firstElementChild?.className).toContain("flex-1");
  });

  it("US-QS-32 · the placeholder takes the label of the page that draws it", () => {
    render(<FriendsPageSkeleton label="Freunde laden" />);
    expect(screen.getByRole("status").textContent).toContain("Freunde laden");
  });
});
