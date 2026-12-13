import * as React from "react";
import { closeHere, setUnsaved, type Refs } from "./layer-sheet.history";

type Action = (() => void) | null;

/**
 * The question's state and its buttons (US-QS-32): "Weiter bearbeiten" keeps the layer, "Eingabe verwerfen" runs the pending
 * action (the close the person asked for, or a cancel of a form).
 */
export function useQuestion(refs: Refs, id: string) {
  const [asking, setAsking] = React.useState(false);
  // How often a close was refused: a sheet snaps back at each one (`SheetPanel`).
  const [refusals, setRefusals] = React.useState(0);
  const pending = React.useRef<Action>(null);
  const returnTo = React.useRef<HTMLElement | null>(null);
  const kept = React.useRef(false);
  // A question that is up already keeps its return target: a second Back does not move "Weiter bearbeiten" to the question.
  const asked = React.useRef(false);
  const ask = React.useCallback((action: Action) => {
    if (!asked.current) {
      const focused = document.activeElement;
      returnTo.current = focused instanceof HTMLElement ? focused : null;
    }
    asked.current = true;
    pending.current = action;
    setAsking(true);
  }, []);
  /** A close the person asks for: asks while input is unsaved, otherwise closes at once. */
  const requestClose = () => {
    if (!refs.dirty.current) {
      closeHere(refs, id);
      return;
    }
    setRefusals((n) => n + 1);
    ask(null);
  };
  const keep = React.useCallback(() => {
    kept.current = true;
    asked.current = false;
    pending.current = null;
    setAsking(false);
  }, []);
  const discard = React.useCallback(() => {
    const action = pending.current ?? (() => closeHere(refs, id));
    pending.current = null;
    asked.current = false;
    refs.dirty.current = false;
    setUnsaved(id, false);
    setAsking(false);
    action();
  }, [refs, id]);
  return {
    asking,
    setAsking,
    refusals,
    ask,
    pending,
    returnTo,
    kept,
    asked,
    requestClose,
    keep,
    discard,
  };
}

export type QuestionState = ReturnType<typeof useQuestion>;
