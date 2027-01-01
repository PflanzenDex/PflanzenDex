# 17 – Epic ENT: Discover (Swipe Suggestions for the Wishlist)

Goal: the wishlist fills playfully from the shared species catalog. Suggested are species that fit the own light and what **actually thrives** at the keeper's. Every decision (yes/no) improves the next suggestions. This closes the circle Pokédex → wish → purchase → specimen → caught.

Prototype reference: none, idea from 2026-10-02. Builds on POK (catalog, ownership US-POK-06, milestones US-POK-11), WUN (wish DM-WUN-01, buffer US-WUN-02), WAC (trend and etiolation US-WAC-03/04), LIC (distribution US-LIC-02) and KI (KI-R1 to KI-R3).

Delimitation from EQU: a **suggestion** is a species from the catalog, not a product recommendation. Discover contains no affiliate or shop links (FR-EQU-07 already excludes the Pokédex, ENT takes this over).

Delimitation from TAU: Discover suggests catalog species; the epic TAU (`21-swipe-matching.md`) shows concrete offers of friends that match the wishlist. FR-ENT-07 (chip "<friend> offers it") is the only bridge between the two.

Note (US-QS-14): the suggestion cards are the mode "Vorschläge" of the destination "Entdecken", next to the mode "Katalog" with the species catalog of the collection epic (BES); the empty state of the deck leads to "Art vorschlagen" in the catalog mode.

## Problem

1. **Replenishment is work:** on "Replenishment needed" (US-WUN-02) the keeper has to trigger a research and review every suggestion individually (US-WUN-04). That needs a connected AI client (US-KI-08) and time.
2. **The catalog stays unused:** hundreds of species with image and text are in the Pokédex, but nothing leads them specifically to the wishlist.
3. **Rejections are lost:** what the keeper does not want is learned nowhere today.

## Terms

| Term             | Meaning                                                                                                                                                                  |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Suggestion       | Species from the catalog that the keeper neither owns nor has decided on, as a card in the style of US-POK-01.                                                           |
| Deck             | A block of 10 cards (starting value) of the deck mode of `GET /discover/suggestions`: what a client gets without `limit` and `hold` (US-ENT-08). The web app shows none. |
| Stream           | All species the account has not decided on, as one continuous stack without a daily limit. Each choice counts from the next cards (US-ENT-12).                           |
| Yes / No / Later | To the wishlist / Discarded / put off without a Yes or No: the species comes back at a later time (US-ENT-12).                                                           |
| Postponement     | The private record of a Later: how often and when the keeper put off a species (DM-ENT-02).                                                                              |
| Thriving         | Active specimen with at least 2 measurements, overall rate > 0 and last quality `Healthy` (US-WAC-03/04). Under 2 measurements: "unknown", not "does not thrive".        |
| Struggling       | Active specimen whose last measurement is `Etiolated/thin` or whose trend shows "slower".                                                                                |
| Reason           | Verifiable justification from own data for why a card appears.                                                                                                           |

## User stories

### US-ENT-01 · See suggestions one by one as a card · 🟨 new

As a **plant keeper** I want to get species suggested one by one as a large card, so that filling the wishlist is fun instead of research.

Acceptance criteria:

- The front of the card shows the image with source and license (FR-POK-07) under it, species name, German name, the two facts target light zone ("Lichtzone 2") and difficulty ("★★☆ Mittel") and "Mehr"; the short text with its credit, the attributes from DM-ENT-01 where known (otherwise "unbekannt"), their sources and the reasons (US-ENT-03) are on the page that "Mehr" pushes in the stack of the tab (two-level card, US-QS-15; Target, today a sheet).
- The page of "Mehr" holds 1–3 **reasons** (US-ENT-03), no percentage and no "match".
- Actions: **No** · **Later** · **Yes**, on the phone also by swipe gesture (left/right, and up or down for Later), always additionally as buttons (NFR-13).
- Given the deck at any width, then its decision row shows "Wünschen" (Yes, the filled button) first, at full width on a row of its own, and below it "Kein Interesse" (No) and "Später" (Later) side by side, in this order (owner decision 2026-12-22, issue 3079; SG-BTN-08). Given the labels "Kein Interesse" and "Später" do not fit side by side on one line each (200 % text), then they stack at full width (SG-BTN-08). Each of these buttons is 44 px high (SG-BTN-07, owner decision 2026-12-22, issue 3079).
- Given a window lower than 780 px and narrower than 640 px (a media query, no script), then the picture of the card is narrower and centred, still a 4:3 box and never narrower than 120 px, so that the names (one of them on two lines) and the two facts stand above the decision row at 360 × 640 px without scrolling (owner decision 2026-12-22, issue 3072). With both names on two lines the second chip row does not fit at that size, and the page scrolls to it. From 780 px of window height on, and from 640 px of width on, the picture is the full width of the card (SG-PHOTO-01).
- Given a card is dragged, when the pointer moves, then the card follows it, tilted by the horizontal distance (up to 8 degrees, starting value, assumption), and the stamp of the direction ("Ja", "Nein" or "Später") fades in with the strength of the drag, so direction and strength are readable before the release.
- Given a drag ends past the threshold (40 percent of the card width, or a flick of at least 0.6 px per ms over at least 15 percent of the width; starting values, assumption), then the card flies off in that direction and the decision is written once it has left.
- Given a drag ends below the threshold, then the card springs back and nothing is decided.
- Given a vertical drag up or down past the threshold, then the card leaves as "Später": the web sends the decision `later` (US-ENT-04), and the species comes back by the draw of the stack (US-ENT-12). A vertical drag starts on the grip at the top edge of the card, so that scrolling the text keeps working.
- Given a button or a key decides a card, then the card flies off as it does for the swipe of that decision (No to the left, Yes to the right, Later upwards) and the result is the same.
- Given `prefers-reduced-motion: reduce`, then the card does not follow the finger, does not fly and does not spring back; the stamp, the decision and the next card appear at once (NFR-13).
- Given a decision, when the browser offers vibration, then the device vibrates briefly once; there is no sound.
- Given the keeper decides a card, then the next one is in front at once and the write follows; the writes run one after another in the order made (US-ENT-12). Given the server refuses a decision or does not answer, then the card comes back to the top under a refusal card with the error text (US-ENT-12), its result line ends and nothing is lost (P-10). Given the refusal is `discover.not_suggested`, then the card stays away and the text says why.
- Given the device is offline, then the swipe, the key and the button of each of the three decisions say the offline reason and decide nothing, because each of them writes (US-QS-30; assumption).
- Given a card is shown, then the next card is already in place underneath with its content, hidden from assistive technology and not focusable (`aria-hidden`, `inert`), and grows to full size while the card leaves. Every card has its own element ids, so the content can be shown twice and no id occurs twice on the page (assumption: ids are made unique per card, e.g. with React `useId`).
- Given a card is decided, then for 8 s one result line stands where the decided card stood: "{Name} auf der Wunschliste · Rückgängig" after a Yes, "{Name} verworfen · Rückgängig" after a No, and "{Name} übersprungen" without "Rückgängig" after a Later. {Name} is the German name; without one, the scientific name in italics.
- Given the result line of a Yes or No stands, when the keeper taps "Rückgängig" (a plain button of at least 44 px) or presses Backspace within the 8 s, then the decision is taken back and the card returns to the stack (US-ENT-04); the button is an equal alternative for keyboard and screen reader (NFR-13), no swipe is needed. After the 8 s the line goes and the decision is final on the screen.
- Given the result line comes or goes, then it lies over the top of the card stack, on a surface of its own: it reserves no room, moves nothing and covers no control of the card (SG-FEED-05, issue 3072). Given its words do not fit on one line, then they wrap inside that surface.
- Given a result line comes, then a screen reader hears the same words as the line shows.
- Given the last card is decided, then the end state shows no separate "Rückgängig" button; the result line of that decision is the only way to take it back.
- Without candidates: "No new suggestions" with the reason (everything owned or decided, or filter too narrow) and the matching action (loosen filter, propose species US-BES-01). This is the only end of the stack: there is no "New deck" and no end for the day (owner decision 2026-12-23, US-ENT-12).
- Given a stack without a card and without a zone filter, then the one filled action "Art vorschlagen" opens the proposal form of the catalog at once (`/discover?view=catalog&sheet=propose`, US-QS-21), not the list of the catalog, so the keeper does not have to find the same label a second time (finding F-0240, issue 1990).
- Given the keeper left the stack at a card (another tab, another app, the page of the card or a reload), when the keeper comes back on the same device and day, then the same card is on top (finding F-0237, issue 2067).
- Given the cards in hand, then the device keeps them for each account on the device only: first the cards that wait for the answer of the server, then the held cards. The server stores no position, and the record of one account never applies to another account on that device (P-04, P-05).
- Given a reload or a closed tab cut off a decision before the server confirmed it, when the keeper opens the stack again, then its card is on top again and nothing is lost (P-10).
- Given the keeper signs out (also "Konto wechseln" and "Auf allen Geräten abmelden"), then the device drops the cards it kept, so the next keeper of the device starts with fresh cards (P-05).
- Given the record is of another day, damaged or unreadable, or the device cannot keep it, then the stack reads fresh cards and works as before (P-10; assumption).
- Given a zone filter (US-ENT-07), then the device keeps no record; the stack of the zone lasts as long as the app is open (lead, to confirm; revisable).
- Given the server confirms a decision in one stack, then the card also leaves the other open stacks of the account, the zone stacks among them (assumption).
- Given the hint `deck_gestures` is due (US-ONB-07), when the keeper opens the stack, then one calm note stands above the card stack. The note names the three gestures with the words of the buttons of the stack and says that up is "Später", not a stronger Yes. Text: "Wischen: rechts Wünschen, links Kein Interesse, hoch Später. Hoch ist kein stärkeres Ja." (12 words; the name of a button counts as one word).
- Given the gesture note is shown, then three small labelled chips stand beside the text, with the words of the buttons: "Kein Interesse" with an arrow to the left, "Später" with an arrow up, "Wünschen" with an arrow to the right. Each chip carries its word, so colour or icon alone never carries the meaning (NFR-13). The chips are text, not buttons (assumption).
- Given the gesture note is shown, when the keeper taps "Hinweis schließen" (44 px) or decides one card by swipe, button or key, then the note leaves and counts as dismissed for the account (DM-ONB-03). It does not return on another device.
- Given calm mode (US-ACH-08), style `many` (US-ONB-03), a dismissal, the 7-day limit of US-ONB-07, or a failed load of the hint, then the stack shows without the note and works as before (P-10). The stamps while dragging stay in every case.
- Given the gesture note stands above the stack, then it does not cover the card, the buttons "Kein Interesse", "Später", "Wünschen" or "Rückgängig" (assumption; at 200 % text the close icon goes below the text, SG-TYPE-04).
- Given the window is lower than 780 px (a media query, no script; starting value, assumption, issue 2720), then the note shows the short text "Rechts Wünschen, links Kein Interesse, hoch Später." in a row as high as the close icon (46 px), without the chips and without the second sentence, so that the deck fits its frame at 360 × 640 px while the note shows (US-QS-15). The long text and the chips are `display: none` there and the short text is `display: none` in taller windows, so a screen reader reads one text only (NFR-13).

