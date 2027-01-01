# 05 – Epic WAC: Growth, Etiolation and Photos

Goal: success is measured against the **own** history of each plant, not against invented species averages, and length gain caused by lack of light does not count as success.

Prototype reference: epic WAC. Differences: measuring on the phone with a camera, photo processing on the server, AI assessment as a suggestion (epic KI), date in the user's time zone (NFR-08, solves B-01).

## User stories

### US-WAC-01 · Record a measurement · 🟨 (prototype ✅)

As a **plant keeper** I want to save a measured number per specimen, so that the history grows.

Acceptance criteria:

- Per specimen the view "Messen" shows: "What to measure?" (growth measure of the species), the last measurement, the input form and the plain link "Verlauf ansehen" to the page "Verlauf" of the plant. Rate, trend, last assessment, the curve and the readings are read on that page only (US-WAC-03, US-WAC-05; owner decision 2026-12-05, issue 1974, F-0204, SG-COPY-03): "Messen" has no second history view and no "Messverlauf".
- Input: number (step 0.5 cm), quality, optional note, optional photo. Non-numeric or negative input is rejected without writing.
- The date defaults to today in the user's time zone and is changeable (adding retroactively).
- The view names the growth measure of the species and reminds the keeper to measure that dimension at the same place: "Miss immer dasselbe Maß an derselben Stelle, sonst sind die Werte nicht vergleichbar." This is a hint only; nothing enforces it (owner decision 2026-11-09).
- Saving is idempotent (US-QS-03).
- Given the sheet "Messen", then it holds no reading layer: no "Messverlauf", no "Verlauf (n)", no segmented control "Überblick | Kurve | Messungen" and no photo form per reading (owner decision 2026-12-05, issue 1974, F-0204, F-0205, SG-SHEET-01, SG-NAV-04). Its fact line carries the one plain link "Verlauf ansehen"; the link opens the page "Verlauf" of the plant (`?page=verlauf`) and replaces the sheet, so Back and the chevron of that page return to the plant. With changed input in the form the link asks "Eingabe verwerfen?" first (SG-FORM-06). The growth is called "Wachstum" in every view, never "Rate" (SG-COPY-03).
- Given the measure view of a specimen ("Messen"), when I open it, then its address names the specimen (`?form=measure&plant=<id>`, US-QS-15): Back closes it, a reload opens it for the same specimen, and Back with a typed value asks "Eingabe verwerfen?" first.

Acceptance criteria, mark "pruned" (owner decision 2026-12-28, issue 3402; not built yet):

- Given the form "Messen", when I switch on "Zurückgeschnitten" and save, then the measurement stores the mark "pruned". The value is the size after the cut. Without the switch the measurement stores no mark.
- Given a pruned measurement, then I choose its quality as for every other one: the mark and the quality do not depend on each other.
- Given a call through the AI client (US-KI-14), then the same operation takes the same optional mark. The code never reads the mark from the text of the note (P-01).
- Given a measurement from before this mark, then it counts as not pruned. No job converts old notes (assumption).

