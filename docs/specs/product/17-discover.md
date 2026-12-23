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

| Term             | Meaning                                                                                                                                                           |
| ---------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Suggestion       | Species from the catalog that the keeper neither owns nor has decided on, as a card in the style of US-POK-01.                                                    |
| Deck             | A block of 10 cards of the day's stream (starting value 10, US-ENT-12). The stream walks its order twice and then ends; no endless feed.                          |
| Stream           | The suggestions of one local day as one continuous stack, handed out by cursor in pages (US-ENT-12).                                                              |
| Yes / No / Later | To the wishlist / Discarded / skip without a decision.                                                                                                            |
| Thriving         | Active specimen with at least 2 measurements, overall rate > 0 and last quality `Healthy` (US-WAC-03/04). Under 2 measurements: "unknown", not "does not thrive". |
| Struggling       | Active specimen whose last measurement is `Etiolated/thin` or whose trend shows "slower".                                                                         |
| Reason           | Verifiable justification from own data for why a card appears.                                                                                                    |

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
- Given a vertical drag up or down past the threshold, then the card leaves as "Später": nothing is written and the species can come back in a later deck. A vertical drag starts on the grip at the top edge of the card, so that scrolling the text keeps working.
- Given a button or a key decides a card, then the card flies off as it does for the swipe of that decision (No to the left, Yes to the right, Later upwards) and the result is the same.
- Given `prefers-reduced-motion: reduce`, then the card does not follow the finger, does not fly and does not spring back; the stamp, the decision and the next card appear at once (NFR-13).
- Given a decision, when the browser offers vibration, then the device vibrates briefly once; there is no sound.
- Given the server refuses a decision, then the card springs back with the error text and nothing is lost (P-10).
- Given a card is shown, then the next card is already in place underneath with its content, hidden from assistive technology and not focusable (`aria-hidden`, `inert`), and grows to full size while the card leaves. Every card has its own element ids, so the content can be shown twice and no id occurs twice on the page (assumption: ids are made unique per card, e.g. with React `useId`).
- Given a card is decided, then for 8 s one result line stands where the decided card stood: "{Name} auf der Wunschliste · Rückgängig" after a Yes, "{Name} verworfen · Rückgängig" after a No, and "{Name} übersprungen" without "Rückgängig" after a Later. {Name} is the German name; without one, the scientific name in italics.
- Given the result line of a Yes or No stands, when the keeper taps "Rückgängig" (a plain button of at least 44 px) or presses Backspace within the 8 s, then the decision is taken back and the card returns to the deck (US-ENT-04); the button is an equal alternative for keyboard and screen reader (NFR-13), no swipe is needed. After the 8 s the line goes and the decision is final on the screen.
- Given the result line comes or goes, then it lies over the top of the card stack, on a surface of its own: it reserves no room, moves nothing and covers no control of the card (SG-FEED-05, issue 3072). Given its words do not fit on one line, then they wrap inside that surface.
- Given a result line comes, then a screen reader hears the same words as the line shows.
- Given the last card is decided, then the end state shows no separate "Rückgängig" button; the result line of that decision is the only way to take it back.
- After the last suggestion: "Done for today. N new on the wishlist." Further suggestions only via "New deck". Target (US-ENT-12, web, second PR): the stack has no "New deck"; its honest end and its summary break replace this line, and until then this line applies.
- Without candidates: "No new suggestions" with the reason (everything owned or decided, or filter too narrow) and the matching action (loosen filter, propose species US-BES-01).
- Given a deck without a card and without a zone filter, then the one filled action "Art vorschlagen" opens the proposal form of the catalog at once (`/discover?view=catalog&sheet=propose`, US-QS-21), not the list of the catalog, so the keeper does not have to find the same label a second time (finding F-0240, issue 1990).
- Given the keeper left the deck at a card (another tab, another app, or a reload of the page), when the keeper opens the deck again on the same device, then the deck shows that card on top, and "Karte n von m" names its position in the deck (finding F-0237, issue 2067). Target (US-ENT-12, web, second PR): the position is the card's place in the day's stream, and the text "Karte n von m" goes.
- Given the deck position, then the device keeps it for each account on the device only; the server stores no position, and a position never applies to another account on that device (P-04, P-05).
- Given the stored card is no longer in the deck (the keeper decided it on another device, or the deck is the deck of another day, FR-ENT-05), when the keeper opens the deck, then the deck starts at its first card.
- Given the keeper signs out (also "Konto wechseln" and "Auf allen Geräten abmelden"), then the device drops the deck positions it kept, so the next keeper of the device starts at the first card (P-05).
- Given the position holds only the species of the card, not the deck number and not the zone filter, then it applies to the deck the visit opens with: the first deck of the day, and a deck of a zone filter only when it holds that species. Another deck or another filter starts at its first card (assumption, issue 2067).
- Given the deck has no card to show for another reason than its end (a zone filter with no suggestion, an empty catalog, everything decided), then the kept position stays as it is; only the end of a deck with cards drops it.
- Given the device cannot read or keep the position, then the deck starts at its first card and works as before (P-10; assumption).
- Given the keeper opens the first deck of the account, when the hint `deck_gestures` is due (US-ONB-07), then one calm note stands above the card stack. The note names the three gestures with the words of the buttons of this deck and says that up is "Später", not a stronger Yes. Text: "Wischen: rechts Wünschen, links Kein Interesse, hoch Später. Hoch ist kein stärkeres Ja." (12 words; the name of a button counts as one word).
- Given the gesture note is shown, then three small labelled chips stand beside the text, with the words of the buttons: "Kein Interesse" with an arrow to the left, "Später" with an arrow up, "Wünschen" with an arrow to the right. Each chip carries its word, so colour or icon alone never carries the meaning (NFR-13). The chips are text, not buttons (assumption).
- Given the gesture note is shown, when the keeper taps "Hinweis schließen" (44 px) or decides one card by swipe, button or key, then the note leaves and counts as dismissed for the account (DM-ONB-03). It does not return on another device.
- Given calm mode (US-ACH-08), style `many` (US-ONB-03), a dismissal, the 7-day limit of US-ONB-07, or a failed load of the hint, then the deck shows without the note and works as before (P-10). The stamps while dragging stay in every case.
- Given the gesture note stands above the stack, then it does not cover the card, the buttons "Kein Interesse", "Später", "Wünschen" or "Rückgängig" (assumption; at 200 % text the close icon goes below the text, SG-TYPE-04).
- Given the window is lower than 780 px (a media query, no script; starting value, assumption, issue 2720), then the note shows the short text "Rechts Wünschen, links Kein Interesse, hoch Später." in a row as high as the close icon (46 px), without the chips and without the second sentence, so that the deck fits its frame at 360 × 640 px while the note shows (US-QS-15). The long text and the chips are `display: none` there and the short text is `display: none` in taller windows, so a screen reader reads one text only (NFR-13).

