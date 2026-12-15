import { sharedLine, type SharedKind } from "../shared-fields/shared-fields";

/**
 * The line "Freunde sehen: …" of one kind of share as a paragraph (US-QS-32, F-0256), for a module outside `social`: the barrel
 * `social/index.ts` exports it as a lazy part (`lazyPage`), so the table of the field names stays out of the first load (DS-08).
 * The text is the one of the page "Was Freunde sehen" (`sharedLine`).
 */
export function SharedLineText(props: { kind: SharedKind; className?: string }) {
  return <p className={props.className}>{sharedLine(props.kind)}</p>;
}
