// @vitest-environment jsdom
import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { SharedLineText } from "./shared-line-text";

afterEach(cleanup);

describe("US-QS-32 F-0256 the line of a share tells the list of 'Was Freunde sehen' (P-05)", () => {
  it("the offers line names every field a friend receives", () => {
    const { container } = render(<SharedLineText kind="offers" className="line" />);
    const line = container.querySelector("p");
    expect(line?.className).toBe("line");
    expect(line?.textContent).toBe(
      "Freunde sehen: Art, Name der Pflanze, Angebotsform, Tausch oder Abgabe, Wunsch, Hinweis, offene oder letzte Behandlung, Ruhephase und Fotos (wenn geteilt).",
    );
  });
});
