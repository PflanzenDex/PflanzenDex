// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { EMPTY_PROPOSAL } from "../../shared/schemas";
import { ProposalForm } from "./proposal-form";

// US-QS-32 · SG-FORM-01 (issue 1993, F-0245): an optional field says "(optional)", a required one says nothing, and the
// step line never contradicts the validation.
afterEach(cleanup);

const renderStep = (startStep: 1 | 2) =>
  render(
    <ProposalForm startStep={startStep} onSend={vi.fn(async () => null)} onExisting={vi.fn()} />,
  );

describe("US-QS-32 · SG-FORM-01 the species proposal marks its fields", () => {
  it("US-QS-32 · SG-FORM-01 step 2 says 'Schritt 2 von 2' and neither 'alles optional' nor a star", () => {
    const { container } = renderStep(2);
    expect(screen.getByText("Schritt 2 von 2")).toBeTruthy();
    expect(screen.queryByText(/alles optional/)).toBeNull();
    expect(container.textContent).not.toContain("*");
  });

  it("US-QS-32 · SG-FORM-01 step 1 says 'Schritt 1 von 2' and no legend about stars", () => {
    const { container } = renderStep(1);
    expect(screen.getByText("Schritt 1 von 2")).toBeTruthy();
    expect(screen.queryByText(/Pflichtfeld/)).toBeNull();
    expect(container.textContent).not.toContain("*");
  });

  it("US-QS-32 · SG-FORM-01 every optional field of step 2 says '(optional)', the ones behind Mehr Angaben too", () => {
    renderStep(2);
    for (const label of [
      "Schwierigkeit (optional)",
      "Standard-Lichtzone (optional)",
      "Weichblättrige C3-Pflanze (sonnenliebend) (optional)",
      "Deutscher Name (optional)",
      "Familie (deutsch) (optional)",
      "Quelle (optional)",
      "Synonyme (optional)",
      "Botanische Story (optional)",
    ])
      expect(screen.getByLabelText(label)).toBeTruthy();
  });

  it("US-QS-32 · SG-FORM-01 the light demand is labelled without its unit, with the suffix 'lx' in the field", () => {
    renderStep(2);
    const lux = screen.getByLabelText("Lichtbedarf (optional)");
    expect(lux).toBeTruthy();
    expect(screen.queryByLabelText(/\(Lux\)/)).toBeNull();
    expect(screen.getByText("lx")).toBeTruthy();
  });

  it("US-QS-32 · SG-FORM-01 the two required texts carry no mark and one hint line each", () => {
    renderStep(2);
    const etiolation = screen.getByLabelText("Vergeilungsanzeichen");
    const success = screen.getByLabelText("Erfolgskriterien");
    expect((etiolation as HTMLTextAreaElement).required).toBe(true);
    expect((success as HTMLTextAreaElement).required).toBe(true);
    expect(screen.queryByLabelText(/Vergeilungsanzeichen \(optional\)/)).toBeNull();
    const hintOf = (el: HTMLElement) =>
      (el.getAttribute("aria-describedby") ?? "")
        .split(" ")
        .map((id) => document.getElementById(id)?.textContent);
    expect(hintOf(etiolation)).toContain("Wie zeigt deine Pflanze Lichtmangel?");
    expect(hintOf(success)).toContain("Woran erkennst du, dass es deiner Pflanze gut geht?");
  });
});

describe("US-BES-10 · Q-166 the form of a proposal that is proposed again", () => {
  const initial = {
    ...EMPTY_PROPOSAL,
    latinName: "Echeveria elegans",
    growthMeasure: "rosette_diameter",
    etiolationSigns: "Rosette streckt sich.",
    successCriteria: "Dichte Rosette.",
  };

  it("US-BES-10 · Q-166 it starts with the given values, not the empty form, and shows the reason above the fields", () => {
    render(
      <ProposalForm
        initial={initial}
        reason="Quelle fehlt."
        onSend={vi.fn(async () => null)}
        onExisting={vi.fn()}
      />,
    );
    const name = screen.getByLabelText(/Lateinischer Name/) as HTMLInputElement;
    expect(name.value).toBe("Echeveria elegans");
    const reason = screen.getByText("Quelle fehlt.");
    expect(reason.closest("dl")?.textContent).toContain("Grund der Zurückweisung");
    expect(reason.compareDocumentPosition(name) & Node.DOCUMENT_POSITION_FOLLOWING).not.toBe(0);
  });

  it("US-BES-10 · Q-166 a new proposal has no reason block", () => {
    render(<ProposalForm onSend={vi.fn(async () => null)} onExisting={vi.fn()} />);
    expect(screen.queryByText("Grund der Zurückweisung")).toBeNull();
    expect((screen.getByLabelText(/Lateinischer Name/) as HTMLInputElement).value).toBe("");
  });
});

describe("US-ENT-07 · F-0240 the form that 'Art vorschlagen' of a deck for one zone opens", () => {
  const level = () => screen.getByLabelText("Standard-Lichtzone (optional)") as HTMLSelectElement;

  it("US-ENT-07 · F-0240 starts with the zone of the deck as the light zone of the proposal, and shows it open (P-10)", () => {
    render(
      <ProposalForm
        startStep={2}
        startZone={2}
        onSend={vi.fn(async () => null)}
        onExisting={vi.fn()}
      />,
    );
    expect(level().value).toBe("2");
    expect(level().closest("details")?.open).toBe(true);
  });

  it("US-ENT-07 without a zone the light zone stays unknown and the group closed (P-08)", () => {
    renderStep(2);
    expect(level().value).toBe("");
    expect(level().closest("details")?.open).toBe(false);
  });

  it("US-BES-10 the values of a proposal that is proposed again win over a zone to start with", () => {
    render(
      <ProposalForm
        startStep={2}
        startZone={2}
        initial={{ ...EMPTY_PROPOSAL, latinName: "Echeveria elegans", standardLevel: "4" }}
        onSend={vi.fn(async () => null)}
        onExisting={vi.fn()}
      />,
    );
    expect(level().value).toBe("4");
  });
});
