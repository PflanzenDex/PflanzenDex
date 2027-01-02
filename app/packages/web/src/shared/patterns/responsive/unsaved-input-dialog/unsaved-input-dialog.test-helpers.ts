import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect } from "vitest";

/** "Eingabe verwerfen?" (US-QS-32) as a form's test meets it. */
const QUESTION = { name: "Eingabe verwerfen?" };

export const question = () => screen.queryByRole("dialog", QUESTION);

const answer = async (name: string) => {
  const dialog = await screen.findByRole("dialog", QUESTION);
  await userEvent.click(within(dialog).getByRole("button", { name }));
  await waitFor(() => expect(question()).toBeNull());
};

/**
 * "Weiter bearbeiten": the form stays with its input, and the focus is back in `field` (SG-SHEET-05). `held` names the
 * control that had the focus when the way out was taken, where that was a link and not the field.
 */
export async function keepEditing(
  field: HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement,
  typed: string,
  held: Element = field,
) {
  await answer("Weiter bearbeiten");
  expect(field.isConnected).toBe(true);
  expect(field.value).toBe(typed);
  await waitFor(() => expect(document.activeElement).toBe(held));
}

export const discardInput = () => answer("Eingabe verwerfen");

/** The layer or modal with this title is gone, with no question left open. */
export async function closed(title: string) {
  await waitFor(() => expect(screen.queryByRole("dialog", { name: title })).toBeNull());
  expect(question()).toBeNull();
}
