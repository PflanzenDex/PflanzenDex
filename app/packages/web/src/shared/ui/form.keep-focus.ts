import type * as React from "react";

/**
 * The focus on a press in and around a form (US-QS-15, US-QS-32). A field shows its error when it loses the focus, and in a
 * bottom sheet the new line moves the buttons: a button that takes the focus on `mousedown` (of a mouse or of a tap) then
 * slides from under the pointer and the press is lost (issues 2216 and 3336). Such a press keeps the focus where it is;
 * the field shows its error as before when the keeper moves on to another field (a press or Tab) or saves. Kept apart from
 * the form contexts, so a sheet or a dialog takes it without the form library.
 */

/** The send button of this form that a mouse event hit, or `null`. */
function sendOf(event: React.MouseEvent<HTMLFormElement>) {
  const target = event.target instanceof Element ? event.target : null;
  const send = target?.closest<HTMLButtonElement | HTMLInputElement>(
    "button[type='submit'], input[type='submit']",
  );
  return send && send.form === event.currentTarget ? send : null;
}

/**
 * A press on a send button of its form while a field of that form has the focus: the field keeps it until the press
 * ends (issue 2216, US-QS-32). Leaving it first runs its check on leaving, the message (and a closing phone keyboard)
 * moves the page under the finger, the release lands beside the button and the tap sends nothing. `own` is the
 * caller's handler, run first. The click then moves the focus (`focusSend`).
 */
export function keepFieldFocus(
  event: React.MouseEvent<HTMLFormElement>,
  own?: React.MouseEventHandler<HTMLFormElement>,
) {
  own?.(event);
  const send = sendOf(event);
  const focused = document.activeElement;
  if (event.defaultPrevented || !send || !focused || focused === send) return;
  if (event.currentTarget.contains(focused)) event.preventDefault();
}

/**
 * The click of that press gives the send button the focus the press did not, before the send runs (US-QS-14): a valid
 * send keeps it on the busy button, a refused one moves it to the first wrong field. Enter in a field sends with a
 * click of `detail` 0 and keeps the focus in the field.
 */
export function focusSend(event: React.MouseEvent<HTMLFormElement>) {
  const send = sendOf(event);
  if (send && event.detail > 0 && document.activeElement !== send) send.focus();
}

/**
 * For a button that leaves or confirms and may stand outside the `<form>` in the DOM: "Abbrechen", the close control of a
 * sheet or a dialog, the action of a form bar (issue 3336, US-QS-15). While a field has the focus, the press does not take
 * it from the field. Keys are not touched, and closing a layer returns the focus to the opener as before.
 */
export function keepFieldWhilePressed(event: React.MouseEvent) {
  const focused = document.activeElement;
  if (focused?.matches("input, textarea, select")) event.preventDefault();
}
