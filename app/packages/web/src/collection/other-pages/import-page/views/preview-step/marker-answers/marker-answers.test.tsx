// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MarkerAnswers } from "./marker-answers";

const request = (speciesName: string) => ({
  speciesId: "f1",
  speciesName,
  speciesLatinName: "Ficus lyrata",
  missing: [{ id: "e1", name: speciesName }],
});

afterEach(cleanup);

describe("US-QS-32 · SG-TYPE-06 the markers the import asks for", () => {
  it("US-QS-32 · SG-TYPE-06 sets a species without a German name in italics, in the line and in the label", () => {
    render(<MarkerAnswers requests={[request("Ficus lyrata")]} onAnswer={vi.fn()} />);
    const italics = [...document.querySelectorAll("i")].map((i) => i.textContent);
    expect(italics).toEqual(["Ficus lyrata", "Ficus lyrata"]);
    expect(screen.getByLabelText("Kennzeichen für Ficus lyrata")).toBeTruthy();
  });

  it("US-QS-32 · SG-TYPE-06 leaves a German name upright", () => {
    render(<MarkerAnswers requests={[request("Geigenfeige")]} onAnswer={vi.fn()} />);
    expect(document.querySelectorAll("i")).toHaveLength(0);
  });
});