State of implementation: the sheet "Messen" per specimen shows the plant's name, the one fact line (last measurement, value and date; a cutting is marked) with the plain link "Verlauf ansehen", "Was messen?" (growth measure of the species; without it "Wachstumsmaß unbekannt: Wähle selbst Höhe, Rosettendurchmesser oder Trieblänge und bleib dabei.") and the input form. The layer "Messverlauf" with its three parts (`&teil=`), its list of readings and the photo form of each reading are removed (owner decision 2026-12-05, issue 1974, F-0204, F-0205); the history is the page "Verlauf" of the plant (US-WAC-05). Adding a photo to an existing reading is not offered until the reading opens on its own (F-0205, Q-132); the operation `measurement.photo` and the client with `replace` stay. Input: number on the grid of 0.5 cm (assumption: the grid also applies on the server so that nothing is rounded silently), quality (preset `Gesund`), optional note; the date defaults to today in the profile's time zone (US-ACC-02; the device's zone only as fallback while none is chosen), is changeable and not in the future (assumption: a typo in the year would distort every later rate); an emptied date, or a typed one that is no real day, is refused in the form and writes nothing (P-10), the server refuses an empty date too and takes a missing one as today for API callers. Invalid input writes nothing; saving goes through `measurement.record` with `Idempotency-Key`. The optional photo has an upload control in the form, with "Foto entfernen" for a chosen one (US-QS-30; processing US-WAC-06, showing it US-WAC-05); the sheet shows one fact line (last measurement, value and date) with the link "Verlauf ansehen"; rate and trend (US-WAC-03) and the condition of each reading are read on the page "Verlauf" of the plant; the note and the photo of the form sit behind "Mehr Angaben" (closed); "Messung sichern" is a sticky footer (#1037), the rule that etiolated growth overrides the trend is in the view (US-WAC-04). A complete save (the measurement stored with its photo, or waiting on the device, US-QS-30) closes the sheet and lands on the page below, the plant page or the page of the pot label, which shows the saved value (SG-SHEET-01, SG-FEED-01, issue 2838); the live region says the confirmation and the growth moment of that save after the close. A refused save or a refused photo keeps the sheet open with its error (US-QS-32). "Verlauf ansehen" asks "Eingabe verwerfen?" before it drops changed input (SG-FORM-06). That the same dimension is always measured at the same place is the reminder of the view (criterion d, owner decision 2026-11-09); nothing enforces it.

State of implementation (2026-11-09, gap analysis of origin/dev and owner decision): criteria a to c and e to g are implemented and tested (the web form and the core operation `measurement.record`, the Messverlauf layer with its three parts and `&teil=`, the back navigation with "Eingabe verwerfen?", the save confirmation). The emptied date is refused in the form with a German text (`care/shared/shared.de.json`, test "US-WAC-01 an emptied date is refused in the form"), the core test "an emptied date (empty text) is refused and writes nothing" holds on the server, and the form's default date is today in the profile's time zone (test "the form's date is today in the profile's zone"). Manual protocol on mobile 375×812 and desktop: `docs/records/test-logs/wac-01.md`, section US-WAC-01. Status ✅.

### US-WAC-02 · Assess etiolation while measuring · ✅ (prototype ✅)

Acceptance criteria:

- Choice `Healthy` / `Etiolated/thin` / `Conspicuous` (default `Healthy`).
- If the species has etiolation signs, they can be shown at the choice field ("how to recognize?").
- A measurement without quality (imported legacy data) counts as `Healthy`.

Acceptance criteria, quality `Conspicuous` (owner decision 2026-12-28, issue 3401; built):

- Given the choice of the quality, then the third value reads "Auffällig". It marks a concern: for example discolouration, suspected rot, lice or leaf necrosis. A measurement has exactly one quality, so `Conspicuous` replaces `Healthy` and `Etiolated/thin`.
- Given I choose "Auffällig", then the form asks for no cause, and the note stays optional (assumption). The app names no diagnosis (P-08).
- Given a value outside the three, when a client sends it, then `measurement.record` writes nothing and names the field (P-03).
- Given the rule discovery of the AI client (US-KI-13), then the list of qualities holds the three values with their meaning, from the same check that the operation runs (FR-KI-17).
- Given a measurement from before this value, then it keeps its quality. No job converts old notes (assumption).

State of implementation: the form "Measure" offers the choice `Gesund` / `Vergeilt/dünn` / `Auffällig`, preset `Gesund`; `measurement.record` accepts only these three values (`QUALITIES` of the kernel, the database check from migration `0042`) and stores `healthy` when the quality is missing or empty. In the database the column `quality` is required with the default `healthy`, so a row written without quality (imported legacy data) reads back as `healthy` and no measurement is ever left without one (the column exists since US-WAC-01; migration `0042` only widens its check). The "Measure" view carries the etiolation signs of the species (catalog field, required on approval); the form shows them behind the closed disclosure "Wie erkennen?" next to the choice. If the species is not visible or the text is empty, the view says `null` and the form shows no disclosure instead of an invented text (P-08). The AI suggestion of the quality belongs to US-WAC-06/US-KI-04; how the quality overrides the trend belongs to US-WAC-04.

### US-WAC-03 · Growth rate and trend against the own average · 🟨 (prototype ✅)

Acceptance criteria:

- Zero measurements: "no measurement yet". One: the growth is unknown ("Wachstum: unbekannt" with the one reason line "ab 90 Tagen zwischen zwei Messungen"), no trend line.
- From two measurements **at least 90 days apart** (`MIN_GROWTH_SPAN_DAYS`, Q-34, owner decision 2026-12-06): overall rate in cm/year = (Δ value / Δ days) × 365 between first and last measurement. Below the span the growth is unknown, however far the value moved: "Wachstum: unbekannt" with the reason line, no rate and no trend line (P-08; a typing slip a day after the last reading never becomes "3.633.575 cm/Jahr", F-0208).
- From three (and with a rate): trend = last interval rate against the mean of all previous interval rates. Relative deviation > +10 % → faster, < −10 % → slower, otherwise stable. A mean of 0 counts as stable. A trend exists only with a rate.
- With two measurements and a rate: "from the 3rd measurement you will see a trend here".
- Two measurements on the same day or in the wrong order (Δ days ≤ 0) yield no rate; before the evaluation the measurements are sorted by date.
- One derivation: the plant page (the growth line of "Überblick" and the page "Verlauf"), the growth moment and the personal record (US-ACH-05), the year in review (US-ACH-07), the API and the AI read take the rate from the one function `growthRate`.
- **No** comparison with a species average (P-08). As soon as enough own data of all users is available, a comparison can be introduced, only with sample size and minimum count (see non-goals in `16-Releases-and-Decisions.md`).

Acceptance criteria, new start after pruning (owner decision 2026-12-28, issue 3402; not built yet):

- Given a pruned measurement (US-WAC-01), then rate and trend use only this measurement and the later ones. With several pruned measurements the latest one is the start. "Later" follows the order of this story: by date, and on one day the order of recording.
- Given 31 cm and then 15 cm marked as pruned, then the drop of 16 cm is in no rate and in no interval of the trend.
- Given the new start, then every limit of this story counts from it: one measurement gives an unknown growth, a rate needs 90 days, and a trend needs three measurements. The reason line stays the same (assumption).
- Given the keeper deletes the pruned measurement (US-WAC-08), then the series starts where it started before, because nothing stores a derived value (P-01).
- Given a drop in the values without the mark, then the series does not start again. The code never guesses a pruning (P-08).

State of implementation: `growthTrend` (core, pure, derived on demand) feeds the `growth` field of the Measure view; the view shows rate (cm/year) and trend. Readings of one day count in the order they were recorded: `growthTrend` takes the store's order and puts it oldest first (`oldestFirst` in the kernel), so the first reading recorded on the first day is the start and the last one recorded is the latest (US-WAC-03, US-ACH-05). Decisions (assumption, decided by the PO): an interval with Δ days ≤ 0 is skipped, so the trend needs at least two intervals of positive length; the relative deviation divides by the absolute mean, so a negative mean works; with three or more measurements but no usable trend the view says "noch kein Trend" (unknown, P-08). **Q-34 (owner decision 2026-12-06, issue 1982, US-QS-32):** `growthRate(first, last)` and `MIN_GROWTH_SPAN_DAYS = 90` (core, `care/measurements/growth/growth-rate.ts`) are the one derivation: `growthTrend` returns `ratePerYear` `null` and `trend` `null` while the first and the last measurement are less than 90 days apart, so the success signal never stands without a rate either (the etiolation signal needs none). The views say "Wachstum: unbekannt" with the reason line "ab 90 Tagen zwischen zwei Messungen" and show no trend line then (`growthLines`, one text for the sheet, the plant page and the page "Verlauf"); they say "Wachstum", never "Rate". The growth moment and the year in review (US-ACH-05, US-ACH-07) take `growthRate` as a parameter, because `achievements` imports nothing from `care`; the former `RECORD_LIMITS` is gone. Built; the check of a typing slip at the field before the save (Q-131) is not built. The etiolation override is US-WAC-04. FR-WAC-02: rate and trend come only from the specimen's own measurements (`growthTrend` has no species-average input, a test asserts the result has no such field; the view shows "unbekannt" or an explaining text where the data does not reach, P-08); the only numbers shown are the keeper's own measurements and values derived from them. FR-WAC-07: several measurements on one day are allowed (`measurement.record` test, back-filling), yield no rate (Δ days = 0, `growthTrend` test) and the photo and the cards use the one recorded last. FR-WAC-05: cuttings are measured like plants (no refusal for status `cutting`); the view carries the derived `status` and the "Measure" view marks a cutting with the badge "Steckling" (a plant gets no marker). FR-WAC-03: the 10 % threshold is `GROWTH_DEFAULTS.trendTolerance` (core, one documented place, assumption decided by the PO); `growthTrend` takes an optional `tolerance` for tests and later tuning, an unusable value falls back to the default. The spec does not ask for a per-account setting, so there is none.

### US-WAC-04 · Etiolation overrides the trend · ✅ (prototype ✅)

Acceptance criteria:

- If the quality of the last measurement is `Etiolated/thin`, the view shows "Growth etiolated/thin — despite the rate no success signal, see success criteria", regardless of the rate.
- A rising trend counts as a success signal only together with `Healthy`.

Acceptance criteria, quality `Conspicuous` (owner decision 2026-12-28, issue 3401; built):

- Given the last measurement is `Conspicuous`, then the view keeps the rate and shows "Auffällig: Wachstum zählt gerade nicht als Erfolg." in place of the trend line. The text needs no rate, as for etiolation.
- Given the last measurement is `Conspicuous`, then no trend counts as a success signal.
- Given an earlier `Conspicuous` measurement and a `Healthy` last one, then the earlier one does not override the last one.
- Given the last measurement is `Conspicuous` and the plant has no open treatment, then "Heute" shows a hint (US-QS-04).

State of implementation: `growthTrend` (core, derived on demand, never stored) takes the quality of each measurement and returns `signal`: `conspicuous` if the latest measurement by date is rated conspicuous, `etiolated` if the latest measurement by date is rated etiolated (regardless of rate or trend, even with a single measurement), `success` only for a faster trend with a healthy latest measurement, otherwise `null`. A missing quality counts as healthy (US-WAC-02). The view keeps showing the rate and replaces the trend line by the etiolation text (German UI text); on success it shows **no text of its own**: the owner dropped "(Erfolgssignal)" (Q-34, owner decision 2026-12-06), so a faster trend reads like any other. The signal `success` stays in core. The etiolation text needs no rate: an etiolated last measurement says so also while the growth is unknown. Earlier etiolated or conspicuous measurements do not override a healthy latest one. A conspicuous last measurement keeps the rate and shows "Auffällig: Wachstum zählt gerade nicht als Erfolg." in the same place (`growthLines`); the plant page says the same under "Letzte Messung".

### US-WAC-05 · View history and photos · 🟨 (prototype ✅)

Acceptance criteria:

- History chart per specimen (value over time) with marking of etiolated measurements.
- Photo series in time order; the specimen card (US-BES-06) shows the latest photo.
- "Last assessment" shows date and note of the last measurement.

Acceptance criteria, new marks (owner decisions 2026-12-28; the quality of issue 3401 is built, the pruning of issue 3402 is not built yet):

- Given a `Conspicuous` measurement, then its row says "Auffällig". The chart draws its point like an etiolated one, and the text alternative names the quality (assumption; NFR-13).
- Given a pruned measurement, then its row says "Zurückgeschnitten", and the text alternative of the chart says it too (assumption).
- Given a pruned measurement, then the page still shows every measurement before it, in the chart and in the rows (P-10).

State of implementation (US-QS-32, Q-130, owner decision 2026-12-06): the one history view of a plant is its page "Verlauf" (`/collection/plant/<id>?page=verlauf`, a pushed page): the growth line, the chart and the readings as rows (value and date, condition, the thumbnail where the reading has a photo; the photo is added from the reading itself later, F-0205); the row "Wachstum und Kurve" of the tab "Verlauf" and the growth line of "Überblick" open it. The chart (SG-CHART-01) shows the first and the last date, the value range with its unit ("25–26 cm"), the newest point labelled with its value, a value axis from zero and a text alternative; an etiolated or a conspicuous point is a hollow diamond in amber (SG-COLOR-04), not red, the text alternative counts each of the two qualities, and the newest value keeps the height of its point also in a narrow box. The page "Verlauf" shows a history chart (value over time, own measurements only, etiolated and conspicuous ones as hollow diamonds, not by colour alone) and lists each measurement in time order; the sheet "Messen" reads none of it (issue 1974). The "Letzte Qualität" of the former layer is gone: the condition of each reading is the meta line of its row. The photo is private (P-05): `GET /specimens/:id/measurements/:measurementId/photo` serves the cleaned WebP only to the owner (`measurement.photo_not_found` 404 without a photo; a foreign specimen looks missing), the web fetches it with the token and shows it with alternative text. The form has an optional file input (JPEG, PNG, WebP, checked for type and size before sending); the photo is sent after the measurement is saved, for its date; a refused photo leaves the measurement saved and shows the German text of its code. Replacing an existing photo needs no dialog in the form because a new measurement never has one. The specimen card (US-BES-06) shows the most recent photo of the specimen (`MeasurementStore.lastPhotoFor`; it can come from an older measurement than the last one). The card gets only the private API path and fetches the image with the token (object URL, link opens it large); without access or if loading fails the card says so by the error code text. The client can add a photo to or replace the photo of an existing measurement (the first try never replaces; on `measurement.photo_exists` a confirmation is due, then the request repeats with `replace=true`), but no view offers it today: the per-reading photo forms of the former course layer are removed (owner decision 2026-12-05, issue 1974, F-0205), and the photo is to be added from the opened reading, once (Q-132, a later step). Because the server attaches a photo to the day's latest measurement (FR-WAC-07), only that measurement of a day will offer the control.

### US-WAC-06 · Have a photo assessed and store it · 🟨 (prototype ✅)

As a **plant keeper** I want to have a photo assessed, so that measured number, judgment and picture belong together.

Acceptance criteria (assessment):

- The keeper measures themselves and supplies the number. The AI assesses the photo **purely qualitatively** against success criteria and etiolation signs of the species and suggests `quality` (one of the three values of US-WAC-02) and a short note (US-KI-04). The keeper accepts or discards the suggestion (owner decision 2026-11-10: there is no step to change it; after accepting, the keeper edits quality and note of the measurement as usual).
- The AI assesses only what is visible; no estimation of height, substrate moisture or roots. If the basis is missing, the note stays empty. This is an instruction to the AI client (P-01: the AI judges), not a check of the code: the code cannot tell what a note rests on.

Acceptance criteria (processing):

- On upload the image is rotated (EXIF orientation), the long side reduced to at most 1600 px, stored as WebP at quality 82 with a 256 px WebP thumbnail at quality 72 (starting values, assumption, chosen by the owner on 2026-11-05 from a measurement on 20 plant photos: about 26 % smaller than JPEG 82 at the same measured quality, issue 1289), **EXIF/GPS removed**. Wish images are stored the same way.
- The format was switched cleanly while no production data existed (no reader for the old format, no conversion job). A later format change, once real keepers have photos, needs its own migration decision and a fresh backup first.
- The photo belongs to the measurement of the same day; a second photo for the same measurement replaces only after confirmation.
- Invalid file, too large a file or a missing measurement abort with a clear message.

State of implementation: the processing and storing half works (release R1). `POST /specimens/:id/measurements/photo?timeZone=…&date=…&replace=true` takes the raw image file (`Content-Type` JPEG, PNG or WebP, `Idempotency-Key`) and runs `measurement.photo`: the image is rotated by EXIF, the long side reduced to at most 1600 px, stored as WebP (quality 82, thumbnail 72, issue 1289), EXIF/GPS removed, only the cleaned version is stored, never the original (FR-WAC-09, QG-D3). The photo belongs to the measurement of the given day (default today in the profile's time zone; with several measurements that day the one recorded last, FR-WAC-07); a second photo is refused with `measurement.photo_exists` until the request repeats with `replace=true`, then the old object is deleted after the new one is linked. Errors with German texts: `measurement.not_found` (no measurement that day), `media.too_large` (413), `media.type_unsupported` (415), `media.not_an_image` (422), `media.storage_unavailable` (502, no storage configured). The photo routes (the measurement photo, the variegation event photo, the wish image and the photo messages of `/mcp`) hold a share of one upload budget per API process: 120 MiB in all, 45 MiB per account, sized from the declared upload length (starting values, assumption, issue 3437, NFR-12). A raw or AI photo holds at least the 15 MiB upload limit, so one account has at most 3 photos at once. A request that does not fit waits with its body unread for up to 20 s, then answers 429 `request.rate_limited` with Retry-After. A waiter that the budget holds back blocks every later request until it fits; a waiter that only its account's share holds back blocks only that account. A body of unknown length (an `/mcp` message) is read up to 1 MiB before anything is reserved; a body that ends within it reserves nothing. At most 16 such heads are read at once, at most 4 of them for one account; the next request answers 429 at once. A head that is not complete 30 s after it started fails the same way. A held body must keep arriving: it fails after 10 s without a new byte, and after 180 s from admission (30 s for a reservation above the account share), then the request answers 429 as above. A held body must also deliver at least 60 KiB in each 30 s window counted from its admission (2 KiB/s, starting values, assumption, issue 3482). Bytes do not carry over between windows, and the rule reads no declared length: a body that declares 15 MiB and trickles gives its share back after one window. A window runs whether or not the body is being read. An account holds at most one reservation above the account share at a time, held or waiting; a second such request answers 429 at once with Retry-After 10 s. After one of them ends, for any reason, the account's next such request waits twice as long as the last was held; until then it answers 429 with Retry-After set to the rest of that wait, in seconds. An image whose decoded size is above 150 MB (starting value) is refused with `media.too_large` before it is decoded, and images are decoded one at a time. The decoded size comes from the image header: width × height × channels × bytes per sample; a progressive colour JPEG keeps 2 bytes for each of 3 samples per pixel whatever its subsampling (the header reports only 4:2:0 or 4:4:4), grey 1 sample and CMYK 4; a WebP counts at least 4 channels. So 8-bit RGBA and CMYK above about 37.5 MP, progressive colour JPEG above about 25 MP and WebP above about 37.5 MP are refused now. Storage: column `measurement.photo` (migration `0031`). On the measure page the confirmation "Gesichert" comes only after the photo is stored as well: while it uploads, "Foto wird gesichert …" shows above the save button; a refused photo says that the measurement is kept and the photo is not, with the German text of its code (P-10, issue 1656). Tests: `photo-upload.test.ts`, `sharp-processor.contract.test.ts`, core `photo.test.ts`; the upload control, the confirmation dialog for replacing and showing the photo exist (US-WAC-05). The AI assessment is built ahead of its release R4 (US-KI-04, see the state note there): the client reads the cleaned photo, delivers a `photo_assessment` draft, and the keeper's "Übernehmen" runs `measurement.assess`, which stores `Assessed_By: AI suggestion accepted` (`ai_adopted` in the code); an assessment by the keeper stores `Keeper`. The draft offers "Übernehmen" and "Verwerfen" only. The status stays 🟨. **Missing:** an entry point for the assessment in the measure view (the task "Foto beurteilen" is created in "Konto" from the id of the measurement, US-KI-08) and a run with a real AI client with image understanding (E-04).

### US-WAC-07 · Log new leaves at the detail I choose · 🟨 new

As a **plant keeper** I want to log each new leaf, as a quick tap or with its size, so I see how my plant develops.

Decisions (owner interview 2026-11-05, issue 1325): the keeper chooses the level for each leaf: just a tap, or with a photo, length and width, or a note on fenestration or variegation. The feature is opt-in (P-12). Comparisons use the keeper's own data only (P-08).

Acceptance criteria:

- Given a plant, when I choose "Blatt festhalten", then one tap records a leaf with today's local date; a size, a note or an earlier date are optional, and a date in the future is refused (NFR-08).
- Given leaves of a plant, then the plant shows their number and the last leaves, newest first, as a list that scrolls when they do not fit (US-QS-15, owner decision 2026-11-21, issue 2412).
- Given the newest leaf has a length, and an earlier leaf has one too, then the row of the newest leaf has the meta line "10 mm länger als das Blatt vom 27.10.2026." (or "kürzer"; "Gleich lang wie das Blatt vom 27.10.2026." for the same length): a full sentence with the difference in millimetres and the date of the last earlier leaf with a length (issue 1973, F-0203, SG-COPY-01, SG-FMT-02). Without a length on both, width is compared the same way ("breiter", "schmaler", "Gleich breit"). Length and width are never compared with each other. No fragment stands above the list.
- Given the newest leaf has no size, or no earlier leaf has the same measure, then no comparison is shown (P-08). The wording only states the size: a larger leaf is never called success, because etiolated growth never counts as success.
- Given a leaf logged by mistake, when I choose "Blatt entfernen", then the leaf is removed at once, with no question (SG-SHEET-06). For 8 s (`UNDO_MS`, starting value and assumption) its row turns in place into "Blatt vom <Datum> entfernt · Rückgängig" (SG-FEED-03).
- Given that undo row, when I choose "Rückgängig", then the leaf is recorded again with the same date, sizes and note through the validating operation (P-03). A refused undo shows the German text of its code in place (P-10). Assumption: the leaf gets a new id; a leaf has no photo yet, so nothing else is lost; its order among leaves of the same day can change.
- Given a leaf is removed or recorded again, then the number and the comparison follow each step (P-03, P-10).
- Given a leaf, when I add a photo, then it is stored and shown like a measurement photo (US-WAC-06). Not built yet: a follow-up of issue 1325.
- Given the keeper switch for the leaf log is off, then the plant offers no new leaf and no removing, the logged leaves stay visible read only in "Verlauf"; switched on again the log is writable again (P-12, US-ONB-09).
- Given another account, then it can neither see nor change my leaves; the leaf log is not shared with friends (P-04, P-05).

State of implementation (issue 1325, first slice): `leaf.record` writes a leaf with one tap (today in the keeper's time zone, no size) or with the optional date, length and width in millimetres (whole numbers 1 to 5,000) and a note (at most 500 characters); a date in the future is refused with `leaf.date_in_future`, a bad size or note with `leaf.size_invalid` or `leaf.note_invalid`. `leaf.remove` takes a leaf back (the web asks nothing, issue 2436); the read of a plant's leaves gives the count, the comparison and the leaves newest first. The comparison (`compareLeaves`, core, pure) takes the newest leaf (latest date, a tie is the leaf created last) against the last earlier leaf with a length; without that pair the width is compared the same way; length and width are never compared with each other; without a pair nothing is shown. Storage: table `leaf` (DM-WAC-02, tenant row rule, composite foreign key to the plant), migration `0108`. The keeper switch `leaf_log` is on by default (P-12): switched off, the list is empty and writes are refused with `onboarding.keeper_off`, and the rows stay. The web shows the leaf log in "Verlauf" of the plant layer: the count, the comparison sentence, the leaves in pages (`blfrom`), "Blatt festhalten", the details form and the removal at once with the undo row (issue 2436): "Blatt entfernen" runs `leaf.remove` with no question, the row turns in place into "Blatt vom <Datum> entfernt · Rückgängig" for 8 s, and "Rückgängig" records the leaf again (`leaf.record`, a new leaf with the same date, sizes and note); a refused undo shows its text in the row. **Missing:** the photo of a leaf (the criterion of this story, a follow-up of issue 1325; DM-WAC-02 `Photo?` is not built); the status stays 🟨.

Rule: "Blatt entfernen" removes the leaf at once, asks no question and offers the undo in place (SG-SHEET-05, SG-FEED-03).

Decision (owner, 2026-11-06): the leaves sit behind a switch "Messungen | Blätter" in "Verlauf" of the plant layer. One list is shown at a time, and the address keeps the choice. With the keeper switch off, the switch is not shown.

### US-WAC-08 · Correct and delete a measurement · 🟨 new

As a **plant keeper** I want to correct or delete a saved measurement, so that a typing slip does not distort the growth of my plant.

Decisions (owner, 2026-12-14, issues 2460 and 2461): the keeper corrects the value and the date of a saved measurement. Quality, note and photo stay unchanged by the correction; the photo has its own operation (`measurement.photo`, US-WAC-06). A deleted measurement comes back with "Rückgängig" (P-10, SG-FEED-03). Measuring is core, so no keeper switch applies (P-12).

Acceptance criteria (operations):

- Given a saved measurement, when the keeper sends a new value and a new date to `measurement.correct`, then the operation changes value and date of that measurement. It validates them exactly as `measurement.record` does (US-WAC-01): the value is a finite number from 0 to 10000 in steps of 0.5, and the date is a real calendar day, not after today in the keeper's time zone (both bounds are assumptions, as in US-WAC-01). An emptied date is refused with `input.invalid`.
- Given a corrected date falls on a day with another measurement of the same specimen, when the keeper saves, then the operation accepts it, because `measurement.record` allows more than one measurement on a day (FR-WAC-07). The two measurements of that day yield no rate (Δ days = 0, US-WAC-03).
- Given a correction, then quality, note, photo and `Assessed_By` of the measurement stay unchanged, and the measurement keeps its id.
- Given invalid input, when the keeper saves, then `measurement.correct` writes nothing and answers with a stable code `<domain>.<reason>` (`input.invalid` on the field; FR-QG-11, P-03).
- Given a measurement of another account, or an unknown one, when `measurement.correct` or `measurement.delete` receives its id, then the answer is `measurement.not_found` and nothing changes (P-04).
- Given a saved measurement, when the keeper sends it to `measurement.delete`, then the operation removes it and returns a snapshot of the removed row: id, specimen, date, value, quality, note, photo and `Assessed_By`.
- Given that snapshot, when the keeper sends it to `measurement.restore`, then the operation writes the same row again: the same id and the same values, the photo and the first-created time included. The photo and the first-created time come from the deleted row, not from the request. A restored row counts as rated by the keeper (`ratedBy` keeper), whatever the deleted row said (owner decision, 2026-12-20, issue 3022).
- Given a deleted measurement, when the undo window has passed (1 hour after the deletion, assumption), then the purge job `measurement.deleted_purge` removes the deleted row and its photo object together. If the photo object cannot be removed, the row stays and the job retries (P-10). A restore after the purge answers `measurement.not_found`.
- Given a restore of a measurement whose id exists already, or whose specimen is foreign or unknown, when it is sent, then it writes nothing and answers with a stable code (P-03, P-04): `measurement.exists` for the id, `specimen.not_found` for the specimen.
- Given a restore without a deleted row of the keeper's account (never deleted, already purged, or deleted by another account), when it is sent, then it writes nothing and answers `measurement.not_found` (P-04).
- Given the same `Idempotency-Key` comes back with the same body, when `measurement.correct`, `measurement.delete` or `measurement.restore` receives it, then the operation writes once (US-QS-03).
- Given a corrected, deleted or restored measurement, when the plant is read next, then the growth, the trend, the etiolation signal, the growth moment and the personal record come from the changed series. They use the one derivation `growthRate` (US-WAC-03, US-ACH-05); nothing stores a derived value.

Acceptance criteria (operations), mark "pruned" (owner decision 2026-12-28, issue 3402; not built yet):

- Given a correction of value or date, then the mark "pruned" stays unchanged. `measurement.correct` does not set or remove it (assumption, follows the owner decision of 2026-12-14; open question 1).
- Given a pruned measurement, when the keeper deletes and restores it, then the snapshot holds the mark, and the restored row has it again.

Acceptance criteria (web):

- Given the page "Verlauf" of a plant, when the keeper taps a measurement row or a point of the growth chart, then a sheet opens with "Bearbeiten" and "Löschen" for that measurement.
- Given that sheet, when the keeper chooses "Bearbeiten", then a form opens with the value and the date of the measurement, filled in. Saving the form sends `measurement.correct`; a refusal shows the German text of its code and keeps the input (P-10).
- Given that sheet, when the keeper chooses "Löschen", then the measurement is deleted at once, without a question (SG-SHEET-06). For 8 s (`UNDO_MS`, starting value and assumption) its row turns in place into "Gelöscht · Rückgängig", the same pattern as "Erledigt · Rückgängig" (SG-FEED-03).
- Given that undo row, when the keeper chooses "Rückgängig", then the web sends the snapshot of the delete to `measurement.restore`, and the row comes back with its values and its photo. A refused undo shows the German text of its code in place (P-10).
- Given the web shows a text of this story, then the text comes from the message tables only.

State of implementation: the page "Verlauf" of a plant opens one sheet for a measurement row and for a point of the growth chart (the chart points are buttons of at least 44 px, reachable by Tab and by the arrow keys, Home and End). The sheet has "Bearbeiten" (a form with value and date, sent to `measurement.correct`) and "Löschen" (at once, no question). A deleted row stays in its place for `UNDO_MS` as "Gelöscht · Rückgängig"; "Rückgängig" sends the snapshot to `measurement.restore`. A refusal shows the German text of its code in the sheet or in the row, and the input stays (P-10). The web calls are in `care/shared/api/measurements-api.ts` (`correctMeasurement`, `deleteMeasurement`, `restoreMeasurement`), the sheet and its hooks in `care/plant-detail/plant-growth-page/reading-edit/`. The list "Verlauf" of the plant tab (`PlantHistory`, `PlantCourse`) shows no sheet: it is a summary and opens the page "Verlauf". Where a chart has points that lie closer than 44 px, the buttons overlap, and the list below stays the sure way to a reading. A deleted measurement is kept as a deleted row with its photo name until the purge job drops it after the undo window (issue 3022, migration `0028_care_measurement_deleted`).

Decision (owner, 2026-12-20, issue 3022): a background job removes the photo object of a deleted measurement, together with its deleted row, after the undo window. The window is 1 hour (assumption, to be confirmed by the owner). Until then the object stays, so no photo is lost during the undo (P-10).

## Data model

### DM-WAC-01 Measurement

`Specimen`, `Date` (local), `Value` (number, cm or unit of the growth measure), `Quality` (`Healthy` | `Etiolated/thin` | `Conspicuous`), `Pruned` (yes/no, default no), `Note?`, `Photo?`, `Assessed_By` (`Keeper` | `AI suggestion accepted`). `Pruned` is not built yet (owner decision 2026-12-28, issue 3402).

### DM-WAC-02 Leaf

`Specimen`, `Date` (local), `Length_mm?`, `Width_mm?`, `Note?` (fenestration, variegation), `Photo?`. Limits: a size is a whole number from 1 to 5,000 mm, a note at most 500 characters (starting values, assumptions).

## Requirements

| ID        | Requirement                                                                                                                                            | Status |
| --------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ | ------ |
| FR-WAC-02 | The rate is a comparison against the **own** history; numbers without a verifiable source are not shown (P-08).                                        | ✅     |
| FR-WAC-03 | The trend threshold ±10 % <!-- const: GROWTH_DEFAULTS.trendTolerance scale=100 --> is a default, centrally configurable in the logic.                  | ✅     |
| FR-WAC-05 | The growth view also shows cuttings, marked "Cutting". (Open question from the prototype, settled here: visible, because cuttings should be measured.) | ✅     |
| FR-WAC-07 | More than one measurement on the same day is possible, but yields no rate (Δ days = 0).                                                                | ✅     |
| FR-WAC-08 | A too old last measurement (default 30 days, adjustable) creates a reminder (US-MON-04). Cuttings use the same interval (E-11, decided by the PO).     | ⬜     |
| FR-WAC-09 | Photos are the property of the user. After processing only the cleaned version exists (no original with GPS).                                          | ✅     |

## Open questions

1. **Mark an existing measurement as pruned (issue 3402):** `measurement.correct` changes only value and date (owner decision 2026-12-14). A keeper who forgot the mark must delete the measurement and record it again. Recommendation: let the correction also set and remove the mark.
