// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { PrintLabel, type PrintLabelFormat } from "./print-label";

afterEach(cleanup);

const label = (format: PrintLabelFormat, subtitle: string | null = "'Laurentii'") => {
  render(
    <PrintLabel
      format={format}
      code={(className) => <svg data-testid="code" className={className} />}
      title="Bogenhanf"
      subtitle={subtitle}
    />,
  );
  return screen.getByRole("article");
};

describe("US-QS-15 · US-BES-17 the printed label", () => {
  it.each([
    ["sheet", "w-[70mm]"],
    ["single", "w-[62mm]"],
  ] as const)("US-QS-15 · %s is %s wide, 37 mm high, with a code of 30 mm", (format, width) => {
    const box = label(format);
    expect(box.className.split(" ")).toEqual(
      expect.arrayContaining(["h-[37mm]", width, "gap-[2mm]", "p-[2mm]", "bg-white", "text-black"]),
    );
    expect(screen.getByTestId("code").getAttribute("class")).toBe("size-[30mm] shrink-0");
    expect(box.dataset.format).toBe(format);
  });

  it("US-QS-15 · prints the title and the line below it", () => {
    expect([...label("sheet").querySelectorAll("p")].map((p) => p.textContent)).toEqual([
      "Bogenhanf",
      "'Laurentii'",
    ]);
  });

  it("US-QS-15 · without a second line has no empty one", () => {
    expect(label("sheet", null).querySelectorAll("p")).toHaveLength(1);
  });
});
