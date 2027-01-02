# 09 – Epic MON: Reminders, Watering and Sensors

Goal: the system gets in touch when something needs doing, instead of waiting for a visit. Later, sensors measure what is estimated so far.

Prototype reference: epic MON was only a spec there (no code). Here **phase 1 (reminders and watering log) is part of the core product**, because an app can do notifications natively. The sensor phase stays for later (R6). Its readings arrive through one general interface, independent of the radio technology (E-09, owner decision 2026-12-27).

## Problem

1. **Pull system:** phase changes, overdue treatments and measurements become visible only on opening.
2. **No measurement data:** watering, room climate and real light intensity are estimates.

## User stories

### US-MON-01 · Be notified only when action is needed · 🟨 new

As a **plant keeper** I want a notification only when something needs doing, and no "all ok" messages.

Acceptance criteria:

- A daily job (time adjustable, default 08:00 in the user's time zone) checks the triggers from US-MON-02 to -05 and sends at most **one bundled** message.
- The message contains actions ("watered", "done", "moved") that execute directly, without searching the app.
- The same occasion is not reported twice on the same day (idempotency).
- Without need for action nothing is sent.
- Channel: web push; email is optional (E-10).
- The bundled message holds only the care triggers above. Reminders of switchable features (US-SUB-10, US-VAR-08) and offer pushes (US-DEAL-05) follow their own settings (P-12).

Assumptions, decided by the PO (revisable): **E-10 is decided: web push plus optional email.** How it is sent (standard web push with VAPID from our own server, no push vendor; FCM/APNs only for a later native shell) is ADR [0015](../../adr/0015-web-push-without-a-push-vendor.md). Built first is only what needs no external account: the daily job `monitoring.send_reminders` (one job per account and local day through the job queue, TE-06; a tick every 5 minutes orders the checks that have come due, the day row `reminder` is unique per account and local day, so a rerun, a second process or a restart neither derives nor sends twice, FR-MON-02), the bundle of one message per day, the in-app inbox (`GET /reminders`, newest first; a day with nothing to do stores only a marker with status `none`, nothing is sent and the inbox does not list it), the data model for push subscriptions (`delivery_channel`, `POST`/`DELETE /reminders/subscriptions`) and the delivery behind the port `ReminderChannel`. Its real adapter (#941) sends the bundle as standard Web Push with VAPID straight to every push subscription of the account (no push vendor); a subscription the push service answers with 404 or 410 is removed, any other failure fails the delivery, so the job retries and after the third attempt the reminder is `failed` and visible (FR-MON-08); at least one accepted push counts as delivered. The push carries title, count and as many occasions as fit into 3000 bytes (starting value, assumption, below the 4096-byte record of RFC 8291); the inbox keeps the full list. Without the VAPID configuration a stub adapter sends nothing out and logs it. Without a push subscription the reminder stays in the inbox with status `in_app`. The days run in the time zone of the profile (NFR-08); an account without a time zone gets no reminder (nothing is guessed). The occasions come from the central status function (FR-MON-03: the same function as the Today list). What does not exist yet: the route that hands the public VAPID key to the web app and the subscribe flow in the settings, the service worker that shows the push, and the buttons "watered", "done", "moved" in the message; until then no browser registers a subscription.

**Tasks for the operator** (not built, needs accounts only a human can create): (1) generate a VAPID key pair for web push (`pnpm dlx web-push generate-vapid-keys`) and keep the private key as a secret of the deployment; (2) for the optional email channel a transactional mail account or SMTP server with sender address and credentials (cost and sender domain are the owner's decision); (3) set `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` and `VAPID_SUBJECT` (`mailto:` or `https:` contact) for the API: then the Web Push adapter replaces the stub (built, #941); the SMTP adapter is not built; (4) a service worker in the web app that shows the push and handles the action buttons.

### US-MON-02 · Be reminded at the phase change · 🟨 new (prototype: spec)

Acceptance criteria: trigger = the dormancy phase begins or ends today **and** the location is still the old one. The calculation is the same as in `US-PHA-01`, not rewritten (FR-MON-03).

Assumptions, decided by the PO (revisable): "the phase begins today" is the `nextChange` of the phase list with 0 days (US-PHA-04): the first day of the dormancy (`From`) or of the growth phase (the day after `Until`), in the zone of the profile (NFR-08). "The location is still the old one" is the deviation of the phase list (`phaseStatus`, US-PHA-02): the specimen stands somewhere else than the target of the phase that begins today. A specimen without location (own warning, US-BES-08) and a phase without a known target (P-08, the care profile has none) are not reported. The occasion `phase_change:<specimen>:<date>` is reported on the day of the change only (once, FR-MON-02); the next day the reminder is gone, while the Today list keeps showing the deviation (P-10). The switch "Pflegephasen" of the profile (US-ACC-02) and a pause (US-MON-08) apply as for every occasion. Not built yet: the button "moved" in the message (needs the real push channel).

### US-MON-03 · Be reminded of a due treatment · 🟨 new

Acceptance criteria: trigger = open treatment with date ≤ today. "Done" in the message ticks it off (US-BEH-03).

Assumptions, decided by the PO (revisable): the occasion is each item `treatment_due` or `treatment_overdue` of the central status function, with its text and next action; the "Done" button in the message waits for the real push channel (the tick-off itself exists, US-BEH-03).

### US-MON-04 · Be reminded of an overdue measurement · 🟨 new

Acceptance criteria: trigger = last measurement older than N days (default 30, adjustable) or none. Cuttings use the same interval (E-11, FR-WAC-08).

Assumptions, decided by the PO (revisable): N is the setting `measurementDays` (1 to 365, default 30). "Older than N days" means more than N whole local days (NFR-08). A plant without any measurement counts from its catch date and says "noch nie gemessen"; a plant without a known date is not reported (P-08). Cuttings are included with the same interval (E-11, decided by the PO); archived specimens are left out. The overdue measurement is derived in the reminder only; the Today list does not show it yet.

### US-MON-05 · Be reminded to water by interval without a sensor · 🟨 new

As a **plant keeper** I want watering reminders and a watering log also without a sensor.

Acceptance criteria:

- New data: watering interval per species and phase (growth/dormancy, days) and watering log per specimen (`Date`, `Source: manual | sensor`).
- Trigger = last entry + interval of the **current** phase ≤ today.
- "Watered" (in the app or the message) writes a log entry; bulk action for several specimens.
- Starting values for intervals come from the species' watering hint and are adjustable.

Assumptions, decided by the PO (revisable):

- **The interval is only what the keeper entered.** The catalog's watering hint is free text, and a number derived from it would be an invented one (P-08). So the interval per species and phase is the keeper's own entry in the care profile (`wateringGrowthDays`, `wateringDormancyDays`, US-BES-09), shown next to the hint, which is the "starting value" the keeper reads and copies. Without an interval for the current phase the plant is not reported, and the empty state of the list says where to set it (P-09, WL-8).
- **Phase:** the one of the phase list (US-PHA-01, FR-MON-03); a species without a dormancy period is always in the growth phase.
- **Trigger:** last log entry plus interval ≤ today (local calendar date in the zone of the profile, NFR-08). Without a log entry the catch date is the start ("noch nie als gegossen eingetragen"); without any known date nothing is reported. Cuttings and archived specimens are left out (E-11 covers only the measuring rhythm).
- **Log:** table `watering_log` (`specimen`, `watered_on`, `source`), one entry per specimen, day and source. Only `manual` is written; `sensor` is reserved for US-MON-06. The entry carries today's date in the keeper's time zone, or the day a draft of the AI client was sent (`date`, US-KI-14); a later day is refused with `input.invalid` on `date`. The app's own watering is today. An entry that waited without a network carries the day on which the keeper logged it (US-QS-30).
- **"Watered":** `POST /watering` (`monitoring.water`, `Idempotency-Key`) takes one or several specimen IDs; all or nothing (an unknown or foreign specimen is `specimen.not_found`, an archived one `specimen.archived`); a repeat or a double tap writes once. The answer names the day (`date`), the plants (`specimens`), the number of new entries (`created`) and the plants of those entries (`createdSpecimenIds`), for the app and the AI client alike. In the app it is the page "Gießen" in the stack of "Heute" (`GET /watering/plan`, derived on every request, the plants due now or within the next 7 days; `GET /watering/due` keeps listing only the plants due today, for the reminders, the AI, the count of "Heute" and the badge of the app icon): one button per plant and, from two due plants, "Alle n eintragen" for all of them (WL-1 to WL-8). The button in the message waits for the real push channel.
- The occasion is `watering:<specimen>` and part of the daily reminder; the switch "Gießen" of the profile (US-ACC-02) and a pause (US-MON-08) apply. The central Today list ("Jetzt dran") does not show it yet, as for the overdue measurement; the tile "Gießen" and its page do.

**The page "Gießen"** (owner decision 2026-12-12/13, FX-41, DS-58, SG-NAV-04): the list is a page pushed in the stack of "Heute", not a layer. Each row writes its watering at once with one button. The page has no checkboxes and no selection mode. This replaces the round check and the selection mode of US-QS-18 for the page "Gießen".

- **WL-1 Page.** Given the tile "Gießen" on "Heute", when I choose it, then the page "Gießen" opens in the stack of "Heute". Its title stands in the top bar, and its back chevron is named "Heute". The back chevron and system Back both return to "Heute".
- **WL-2 Groups.** Given plants with an interval for the current phase, then the page shows them in the groups "Überfällig", "Heute" and "Später", in this order. "Überfällig" holds the plants whose next watering date is before today, "Heute" the plants due today, and "Später" the plants due in 1 to 7 days from today (NFR-08; owner decision 2026-12-13). A plant whose next watering is 8 days or more away is not listed: it is not due soon and it shows on the day it is 7 days away. The window lies in the core (`wateringAhead`, `WATERING_AHEAD_DAYS`), so the page, the API and the tests use one rule; `GET /watering/due` and the plan of all plants (`wateringPlan`) have no window. A group without a plant is not shown.
- **WL-3 Row.** Given a plant row, then it shows a thumbnail (the drawn placeholder when the plant has no photo), the plant name as its title and one meta line. If the plant has an own name, the own name is the title and the species leads the meta line. The meta line names the last watering and the interval: "Noch nie gegossen · alle 14 Tage" or "Zuletzt vor 16 Tagen · alle 14 Tage". The row has exactly one button, and no checkbox. The button reads "Gießen eintragen" (accessible name "Gießen eintragen bei <Pflanze>", SG-COPY-02, issue 1873); where it does not fit beside the text it stands below it, the same in every row, so the name and the interval keep their room (issue 2322).
- **WL-4 One row.** Given a plant row, when I tap its button, then the app writes the watering of that plant for today at once through `monitoring.water` (P-03). The row stays in its place for 8 s (starting value, assumption) as "Gegossen · Rückgängig" (SG-FEED-03), and the result is announced. "Rückgängig" has the accessible name "Rückgängig: Gießen bei <Pflanze>", for example "Rückgängig: Gießen bei Monstera".
- **WL-5 All rows.** Given at least two due plants (the groups "Überfällig" and "Heute"), then the top bar has the action "Alle n eintragen", with n the number of due plants. Given fewer than two due plants, then the action is not shown. When I tap it, then one write through `monitoring.water` enters all due plants, all or nothing. The plants of "Später" are not written.
- **WL-6 Result of all rows.** Given the write of WL-5 succeeded, then one result line "n gegossen · Rückgängig" (for example "2 gegossen · Rückgängig") stays for 8 s at the place of the written rows, where the first of them stood (assumption), and the result is announced. n counts the plants whose entry this write made. A plant that already had an entry of that day is not counted and keeps no row. With exactly one new entry the row of that plant reads as in WL-4. With none, the app only announces the result. "Rückgängig" has the accessible name "Rückgängig: Gießen bei n Pflanzen", for example "Rückgängig: Gießen bei 2 Pflanzen".
- **WL-7 Undo in place.** Given the result line of WL-4 or WL-6, when I tap "Rückgängig" within the 8 s, then the app removes the entries of that write through `monitoring.unwater` (UW-1 to UW-8), and the plants show again in their groups as due. After the 8 s the line is gone, and the rows below move up. A refused undo shows its German text at the line (P-10).
- **WL-8 Empty page.** Given no plant is due now or within the next 7 days, or no plant has an interval for its current phase, then the page shows the empty state of a page (`EmptyState`, SG-STATE-01) and no group: the title "7 Tage lang nichts fällig", the line "Pflanzen ohne Gießintervall fehlen hier." and the action "Gießintervall eintragen", which leads to the care profiles (P-09). The page cannot tell the two cases apart, so the title says only what the list reckons ("fällig", never "nichts zu gießen", P-08) and the line names the plants the list leaves out (P-10: a plant is never left out without a word). A plant with a long interval that was just watered leaves the list when its result line is gone (WL-4); the write was announced, and the plant returns on the day it is 7 days away.

**Undo of a watering** (issue 2090, owner answer RR-Q4 of 2026-11-14 and owner decision 2026-12-12/13): the validating operation `monitoring.unwater` removes the manual watering entries dated today of the given specimens. "Today" is the local date in the keeper's time zone (NFR-08).

- **UW-1 Both removed.** Given two plants were marked watered today, when the keeper takes the watering back within 8 s, then the operation removes both entries of today, and both plants are due again.
- **UW-2 Earlier days stay.** Given a plant has a watering entry of yesterday and one of today, when the entry of today is taken back, then the entry of yesterday stays.
- **UW-3 Sensor entries stay.** Given a plant has a sensor entry of today (US-MON-06), when the watering of today is taken back, then the operation removes only the manual entry, and the sensor entry stays.
- **UW-4 Foreign or unknown specimen.** Given the request names a specimen of another account or an unknown specimen, when the operation runs, then it refuses the whole request with `specimen.not_found` and removes nothing, also not for the own specimens of the request. A specimen of another account looks the same as an unknown one (P-04).
- **UW-5 Archived specimen.** Given the request names an archived specimen, when the operation runs, then it refuses the whole request with `specimen.archived` and removes nothing.
- **UW-6 Idempotent.** Given a specimen has no manual entry of today, or the same undo runs a second time, when the operation runs, then it removes nothing and returns no error. A repeat with the same `Idempotency-Key` gives the same answer.
- **UW-7 Local date.** Given the keeper's time zone has a different date than UTC, when the operation runs, then it uses the local date of that time zone to find "today" (NFR-08).
- **UW-8 Only what the write made.** Given a plant already had a manual entry of today before the write, when the write runs, for this plant alone or with others, then the app offers no undo for it, so the earlier entry is never removed. The undo still covers the other plants whose entry the write made.

The undo of a fertilizing exists only for the entries of "Mehrere eintragen" (US-BES-20). `monitoring.unfertilize` follows the rules of UW-1 to UW-8 for fertilizing entries. "Düngen eintragen" on the page of a plant (US-MON-09) has no undo.

State of implementation (issue 1878, US-QS-32): "Gießen eintragen" and "Gießen" can be undone for 8 s in place. `monitoring.unwater` (`POST /watering/unwater`, `Idempotency-Key`) removes the keeper's manual entries of today (local date, NFR-08) of the given own specimens; entries of other days and sensor readings stay, and a day without an entry is no error. The undo covers exactly the entries the write made (`createdSpecimenIds`, issue 2313). A plant that already had an entry of that day has no undo, so an earlier entry is never removed. The operation also takes the optional date of the write (today or yesterday), so a write made just before midnight can still be taken back after midnight; any other date is `input.invalid`. Built (FX-41.3, #1887): the page "Gießen" of WL-1 to WL-8 at `/today/watering` (`GET /watering/plan`: the plants due now or within the next 7 days, with their own name, species and photo; the counts of "Heute" and of the app icon read the light `GET /watering/due`, never the plan); the undo UW-1 to UW-8 is tested in core, API and database, and the page offers it in place. A write enters at most 100 plants at once (`MAX_WATERED`); with more due plants "Alle n eintragen" shows the refusal of the operation (owner decision 2026-12-13: no change). A row has no swipe (owner decision 2026-12-13). The undo after midnight takes the date of the write, not the date of the undo (UW-7, tested in core and API).

### US-MON-06 · Capture soil moisture by sensor · ⬜ new (later)

Acceptance criteria:

- Given two sensors with different radio technologies, when their readings arrive through the sensor interface (FR-MON-06), then the same rules apply to both.
- A rise by at least X percentage points within a short time counts as watering; the system writes an entry with `Source: sensor`.
- If the value falls below the threshold of the **current** phase, the system reports; for specimens with a sensor this replaces the interval reminder.
- The assignment sensor → specimen is a record (US-EQU-06), no code change.
- Calibration per pot (dry, wet); without it percentage values are not comparable.

### US-MON-07 · See climate and sensor status · ⬜ new (later)

Acceptance criteria:

- Per sensor: type, current value, 24 h minimum/maximum, last reception.
- "Status outdated" if the overall state is older than 1 day; sensor "silent" if the last reception is older than 6 hours (for example battery or connection).
- Climate: display and warning on outliers (e.g. plant in dormancy clearly warmer than its dormancy location), no control.
- Light measurement per zone once with a phone app (PPFD), with date and method (US-EQU-03).

### US-MON-08 · Control reminders · 🟨 new

Acceptance criteria:

- Per occasion (phase, treatment, measurement, watering, swap, friends) on/off, time, quiet hours.
- An occasion can be paused ("do not remind for a week") without losing data.
- Switching off a reminder does not change the calculation; "Today" still shows everything due (FR-MON-03).

Assumptions, decided by the PO (revisable): saved as one settings row per account (`reminder_setting`, `PUT /reminders/settings`): time of the daily check (`HH:MM`, default 08:00), quiet hours (both times or none; a window may reach over midnight; when the chosen time falls into it the message goes out at its end and is never dropped), a pause per occasion until a local date (inclusive; the occasion is left out of the message, nothing else changes) and the days of an overdue measurement. Switching an occasion off for good stays with the profile switches (US-ACC-02), which the occasion source respects. The data model for push subscriptions (`delivery_channel`, at most 10 per account, only https endpoints) is part of this story. The screens are the section "Erinnerungen" of the destination "Konto" (US-QS-14): inbox, the settings form "Wann erinnern?" (time, quiet hours named "Ruhezeit", days of an overdue measurement), the pauses per occasion named "Erinnerungen aussetzen" ("Je Anlass bis zu einem Datum": a date per occasion and the button "Eine Woche", which sets the pause to seven days from today in the zone of the profile) and the list of push subscriptions with "Abmelden" (`GET /reminders/subscriptions` returns the endpoints only, never the keys). A browser cannot register itself yet: that needs the VAPID key and the service worker (operator tasks above), so the screen says that push sending is not set up. The occasion "swap" is built with US-SOZ-12 (the notice for a new swap request, issue 3000): a notice held by the switch "swap", calm mode, a pause of the occasion or quiet hours is sent later, once the hold has ended, and nothing is recorded as sent before that; several held requests go out as one message with a count. The occasion "friends" is not built yet.

### US-MON-09 · Log fertilizing in one tap from a pot label · 🟨 new

As a **plant keeper** I want to log with one tap that I fertilized a plant, and see when I last did, so that I do not fertilize it twice or forget it.

Owner decisions: issue 1605 (2026-11-06 and 2026-11-07). Fertilizing is a log of its own, like watering (US-MON-05), not a treatment: treatments are planned dates that get ticked off (US-BEH-01). The entry is "fertilized today" with no planned date, no interval and no reminder. The first version offers the action only on the page a scanned pot label opens (US-BES-17). This action has no undo; the batch of US-BES-20 takes back the entries that it made.

Acceptance criteria:

- Given the plant open from a scan, when I tap "Düngen eintragen", then fertilizing is logged for today in my time zone (NFR-08) through a validating operation (P-03), and the view confirms it; a refused write says why (P-10).
- Given the plant was already logged as fertilized today, when I tap "Düngen eintragen" again or the request repeats, then there is still one entry for that day (US-QS-03).
- Given the plant open from a scan, then the view shows the date of the latest fertilizing, or "noch nie" when none is logged (P-08, P-09).
- Given an archived plant, then nothing can be logged: the label page offers no actions (US-BES-17), and the operation refuses it.
- Given a plant of another account or an unknown plant, when fertilizing is logged for it, then the answer is the same "not found" and nothing is written (P-04, P-05).
- Given the keeper switch for pot labels is off, then the label page shows the plant's normal view without "Düngen eintragen"; logged entries stay (P-12).
- Given I export my data, then the fertilizing entries are in the export (US-ACC-04).

Limits of the first version: no amount, no product, no schedule and no reminder; no entry for an earlier day by choice (an entry that waited without a network carries the day of the tap, US-QS-30); no list of past entries and no way to remove one; no action outside the label page. The AI interface gets no tool for it yet, the same gap as for "Gießen eintragen" (KI-R10, FR-KI-14).

State of implementation (issue 1605). Built: the operation `monitoring.fertilize` (`POST /fertilizing`, `Idempotency-Key`) with the table `fertilizing_log` (migration `0110`, one entry per plant and day), the read `GET /specimens/:id/fertilizing` (the latest date, or none), the button "Düngen eintragen" with "Gießen eintragen" and "Messen" on the pot label page with the line "Zuletzt gedüngt", and the entries in the data export. Each criterion has a test named US-MON-09 in core, the database, the API and the web. Open: the owner's check of a real phone scan of a printed label, by hand; the entries of the pot label are not yet in the AI interface (see above).

## Requirements

### DM-MON-01 Data

`Watering_Interval_Days` per species: `{Growth, Dormancy}`; `Watering_Log` per specimen: `{Date, Source}`; `Fertilizing_Log` per specimen: `{Date}`, at most one entry per specimen and day (US-MON-09); `Sensor`: `{Id, Type, Specimen? or area, Calibration, Thresholds}`; `Measurement_Series`: raw values outside the user data, aggregated into `Sensor_Status`.

### Functional

| ID        | Requirement                                                                                                                                                                                                                                                                                                               | Status               |
| --------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------- |
| FR-MON-01 | The reminder logic is pure, tested logic (P-01), not bound to the delivery channel.                                                                                                                                                                                                                                       | ⬜                   |
| FR-MON-02 | Reminders only when action is needed, once per occasion and day.                                                                                                                                                                                                                                                          | ⬜                   |
| FR-MON-03 | Phase calculation, "Today" list and reminder use the **same** logic (solves B-02).                                                                                                                                                                                                                                        | ⬜                   |
| FR-MON-04 | Soil moisture replaces the watering tip where a sensor stands; without a sensor the tip stays.                                                                                                                                                                                                                            | ⬜                   |
| FR-MON-05 | No sensors for growth measurement and etiolation judgment; both stay manual.                                                                                                                                                                                                                                              | ⬜ (design decision) |
| FR-MON-06 | **One general sensor interface:** every sensor reading enters through the same interface, whichever radio technology or program delivers it (E-09, owner decision 2026-12-27). Path: sensor → delivering program → interface → raw value store → aggregates. Protocol, sign-in and data fields of the interface are open. | ⬜                   |
| FR-MON-07 | Raw values are kept separate from collection data; only aggregates go into the collection (from the prototype NFR-MON-01, here for data storage).                                                                                                                                                                         | ⬜                   |
| FR-MON-08 | Delivery failed: marked after three attempts, visible in "Hints".                                                                                                                                                                                                                                                         | ⬜                   |

### Non-functional

| ID         | Requirement                                                                                        | Status |
| ---------- | -------------------------------------------------------------------------------------------------- | ------ |
| NFR-MON-02 | Thresholds are estimates; conservative starting values, adjust in operation (avoid alarm fatigue). | ⬜     |
| NFR-MON-03 | A sensor failure is noticed via the "silent" check.                                                | ⬜     |
| NFR-MON-04 | A failure of the reminder job is visible to the operator (NFR-18).                                 | ⬜     |

### Hardware pilot (guide values from the prototype, check before buying)

ESP32 controller (~€8), capacitive soil moisture sensors V1.2 (4 + 2 spare, ~€12), ADS1115 (~€4), SHT31 (~€6), accessories (~€10). These parts are one example; the sensor interface does not depend on them (E-09). Deliberately **not** BH1750 (measuring range ≤ 65,535 lux for lamps with 100,000+ lux).

### Out of scope

Automatic watering, fertilizer products, amounts, schedules and reminders (logging that a plant was fertilized is US-MON-09), photo evaluation for moisture or height, continuous light measurement, PPFD meter (€200+).

## Implementation phases

1. **Reminders:** watering interval and log, reminder job, web push, "Today" list (release R3).
2. **Sensor pilot:** on 3–4 delicate plants, chosen at the start of R6, with readings through the sensor interface (E-09), aggregates and status.
3. **Scale** after the pilot result.

## Open questions

1. Are intervals per phase enough without a sensor, or a finer watering description per plant?
2. Decided (E-10): web push plus optional email; the operator provides the VAPID and SMTP keys and carries any costs.
3. Decided (E-09, owner decision 2026-12-27): one general sensor interface, independent of the radio technology. Open: how the interface works (protocol, sign-in, data fields).
4. Which plants are the "delicate" ones for the pilot? The choice is made at the start of R6 (E-09).
5. How often may messages be sent (daily bundled or on weekdays)?
