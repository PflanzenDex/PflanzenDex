// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { PlotFrame, type PlotFrameProps } from "./plot-frame";

afterEach(cleanup);

const frame = (props: Partial<PlotFrameProps> = {}) =>
  render(
    <PlotFrame
      label="Höhe: 2 Messungen"
      role="img"
      height={7}
      axis={{ max: "14 cm", min: "0 cm" }}
      newest={{ text: "12 cm", level: 0.25, below: true }}
      ends={{ from: "3. Mai", to: "7. Juli" }}
      note={<p>Bereich</p>}
      {...props}
    >
      <span data-testid="drawing" />
    </PlotFrame>,
  );

const part = (selector: string) => document.querySelector(selector) as HTMLElement;

describe("US-QS-15 · SG-CHART-01 the plot box of a chart", () => {
  it("US-QS-15 · is one picture with one name and a box that the layouts query", () => {
    frame();
    const picture = screen.getByRole("img", { name: "Höhe: 2 Messungen" });
    expect(picture.className).toBe("@container");
    expect(picture.contains(screen.getByText("Bereich"))).toBe(true);
  });

  it("US-QS-15 · draws what it gets in a box of the given height, with 8 px above and below for the labels", () => {
    frame();
    const box = screen.getByTestId("drawing").parentElement as HTMLElement;
    expect(box.className.split(" ")).toEqual(expect.arrayContaining(["h-(--plot)", "my-2"]));
    expect(box.parentElement?.parentElement?.style.getPropertyValue("--plot")).toBe("7rem");
  });

  it("US-QS-15 · names the head line, the foot line, the newest value and the two ends", () => {
    frame();
    expect(part("[data-axis='max']").textContent).toBe("14 cm");
    expect(part("[data-axis='zero']").textContent).toBe("0 cm");
    expect(part("[data-newest]").textContent).toBe("12 cm");
    expect(part("[data-newest]").dataset.side).toBe("below");
    expect(part("[data-newest]").style.getPropertyValue("--level")).toBe("0.25");
    expect(part("[data-time='first']").textContent).toBe("3. Mai");
    expect(part("[data-time='last']").textContent).toBe("7. Juli");
  });

  it("US-QS-15 · without a head value and with one end names what is there, the end in the middle", () => {
    frame({ axis: { min: "0 cm" }, ends: { from: "3. Mai" } });
    expect(part("[data-axis='max']")).toBeNull();
    expect(part("[data-time='last']")).toBeNull();
    expect(part("[data-time='first']").className).toBe("mx-auto");
  });
});