State of implementation (gesture note, issue 2440): built. The first deck of the account names its gestures once, through the hint `deck_gestures` of US-ONB-07 (`HintNote`, the app's `DeckNoteHost` wired by `DiscoverArea`). The note stands above the card stack, outside the column that takes the keys of the deck; the first decided card (swipe, button or key, after the write succeeded or after "Später") dismisses it with the same save as the close icon; a refused save keeps the note and says so (P-10), and the next decided card or the close icon tries again. A card decided before the note arrives hides it: only the dismissal is stored, in one save and without a shown mark, and the shown mark and the dismissal never run unordered (the dismissal waits for the mark). The stamps while dragging already exist; the note adds only the names. No new table and no new route. **Wording and fit:** each deck names the words of its own buttons. At 360 px width the long note is 141 px high (three lines of text and the chips on two rows), so it shows from 780 px of window height only; below that the short text stands in a row of 46 px (the close icon sets the height, so the short text may take two lines at 14 px without more height). Measured at 360 × 640 px, 100 % text, in the pinned Playwright container with the answer about the hint given by a script: the card of "Entdecken" is 270 px high with the note (322 px without it) and the deck fits its frame (528 of 528 px); at 360 × 800 px the long note shows and the deck fits (card 332 px, 688 of 688 px). At 200 % text the deck scrolls in its frame with or without the note. The one-screen register has no account that shows the note (the demo accounts have style many), so the fit is measured by a script, not by the gate.

State of implementation (deck position, issue 2067): built. The deck keeps the species of the card in front on the device, in the local storage under a key that holds the account, with the local day; the end of the deck drops it. When the deck mounts it reads the record of its own account and day once and opens at that card; a card that is not in the deck, a record of another day, a damaged record or a storage that fails start at the first card without an error. The record applies only to the deck the visit opened with, never to "Neuer Stapel", and the position of the deck from the page of a card (US-QS-32) wins over it. The server stores and receives nothing of it; no table, no route. Sign-out drops the positions of the device (`forgetDeckPositions`, called with `forgetPlace` at sign-out, "Konto wechseln" and "Auf allen Geräten abmelden"). An account id that arrives after the first render is read again for the deck the visit opened with, and nothing is written before the account is known. The record holds only the species, so it applies to the deck the visit opens with; only the end of a deck with cards drops it, not an empty state such as a zone filter without suggestions. The continuous stack with a summary break (owner decision 2026-11-14, issue 2067) is specified in US-ENT-12. Its core and API part is built; its web part is the second pull request of issue 2067. Until that part ships, a deck has 10 cards and ends as above.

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
- **Later** writes nothing; the species can appear again in a later deck.
- The date is the user's local date (NFR-08). Writing only via the validating operation `decide` (P-03).
- Idempotent: if a wish already exists for the species, no second one arises (FR-WUN-06).
- A wrong decision can be changed in the wishlist: "Verwerfen" turns a Yes into a discarded wish (US-WUN-05), and "Wieder offen" turns a No into an open wish (US-WUN-03, issue 2437). A species with a wish of any status stays out of Discover.
- **Rückgängig** takes back the **last** Yes or No the keeper wrote in Discover (operation `discover.undo`, P-03): the wish that this decision created is removed, nothing else is touched, and the card returns to the deck. Only the last one can be taken back, and once; a later Yes or No makes an earlier one final. A Later and a repeated decision write nothing and do not end it on the server; the screen offers the button only in the result line of the Yes or No, for 8 s (US-ENT-01).
- A wish changed since the decision is not removed: a wish that is no longer open (bought or discarded in the wishlist) or that became a specimen is refused with `discover.undo_changed`; a wish that is not a Discover wish is refused with `discover.not_a_decision`; an earlier decision with `discover.undo_not_last`. A refusal changes nothing.
- Repeating the undo is idempotent: with the same Idempotency-Key the same answer comes back, and a new key for a decision that is gone writes nothing and answers `undone: false`.
- Another account cannot take back my decision: it answers `undone: false` and my wish stays (P-04).

Assumptions, decided by the PO (revisable): the client names only the species and the decision; the server derives the wish from the suggestion itself (a made-up card cannot be written) and refuses a species that is not suggested to the account (`discover.not_suggested`). The "catalog reference" of the wish is the Latin name, because the wish has no species column yet (the name key keeps it unique, FR-WUN-06). The target zone is the account's n-th zone (as in US-ENT-03), the license stays unknown because the card carries none (P-08), the image source is the card's source link, and `Reasoning` holds the displayed reasons joined into one text. A repeated decision on a species that has a wish of any status writes nothing (`saved: false`). A swipe to the right is "Yes", to the left "No". "Wieder offen" in the wishlist sets a discarded wish back to open (US-WUN-03, issue 2437); `discover.undo` then refuses that wish with `discover.undo_changed`. Open question: an open wish keeps its species out of Discover, so after "Wieder offen" the species is on the wishlist and not in Discover again. The undo ("Rückgängig") is simplified on purpose: it covers the keeper's last Yes or No in Discover, across decks and days, because a decision does not store its deck (the deck is derived, not stored); an earlier decision is final. The last Yes or No is marked on its wish (`last_decision`, at most one per account), so the mark moves with every new Yes or No and vanishes with the wish; the screen keeps the button for the current deck view only, a reload does not offer it.

### US-ENT-05 · Suggestions learn from my decisions · 🟨 new

As a **plant keeper** I want my decisions to change the next suggestions.

Acceptance criteria:

- Preferences are derived **live** from the own wishes (`Wishlist`/`Bought` = yes, `Discarded` = no) and not stored as a second copy (NFR-04). Today's own decisions are left out of the preferences and out of the order of the day, so they change the order from the next local day on, not within the day's stack (US-ENT-12; lead, to confirm).
- For each attribute value (family, genus, light zone, difficulty, attributes from DM-ENT-01) the preference factor `(yes + 1) / (no + 1)` applies. Without decisions every factor is 1.
- Wishes from other sources (AI research, manual) count as "yes", because the keeper adopted them deliberately.
- Example: after 5× No for Crassulaceae and 0× Yes the family factor drops to 1/6. Crassulaceae appear much less often, but not never (US-ENT-06).
- Only the own decisions count; decisions of other users do not flow in (FR-ENT-07).

Assumptions, decided by the PO (revisable): the factor looks at the attributes the catalog carries today: family, genus, light zone and difficulty (the DM-ENT-01 attributes join when the catalog has them; unknown values are neutral). A decision is attributed through the catalog card of the same name key, with the catalog's light zone and difficulty; a wish for a species outside the catalog changes nothing. The score is the factor times (1 + the number of shares), so the factor also orders species without a share (starting value of the base, assumption; without decisions the order stays that of US-ENT-03). The reason "You have N species of the genus (family) X on the wishlist" appears only where yes outnumbers no (genus first, then family); there is no reason for a rejection. Not built yet: the proximity and growth shares of FR-ENT-02 and the exploration quota that keeps rejected families from disappearing (US-ENT-06).

### US-ENT-06 · Also see the surprising · 🟨 new

As a **plant keeper** I want to see something outside my pattern now and then, so that the catalog does not shrink to one corner.

Acceptance criteria:

- In every 10 cards (starting values) 2 are exploration suggestions, per deck in the deck mode and per block of 10 in the stream (US-ENT-12): species from orders or families without a caught species, orders with the fewest species first (like _Explorer_, US-POK-11).
- Hard filters (US-ENT-02) apply here too.
- The selection is fixed per account, day and deck number, so that reloading shows the same deck (FR-ENT-05).

Assumptions, decided by the PO (revisable): the exploration cards per deck are 2 of 10 (`EXPLORATION_PER_DECK`, DM-ENT-03 starting value, not adjustable yet). A species explores if its order has no caught species, or, where the order has one, its family has none; the groups are ordered by their size in the catalog tree (fewest species first, name as tie-break). Deck n takes one species from each of the next 2 groups, so the groups of earlier decks are used up first; inside a group the species is chosen by a stable hash of account, local day, deck number and group, so the choice varies per day but a reload shows the same deck. Species that explore in any deck are left out of the normal order, so no card shows twice; the normal cards fill the rest of the deck in rank order, and the exploration cards sit spread between them. An exploration card carries the badge "Mal etwas anderes" and the reasons "Aus der Ordnung X hast du noch keine Art im Pokédex" (or Familie) and the plain not-caught fact; its preference reasons are left out. Species without a known order and family never explore (P-08). The wish written by US-ENT-04 takes the reasons of the normal card. The hard filters of US-ENT-02 are not built yet and will apply to the groups.

### US-ENT-07 · Discover directly from the buffer warning · 🟨 new

As a **plant keeper** I want to see matching suggestions immediately on "Replenishment needed".

Acceptance criteria:

- Besides "Fetch suggestions" (AI research, US-WUN-04) the buffer warning (US-WUN-02) offers the action "Discover for <zone>", which opens a deck with a filter on this zone.
- If the catalog does not suffice for the zone (fewer candidates than the buffer after filters), the view says so and offers the AI research or "Propose species" (US-BES-01). Newly researched species go via the catalog (US-POK-02), not past it.
- Given a zone deck that has no card, then the view is one empty state (no amber notice above it) with the title "Keine Vorschläge für <zone name>" and one line with the true cause: "Im Katalog passt noch keine Art zu <zone name>." when the catalog holds no species of this light zone (reason `zone_catalog_empty`), or "Du hast alle passenden Arten schon entschieden." when the account has decided every species of the zone (reason `zone_all_decided`). Both reasons differ from `all_decided` of a deck without a zone filter.
- Given that empty zone deck, then the filled action "Art vorschlagen" opens the proposal form of the catalog at once with the zone as the light zone of the proposal (`/discover?view=catalog&sheet=propose&zone=<n>`), and the plain action "Alle Vorschläge zeigen" opens the deck without the zone filter (`/discover?view=suggestions`).
- Given a zone deck with cards but fewer than the buffer, then one plain line (not amber, no second action text) says how many species of the zone are left, and the link "Art vorschlagen" opens the proposal form with the zone prefilled.
- Given the address `/discover?view=suggestions&zone=1` (a zone outside 2 to 4), then the view shows the plain deck without a zone line and asks the server for no zone (only a typed address reaches it).

Assumptions, decided by the PO (revisable): the warning offers one button "Entdecken für <zone>" per zone below the buffer; it opens Discover at `/discover?view=suggestions&zone=<n>` (n = zone number 2 to 4, the n-th zone of the account, as in US-ENT-03). `GET /discover/suggestions` takes the same `zone` parameter (anything but 2 to 4 is `input.invalid`) and answers `zoneFilter` with the zone, its name, the number of candidates of the zone and, if that number is below the account's buffer (US-WUN-02, default 2), a `shortfall` with the text and the next action. The filter keeps species whose catalog light zone equals the zone; exploration picks of other zones are left out; a species without a known zone is not shown as fitting (P-08). The view names the zone and, while the zone has cards, shows the shortfall as one plain line (the text says how many species are left and has no buffer number) with the link "Art vorschlagen" (US-BES-01; newly proposed species go through the catalog and its review, US-POK-02). A zone deck without a card has the reason `zone_catalog_empty` when no species of the zone is in the catalog, else `zone_all_decided`; a later deck of a zone that still has candidates keeps `deck_exhausted`. The proposal form takes the zone from `&zone=<n>` of its address and starts with it as "Standard-Lichtzone", which opens "Mehr Angaben" (P-10); the keeper can change or clear it. On "Heute" each buffer warning of a zone with an undecided species has this action itself, as "Entdecken" with the accessible name "Entdecken für Zone <n>" (US-WUN-02, owner refinement 2026-12-21, issue 3063). Not built yet: the "Fetch suggestions" (AI research, US-WUN-04) offer in the shortfall, because that story does not exist; the other keeper filters of US-ENT-02.

### US-ENT-08 · Suggestions via the AI client · 🟨 new

As a **plant keeper** I want to be able to ask "What fits me next?" and get the same suggestions as in the view.

Acceptance criteria:

- The AI client calls the operation `suggestions` and reproduces order and reasons; it does not assess itself (KI-R1, KI-R2).
- "Yes" or "No" in the conversation calls `decide` (right "write", otherwise draft), with the same effect as US-ENT-04.
- If the client adds knowledge about the species, it marks what does not come from the catalog (KI-R5).
- Discover works completely without AI (FR-KI-05).

Built (assumption, decided by the PO): `GET /mcp/discover/suggestions` (read) and `POST /mcp/discover/decisions` (with "write" at once through `discover.decide`, with "create drafts" as a draft `discover_decision` the keeper adopts; "Later" writes nothing). Still open: the marking of the client's own knowledge (KI-R5) and the tool that exposes the undo of US-ENT-04 (`discover.undo` exists, no tool yet). The earlier gap note follows for history. Gap, noted by the PO assistant (US-ENT-08 not started): the operations `suggestions` (`GET /discover/suggestions`) and `decide` (`POST /discover/decisions`) exist and run without AI (FR-KI-05), so the part that needs no AI client is in place. Missing and blocked by the AI access (release R4): the connection of the client (US-KI-07, E-04), the tool definitions that expose both operations to it, the right model "write, otherwise draft" for `decide` (US-KI-09) and the marking of knowledge that does not come from the catalog (KI-R5).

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

- Given a deck with at least three cards left, then the top card and up to two cards below it are visible as a stack: each lower card is a little smaller and offset downwards (starting values: 4 percent smaller and 8 px lower per level, assumption), so the depth and the rest of the deck are visible at a glance; with fewer cards left the stack shows only those. A line "Karte n von m" names the position in text (P-09, NFR-13). Target (US-ENT-12, web, second PR): this line goes; the stack shows no position count, and the summary break of US-ENT-12 stands in its place.
- Given a card is dragged, then the card below grows towards full size with the strength of the drag, and springs back with the top card when the drag ends below the threshold (US-ENT-01).
- Given a drag ends past the threshold, then the card leaves along the direction and speed of the release (a throw to the upper right leaves to the upper right), the decision is still the one of the dominant direction (right Yes, left No, up or down Later, US-ENT-01), and the card below moves up to the top in the same motion.
- Given "Rückgängig" after a Yes or a No (US-ENT-04), then the card comes back onto the stack from the side it left and the stack moves down by one level; with motion reduced it is back at once.
- Given the deck has the focus (the card or one of its buttons), then the arrow keys decide: right is Yes, left is No, up or down is Later, and Backspace is "Rückgängig" where the button is offered; the keys act only inside the deck, never while the focus is in a text field, and they are listed in the shortcut overview of the view (US-QS-11). They are local keys of the deck, not global shortcuts, so they do not enter the global register that refuses arrow keys and Backspace.
- Given buttons, keys or a swipe, then each leads to the same decision and the same animation (US-ENT-01), and the buttons No, Later and Yes always stay visible as tap targets of at least 44 px (US-QS-07, NFR-13); "Rückgängig" is a tap target of at least 44 px while its result line stands (US-ENT-01).
- Given reduced motion (device or "Bewegung aus", US-QS-33), then the stack shows its depth as a still picture, the card does not follow the finger, does not tilt and does not fly; a swipe past the threshold, a button or a key decides as before, the stamp of the decision shows for a short moment (starting value 300 ms, assumption) and the next card stands in place at once (US-ENT-01).
- Given any of these ways, then the decision is written only through the operations `discover.decide` and `discover.undo` (US-ENT-04); the stack adds no second write path (P-03), stores nothing of its own, and a refused write puts the card back with the error text (P-10).
- Given the cards below the top card, then they are hidden from assistive technology and not focusable (US-ENT-01); a screen reader hears only the top card, its position "Karte n von m" and the result of each decision (US-QS-10). Target (US-ENT-12, web, second PR): without the position count, the screen reader hears the top card and the result of each decision.
- Given the deck view at 360 × 640 px, then stack, reasons and the decision row fit the screen as in US-QS-21; the stack takes no more height than the single card took before.

Assumptions, decided by the PO (revisable): two visible levels below the top card; offsets and timings are starting values to be tuned in a test with the start users; the code for the motion loads only with the suggestions (US-QS-14, ADR 0011).

State of implementation (🟨): the shared `SwipeCard` shows up to two levels below the top card (`depth`, 4 percent and 8 px per level, inside the height of the single card), the card below grows with the drag, a throw leaves along the line of the release with a flight time that follows a flick (at least 120 ms, at most 200 ms, starting values, assumption), a card taken back with "Rückgängig" comes in from the side it left, and under reduced motion the stack stays still and the stamp shows for 300 ms. The deck reads "Karte n von m", tells each result to a screen reader through the announcer, and takes the arrow keys and Backspace while it has the focus; the shortcut overview lists them in a section "In dieser Ansicht" (`useViewKeys`). Writes stay `discover.decide` and `discover.undo`. Swap matching (US-TAU-02) uses the same card and gets the same motion. The decision row is built as a toolbar after the card and the honesty line: in a tall window (from 30 rem of height) it is pinned above the tab bar on the bar's real height, below that height it stays in the flow (owner decision 2026-12-04, SG-LIST-02, issue 2777). The page scrolls as one view (issue 2791) and the card is as high as its content, so the lower cards (8 and 16 px below the top card) lie inside the height of the single card, above the row. Open: a check of the page story in a browser (360 × 640 and 390 × 844) that the depth of the stack shows above the row on a phone; the one-screen run is still to do.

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

### US-ENT-12 · Swipe through one continuous stack with breaks · 🟨 new

As a **plant keeper** I want the suggestions of a day to lie as one continuous stack, with a natural break after about ten decisions and an honest end, so that deciding feels like one pile and not like decks I count, and the suggestions do not turn into an endless feed.

Context: the decks of ten (US-ENT-01, US-ENT-06) show "Karte n von 10" and "New deck" and end after each ten cards. The stack keeps the same cards and the same order rules (FR-ENT-05): it is the blocks of the decks of one local day, one after another. The deck mode of `GET /discover/suggestions` keeps its contract (US-ENT-07, US-ENT-08).

Acceptance criteria:

- Given the keeper opens Discover on a local day, when the stack is read, then its order is fixed for the account and the local day: its first 10 cards equal the first deck of that day, its next 10 cards equal the second deck, and so on (US-ENT-06).
- Given a decision of today, when the stack is read again, then the decided card leaves the stack and no other card changes its place within the day. Today's decisions do not move the preferences of US-ENT-05 either, so they change the order from the next local day on (lead, to confirm).
- Given the stack is read by page, when the client asks with `limit` (1 to 10, default 3) and the `cursor` of the page before, then the page holds `limit` cards in the order of the stack, and the answer names the cursor of the next page. A page is shorter only at the end of the stack; a species that is no longer a candidate (decided, bought, wished or caught) takes no room (starting value 3, the buffer of upcoming cards).
- Given the web shows the stack (Target, web, second PR), when the keeper decides a card, then the next card is already there, because the client reads the next page before the keeper needs it.
- Given the last page of the stack holds the last card, when the page is full to `limit`, then its next cursor is null too: the client knows that the stack is over without asking again.
- Given a cursor of another local day, when the stack is read with it, then the stack starts again at its first card of the new day, and yesterday's position does not carry over.
- Given a zone filter (US-ENT-07), when the stack is read, then it holds only the species of that zone and its cursor names the zone. A cursor of another zone, or a cursor without a zone when the stack has a zone filter, starts the stack at its first card (assumption, decided here).
- Given the keeper leaves a card as "Später", when the stack has gone through its order once, then the card comes back exactly once, in the second walk, and is not offered a third time (lead, to confirm).
- Given the stack has gone through its order twice, then the stack ends. Given candidates remain (the catalog still holds species the account has not decided on), then the empty answer names the reason `stream_end` with the text "Du hast alle passenden Arten gesehen." and the next action "Schlage eine neue Art für den Katalog vor." (P-09; the text is lead, to confirm).
- Given no candidate is left (everything owned, decided or wished), or the zone has none, then the empty state is the one of US-ENT-01 and US-ENT-07 (`all_decided`, `zone_catalog_empty`, `zone_all_decided`), as before.
- Given about 10 decisions since the last break (starting value), when the keeper continues, then one summary card stands in the stack with the counts of the decisions since the break, for example "8 angesehen · 3 auf der Wunschliste", with "Weiter" (the next cards) and "Fertig für heute" (the end of today's stack). There is no endless feed (Target, web, second PR).
- Given the stack in the web (Target, second PR), then no "Karte n von 10" is shown, and a screen reader hears the card and the result of each decision (US-ENT-10).
- Given a `cursor` or a `limit` that is not valid (a limit outside 1 to 10, a cursor not in the form of the answer), then the answer is 400 `input.invalid` naming that field. Given `deck` together with `limit` or `cursor`, then the answer is 400 `input.invalid` naming `deck`. Given neither `limit` nor `cursor`, then the deck mode answers as before.
- Given two accounts, when each reads its stack, then each stack is its own: the decisions of the other account change neither its order nor its pages (P-04).
- Given a card that the stack handed out (of a later block, or of the second walk), when the keeper decides it, then `discover.decide` accepts it, because the stack and the decision read the same candidates (US-ENT-04).
- Given "Rückgängig" takes back the last Yes or No (US-ENT-04), then the card returns to the stack at its place in the order of the day, and the decision no longer counts as today's.
- Given the AI client reads the stack (US-ENT-08), then the tool `get_discover_suggestions` takes the optional `limit` and `cursor` with the same rules; the tool stays of class `read`, and `timeZone` stays its only required argument.

Assumptions, decided by the PO (revisable): the cursor is a plain text `<day>.<zone or ->.<position>` (for example `2026-12-23.-.3`), so the client keeps it as text and no encoding is needed; the zone is part of the cursor, so a zone filter resumes at its own position; the default page size is 3 (the buffer, starting value). A decided card does not hold a place of its own: it is skipped where it stands, and undo brings it back there.

Changes during the day (lead, to confirm): a plant added or moved between zones during the day can reorder the cards not yet seen, because the zone stock enters the order. The client dedupes by species, so no card shows twice on screen. A wish deleted today whose creation day is earlier moves its species back into the order and can shift the cards after it; until a rule for it is decided, the order of the day is kept only for wishes and catches of the day itself.

State of implementation (core and API, issue 2067 part 1): built. The core holds the stack (`suggestionStream`) and the request rules (`streamRequestOf`): one order per account and local day, made of the blocks of the deck mode (`exploringDeckOf`), without the wishes that joined the day in the order and in the preferences (today's Yes and No decisions, and the plant wishes created today in the request's zone from any source; a species caught today counts as missing), walked twice, and read live, so a card decided elsewhere is skipped where it stands. The one new port is `decisions.addedOn(userId, date, timeZone)`, implemented in db (`DecisionsPostgres.addedOn`). The API serves the stack on `GET /discover/suggestions` with `limit` and `cursor` (the same route), on `GET /mcp/discover/suggestions` and in the MCP tool `get_discover_suggestions`. No table, no migration, no new route. Target, web, second pull request of issue 2067: the summary break, the read-ahead of the next page, the removal of "Karte n von 10" and of "New deck", and the end of the stack in the view are not built; until then the deck view shows the decks as before.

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

### DM-ENT-03 Discover settings (per account)

`Deck size` (starting value 10: the block of the deck mode and of the stream, US-ENT-12), `Exploration per deck` (starting value 2 of 10 cards), `Stream page` (`limit` of the stream, default 3, 1 to 10, the buffer of upcoming cards), `Summary break` (about 10 decisions, starting value, web, US-ENT-12), `Highest difficulty` (empty), `Pet-safe` (off), `Growth forms` (empty = all, US-ENT-11). Starting values are assumptions and readjustable.

## Requirements

| ID        | Requirement                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | Status          |
| --------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------- |
| FR-ENT-01 | Selection, scoring, reasons and preferences are pure domain logic without I/O with tests (P-02, P-06). View, AI client and later clients use the same logic.                                                                                                                                                                                                                                                                                                                                                  | ⬜              |
| FR-ENT-02 | **Scoring** per candidate = product of the preference factors (US-ENT-05) × sum of the shares: **space** (zone with few specimens, US-LIC-02), **proximity to what thrives** (same genus > family > order as a specimen that thrives; same zone; matching attributes from DM-ENT-01), **Pokédex** (new family/order or missing species of an open milestone, US-POK-11), **growth** (difficulty at most one level above the hardest that thrives). Weights are starting values (assumption) and configurable. | ⬜              |
| FR-ENT-03 | Proximity to specimens that **struggle** gives no bonus. Without measurement data a specimen counts only as ownership, not as success. No comparison with species averages (P-08).                                                                                                                                                                                                                                                                                                                            | ⬜              |
| FR-ENT-04 | Unknown attributes act neutrally: no bonus, no deduction, visible as "unknown".                                                                                                                                                                                                                                                                                                                                                                                                                               | ⬜              |
| FR-ENT-05 | Same data, same local date and same deck number yield the same deck in the same order; the day's stream (US-ENT-12) yields the same order and the same page for the same cursor.                                                                                                                                                                                                                                                                                                                              | ⬜              |
| FR-ENT-06 | No percentage, no "match", no fit stars: the scoring only orders, reasons are displayed (P-08).                                                                                                                                                                                                                                                                                                                                                                                                               | ⬜              |
| FR-ENT-07 | **Social:** a chip "<friend> offers it" appears if a friend has the species in the swap exchange (US-SOZ-09). Suggestions from the behavior of other users ("keepers like you like …") are excluded until there is a minimum count and displayed sample size (non-goals in `16`).                                                                                                                                                                                                                             | ⬜              |
| FR-ENT-08 | Decisions are private like the wishlist (FR-WUN-07). Friends see neither yes nor no.                                                                                                                                                                                                                                                                                                                                                                                                                          | ⬜              |
| FR-ENT-09 | Out of scope: endless feed, notifications about new suggestions, affiliate/shop links, machine learning beyond the factors from US-ENT-05, species outside the catalog.                                                                                                                                                                                                                                                                                                                                       | ⬜ (deliberate) |

## Open questions

1. **Attributes first:** which fields from DM-ENT-01 are enriched first? Proposal: humidity and toxic to pets, because they prevent the most wrong purchases. Who researches: operator batch, AI with review status, or both?
2. **Deck size and exploration share:** 10 and 2 as a start; readjust after a few weeks of use?
3. **Shop/nursery partners** (stage 2/3 in `13-Business-Case.md`) stay out of Discover (FR-ENT-09). Should this be decided anew later?

## Risks

| Risk                                                                                           | Countermeasure                                                                                                              |
| ---------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| The catalog is too small (prototype: 215 species); after a few decks everything is decided.    | Catalog build-out (US-POK-02, target 600+) is a precondition for lasting fun; US-ENT-01 says honestly when nothing is left. |
| Attributes without source or wrong (especially toxicity) lead to bad or dangerous suggestions. | Source mandatory, review status, unknown stays neutral (FR-ENT-04), no AI statement as fact.                                |
| Few measurement data make "thrives" thin, especially for new accounts.                         | The shares space and Pokédex work without measurement data; the proximity share grows with the measurements.                |
| Swiping becomes distraction instead of decision.                                               | Limited deck, no endless feed, no notification (FR-ENT-09).                                                                 |
