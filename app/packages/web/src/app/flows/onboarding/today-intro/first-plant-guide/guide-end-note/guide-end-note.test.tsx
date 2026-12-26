// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { expectInactiveOffline, goOffline, goOnline } from "@/shared/testing/network-state";
import { GuideEndNote } from "./guide-end-note";

afterEach(() => {
  goOnline();
  cleanup();
  vi.restoreAllMocks();
});

describe("US-QS-30 the end of the first-plant guide writes at once (US-ONB-01)", () => {
  it("US-QS-30 · offline 'Erneut versuchen' says why and sends nothing; online it sends", async () => {
    const retry = vi.fn();
    render(<GuideEndNote error={{ code: "access.not_signed_in", text: "" }} onRetry={retry} />);
    const button = screen.getByRole("button", { name: "Erneut versuchen" });
    goOffline();
    expectInactiveOffline(button);
    await userEvent.click(button);
    expect(retry).not.toHaveBeenCalled();
    goOnline();
    await userEvent.click(button);
    expect(retry).toHaveBeenCalledTimes(1);
  });
});
