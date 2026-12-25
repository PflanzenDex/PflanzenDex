// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createQueryClient } from "../../shared/data";
import { expectOneLoadingStatus } from "@/shared/ui/skeleton.loading-contract";
import { YearInReviewPage } from "./year-in-review";
import { YearSkeleton } from "./year-in-review.skeleton";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const thisYear = new Date().getFullYear();
const loaded = {
  calmMode: false,
  year: thisYear,
  hasData: true,
  counts: {
    speciesCaught: 3,
    cuttingsRooted: 2,
    treatmentsCompleted: 1,
    measurements: 14,
    handovers: 1,
    achievementsEarned: 4,
  },
  growth: null,
  photos: null,
};

describe("US-QS-14 · DS-52 · issue 1734 the year in review loads in the shape of the year", () => {
  it("US-QS-14 · issue 1734 · shows one status with the loading text after the delay, and no number (P-08)", async () => {
    await expectOneLoadingStatus(<YearSkeleton />, "Jahresrückblick wird geladen …");
    expect(screen.getByRole("status").textContent).not.toMatch(/\d/);
  });

  it("US-QS-14 · DS-52 · issue 1734 · has the two year buttons, the six fact rows, the growth row and the counting opener of the loaded year", async () => {
    const { container } = render(<YearSkeleton />);
    await screen.findByRole("status");
    expect(container.querySelectorAll("li")).toHaveLength(7);
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("US-QS-14 · DS-52 · issue 1734 · the fact rows carry the texts of the loaded rows, so the lines wrap alike and nothing moves", async () => {
    let answer: (body: unknown) => void = () => undefined;
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>(
        () =>
          new Promise<Response>((resolve) => {
            answer = (body) => resolve(new Response(JSON.stringify(body), { status: 200 }));
          }),
      ),
    );
    render(
      <QueryClientProvider client={createQueryClient()}>
        <MemoryRouter initialEntries={["/account/achievements/year"]}>
          <YearInReviewPage api="http://api" token={async () => "tok"} />
        </MemoryRouter>
      </QueryClientProvider>,
    );
    const rows = (): string[] =>
      [...(document.querySelector("ul")?.querySelectorAll("li") ?? [])].map((li) =>
        (li.textContent ?? "").replace(/\d+/g, "").replace(/\s+/g, " ").trim(),
      );
    // The year is not there yet: the loading picture stands, with the seven rows of the year.
    await waitFor(() => expect(rows()).toHaveLength(7), { timeout: 3000 });
    expect(screen.queryByRole("button", { name: "Vorjahr" })).toBeNull();
    const whileLoading = rows();
    answer(loaded);
    await screen.findByRole("button", { name: "Vorjahr" });
    // Each loaded row starts with the text of the loading row; the value and the second line follow it.
    expect(rows()).toHaveLength(7);
    rows().forEach((row, k) => expect(row.startsWith(whileLoading[k] ?? "?"), row).toBe(true));
  });
});
