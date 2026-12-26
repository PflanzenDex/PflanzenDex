# 04 – Epic PHA: Care Phases

Goal: the system knows from the calendar which phase every plant should be in and shows deviations from the actual location.

Prototype reference: epic PHA. Difference: locations are entities, no text comparison; calculation and reminder run in the background, not only on opening.

Note (US-QS-14): care phases (US-PHA-01, US-PHA-03) are shown as the grouping "Nach Pflegephase" of the view "Pflanzen" of the destination "Sammlung"; the former destination "Pflegephasen" no longer exists and its address leads there.

## User stories

### US-PHA-01 · See which phase every plant should be in · ✅ (prototype ✅)

As a **plant keeper** I want to see the expected phase and the target location per specimen, so that I do not forget winter and summer moves.

Acceptance criteria:

- Every active specimen (not cutting, not archived) whose species (care profile) has a dormancy period is listed.
- Phase = dormancy phase if today's date **in the user's time zone** lies in the interval `From…Until`, otherwise growth phase. The interval may cross the new year (e.g. 11-01 to 03-15).
- Target location = the location assigned to the species (care profile) for this phase.

Note (2026-11-09, owner decision): the criteria name the species' care profile, not the specimen. A dormancy period on the specimen itself (a per-plant override) is not part of this story; it is the R2 story in issue #1786. Until it exists, the period and the target location come from the keeper's care profile of the species, or the period from the catalog.

State of implementation: complete for the criteria above. The list, the dormancy period of the species (the care profile's replaces the catalog's, US-BES-09), the user's time zone (the one of the profile, US-ACC-02; the device's zone only as fallback while none is chosen) and the turn of the year are implemented. The target location per phase comes from the keeper's care profile (without an entry "unbekannt", never invented, P-08). The browser flow (E2E) runs through the UI: a species with a dormancy period from the catalog proposal, one from the care profile, a cutting and an archived plant that are not listed, and the expected phase and target location in the grouping "Nach Pflegephase". The API test against the database covers the phase derivation.

### US-PHA-02 · See deviations first · ✅ (prototype ✅)

As a **plant keeper** I want wrongly placed plants at the top.

Acceptance criteria:

- Deviation = location of the specimen ≠ target location (comparison of the location id, not of the text).
- Rows with a deviation come before rows without. A specimen without a location is its own warning "Location missing" (US-BES-08), no placeholder text.

State of implementation: the list (`GET /care-phases`) comes sorted in three groups: first the deviations (location id and target location id both known and different, FR-PHA-03), then specimens without a location, then the rest (at the target, or the target is unknown, which is never a deviation, P-08); inside a group by name. The page "Pflegephasen" names the groups ("Weichen vom Soll ab", "Standort fehlt", "Stimmen überein oder Soll unbekannt"), shows "Standort fehlt" instead of a placeholder, says what to do next in every group (P-09) and states when there is no deviation. The plant row of the grouping "Nach Pflegephase" names a plant without a location (and without a switch) "Kein Standort" with the action "Standort setzen" under the row, which opens the plant's own location choice (the tab "Standort" of its layer; US-QS-32, issue 2150). Specimens without a location rank between deviation and rest because they need action too; this is an interpretation of the criterion (the spec only demands that deviations come first). The central deviation view (US-QS-04) is not part of this story.

### US-PHA-03 · Confirm the move with a tap · 🟨 (prototype ✅)

As a **plant keeper** I want to tap once after physically moving the plant.

Acceptance criteria:

- "Moved now" sets the specimen's location to the target location (selected, never typed freely) and updates the row immediately.
- The action is idempotent; a double tap creates no duplicate entry (US-QS-03).
- Several specimens with the same target location can be confirmed in one step (new compared to the prototype).

