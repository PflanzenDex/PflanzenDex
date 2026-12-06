// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createQueryClient } from "@/shared/data";
import { NoFreePot } from "./pot-step";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("US-QS-32 · #1970 · P-10 the pot form never returns without saying why", () => {
  it("US-QS-32 without a sign-in the save says so as text in the form, sends nothing and keeps the form open", async () => {
    const fetcher = vi.fn();
    vi.stubGlobal("fetch", fetcher);
    render(
      <QueryClientProvider client={createQueryClient()}>
        <MemoryRouter>
          <NoFreePot
            access={{ api: "http://api", token: async () => undefined }}
            specimenId="e1"
            onClosed={vi.fn()}
          />
        </MemoryRouter>
      </QueryClientProvider>,
    );
    await userEvent.click(screen.getByRole("button", { name: "Topf erfassen" }));
    await userEvent.type(screen.getByLabelText("Name"), "Terrakotta");
    await userEvent.click(screen.getByRole("button", { name: "Topf sichern" }));
    expect((await screen.findByRole("alert")).textContent).toMatch(/Bitte melde dich/);
    expect(screen.getByLabelText("Name")).toBeTruthy();
    expect(fetcher).not.toHaveBeenCalled();
  });
});