State of implementation (gesture note, issue 2440): built. The stack names its gestures once, through the hint `deck_gestures` of US-ONB-07 (`HintNote`, the app's `DeckNoteHost` wired by `DiscoverArea`). The note stands above the card stack, outside the column that takes the keys of the deck; the first confirmed decision (swipe, button or key; all three write) dismisses it with the same save as the close icon; a refused save keeps the note and says so (P-10), and the next decided card or the close icon tries again. A card decided before the note arrives hides it: only the dismissal is stored, in one save and without a shown mark, and the shown mark and the dismissal never run unordered (the dismissal waits for the mark). The stamps while dragging already exist; the note adds only the names. No new table and no new route. **Wording and fit:** each deck names the words of its own buttons. At 360 px width the long note is 141 px high (three lines of text and the chips on two rows), so it shows from 780 px of window height only; below that the short text stands in a row of 46 px (the close icon sets the height, so the short text may take two lines at 14 px without more height). Measured at 360 × 640 px, 100 % text, in the pinned Playwright container with the answer about the hint given by a script: the card of "Entdecken" is 270 px high with the note (322 px without it) and the deck fits its frame (528 of 528 px); at 360 × 800 px the long note shows and the deck fits (card 332 px, 688 of 688 px). At 200 % text the deck scrolls in its frame with or without the note. The one-screen register has no account that shows the note (the demo accounts have style many), so the fit is measured by a script, not by the gate.

State of implementation (cards in hand, issue 2067): built. The stack of an account lives in the cache of the data layer, so it outlasts a tab switch and the page of a card (US-QS-32), and sign-out drops it. The unfiltered stack also keeps its cards in the local storage with the local day, under a key that holds the account (`readDeckCards`, `saveDeckCards`); sign-out, "Konto wechseln" and "Auf allen Geräten abmelden" drop these records (`forgetDeckPositions`). The server stores and receives nothing of it; no table, no route. This replaces the deck position and the deck numbers.

### US-ENT-02 · See only species that come into question · ⬜ new

As a **plant keeper** I want to see no species that I have or have already decided on.

Acceptance criteria (hard filters before any scoring):

- Excluded: caught species (US-POK-06, incl. cuttings), species with an own wish of any status (`Wishlist`, `Bought`, `Discarded`), species without a target light zone 2–4, species without epithet.
- Catalog profiles with review status `ai-created, unreviewed` appear only with a label (FR-BES-06).
- Optional filters of the keeper (DM-ENT-03): light zone, highest difficulty, "pet-safe", growth form (US-ENT-11). A filter on an **unknown** attribute does not exclude the species but shows "Pets: unknown" (P-08, P-10).

### US-ENT-03 · Understand why something is suggested · 🟨 new

As a **plant keeper** I want to see why a species shows up, so that I trust the suggestions.

Acceptance criteria:

- Every reason corresponds to a scoring share from FR-ENT-02 and names the own data, e.g.:
  - "Lamp 4 has the fewest plants (1)" (US-LIC-02)
  - "same family as your _Echeveria_, which thrives" (WAC + taxonomy)
  - "new order: brings you to the Explorer milestone" (US-POK-11)
  - "one level harder than your previous successes"
  - "you have put 4 cacti on the wishlist" (US-ENT-05)
- At most the 3 strongest reasons. Reasons arise from the domain logic, never from the model (P-01, KI-R2).
- Exploration suggestions (US-ENT-06) are marked as "something different".

Assumptions, decided by the PO (revisable): the reasons that can be proven from existing own data are built first: "<Zone> has the fewest plants (n)" or "No plant stands in <Zone> yet" (the stock per zone 2 to 4 of US-LIC-02 through the port `ZoneStockSource`; zone number n of the catalog is the n-th zone of the account; a tie of all zones, an unknown zone and an account without a counted plant give no reason, P-08), "New family: <family> is still missing in your Pokédex" and the plain fact "You have not caught this species yet" (no share, always last). Scoring (FR-ENT-02) so far: every share (space, new family) weighs 1 (starting value, assumption); the deck is ordered by the number of shares, the tree order breaks ties (FR-ENT-05). No invented fit rule: a reason that needs "thriving" waits for its derivation.

### US-ENT-04 · Decision lands in the wishlist immediately · 🟨 new

As a **plant keeper** I want yes and no to be saved without a further form.

Acceptance criteria:

- **Yes** creates a wish per DM-WUN-01: `Species` (catalog reference), `Name`, `German`, `Target_Light_Zone`, `Difficulty`, `Reasoning` (the displayed reasons), `Image`, `Image_Source`, `License`, `Type: Plant`, `Status: Wishlist`, plus `Source: Discover` and `Decided_At` (DM-ENT-02).
- **No** creates the same wish with `Status: Discarded`.
- **Later** creates no wish. It stores a postponement (DM-ENT-02) on the account, so the species comes back at a later time in the stack (US-ENT-12; owner decision 2026-12-23, replaces "Later writes nothing").
- Given a Later for a species that the account already put off, then the same postponement counts one more time and takes the new time; no second record arises.
- Given a Later for a species that is not suggested to the account, then the operation refuses it with `discover.not_suggested`, as for Yes and No.
- Given a later Yes or No for a postponed species, then the postponement has no effect while that wish exists. Given "Rückgängig" takes the Yes or No back, then the postponement applies again.
- Given a repeated request with the same Idempotency-Key, then the postponement counts once.
- The order of the deck mode ignores postponements; the web app reads the stream (US-ENT-12).
- The date is the user's local date (NFR-08). Writing only via the validating operation `decide` (P-03).
- Idempotent: if a wish already exists for the species, no second one arises (FR-WUN-06).
- A wrong decision can be changed in the wishlist: "Verwerfen" turns a Yes into a discarded wish (US-WUN-05), and "Wieder offen" turns a No into an open wish (US-WUN-03, issue 2437). A species with a wish of any status stays out of Discover.
- **Rückgängig** takes back the **last** Yes or No the keeper wrote in Discover (operation `discover.undo`, P-03): the wish that this decision created is removed, nothing else is touched, and the card returns to the stack. Only the last one can be taken back, and once; a later Yes or No makes an earlier one final. A Later and a repeated decision do not end it on the server, and a Later itself has no "Rückgängig"; the screen offers the button only in the result line of the Yes or No, for 8 s (US-ENT-01).
- A wish changed since the decision is not removed: a wish that is no longer open (bought or discarded in the wishlist) or that became a specimen is refused with `discover.undo_changed`; a wish that is not a Discover wish is refused with `discover.not_a_decision`; an earlier decision with `discover.undo_not_last`. A refusal changes nothing.
- Repeating the undo is idempotent: with the same Idempotency-Key the same answer comes back, and a new key for a decision that is gone writes nothing and answers `undone: false`.
- Another account cannot take back my decision: it answers `undone: false` and my wish stays (P-04).

Assumptions, decided by the PO (revisable): the client names only the species and the decision; the server derives the wish from the suggestion itself (a made-up card cannot be written) and refuses a species that is not suggested to the account (`discover.not_suggested`). The "catalog reference" of the wish is the Latin name, because the wish has no species column yet (the name key keeps it unique, FR-WUN-06). The target zone is the account's n-th zone (as in US-ENT-03), the image source is the Commons file page of the card's picture when the card has one that fits the column limit (300 characters), else the card's source link. The license is the license of the card's picture, taken over with the picture and unknown when the card has no credit or no picture is taken over (P-08); it is written the way Commons writes it (`CC BY-SA 4.0`). Wishes that Discover wrote before this change keep their source and their license spelling; no migration rewrites them (owner decision 2027-01-01). `Reasoning` holds the displayed reasons joined into one text. A repeated decision on a species that has a wish of any status writes nothing (`saved: false`). A swipe to the right is "Yes", to the left "No". "Wieder offen" in the wishlist sets a discarded wish back to open (US-WUN-03, issue 2437); `discover.undo` then refuses that wish with `discover.undo_changed`. Open question: an open wish keeps its species out of Discover, so after "Wieder offen" the species is on the wishlist and not in Discover again. The undo ("Rückgängig") is simplified on purpose: it covers the keeper's last Yes or No in Discover, across decks and days, because a decision does not store its deck (the deck is derived, not stored); an earlier decision is final. The last Yes or No is marked on its wish (`last_decision`, at most one per account), so the mark moves with every new Yes or No and vanishes with the wish; the screen offers the button only in the result line of that decision, a reload does not offer it.

### US-ENT-05 · Suggestions learn from my decisions · 🟨 new

As a **plant keeper** I want my decisions to change the next suggestions.

Acceptance criteria:

- Preferences are derived **live** from the own wishes (`Wishlist`/`Bought` = yes, `Discarded` = no) and not stored as a second copy (NFR-04). Each decision counts from the next cards the server deals (owner decision 2026-12-23; it replaces the rule that today's decisions count only from the next local day).
- In the deck mode, for each attribute value (family, genus, light zone, difficulty, attributes from DM-ENT-01) the preference factor `(yes + 1) / (no + 1)` applies. Without decisions every factor is 1.
- In the stream (US-ENT-12) a smoothed **like rate** takes the place of the factor (starting values). Y and N are the Yes and No of the account. The average is G = (Y + 1) / (Y + N + 5). The rate of a family is (its Yes + 4 × G) / (its decisions + 4). The rate of a genus is (its Yes + 2 × the rate of its family) / (its decisions + 2). Without decisions every species has the same rate.
- In the stream, light zone and difficulty do not change the order (US-ENT-12; owner decision 2026-12-23).
- Wishes from other sources (AI research, manual) count as "yes", because the keeper adopted them deliberately.
- Example (deck mode): after 5× No for Crassulaceae and 0× Yes the family factor drops to 1/6. Crassulaceae appear much less often, but not never (US-ENT-06).
- Only the own decisions count; decisions of other users do not flow in (FR-ENT-07).

Assumptions, decided by the PO (revisable): the factor looks at the attributes the catalog carries today: family, genus, light zone and difficulty (the DM-ENT-01 attributes join when the catalog has them; unknown values are neutral). A decision is attributed through the catalog card of the same name key, with the catalog's light zone and difficulty; a wish for a species outside the catalog changes nothing. The score is the factor times (1 + the number of shares), so the factor also orders species without a share (starting value of the base, assumption; without decisions the order stays that of US-ENT-03). The reason "You have N species of the genus (family) X on the wishlist" appears in the deck mode only where yes outnumbers no (genus first, then family); in the stream every near card shows it (US-ENT-12). There is no reason for a rejection. Not built yet in the deck mode: the proximity and growth shares of FR-ENT-02 and the exploration quota that keeps rejected families from disappearing (US-ENT-06).

### US-ENT-06 · Also see the surprising · 🟨 new

As a **plant keeper** I want to see something outside my pattern now and then, so that the catalog does not shrink to one corner.

Acceptance criteria:

- In the deck mode 2 of the 10 cards of a deck (starting values) are exploration suggestions: species from orders or families without a caught species, orders with the fewest species first (like _Explorer_, US-POK-11).
- In the stream each card is an exploration suggestion with a share of 0.2 (starting value; owner decision 2026-12-23: a fifth): a species from a family without a caught species, a decision, a wish or a postponement (US-ENT-12).
- Hard filters (US-ENT-02) apply here too.
- In the deck mode the selection is fixed per account, day and deck number, so that reloading shows the same deck (FR-ENT-05). The stream has no selection per day (US-ENT-12).

Assumptions, decided by the PO (revisable; they describe the deck mode): the exploration cards per deck are 2 of 10 (`EXPLORATION_PER_DECK`, DM-ENT-03 starting value, not adjustable yet). A species explores if its order has no caught species, or, where the order has one, its family has none; the groups are ordered by their size in the catalog tree (fewest species first, name as tie-break). Deck n takes one species from each of the next 2 groups, so the groups of earlier decks are used up first; inside a group the species is chosen by a stable hash of account, local day, deck number and group, so the choice varies per day but a reload shows the same deck. Species that explore in any deck are left out of the normal order, so no card shows twice; the normal cards fill the rest of the deck in rank order, and the exploration cards sit spread between them. An exploration card carries the badge "Mal etwas anderes" and the reasons "Aus der Ordnung X hast du noch keine Art im Pokédex" (or Familie) and the plain not-caught fact; its preference reasons are left out. Species without a known order and family never explore (P-08). The wish written by US-ENT-04 takes the reasons of the normal card. The hard filters of US-ENT-02 are not built yet and will apply to the groups.

### US-ENT-07 · Discover directly from the buffer warning · 🟨 new

As a **plant keeper** I want to see matching suggestions immediately on "Replenishment needed".

Acceptance criteria:

- Besides "Fetch suggestions" (AI research, US-WUN-04) the buffer warning (US-WUN-02) offers the action "Discover for <zone>", which opens the stack with a filter on this zone.
- If the catalog does not suffice for the zone (fewer candidates than the buffer after filters), the view says so and offers the AI research or "Propose species" (US-BES-01). Newly researched species go via the catalog (US-POK-02), not past it.
- Given the stack of a zone has no card, then the view is one empty state (no amber notice above it) with the title "Keine Vorschläge für <zone name>" and one line with the true cause: "Im Katalog passt noch keine Art zu <zone name>." when the catalog holds no species of this light zone (reason `zone_catalog_empty`), or "Du hast alle passenden Arten schon entschieden." when the account has decided every species of the zone (reason `zone_all_decided`). Both reasons differ from `all_decided` of a deck without a zone filter.
- Given that empty zone stack, then the filled action "Art vorschlagen" opens the proposal form of the catalog at once with the zone as the light zone of the proposal (`/discover?view=catalog&sheet=propose&zone=<n>`), and the plain action "Alle Vorschläge zeigen" opens the deck without the zone filter (`/discover?view=suggestions`).
- Given the stack of a zone has cards, but the zone has fewer species than the buffer, then one plain line (not amber, no second action text) says how many species of the zone are left, and the link "Art vorschlagen" opens the proposal form with the zone prefilled.
- Given the address `/discover?view=suggestions&zone=1` (a zone outside 2 to 4), then the view shows the plain stack without a zone line and asks the server for no zone (only a typed address reaches it).

Assumptions, decided by the PO (revisable): the warning offers one button "Entdecken für <zone>" per zone below the buffer; it opens Discover at `/discover?view=suggestions&zone=<n>` (n = zone number 2 to 4, the n-th zone of the account, as in US-ENT-03). `GET /discover/suggestions` takes the same `zone` parameter (anything but 2 to 4 is `input.invalid`) and answers `zoneFilter` with the zone, its name, the number of candidates of the zone and, if that number is below the account's buffer (US-WUN-02, default 2), a `shortfall` with the text and the next action. The filter keeps species whose catalog light zone equals the zone; exploration picks of other zones are left out; a species without a known zone is not shown as fitting (P-08). The view names the zone and, while the zone has cards, shows the shortfall as one plain line (the text says how many species are left and has no buffer number) with the link "Art vorschlagen" (US-BES-01; newly proposed species go through the catalog and its review, US-POK-02). A zone deck without a card has the reason `zone_catalog_empty` when no species of the zone is in the catalog, else `zone_all_decided`; a later deck of a zone that still has candidates keeps `deck_exhausted`. The proposal form takes the zone from `&zone=<n>` of its address and starts with it as "Standard-Lichtzone", which opens "Mehr Angaben" (P-10); the keeper can change or clear it. On "Heute" each buffer warning of a zone with an undecided species has this action itself, as "Entdecken" with the accessible name "Entdecken für Zone <n>" (US-WUN-02, owner refinement 2026-12-21, issue 3063). Not built yet: the "Fetch suggestions" (AI research, US-WUN-04) offer in the shortfall, because that story does not exist; the other keeper filters of US-ENT-02.

### US-ENT-08 · Suggestions via the AI client · 🟨 new

As a **plant keeper** I want to be able to ask "What fits me next?" and get the same suggestions as in the view.

Acceptance criteria:

- The AI client calls the operation `suggestions` and reproduces order and reasons; it does not assess itself (KI-R1, KI-R2).
- "Yes" or "No" in the conversation calls `decide` (right "write", otherwise draft), with the same effect as US-ENT-04.
- If the client adds knowledge about the species, it marks what does not come from the catalog (KI-R5).
- Discover works completely without AI (FR-KI-05).

Built (assumption, decided by the PO): `GET /mcp/discover/suggestions` (read) and `POST /mcp/discover/decisions` (with "write" at once through `discover.decide`, with "create drafts" as a draft `discover_decision` the keeper adopts; with "write", "Later" stores the postponement of US-ENT-04; with "create drafts", "Later" writes nothing and creates no draft; owner decision 2026-12-23). Still open: the marking of the client's own knowledge (KI-R5) and the tool that exposes the undo of US-ENT-04 (`discover.undo` exists, no tool yet). The earlier gap note follows for history. Gap, noted by the PO assistant (US-ENT-08 not started): the operations `suggestions` (`GET /discover/suggestions`) and `decide` (`POST /discover/decisions`) exist and run without AI (FR-KI-05), so the part that needs no AI client is in place. Missing and blocked by the AI access (release R4): the connection of the client (US-KI-07, E-04), the tool definitions that expose both operations to it, the right model "write, otherwise draft" for `decide` (US-KI-09) and the marking of knowledge that does not come from the catalog (KI-R5).

### US-ENT-09 · Species attributes with source and license per field · 🟨 new

As a **plant keeper** I want the attributes of a suggestion (humidity, minimum temperature, growth size, toxic to pets, light statement of a source) to show where each value comes from, so that I can check it before I buy.

Acceptance criteria:

- Given a researched value, When it has one of the citable sources (GBIF, Wikipedia, Wikidata), an https link, a free license and a retrieval date, Then it is accepted and stored per species and field (DM-ENT-01).
- Given a value without such a source, link, license or date, or from an AI statement, or with a wrong type or range, Then it is refused with every problem named and nothing is stored (P-08, US-KI-06).
- Given a species without a stored value for a field, Then the field stays unknown, acts neutrally and is shown as "unbekannt" (FR-ENT-04, P-08).
- Given a newer research for the same species and field, Then the value is replaced, never duplicated.
- Given a light statement (`lightDescription`) with one of the values `low`, `medium`, `bright_indirect`, `direct_sun` and a citable source, https link, free license and retrieval date, Then it is accepted and stored like the other attributes.
- Given a light statement outside that value set (for example `sunny` or a number), Then it is refused as `attribute.value_invalid` and nothing is stored.
- Given a species with a stored light statement, Then the card shows "Licht laut Quelle: <wenig Licht | mittleres Licht | helles indirektes Licht | direkte Sonne>" with source link, license, retrieval date and "ungeprüft"; without a stored statement the field reads "unbekannt".
- Given a stored light statement, Then the light zone, the scoring and the reasons of the suggestion stay unchanged (P-08).

Assumptions, decided by the PO (revisable): built so far is the data layer: the table `taxon_attribute` (migration `0077`, shared, no account id, read-only for the application role, one row per species and field with source, link, license and retrieval date), the pure check `checkAttributeFact` and `attributesOf` in `core`, and the store `TaxonAttributesPostgres`. Accepted licenses are CC0-1.0, CC-BY-4.0, CC-BY-SA-4.0 and CC-BY-SA-3.0; the minimum temperature must lie between -30 and 30 degrees Celsius (an outside value is an extraction error); "needs dormancy" is derived and not stored. **Fill job and display (part 2):** the job `catalog.fill_attributes` (`orderAttributeFill`, `runAttributeFill`, port `AttributeFillStore`) fills the table from answers that the catalog fill (US-BES-12) already stored, so it sends no request itself (the Wikidata answer of an approved species is read through `TaxonAttributesPostgres.heightCandidates`). Only one field has a structured, citable source so far: the growth size from the Wikidata height (property P2048, metre or centimetre; preferred claims count, else normal ones; a deprecated claim, another unit or claims that fall into different classes give no value). Size classes are starting values, assumption: below 0.5 m small, up to 2 m medium, above that large (`GROWTH_SIZE_LIMITS_M`). Source is Wikidata, link is the item page, license is the one of the stored answer (CC0-1.0), date is the UTC retrieval date of that answer; every fact passes `checkAttributeFact` first and a refused one fails the job with its problems (P-10). Humidity, minimum temperature and toxic to pets stay unknown: no open source with a structured value was found (E-25; open decision 1 stays open for them). The job is idempotent (a stored field is not a candidate again) and runs only with `ATTRIBUTE_FILL=on` (unset or `off`: no handler, no order; any other value stops the start); it needs the stored answers of `CATALOG_FILL=on`. The Discover card shows a known value with its source link, license, retrieval date and the status "ungeprüft" (`attributeSources` of the suggestion; unknown attributes list no source). Every stored value counts as unreviewed because the review status of FR-BES-06 does not exist for attributes yet (no migration; a column comes with the review of US-BES-13). **Light statement (#1015):** the fifth attribute `lightDescription` with the fixed value set `low` / `medium` / `bright_indirect` / `direct_sun` (assumption, decided by the PO, revisable; German display "wenig Licht", "mittleres Licht", "helles indirektes Licht", "direkte Sonne"). It is only the statement of a source with link, name, license and retrieval date, shown as "Licht laut Quelle" and "ungeprüft". It does **not** feed the light zone derivation or the scoring: zones are numeric lux and a mapping from the statement would be an invented number (P-08); a sourced mapping is decided later. Migration `0097` widens the checks of `taxon_attribute`; `catalog:check-data` and `catalog:load` (also `--dry-run`) handle the field like the others. **Researched start data (part 3, #1005):** researched values live in the repo as data files (one record per species of the start list, per field value, source link, source name, license, retrieval date and an optional short note); `catalog:check-data` refuses a value without an https link on a host of the three sources, without an accepted license, with a retrieval date in the future, an unknown field or key, a value out of range, a note over 300 characters (starting value, against copied running text), a species twice or a species not on the start list, and names file, species and field for each problem. `catalog:load` runs the check first and writes nothing on a problem; otherwise it writes new or changed values in the transaction of the species (one row per species and field, a newer value replaces the old one). First example: toxic to pets for three species from Wikipedia (Wikidata and GBIF hold no structured value for them); the research of further batches follows. Not built yet: the review itself, the other three fields from an open source, the species card of the Pokédex (the spec asks for the attributes on the Discover card only) and replacing a value when a newer answer is stored.

### US-ENT-10 · Swipe through a card stack that feels like a deck · 🟨 new

As a **plant keeper** I want the suggestions to lie as a stack I can see into, react to my finger and leave in the direction I threw them, so that deciding feels quick and playful, and I want to take a slip back.

Context: US-ENT-01 already holds the drag with tilt and stamp, the thresholds, the fly-off per decision, the spring-back, the next card underneath, the vibration and "Rückgängig". This story adds only what is missing for the card stack. The same card behaviour applies to swap matching (US-TAU-02) when that epic is built.

Acceptance criteria:

- Given a stack with at least three cards, then the top card and up to two cards below it are visible as a stack: each lower card is a little smaller and offset downwards (starting values: 4 percent smaller and 8 px lower per level, assumption), so the depth of the stack is visible at a glance; with fewer cards left the stack shows only those. The stack shows no position count; the summary break of US-ENT-12 stands in its place (owner decision 2026-12-23).
- Given a card is dragged, then the card below grows towards full size with the strength of the drag, and springs back with the top card when the drag ends below the threshold (US-ENT-01).
- Given a drag ends past the threshold, then the card leaves along the direction and speed of the release (a throw to the upper right leaves to the upper right), the decision is still the one of the dominant direction (right Yes, left No, up or down Later, US-ENT-01), and the card below moves up to the top in the same motion.
- Given "Rückgängig" after a Yes or a No (US-ENT-04), then the card comes back onto the stack from the side it left and the stack moves down by one level; with motion reduced it is back at once.
- Given the stack has the focus (the card or one of its buttons), then the arrow keys decide: right is Yes, left is No, up or down is Later, and Backspace is "Rückgängig" where the button is offered; the keys act only inside the stack, never while the focus is in a text field, and they are listed in the shortcut overview of the view (US-QS-11). They are local keys of the deck, not global shortcuts, so they do not enter the global register that refuses arrow keys and Backspace.
- Given buttons, keys or a swipe, then each leads to the same decision and the same animation (US-ENT-01), and the buttons No, Later and Yes always stay visible as tap targets of at least 44 px (US-QS-07, NFR-13); "Rückgängig" is a tap target of at least 44 px while its result line stands (US-ENT-01).
- Given reduced motion (device or "Bewegung aus", US-QS-33), then the stack shows its depth as a still picture, the card does not follow the finger, does not tilt and does not fly; a swipe past the threshold, a button or a key decides as before, the stamp of the decision shows for a short moment (starting value 300 ms, assumption) and the next card stands in place at once (US-ENT-01).
- Given any of these ways, then the decision is written only through the operations `discover.decide` and `discover.undo` (US-ENT-04); the stack adds no second write path (P-03), stores only the cards in hand on the device (US-ENT-01), and a refused write puts the card back with the error text (P-10).
- Given the cards below the top card, then they are hidden from assistive technology and not focusable (US-ENT-01); a screen reader hears only the top card and the result of each decision (US-QS-10).
- Given the stack at 360 × 640 px, then stack, reasons and the decision row fit the screen as in US-QS-21; the stack takes no more height than the single card took before.

Assumptions, decided by the PO (revisable): two visible levels below the top card; offsets and timings are starting values to be tuned in a test with the start users; the code for the motion loads only with the suggestions (US-QS-14, ADR 0011).

State of implementation (🟨): the shared `SwipeCard` shows up to two levels below the top card (`depth`, 4 percent and 8 px per level, inside the height of the single card), the card below grows with the drag, a throw leaves along the line of the release with a flight time that follows a flick (at least 120 ms, at most 200 ms, starting values, assumption), a card taken back with "Rückgängig" comes in from the side it left, and under reduced motion the stack stays still and the stamp shows for 300 ms. The stack tells each result to a screen reader through the announcer and takes the arrow keys and Backspace while it has the focus; the shortcut overview lists them in a section "In dieser Ansicht" (`useViewKeys`). Writes stay `discover.decide` and `discover.undo`. Swap matching (US-TAU-02) uses the same card and gets the same motion. The decision row is built as a toolbar after the card and the honesty line: in a tall window (from 30 rem of height) it is pinned above the tab bar on the bar's real height, below that height it stays in the flow (owner decision 2026-12-04, SG-LIST-02, issue 2777). The page scrolls as one view (issue 2791) and the card is as high as its content, so the lower cards (8 and 16 px below the top card) lie inside the height of the single card, above the row. Open: a check of the page story in a browser (360 × 640 and 390 × 844) that the depth of the stack shows above the row on a phone; the one-screen run is still to do.

### US-ENT-11 · See the growth form of a species and filter by it · ⬜ new

As a **plant keeper** I want to see whether a species grows hanging, bushy, upright, as a rosette or otherwise, and filter the suggestions by it, so that I pick plants that fit the place I have in mind (a shelf edge, a hanging pot, a windowsill).

Context: growth form is a new species attribute of DM-ENT-01 and follows the rules of US-ENT-09 (table `taxon_attribute`, source, https link, free license and retrieval date per value, `checkAttributeFact`, `catalog:check-data`, `catalog:load`). It is not growth size: growth size says how much space, growth form says which shape.

Acceptance criteria:

- Given the controlled list of growth forms (DM-ENT-01: `upright`, `bushy`, `trailing`, `climbing`, `rosette`, `columnar`, `globular`, `creeping`), when a value is researched with a source from Wikipedia or Wikidata, an https link on one of their hosts, an accepted license and a retrieval date, then it is accepted and stored per species (US-ENT-09).
- Given a value outside the list, more than two forms, no source, no link, no license, a retrieval date in the future, or an AI statement as the only evidence, then it is refused (`attribute.value_invalid` for a value outside the list) with every problem named, and nothing is stored (P-08, US-KI-06).
- Given a species with one or two stored forms (for example climbing and trailing), then the Discover card shows "Wuchsform: kletternd, hängend" with source link, license, retrieval date and "ungeprüft" (US-ENT-09); without a stored value it shows "Wuchsform: unbekannt".
- Given the filter "Wuchsform" of the deck (DM-ENT-03), when I choose one or more forms, then species with a matching form are shown; a species whose form is unknown is not excluded but shows "Wuchsform: unbekannt" (as the pet filter of US-ENT-02, P-10); when the filter leaves no candidate, the empty state of US-ENT-01 names the filter and offers to loosen it (P-09).
- Given my decisions, then the growth form takes part in the preference factor of US-ENT-05 like the other DM-ENT-01 attributes; an unknown form is neutral (FR-ENT-04). No reason names a form the keeper did not decide on.
- Given the profile of a species in the catalog and the location planning (the zone overview of US-LIC-02 and the list of a location), then the growth form of the species of each specimen is shown beside its name, and the location list can be filtered by it; the planning derives no rule from it (no "fits / does not fit" between a form and a place, P-08).
- Given any view with a growth form, then no statement compares a specimen's shape with the growth form of its species or with a species average, and a specimen that grows differently is not marked; a stretched, etiolated specimen never counts as "upright" (FR-ENT-03, P-08).
- Given the German labels, then they are "aufrecht", "buschig", "hängend", "kletternd", "Rosette", "säulenförmig", "kugelförmig" and "kriechend" (message table of the feature).

Assumptions, decided by the PO (revisable): the list of eight forms is final for now and can only grow (a form is never renamed, P-10). A species carries one or two forms because many house plants grow in two ways (climbing or trailing); more than two would blur the filter. No structured Wikidata property for growth form is known to the PO, so values come through the researched start data of US-ENT-09 part 3 (Wikipedia sentence or Wikidata statement, linked, short note at most 300 characters); a structured source replaces the manual research once one is found. A specimen field cannot override the growth form (no specimen-level form, so no comparison arises).

### US-ENT-12 · Swipe through one continuous stack with breaks · ✅ new

As a **plant keeper** I want the suggestions to lie as one continuous stack that learns from each choice, with a short break after about ten decisions and no daily limit, so that I soon see plants I like and stop when I want to.

Context: decks of ten (US-ENT-06) ended after each ten cards. The stack is a second mode of `GET /discover/suggestions`, the stream mode, and the web app reads only this mode. The deck mode keeps its contract and its order rules (US-ENT-05, US-ENT-06, US-ENT-07, US-ENT-08).

Owner decisions of 2026-12-23 (issue 2067):

1. The stack adapts to choices at once. It loads few cards at a time, and each choice counts from the next cards loaded.
2. The first cards are random plants, not plants by name.
3. The stack uses a learning mix. It is random at first. After the first "Wünschen" about half the cards resemble liked plants, a fifth come from families not seen yet, and the rest stay random.
4. A plant left as "Später" comes back "sometime when the algorithm thinks it fits good. No fixed wait time. Just not yet".
5. The account remembers "Später". Only the keeper sees it, and it is deleted with the account.
6. "There should be no daily limit. If the user wants to swipe every plant in one day he should be able to do so." The stack ends only when every plant of the catalog is decided.
7. The summary card after about ten decisions stays as a short break with the result and a link to the wishlist. The next swipe goes straight on. The card never ends the stack.

Replaced on 2026-12-23 by these decisions: the order fixed per local day, today's decisions that count only from the next local day, the single return of a "Später" card, the end of the stack after two walks (`stream_end`), "Fertig für heute", and the `cursor` with its `nextCursor`.

Acceptance criteria (core, database and API):

- Given the keeper has no Yes yet, when the stack is read, then its cards are a random draw from the candidates, not an order by name, and no card counts as similar to a liked plant.
- Given the keeper has at least one Yes, when cards are drawn, then a card is **near** with a share of 0.5, **fresh** with a share of 0.2, and **open** otherwise (starting values). A near card resembles liked plants by its genus or family (US-ENT-05). A fresh card comes from a family without a caught species, a decision, a wish or a postponement. An open card is a random draw in which a species with a higher like rate is more likely.
- Given no species fits the kind of a card, when the card is drawn, then the draw takes an open card instead.
- Given a Yes, a No or a Later, when the client reads the next cards, then the choice already counts for them. The cards that the client holds stay as they are.
- Given the client names the cards it still holds in `hold`, when it reads the next cards, then no held card is in the answer.
- Given the same account data, the same `hold` and the same `limit`, when the stack is read twice, then both answers hold the same cards in the same order (FR-ENT-05). The local day changes nothing.
- Given the keeper has a Yes and several species of one genus or family in the last 6 cards (starting value), when the next card is drawn, then the same genus is much less likely and the same family is a little less likely. Before the first Yes the draw is plain random, except that a postponed species is still put off. A genus with many species does not fill the stack.
- Given the keeper leaves a species as "Später", when cards are drawn, then the species is not dealt at first and becomes more likely with each later decision. Each further "Später" makes it less likely again. No date and no fixed wait time applies.
- Given only postponed species are left and none has a later decision, when a card is drawn, then the stack deals the species that the keeper put off longest ago. The stack does not end on postponed species.
- Given the keeper decides every card with Yes or No, on one day or on several, then each candidate species of the catalog shows exactly once, and then the stack ends with `all_decided`. No daily limit applies.
- Given candidates exist beyond the held cards and this answer, then `more` is true; otherwise `more` is false.
- Given the account has no candidate at all, then `empty` names the reason of US-ENT-01 or US-ENT-07 (`all_decided`, `catalog_empty`, `zone_catalog_empty`, `zone_all_decided`). Given the client holds every candidate that is left, then the answer has no card and `empty` is null.
- Given a zone filter (US-ENT-07), when the stack is read, then it holds only the species of that zone, and the same draw applies to them.
- Given a near card, then its first reason is "Du hast N Arten der Gattung X auf der Wunschliste." (or "der Familie X"). Given a fresh card, then it is marked as "something different" (US-ENT-03) with the reason "Aus der Familie X hast du noch keine Art im Pokédex.". Given an open card, then it shows the reasons of US-ENT-03 and the plain not-caught fact. No reason holds a percentage (FR-ENT-06).
- Given a request with `limit` (1 to 10, default 3) or `hold` (the Latin names of the held cards in stack order, at most 30, each 1 to 200 characters), then the stream mode answers. Given neither, then the deck mode answers as before.
- Given a `limit` or a `hold` outside these bounds, then the answer is 400 `input.invalid` naming that field. Given `deck` together with `limit` or `hold`, then the answer is 400 `input.invalid` naming `deck`.
- Given two accounts, when each reads its stack, then the decisions and postponements of one account change nothing in the stack of the other (P-04).
- Given a card that the stack handed out, when the keeper decides it, then `discover.decide` accepts it, because the stack and the decision read the same candidates (US-ENT-04).
- Given "Rückgängig" takes back the last Yes or No (US-ENT-04), then the species is a candidate again and the decision no longer counts for the next cards.
- Given the AI client reads the stack (US-ENT-08), then the tool `get_discover_suggestions` takes the optional `limit` and `hold` with the same rules. The tool stays of class `read`, and `timeZone` stays its only required argument.

Acceptance criteria (web):

- Given the web shows the stack, when the keeper decides a card, then the next card is already there, because the client reads ahead and names the cards it holds in `hold`.
- Given the client holds cards, then 3 are in hand (the top card and two below it, starting value). An answer only appends cards at the bottom; the held cards never change or move.
- Given a decision, then the client reads again once its write has an answer, so that the choice counts for the next cards, and at once when fewer than 2 cards are in hand. One read runs at a time.
- Given a read fails while cards are in hand, then the client tries again after the next decision. Given no card is left, then the stack shows the load error with "Erneut versuchen". Given `more` is false, then the stack does not end; only an `empty` reason ends it.
- Given the keeper leaves a card as "Später", then the web sends the decision `later` (US-ENT-04). A "Später" has no "Rückgängig".
- Given a decision, then the card leaves at once and the writes run one after another in the order made; "Rückgängig" waits for the write it takes back. Given a write fails, then the card comes back to the top and a refusal card with the error text lies on it (P-10, owner decision 2026-12-24). "Weiter", a swipe, an arrow key or Escape passes the refusal card: it decides nothing, changes no counter and the card under it is complete. A second failure is announced again. The refusal card also lies on the summary card, when a "Rückgängig" over it fails. Given no card is left, then the error text shows as a message. Given a second tap during the flight, then the card is decided once.
- Given about 10 decisions since the last break (starting value), then one summary card stands in the stack, in front of the held cards. It shows the result, for example "8 angesehen · 3 auf der Wunschliste", and the link "Zur Wunschliste". A swipe in any direction, an arrow key or "Weiter" passes it, writes nothing, and the stack goes straight on. The card takes the focus on its heading, and it never ends the stack. "Rückgängig" of the last decision still works over it: the card returns and the counts go back.
- Given the keeper switches the tab or opens the page of a card, when the keeper comes back, then the stack is as before (US-QS-32). What the device keeps is specified in US-ENT-01.
- Given the stack, then it shows no "Karte n von m" and no "New deck", and a screen reader hears the card and the result of each decision (US-ENT-10).
- Given the stack has no candidate left, then the end state of US-ENT-01 names the reason and the next action (P-09). No other end exists.

Owner decision 2026-12-23: the light zone, the difficulty and the space share do not weigh the order of the stack; taste, new families and chance decide. The card still shows light and difficulty, and the space reason still shows.

Assumptions (lead, to confirm; revisable): the client holds 3 cards in hand and names at most 30 species in `hold` (the cards in hand and the decisions not yet confirmed). The summary card comes after 10 decisions. A "Später" has no "Rückgängig", because the draw brings the card back. Offline, all three decisions are refused with the offline reason, because each of them writes. The device keeps a record only for the stack without a zone filter. All shares and factors here are starting values. They come from a simulation with assumed tastes of keepers on the seed catalog (909 species), and no use by keepers has confirmed them yet (P-08). They stand in one place in the code.

Draw of a card (starting values):

- The draw is pure domain logic with a seeded generator. The seed holds the account, its decisions, its postponements with their times, and the position (the held cards plus the cards already drawn). The draw reads no clock.
- A near species has a like rate (US-ENT-05) above 1.15 times the average of the keeper. Its weight is the square of its like rate. The weight of an open species is its like rate, so a No lowers it.
- Each species also weighs 1 / √(number of candidate species of its genus).
- The weight of a postponed species is multiplied by (d / (d + 30))² / n. d counts the decisions stored since the keeper put it off: each later Yes or No in Discover and each later postponement. n is how often the keeper put it off. The server stores nothing for a card that was only shown, so such a card does not count.

State of implementation: built. Part 1 built a stack with a fixed order per local day, read by cursor. Part 2 (issue 2067) replaced it: the core draws the cards, the database stores the postponements (DM-ENT-02), and the API serves the stack on `GET /discover/suggestions`, on `GET /mcp/discover/suggestions` and in the MCP tool `get_discover_suggestions`. Part 3 is the web (`packages/web/src/discover`): it holds the cards in hand (`stack/`), reads ahead with `hold`, writes all three decisions behind the cards, shows the summary card, ends only on `empty` and no longer has the deck mode, "Karte n von m" or "New deck". The server keeps the deck mode for a client that sends neither `limit` nor `hold` (US-ENT-08) and for app versions that are still open.

### US-ENT-13 · Find my recent catalog searches under the empty search field · ✅ new

As a **plant keeper** I want to see my last catalog searches under the empty search field, so that I return to a species without typing its name again.

Context: issue #2444, SG-SEARCH-04. A search history is personal data (P-05), so the list stays on the device. The search itself still sends the typed query to the server, as before; only the list of recent searches stays local.

Release R3 (owner decision, 2026-12-23); it ships with v0.4.0 already.

Acceptance criteria (owner decisions, 2026-12-14 and 2026-12-23, issue #2444, except where marked):

- Given a typed query in the catalog search, when I open a hit from it, then the app saves the query as the newest entry. When I leave the search without opening a hit, or open a species while the field is empty, then the app saves nothing.
- Given 5 saved queries, when the app saves a sixth, then it drops the oldest. The list shows the newest entry first.
- Given a saved query, when I open a hit from the same query again, then its entry moves to the top and no second entry appears.
- Given two queries that differ only in letter case or in surrounding spaces, then they are the same entry. The app saves a query without surrounding spaces, and the newest spelling replaces the older one.
- Given at least one saved query, when the search field is empty, then the list stands under the field with the title "Zuletzt gesucht". When the field holds text, then the list is hidden.
- Given no saved query, when the search field is empty, then the app shows no list, no title and no empty state.
- Given the list, when I tap an entry, then the query fills the field and its hits show. The order of the list changes only when I open a hit.
- Given the list, then each row has its own control that removes the entry, with a target of at least 44 × 44 px and an accessible name that names the query. The list also offers "Alle löschen".
- Given I choose "Alle löschen", then all entries go, and the undo offer stands for 8 s (P-10). When I choose "Rückgängig" in that time, then all entries return in their previous order.
- Given I remove one row, then the same undo offer stands for 8 s, also when it was the last entry. "Rückgängig" returns the entry to its previous position.
- Given an undo offer, then it stands in the place of the removed entries as "<result> · Rückgängig" (SG-FEED-01, SG-FEED-03), not as a toast.
- Given the catalog page, the plant search of the introduction and the species search of the wish form, then these rules hold in each of them, and all three share one list per account, at most five entries, newest first (owner decision, 2026-12-23). In a picker, choosing a hit counts as opening it (lead, to confirm).
- Given saved queries, then they exist on this device only, stored under the account. The app never sends the list to the server, to friends or to the AI interface (P-05), so another device of the same account does not show it.
- Given two accounts use the same device, when one of them is signed in, then the list shows only the queries of that account (P-04).
- Given saved queries, when I sign out, then the app deletes the list of that account from the device, together with any list that another account's ended session left there (lead, to confirm). After the next sign-in the list is empty.
- Given saved queries, when I confirm "Konto in 7 Tagen löschen" and the server accepts the request (US-ACC-04), then the app deletes the list from this device at once. I stay signed in during the 7 days, so this does not depend on the sign-out. "Löschung zurücknehmen" does not bring the list back. A hit opened during the 7 days is saved again, as for any account (lead, to confirm).
- Given I confirm "Konto in 7 Tagen löschen", when the request fails, then the list stays.
- Given a session that ends without a tap on sign-out on this device (it expires, or the keeper is signed out from another device), then the list stays on the device and shows again only for the same account (owner decision, 2026-12-23).

## Data model

### DM-ENT-01 Species attributes (extension of DM-BES-01)

Optional catalog fields. Because the catalog is shared, all users benefit from an enrichment. Every set field needs a source and is subject to the review status (FR-BES-06).

| Field            | Values                                                                                                         | Meaning                                                                                                                       |
| ---------------- | -------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| Humidity         | `low` / `medium` / `high`                                                                                      | Need for relative humidity                                                                                                    |
| Temperature min. | Number (°C)                                                                                                    | Minimum temperature                                                                                                           |
| Needs dormancy   | yes / no                                                                                                       | derived from dormancy from/until, if maintained                                                                               |
| Growth size      | `small` / `medium` / `large`                                                                                   | Space need in the light zone                                                                                                  |
| Toxic to pets    | yes / no                                                                                                       | for the filter "pet-safe"; source mandatory, no AI statement as fact (US-KI-06)                                               |
| Light statement  | `low` / `medium` / `bright_indirect` / `direct_sun`                                                            | Statement of a source about the light need, shown as "Licht laut Quelle"; assumption, no light zone is derived from it (P-08) |
| Growth form      | one or two of `upright` / `bushy` / `trailing` / `climbing` / `rosette` / `columnar` / `globular` / `creeping` | Shape of growth (US-ENT-11); not the space need, which is growth size; assumption, decided by the PO                          |
| Attribute source | Link/work                                                                                                      | Evidence per entry                                                                                                            |

### DM-ENT-02 Decision (extension of DM-WUN-01)

| Field      | Required | Meaning                                                                        |
| ---------- | -------- | ------------------------------------------------------------------------------ |
| Source     | yes      | `Discover`, `AI research`, `manual`, `Pokédex` (action on the card, US-POK-09) |
| Decided_At | no       | Local date of the yes/no decision                                              |

Postponement (owner decision 2026-12-23), one record per account and species, written by a Later (US-ENT-04):

| Field        | Required | Meaning                                     |
| ------------ | -------- | ------------------------------------------- |
| Account      | yes      | Owner of the record (P-04)                  |
| Species      | yes      | The species that the keeper put off         |
| Times        | yes      | How often the keeper put it off, at least 1 |
| Postponed_At | yes      | Moment of the last Later                    |

The postponement is private: friends never see it (P-05, FR-ENT-08). It is part of the data export and is deleted with the account (US-ACC-04).

### DM-ENT-03 Discover settings (per account)

`Deck size` (starting value 10: deck mode only), `Exploration per deck` (starting value 2 of 10 cards, deck mode only), `Stream mix` (starting values: near 0.5 after the first Yes, fresh 0.2, open the rest, US-ENT-12), `Stream page` (`limit` of the stream, default 3, 1 to 10, the cards per answer), `Held cards` (at most 30, starting value), `Summary break` (about 10 decisions, starting value, web, US-ENT-12), `Highest difficulty` (empty), `Pet-safe` (off), `Growth forms` (empty = all, US-ENT-11). Starting values are assumptions and readjustable.

## Requirements

| ID        | Requirement                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | Status          |
| --------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------- |
| FR-ENT-01 | Selection, scoring, reasons and preferences are pure domain logic without I/O with tests (P-02, P-06). View, AI client and later clients use the same logic.                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | ⬜              |
| FR-ENT-02 | **Scoring** in the deck mode, per candidate = product of the preference factors (US-ENT-05) × sum of the shares: **space** (zone with few specimens, US-LIC-02), **proximity to what thrives** (same genus > family > order as a specimen that thrives; same zone; matching attributes from DM-ENT-01), **Pokédex** (new family/order or missing species of an open milestone, US-POK-11), **growth** (difficulty at most one level above the hardest that thrives). Weights are starting values (assumption) and configurable. The stream orders by its own draw from the like rates (US-ENT-05, US-ENT-12; owner decisions 2026-12-23). | ⬜              |
| FR-ENT-03 | Proximity to specimens that **struggle** gives no bonus. Without measurement data a specimen counts only as ownership, not as success. No comparison with species averages (P-08).                                                                                                                                                                                                                                                                                                                                                                                                                                                        | ⬜              |
| FR-ENT-04 | Unknown attributes act neutrally: no bonus, no deduction, visible as "unknown".                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           | ⬜              |
| FR-ENT-05 | Same data, same local date and same deck number yield the same deck in the same order; the stream (US-ENT-12) depends on no date: same account data and same held cards yield the same next cards.                                                                                                                                                                                                                                                                                                                                                                                                                                        | ⬜              |
| FR-ENT-06 | No percentage, no "match", no fit stars: the scoring only orders, reasons are displayed (P-08).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           | ⬜              |
| FR-ENT-07 | **Social:** a chip "<friend> offers it" appears if a friend has the species in the swap exchange (US-SOZ-09). Suggestions from the behavior of other users ("keepers like you like …") are excluded until there is a minimum count and displayed sample size (non-goals in `16`).                                                                                                                                                                                                                                                                                                                                                         | ⬜              |
| FR-ENT-08 | Decisions are private like the wishlist (FR-WUN-07). Friends see neither yes nor no.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | ⬜              |
| FR-ENT-09 | Out of scope: notifications about new suggestions, affiliate/shop links, machine learning beyond the counting rules of US-ENT-05 and US-ENT-12, species outside the catalog. The exclusion of an endless feed is dropped: the stack has no daily limit (owner decision 2026-12-23).                                                                                                                                                                                                                                                                                                                                                       | ⬜ (deliberate) |

## Open questions

1. **Attributes first:** which fields from DM-ENT-01 are enriched first? Proposal: humidity and toxic to pets, because they prevent the most wrong purchases. Who researches: operator batch, AI with review status, or both?
2. **Deck size and exploration share:** 10 and 2 as a start; readjust after a few weeks of use?
3. **Shop/nursery partners** (stage 2/3 in `13-Business-Case.md`) stay out of Discover (FR-ENT-09). Should this be decided anew later?

## Risks

| Risk                                                                                           | Countermeasure                                                                                                                           |
| ---------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| The catalog is too small (prototype: 215 species); after a few decks everything is decided.    | Catalog build-out (US-POK-02, target 600+) is a precondition for lasting fun; US-ENT-01 says honestly when nothing is left.              |
| Attributes without source or wrong (especially toxicity) lead to bad or dangerous suggestions. | Source mandatory, review status, unknown stays neutral (FR-ENT-04), no AI statement as fact.                                             |
| Few measurement data make "thrives" thin, especially for new accounts.                         | The shares space and Pokédex work without measurement data; the proximity share grows with the measurements.                             |
| Swiping becomes distraction instead of decision.                                               | A short summary break after about ten decisions (US-ENT-12) and no notification (FR-ENT-09). No daily limit (owner decision 2026-12-23). |