State of implementation: the operation `care.confirm_switch` (`POST /care-phases/confirm`, `Idempotency-Key`, P-03) takes a list of specimen IDs and the profile's time zone (US-ACC-02; the device's zone only as fallback) and sets each specimen's location to the target location of its phase **today** (local calendar date, NFR-08). The target is never taken from the request: it comes from the port `PhaseLocationSource` (the keeper's choice per species and phase), the same source and the same derivation as the list (US-PHA-01), so list and confirmation cannot disagree. All or nothing in one transaction: a foreign or unknown specimen (`specimen.not_found`), an archived one (`specimen.archived`), a cutting or a species without dormancy period (`care.no_phase`, FR-PHA-04) or an unknown target (`care.target_unknown`, never invented, P-08) stops the whole step and names the specimen; a location of another account is refused by the composite foreign key. A specimen already at the target stays as it is and reports `changed: false`; the same key replays the stored answer, so a double tap writes once (US-QS-03). There is no move history to duplicate; the location is the only stored fact. The page "Pflegephasen" shows "Jetzt umgestellt" per row with a deviation, one button "Alle N nach (Standort) umstellen" per target with two or more such rows, blocks the buttons while the request runs, reloads the list afterwards (row and BES-08 hints follow) and keeps a refusal visible (P-10). **The plain location change** the BES-08 hint needs is `specimen.set_location` (`POST /specimens/:id/location`): the location is chosen from the account's own locations in the tab "Hinweise", also for cuttings (BES-04 rules stay: a cutting stays a cutting under cutting light). The port `PhaseLocationSource` is implemented by the care profile (US-BES-09), so the button appears as soon as the keeper has chosen a target location for the phase; without one the API still answers `care.target_unknown`. **The undo of a bulk move** (US-QS-32) is `specimen.restore_locations` (`POST /specimens/restore-locations`, `Idempotency-Key`, P-03): up to 100 plants get their earlier location back, or none, in one transaction, all or nothing (`specimen.not_found`, `specimen.archived`, `location.not_found`). The AI client does not get this operation. **Open:** moving a specimen to a location of the keeper's own choice outside a hint (editing, BES-03) has no screen yet.

### US-PHA-04 · Foresee the next phase change · ✅ (prototype ✅)

Acceptance criteria:

- Next change = earliest date ≥ today from `From`/`Until` of this and the next year.
- Display "today", "in N days (DD.MM.YYYY)" for ≤ 14 days, otherwise only the date.

State of implementation: every row of the phase list (`GET /care-phases`, US-PHA-01) carries `nextChange` (date, the phase that begins, days from today), derived live from the same dormancy period (care profile before catalog) and the same local calendar date in the user's time zone as the phase (NFR-08), never stored (P-01). The core function `nextPhaseChange` walks the calendar day by day from today to the end of the next year with the same rule as the phase (`carePhase`), so list and forecast cannot disagree. **Interpretation:** a change is the first day of the new phase, i.e. `From` for the dormancy and the day **after** `Until` for the growth phase, because both bounds belong to the dormancy (US-PHA-01); a literal `Until` would announce a change on a day whose phase does not change yet. The 29th of February as a bound follows the phase rule (`From` 02-29 begins on 03-01 in common years; after `Until` 02-29 growth begins on 03-01). The page "Pflegephasen" shows per row "Nächster Wechsel zur (Phase): heute", "in N Tagen (TT.MM.JJJJ)" up to 14 days ahead (1 day: "in 1 Tag"), otherwise only the date. If the phase does not change in this and the next year (e.g. a period of 01-01 to 12-31), the row says "keiner in diesem und im nächsten Jahr" and asks to check the period in the care profile (P-08, P-09). Specimens without a dormancy period are not listed (US-PHA-01, FR-PHA-04), so the forecast has no "unknown" case in this list. The reminder on the day of the change (FR-PHA-06, US-MON-02) is not part of this story.

## Requirements

| ID        | Requirement                                                                                                                                                                                    | Status                                                                                                              |
| --------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| FR-PHA-01 | `Dormancy_From/Until` are month-day values. Species without a real dormancy still carry values (start of the slowdown) and the same locations in both phases, then there is never a deviation. | ⬜                                                                                                                  |
| FR-PHA-02 | The specimen carries exactly one manually maintained location field (actual). Target locations per phase belong to the care profile of the keeper's species.                                   | ⬜                                                                                                                  |
| FR-PHA-03 | Location comparison via id. Typos are no longer possible because only selection is allowed (solves the prototype risk from FR-PHA-03).                                                         | ⬜                                                                                                                  |
| FR-PHA-04 | Cuttings are excluded.                                                                                                                                                                         | ✅                                                                                                                  |
| FR-PHA-05 | Creating fills the location according to the phase (US-BES-02).                                                                                                                                | ⬜ (`care` implements `TargetLocationSource` from the care profile, US-BES-09; flow checked in the test log bes-09) |
| FR-PHA-06 | On the day of the phase change the system reminds if specimens still stand at the old location (US-MON-02). The calculation is the same as in this epic (FR-MON-03).                           | ⬜                                                                                                                  |
