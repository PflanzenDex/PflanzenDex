# 06 – Epic BEH: Treatments (Pests, Diseases, Courses of Treatment)

Goal: treatment dates are planned, their due date becomes visible and ticking off is a tap.

Prototype reference: epic BEH. Differences: stable id instead of array index (solves B-08), the done date is stored, reminder without opening the app.

Note (US-QS-14): the open treatments, planning and the history are shown as the section "Behandlungen" of the destination "Heute"; the former destination "Behandlung" no longer exists and its address leads there. Owner decision 2026-12-12/13 (FX-41, DS-58, SG-NAV-04): "Behandlungen" is a page pushed in the stack of "Heute", not a layer. Its title stands in the top bar, its back chevron is named "Heute", and system Back returns to "Heute". "Behandlung planen" stays a sheet above that page (US-QS-18). Built (FX-41.3, #1887): `/today/treatments`; the segment "Erledigt" lists the done treatments of all plants, newest first, with a filter by plant from two plants (`GET /treatments/done`), and says "Noch keine Behandlung erledigt." without one. A done row is an object row (SG-LIST-03): the reason is its title, and the meta line names the plant (by its own name first, as on the page "Gießen", DM-BES-03), the agent, the due date and the done date. Its thumbnail is the drawn placeholder (SG-PHOTO-02) for now (owner decision 2026-12-13): a treatment record holds no photo, so a real photo needs a photo on the treatment record, tracked in a follow-up issue. The plant rows of the sheet "Behandlung planen" show the placeholder for the same reason.

## User stories

### US-BEH-01 · Plan treatment dates · ✅ (prototype ✅)

As a **plant keeper** I want to create dates for a treatment, also several for a repeat course.

Acceptance criteria:

- Form: specimen (also several), reason (e.g. "mealybugs"), agent (optional, later linkable to equipment, US-EQU-05), date.
- Without reason or date nothing is saved.
- "Plan course": one reason, one agent, N dates at an interval of T days (default 3 dates, 7 days) create N individual treatments.

State of implementation of the form on "Heute" (#1044, US-QS-18): the plan is the sheet `?sheet=plan` above the page "Behandlungen". Its plants come from `GET /specimens/cards` (name and location, archived ones left out); the search matches the name, the location filter offers each location and "Standort unbekannt" when a plant has none (P-08), and the pages hold four plants on a phone and six from 768 px (starting values, assumption). The term (reason, agent, date, course) is the second view of the same form; both views stay mounted, and a refused save opens the view of the first failing field. The save button sits in the sheet's footer and submits the form by its id. A successful save closes the sheet where the saved plan shows; there is no toast (SG-FEED-01, US-QS-32). The plant layer (US-QS-23) keeps its single-plant form. State of implementation (assumptions decided by the PO, flagged): the call is all or nothing, an archived, foreign or unknown specimen refuses the whole call (`specimen.archived` / `specimen.not_found`). A course for several specimens creates N dates **per specimen**, each specimen with its own `Course` id (a course belongs to one pot). Limits (starting values, assumptions): reason and agent 1 to 200 characters, at most 50 specimens per call, N from 1 to 20, T from 1 to 365 days; if only N or only T is given the default (3 / 7) fills the other. A date in the past is allowed (a missed treatment can be written down; it then shows as overdue). The agent is free text until US-EQU-05 links it to equipment. Done, ticking off and the done date come with US-BEH-03; the list of open dates with US-BEH-02; the reminder with US-MON-03.

### US-BEH-02 · See open dates by urgency · ✅ (prototype ✅)

Acceptance criteria:

- List: plant, reason, agent or "—", status. The status says when the treatment is due. The row shows no due date beside it (owner decision 2026-11-15, #2151).
- Sorted ascending by date.
- Status: `overdue for N day(s)` (< 0), `due today` (0), `in N days` (1–3), otherwise the date.
- Without open treatments: "No open treatments."

State of implementation (assumptions decided by the PO, flagged): `GET /treatments?timeZone=<IANA name>` lists the open treatments of the own, active specimens (archived ones are left out and their ids are never asked, `isActive`), and the page "Behandlung" shows them above the planning form. "Today" is the local date in the given time zone (NFR-08). The status text is derived on every request (P-01): "überfällig seit 1 Tag" / "überfällig seit N Tagen", "heute fällig", "in 1 Tag" / "in N Tagen" (1 to 3 days), otherwise the date as `TT.MM.JJJJ`. Sorting is ascending by date, ties by specimen name, then id. An empty list says "Keine offenen Behandlungen" and points to the planning form (P-09); a non-empty one names how many dates are overdue or due today. Each row has the action "Erledigt" since US-BEH-03.

### US-BEH-03 · Tick off a date with a tap · ✅ (prototype ✅)

Acceptance criteria:

- "Done" sets `Done: true` and stores `Done_At` (local date). The treatment is addressed via its id, not its position (FR-BEH-02).
- The action is idempotent; a second tap (second device) changes nothing.
- Completed entries remain as history and can be viewed per specimen.
- Given done treatments, when I open "Erledigt" on the page "Behandlungen", then I see the done treatments of all my plants, the latest done date first, each plant named by its own name when it has one, and the drawn placeholder as the thumbnail of every row (no treatment holds a photo yet; a real photo is a follow-up). From two plants a filter by plant narrows the list; without a done treatment the page says so in one line.

State of implementation (assumptions decided by the PO, flagged): `POST /treatments/<id>/complete` with `{ timeZone }` (operation `treatment.complete`, with `Idempotency-Key`) sets `Done` and `Done_At`; the done date is the local date in the given time zone, computed on the server from its clock (NFR-08), never sent by the client. The call is idempotent beyond the repeat guard: an already done treatment answers 200 with its stored row and keeps the first done date, so a second device changes nothing. A foreign or unknown id is `treatment.not_found` (404, looks the same, P-04); a treatment of an archived specimen is refused with `specimen.archived` (409) and stays open. The open list and the cards derive from the stored state (P-01), so the row leaves the list and the card names the next date without a further write. History: `GET /treatments/history?specimenId=<id>` lists the done treatments of one own specimen, latest done date first (also for an archived specimen: nothing disappears silently, P-10); on the page "Behandlung" a selection "Exemplar für den Verlauf" shows them. Not part of the story: a follow-up date is not created when a date of a course is done (the dates of a course already exist as individual treatments, US-BEH-01); there is no undo of "done" and no editing of a done date (the spec names neither); the reminder comes with US-MON-03.

State of implementation (issue 1878, US-QS-32): the tick-off has an undo for the day it was done. `treatment.reopen` (`POST /treatments/:id/reopen`, `Idempotency-Key`) opens a treatment again when its done date is today in the keeper's time zone (NFR-08); a tick-off of an earlier day is refused with `treatment.not_reopenable` (409) and stays done, so a tap never changes an old record. An open treatment answers with its row. The ticked-off row stays in its place for 8 s as "Erledigt · Rückgängig" (SG-FEED-03).

### US-BEH-04 · See an open treatment on the specimen card · ✅ (prototype ✅)

Acceptance criteria: see US-BES-06 (next date, overdue/today/in N days, "+N more").

## Data model

### DM-BEH-01 Treatment

`Id`, `Specimen`, `Reason` (text), `Agent` (text or reference to equipment, `null` allowed), `Date`, `Done` (bool), `Done_At?`, `Course?` (shared id of the dates of a course).

## Requirements

| ID        | Requirement                                                                                                                | Status |
| --------- | -------------------------------------------------------------------------------------------------------------------------- | ------ |
| FR-BEH-01 | Format like DM-BEH-01; date local.                                                                                         | ✅     |
| FR-BEH-02 | Changes address the treatment via a stable id; parallel editing (two devices) never hits a wrong entry (solves B-08).      | ✅     |
| FR-BEH-03 | The done date is stored.                                                                                                   | ✅     |
| FR-BEH-04 | The form lists all active specimens, also cuttings.                                                                        | ✅     |
| FR-BEH-05 | Due treatments trigger a reminder (US-MON-03).                                                                             | ⬜     |
| FR-BEH-06 | Health details (open treatment, last treated: reason, date) flow **without agent and notes** into swap offers (US-SOZ-08). | ⬜     |
