# 10 – Epic SOZ: Social (Friends, Feed, Swapping)

Goal: collecting and caring become shared. The plant keeper sees what friends have newly collected and can swap plants and cuttings without their collection becoming public.

Replacement: replaces `../prototype/11-social.md`. Dropped: the "hub" as a separate exchange layer and the requirement that the vault stay the source of truth. In the app friends, sharing settings and swaps are **built-in functions** on shared data storage. That simplifies the handover considerably (one transaction instead of reconciling two vaults).

## Terms

| Term            | Meaning                                                                                                          |
| --------------- | ---------------------------------------------------------------------------------------------------------------- |
| Friend          | Another keeper with a **confirmed** friendship (mutual).                                                         |
| Sharing setting | Per specimen: `private` (default) or `friends`.                                                                  |
| Offer           | Specimen or cutting that a keeper offers to friends for swapping or giving away.                                 |
| Swap            | Process request → acceptance → handover. Giving away without a counterpart ("gifting") is a swap without return. |
| Provenance      | Note on the recipient's specimen: from whom, when.                                                               |

## User stories

### US-SOZ-01 · Request a friendship · 🟨 new

Acceptance criteria:

- "Invite friend" creates a personal invitation link and its code. I share the link through the system share sheet of my device, or I copy it; I pass the code on outside the app (criteria IL-1 to IL-17 below).
- If someone redeems it (with or without an existing account), a request with the display name arrives at the inviter. Not yet a friendship.
- A link and its code are single-use and expire after 7 days; expired or used codes are clearly rejected.
- No self-invitation; a duplicate request creates no second one.
- There is no open user search; friends find each other only via invitation (FR-SOZ-08).

Assumptions, decided by the PO (revisable):

- A friend code is 24 characters of the same code alphabet as the access invitation (US-ACC-05), shown in groups of four and typed case-insensitively. It is not an access invitation: it needs an existing account, and with registration by invitation switched on the newcomer first needs an access invitation.
- A refused redemption (own code, request or friendship with the person exists in either direction) does not use the code up. Redeeming the same code again as the same account returns the existing request and writes nothing.
- Unknown, used and expired codes are rejected with their own error (`friend.unknown_code`, `friend.code_used`, `friend.code_expired`); unlike the access invitation this reveals nothing worth protecting, because the person holds the code.
- Both sides store the display name of the other side at the time of the request; a side without a display name is stored as unknown (P-08). After an ended friendship a new request is allowed and reuses the stored rows.
- Open requests are visible only to their two sides, with the display name and nothing else (P-04, P-05). The number of open codes per account is not limited yet (assumption: no abuse expected; revisit with US-SOZ-12).
- Order of the page "Freunde" (assumption, decided by the PO, revisable, #899): the next action comes first (P-09). "Freund einladen" and "Code eingeben" stand before the feed, the requests and the friends list; the privacy text is one short sentence ("Alles ist privat, bis du es freigibst.") with the details folded below it.

Invitation link rules: the inviter shares an invitation link through the system share sheet. Where the device has no share sheet, the app offers to copy the link. Each link is personal and works once. An unused link expires after 7 days. The inviter confirms the new friend before anything is visible (P-05). Entering a code stays: the 24-character code stays valid, and the link carries the same single-use code. Tests carry the story ID and the label of the criterion, for example "US-SOZ-01 IL-6".

- **IL-1 One invitation, one link.** Given a signed-in keeper with the social feature on, when the keeper opens the tab "Einladen" and creates an invitation, then the system creates one friend code by the existing rules (24 characters, valid 7 days, only its hash stored). The app builds one link from the app address and this code. The app also shows the code in groups of four, so a person can type it. Each new invitation has a new code and a new link.
- **IL-2 Code outside the server's view.** Given a link, then it carries the code only in the fragment of the address (the part after `#`). A browser does not send the fragment to a server and does not put it in a referrer. The path and the query of the link hold no code.
- **IL-3 Share sheet.** Given the device has a system share sheet, when the keeper chooses to share, then the app opens the share sheet with the link. When the share completes, then the layer keeps the link and the code visible and names the end of validity as a date (SG-FMT-01).
- **IL-4 Cancel is no error.** Given the share sheet is open, when the keeper closes it without sharing, then the app shows no error. The link, the code and the actions "share" and "copy" stay in the layer (P-10). The invitation stays valid. Given the share sheet fails for another reason, then the app says so in place and offers to copy the link (P-09, P-10).
- **IL-5 Copy fallback.** Given the device has no system share sheet, then the app offers "copy the link" in its place. When the copy succeeds, then the app confirms it in place (SG-FEED-01). When the copy fails, then the app says so and keeps the link visible and selectable, so the keeper can copy it by hand (P-10).
- **IL-6 Opening a link, signed in.** Given a signed-in keeper with a confirmed email opens a link, then the app opens the layer "Freund hinzufügen" at the tab "Code eingeben" with the code filled in. The app removes the fragment from the address and from the browser history entry before it sends any request. Opening alone redeems nothing: the person sends the request with the existing button. A link that arrives while the field already holds text never overwrites it: the app ignores that link, keeps nothing of it and takes its fragment off the address.
- **IL-7 Opening a link, signed out.** Given a person who is not signed in opens a link, then the app keeps the code on this device for this browser session only. The app removes the fragment from the address and sends the person to sign-in. When the sign-in succeeds, then the app opens the same tab with the code filled in, as in IL-6. Given registration by invitation is on and the person has no account, then the person first creates the account with an access invitation (US-ACC-05), and then the tab opens. Given the email is not confirmed yet, then the app shows that state (US-ACC-01), keeps the code and opens the tab after the confirmation in the same session.
- **IL-8 The kept code goes.** Given the app keeps a code from a link, when the person sends the request, the redemption is refused, the person clears the field or the browser session ends, then the app deletes the kept code. A send that gets no judgement of the code (no connection, no sign-in, a server error, the limit of IL-15) keeps the kept code, so the person can try again. The app never sends the kept code to the server except in the redemption request.
- **IL-9 No leak of the code.** Given a link was opened and redeemed, then the code is in no address the server received, in no referrer, in no log line and in no error report. The app takes the fragment off the address bar and off the history entry of this tab (`history.replaceState`) before it sends any request. The browser may keep the full link, with its fragment, in its global history and in its address suggestions, and the app cannot delete that. The protection is the single use of the code, its expiry after 7 days and the confirmation by the inviter (IL-17). The redemption sends the code only in the body of the request. The server never writes the code or its hash into a log.
- **IL-10 Single use.** Given a link that was redeemed, when another account redeems the link or types its code, then the system refuses it with `friend.code_used` and creates no request. When the same account redeems it again, then the system returns the existing request and writes nothing (unchanged rule above).
- **IL-11 Expiry.** Given a link that is unused 7 days after its creation, when someone redeems it, then the system refuses it with `friend.code_expired` and creates no request. The 7 days count from the instant the system created the code.
- **IL-12 Refusals.** Given a link or a typed code, then the system refuses an unknown or malformed code with 404 `friend.unknown_code`, a used code with 409 `friend.code_used` and an expired code with 409 `friend.code_expired`. The field shows the German text of the code (FR-QG-11) and the next step: ask the inviter for a new link (P-09). No refusal names the inviter or any other person.
- **IL-13 No self-invitation.** Given a keeper opens their own link, when they send the request, then the system refuses it with 409 `friend.own_code`. The code stays unused.
- **IL-14 No duplicate request.** Given a request or a friendship between the two persons exists in either direction, when one of them redeems a link of the other, then the system refuses it with 409 `friend.already_linked`, creates no second request and leaves the code unused.
- **IL-15 Limit on redeeming.** Given a subject that has made 5 redemption attempts (link or typed code) in the last minute, when it makes a sixth, then it gets 429 `request.rate_limited` with `Retry-After` in seconds. The system does not ask the database, and the code stays unused. The same 429 applies to the 21st attempt from one address in a minute. The limits and the counting are the ones of US-ACC-05 (starting values, assumption). The attempts to redeem a friend code and the attempts to redeem an access code count separately: each has its own counters.
- **IL-16 No guessing, no lookup.** Given the code of a link, then it has 120 random bits, and the system stores only its hash and compares hashes. There is no route that tells anything about a code or its inviter before the redemption: no preview, no check without a redemption.
- **IL-17 Confirmation by the inviter.** Given a redemption succeeds, then the inviter sees an open request with the display name of the new person only ("unknown" without a display name, P-08). The new person sees the display name of the inviter only. Neither side sees a collection, a feed, a photo or an offer of the other until the inviter accepts (US-SOZ-02, P-05). Given the inviter declines, then nothing becomes visible.

Assumptions of the invitation link, decided by the PO deputy (revisable, not decided by the owner):

- The owner decided only the rules in the paragraph above the criteria. The PO deputy decided these details: the fragment (IL-2), the explicit send (IL-6), the kept code and its deletion (IL-7, IL-8), the refusal codes for a link (IL-12) and the limit on redeeming (IL-15).
- "Personal" means one link per invitation: the inviter names no receiver in advance, because there is no user search (FR-SOZ-08). If a link reaches another person, the confirmation of IL-17 protects the inviter.
- A link refusal tells which case it is (unknown, used, expired), as for a typed code. The person holds the link, and a used or expired code tells nothing about a person. The limit of IL-15 bounds the database work of an attempt.
- Opening a link never redeems it by itself (IL-6). A link preview of a messenger or a prefetch then creates no request, and the person sees what they send.
- If the keeper closes the layer without sharing or copying, the unused invitation expires after 7 days. Nothing else happens; the keeper creates a new invitation.
- Given the social feature is off or still locked (P-12, US-ONB-05), when a person opens a link, then the app shows the existing page for an off or locked function with its way on (P-09) and redeems nothing. The kept code of IL-7 follows IL-8, so it applies again if the person switches the feature on in the same session.
- The share sheet gets the link, a title and one short text. The text names the end of validity as the local calendar date of the keeper in the long form ("13. Oktober 2026"); the layer names it as "13.10.2026" (SG-FMT-01).

State of implementation: built (issue 2441); the owner approved the German wording. The tab "Einladen" creates the invitation and shows its link as a read-only field and its code in groups of four, with "Einmal gültig, bis <Datum>." (IL-1, IL-2). "Link teilen" opens the share sheet with a title, one short text and the link; where the device has none, "Link kopieren" is the one action; a closed sheet is no error, a failed share offers the copy, and a failed copy selects the link (IL-3 to IL-5). `web/src/shared/platform/browser/friend-link.ts` takes the code off the address and the history entry before any request and keeps it for the browser session only; the layer then opens at "Code eingeben" with the code filled in and sends nothing; the welcome page and the page for the access invitation say that the link stays; `HomeRedirect` leads to "Freunde" after a sign-in that returns to the start page; the kept code goes when the request is sent or refused, when the field is cleared and at sign-out (IL-6 to IL-9). `POST /friends/requests` has the limit on redeeming (`redeemGuard`, IL-15); the codes `friend.unknown_code`, `friend.code_used`, `friend.code_expired`, `friend.own_code` and `friend.already_linked` exist with their texts (IL-10 to IL-14); no route looks up a code (IL-16); the request shows the display name only (IL-17). Every criterion has tests named "US-SOZ-01 IL-n". Not yet (why this story stays 🟨): the manual test protocol on real devices is missing (share sheet of a phone, a real sign-in and registration round trip, the confirmation mail). A code kept while the email address is unconfirmed is lost when the confirmation mail opens in another tab, because the session storage of a browser belongs to one tab.

### US-SOZ-02 · Answer a friendship request · 🟨 new

Acceptance criteria:

- Open requests appear in the app and as a notification (US-SOZ-12).
- Accepting makes the friendship effective on both sides. Declining discards silently; the other side learns only "not accepted".
- Before acceptance only the display name is visible, no collection.

Assumptions, decided by the PO (revisable):

- Declining sets both sides to `declined`. The decliner's list shows nothing of it; the sender sees "Nicht angenommen" next to the name, with no reason and no time. The entry stays until the sender gets a new request accepted or declined with a new code (a new code replaces it); a way to dismiss it comes with US-SOZ-03.
- Only the receiver of a request can answer. An id that is unknown, belongs to another account or to a request the caller sent answers `friend.request_not_found`, so existence does not leak (P-04).
- Answering twice the same way writes nothing; answering the other way afterwards is refused with `friend.request_answered` (no taking back an answer; ending a friendship is US-SOZ-03).
- Accepting stores the same start time on both rows; there is no accept-timeout and no limit of open requests.
- The page "Freunde" (navigation entry, path `/friends`) combines US-SOZ-01 and US-SOZ-02: open requests, confirmed friends (name and since when only), invite with a link and its code (US-SOZ-01 IL-1 to IL-5), enter a code. It shows no collection data and no counts against each other (P-05, FR-SOZ-11).
- The notification about an open request is US-SOZ-12 and not part of this story.

### US-SOZ-03 · Manage friends and end a friendship · 🟨 new

Acceptance criteria:

- "Friends": list with display name, start, number of shared caught species.
- Ending immediately withdraws collection, feed and offers from both sides. Own data and completed swaps (incl. provenance) remain.
- Open swap requests with the person are canceled (`canceled`). The other side is not actively notified.

Assumptions, decided by the PO (revisable):

- "Number of shared caught species" counts the species the friend has shared with me (US-SOZ-04) that I have caught too. Only shared specimens can be counted, so the number comes with US-SOZ-04; until then the list shows name and start only. It is shown as a plain number next to the name, never as a ranking or a comparison between friends (FR-SOZ-11); a friend who shares nothing shows "unknown", not 0 (P-08).
- Either side can end a confirmed friendship; both rows become `ended` in one transaction and keep the start and the stored display names. Only a confirmed friendship can be ended; ending twice writes nothing; an id that is unknown, foreign or still a request is `friend.not_found` (P-04).
- Ending withdraws everything that is visible only between friends from both sides at once: what a friend sees is always read through a confirmed friendship (P-05), so no data has to be deleted. The screen asks first and says what happens, including that what was already delivered cannot be retrieved (P-10). The other side is not notified and no longer finds the person in its list.
- A new request with a new code can restart an ended friendship; the old sharing settings do not come back by themselves (they are per specimen and checked against the friendship each time).
- Canceling open swap requests with the person belongs to the swap module (US-SOZ-10) and is checked there against the friendship status; it does not exist yet.

### US-SOZ-04 · Decide what friends see · 🟨 new

Acceptance criteria:

- Per specimen: `Share = private | friends` (default private) and `Share_Photos = on | off`.
- Private means: not in the collection, not in the feed, not in friends' counts.
- At most the following are shared: species (Latin + German), specimen name, caught date, status (cutting yes/no), the latest photo (only with `Share_Photos`). **Never** shared: location, measurement notes, treatments, markers, prices, wishlist, financial data.
- A global switch "Everything private" suspends all sharing settings without deleting them.
- Withdrawing takes effect immediately for future retrievals. What has already been delivered cannot be retrieved (note in the dialog).
- Bulk action: "Share all specimens of this species".
- A specimen of a species that is still a private proposal (FR-BES-11) can be shared. Friends see its species as unknown and the fixed text "unbekannte Art" as its name, never the stored name (the proposal's species name) and never the marker.
- A swap request (US-SOZ-09) shows the other keeper only the species name; a keeper's own row keeps the keeper's own species. Tests carry the story ID and the label of the criterion, for example "US-SOZ-04 SN-2":
  - **SN-1 Offer.** Given an offer whose specimen has an approved species (`curated` or `reviewed`), when a friend requests it, then both rows of the swap carry the Latin and German name of the species and nothing of the specimen: never its stored name, never its marker. Given its species is a private proposal (also a rejected or merged one), then the recipient's row carries no species name ("Art unbekannt", P-08), and the giver's own row keeps the real names, so the giver's own card still shows its species.
  - **SN-2 Counter-offer.** Given a counter-offer with a specimen of mine, when I request an offer, then the giver's row shows the display name of its species (the German name, else the Latin name, without a marker), never the stored name. Given its species is not approved (a private proposal, a rejected or merged one, or a species that is gone), then the giver's row shows the fixed text "unbekannte Art" (as for a friend's view of such a specimen). My own row names the species of my counter-offer in both cases, without the marker.
  - **SN-3 Every output.** Given a swap, when either keeper reads the list of swaps, the history, the card with its provenance or the feed, then none of them holds a stored specimen name, a marker or the name of a private proposal of the other keeper. No stored column of either row holds a stored specimen name or a marker.
  - **SN-4 Existing rows.** Given swap rows that an earlier version wrote, when the migrations `0002_swap_request_names.sql` and `0003_swap_request_own_names.sql` have run, then every recipient's row whose species is not approved or cannot be shown to be approved (offer, specimen or species gone) has no species names; a giver's row has the names of its own offered species (a row whose offer, specimen or species is gone has none). Each counter-offer name is as in SN-2 (the giver's row: approved display name or "unbekannte Art"; the recipient's row: the display name of its own species) and "unbekannte Art" where the counter specimen is gone. A counter-offer that the giver cleared with a proposal stays empty. No row holds a stored specimen name or a marker.

Assumptions, decided by the PO (revisable):

- A row in `sharing` means "shared with friends"; no row means private. Every specimen is private by default and nothing is written for that. `Share_Photos` is stored with the row (default off) and is off for a private specimen; withdrawing deletes the row, so the photo choice has to be made again when sharing again. The page offers the switch with US-SOZ-14.
- Friends read a shared specimen only through a confirmed friendship, checked in the database on every retrieval (`friend_shares()`): ending a friendship (US-SOZ-03) withdraws everything at once and deletes nothing; a new friendship does not bring old settings back by itself but they apply again, because the rows were never deleted (the owner can withdraw them first). A friend who shares nothing and a stranger look the same: an empty list (P-05).
- The global switch "Everything private" (profile, US-ACC-02) is applied when friends read: while it is on, friends see nothing; the sharing rows stay and apply again when it is switched off.
- What a friend gets is a whitelist: species (Latin and German name, only of approved catalog species: a private proposal stays unknown), the specimen name (the fixed text "unbekannte Art" while the species is a private proposal, with or without a marker), caught date, cutting yes/no, the photo flag and, with `Share_Photos`, the version of the photo (`photo`; the photo itself is read through its own route, see below). The app tells this list in one text (`shared.fields` in `social.de.json`: "Art, Name, Fangdatum, ob es ein Steckling ist und wann er eingetopft wurde"; the repot day reaches friends as the feed event of US-SOZ-05), used by the help, the question of "Alle teilen" and a friend's collection; a contract test holds it to `SharedSpecimen` (QG-D2, SG-COPY-03, issue 2049). A friend never reads the stored specimen name: it is derived from the species name and the marker (DM-BES-03) and can be stale after a merge of a proposal (US-BES-10), so every shared specimen is shown under the name of its approved species alone; the marker is never shared. Archived specimens are never shown and cannot be shared; withdrawing them works.
- The photo a friend reads is the latest measurement photo of the specimen, the one the keeper's own plant card shows. It reaches a friend only as the version `photo` of the whitelist (`null` without `Share_Photos` or without a photo, P-08) and through `GET /friends/:id/shared/:specimenId/photo[?size=thumb]`, which asks the same database function `friend_shares()` as every read. Every refusal is one and the same 404 `sharing.photo_not_found`, so nothing leaks (P-05): not a friend, the specimen not shared, `Share_Photos` off, archived, "Everything private", no photo, an unknown id. The route takes no object name and no measurement id from the client; it reads the object of the owner. The answer is checked again on every use (`private, no-cache`, with an ETag), so withdrawing applies to the next retrieval. The keeper's preview reads the same photos through `GET /sharing/preview/:specimenId/photo`. The switch on the page is US-SOZ-14; until it ships, no photo reaches a friend.
- Only the keeper's own, active specimens can be shared; a foreign or unknown id is `specimen.not_found` (P-04). The bulk action shares every active specimen of the species in one transaction and answers how many it changed (0 is shown, not hidden, P-10).
- "Number of shared caught species" (US-SOZ-03) = species the friend shares with me that I have caught too (active specimens, compared by the Latin name); `null` = unknown when the friend shares nothing, never 0 by guess (P-08); shown as a plain number, no comparison between friends (FR-SOZ-11).
- Withdrawing takes effect for the next retrieval; the page says that what was already delivered cannot be retrieved. The consumers of the sharing (feed, counts in the feed, the collection view of a friend, US-SOZ-05 to US-SOZ-07) read it through `friendView` and do not exist yet; `GET /friends/:id/shared` is the one door they use.

Preview "So sehen Freunde dich". The sharing section ("Was Freunde sehen") of the page "Freunde" shows below its switches what friends see of me. It makes P-05 visible next to the switches (SG-CTRL-02). Tests carry the story ID and the label of the criterion, for example "US-SOZ-04 PV-3".

- **PV-1 One projection.** Given the keeper's own sharing rows, when the preview is read, then the system maps them to the friend's facts with the same function as the friend's read (`friendView`, `GET /friends/:id/shared`). There is no second projection. A field that a friend does not get never reaches the preview (P-05).
- **PV-2 Whitelist.** Given `GET /sharing/preview`, then the answer is `{ everythingPrivate, specimens }`. Each item carries exactly the keys of a friend's shared specimen without the repot day: id, Latin and German species name, name, caught date, cutting yes/no, photo flag and photo (the version of the photo, `null` unless `Share_Photos` is on and the specimen has a photo). A contract test checks the exact keys (QG-D2, test name "US-QG-05 QG-D2 …"). The repot day reaches friends as a feed event (US-SOZ-05), not as a fact of the specimen.
- **PV-3 Same facts as a friend.** Given a shared specimen with a marker, then the preview shows the name without the marker, as a friend sees it. Given a specimen of a private catalog proposal, then the species is unknown ("Art unbekannt") and the name is "unbekannte Art", with or without a marker, as for a friend (FR-BES-11). Given a specimen without a caught date, then the date reads "unbekannt" (P-08). The preview never shows the location, measurements, treatments, prices or the wishlist.
- **PV-4 Only what is shared.** Given private specimens and archived specimens, then the preview leaves them out. Given a shared specimen that the keeper archives, then it leaves the preview with the next read.
- **PV-5 Everything private.** Given the global switch "Everything private" is on (US-ACC-02), then `everythingPrivate` is `true` and `specimens` is empty. The preview shows its own state, different from "nothing shared": "Alles privat ist an: Freunde sehen nichts." (draft wording), with the way to the switch (P-09). The sharing rows stay (unchanged rule above).
- **PV-6 Nothing shared.** Given no shared, active specimen and "Everything private" off, then the preview shows the empty section of SG-STATE-01: one line "Du teilst noch nichts. Freunde sehen nichts." (draft wording) and one tinted action that leads to the switches above (P-09).
- **PV-7 Layout.** Given shared specimens, then the preview is one card below the switches, labelled as a preview, heading "So sehen Freunde dich" (wording from the benchmark). It holds one row per shared specimen, grouped by species as in a friend's collection view (US-SOZ-07). Each row shows the facts of PV-2: species (German and Latin), name, caught date, "Steckling" for a cutting and whether a photo is shared; the row shows that photo as its thumbnail and keeps the drawn placeholder where there is none. It is read-only: it has no switch, link or action of its own.
- **PV-8 Follows the switches.** Given a switch in the sharing section, when its save succeeds, then the page reads the preview again, and it shows the stored state. When the save is refused, then the preview stays as it was (P-10).
- **PV-9 Without friends.** Given a keeper with no confirmed friend, then the preview works the same. It shows what a friend would see. It reads no friendship and reveals nothing about friends.
- **PV-10 Own data only.** Given `GET /sharing/preview`, then it reads only the caller's account (P-04). The preview takes no account id as input. A failed load says so in the card; the switches stay usable (P-10).

Wording (SG-COPY): card label "Vorschau", heading "So sehen Freunde dich", empty line "Du teilst noch nichts. Freunde sehen nichts.", everything private "Alles privat ist an: Freunde sehen nichts.", photo flag "Foto geteilt", load error "Vorschau nicht geladen. Die Schalter funktionieren trotzdem."

Rules of the preview: the order of the species groups and rows is the order of a friend's collection view; the preview shows the photo a friend would get as the thumbnail of the row (issue 2665), read through `GET /sharing/preview/:specimenId/photo` by the rules of a friend's read, and the placeholder where `photo` is `null`; the preview is part of the social feature and is switched off with it (P-12).

### US-SOZ-05 · See which new plants friends have collected · 🟨 new

Acceptance criteria:

- Block "New among friends": events, newest first, per event: friend, species, date, photo if applicable, type.
- Types: **New species caught** (the species was not yet in the friend's Pokédex), **New specimen**, **New cutting**, **Potted**, **Swapped** (only if I am involved or both parties are my friends).
- Only specimens with `Share = friends` create events. The date is `Caught_At`, otherwise "unknown" (never guessed, P-08).
- Sharing an old specimen creates **no** event "new today", but carries its actual date.
- Events are summarized by species, friend and day ("N specimens").
- Default period 30 days. Filters: by friend, only "New species".

Assumptions, decided by the PO (revisable):

- The feed is derived on every request from what friends share (`friendView`), never stored (P-01, DM-SOZ-04): so it exists only through a confirmed friendship, never while a friend has "Everything private" on, and never shows a private specimen. It reads no table of another module.
- "New species caught" is judged by what the friend shares: a species is new on the earliest dated day among the shared specimens of that species, because the rest of the friend's collection is private. A species that is unknown to friends (a private catalog proposal) is never "new species". Precedence of the types: a cutting is "New cutting", the first specimens of a species "New species", every other one "New specimen".
- "Potted" and "Swapped" (assumption, decided by the PO): "Potted" is the repot day of a shared specimen. The repot operation records the keeper's local calendar day in `specimen.repotted_at` (migration 0047; the client sends the time zone, NFR-08); a repot without a known day, or one before this change, adds no event (P-08). The event is dated that day and summarized per species and day. "Swapped" is a handed-over swap (US-SOZ-11) the viewer took part in with a **current friend**: the port `SwappedSource` of `social` is filled by the app root from the viewer's own swap rows (ADR 0012), dated by the handover instant as the viewer's local day, one event per species and day, needing no sharing and shown even while the friend is "Everything private" because the viewer is involved. The second case of the criterion ("both parties are my friends") would need the swap rows of two other accounts and is not built: the feed would reveal a swap between two friends that neither of them agreed to show me (P-05). A swap with a former friend stays in the swap history (US-SOZ-13), not in the feed. The photo is missing until friends' photos exist (decided for US-SOZ-09).
- The date of an event is `Caught_At`; the period counts calendar days back from today in the viewer's time zone (today and the 29 days before, NFR-08). A shared specimen without a known date cannot be placed in a period: such events are listed after the dated ones as "Datum unbekannt" instead of vanishing (P-08, P-10).
- Events of the same friend, species, day and type are summarized ("N Exemplare"). The filter offers 7, 30 and 90 days (the API accepts 1 to 365), a friend, and "only new species". Ordering: newest first, then friend name, then species; no ranking and no comparison between friends (FR-SOZ-11). Every state says what to do next (P-09).
- The block "Neu bei Freunden" sits at the top of the page "Freunde". The banner and the "seen" state are US-SOZ-06.

### US-SOZ-06 · "New among friends" since my last visit · ✅ new

Acceptance criteria:

- "Seen" state per account on the server; on the first visit silent creation, no banner.
- Banner "Friends have N new plants: …" stays until the layer that shows it closes. No view has a button to mark it as read; the layer says "Beim Schließen gilt alles als gelesen." (owner decision, US-QS-32, F-0073).
- If the data is missing (no network), the block shows the last state with "As of DD.MM.YYYY" (FR-SOZ-03).

Assumptions, decided by the PO (revisable):

- "New" means visible to me since my last mark (closing the layer of the news): the later of the moment the specimen was shared and the start of the friendship, not the catch date. An old specimen that is shared today is new to me today; a friend I made today shows everything as new once, and what I saw before is never new again. The seen state is one instant per account (`feed_seen`), private to it (P-04).
- The first visit creates the state silently: the banner is empty and the app marks the feed as seen up to the instant it read. There is no banner for what was shared before the person looked.
- The mark (made when the layer closes) marks the feed as seen up to the instant the banner was read (`asOf`), not up to now: what became visible in between is still new. The state only moves forward and never past now; repeating the call changes nothing.
- The banner names friend and species with a count and nothing else (P-05); it shows nothing for private specimens, while a friend has "Everything private" on, or after the friendship ended. It stays until the layer closes. It is shown on the page "Freunde"; on the start page "Heute" the same news is a tile "n Neu bei Freunden" with a layer holding the banner's text and "Stand" (US-QS-18, issue 1156; Built by the owner decision of 2026-12-12/13 (FX-41.3, #1887): a page pushed in the stack of "Heute", with its title in the top bar and a back chevron named "Heute"; leaving it by the chevron or by system Back counts as closing), and a failed load stays quiet there (the page "Freunde" says it, P-10).
- No layer has "Als gelesen markieren": the layer on "Heute" and the layer "Neu bei Freunden" on "Freunde" both say "Beim Schließen gilt alles als gelesen." in one line while something is new and a connection exists. Closing it (Back, the close button or the backdrop) marks what it showed as read, up to the instant of that copy, so what became visible later stays new; opening it marks nothing (owner decision P4-C3, 2026-11-18). Offline nothing is marked, because the mark needs a connection (FR-SOZ-03). The "Gelesen" part of the layer shows the plants that became visible within the last 7 days before now and were already seen (assumption, `READ_DAYS`, a starting value, P-08; counted from when a plant became visible, not from when it was marked). Older plants are no longer shown here; the feed "Neu bei Freunden" (US-SOZ-05) still lists them. The tile stays while plants are read, with the count of the new ones (0 when there are none), so "Gelesen" stays reachable. The banner on "Freunde" is flat (no frame, no button) and hides with nothing new.
- Offline (FR-SOZ-03): the screens show the last loaded copy; every answer carries the instant it was read and the banner and the feed show it as "Stand: DD.MM.YYYY" (relative up to 7 days, SG-FMT-01) for a copy older than today and always without a network, so an older copy is recognizable; a copy of today carries no "Stand". The mark needs a connection, so the line "Beim Schließen gilt alles als gelesen." is not shown without one (the write buffer of US-QS-10 is not used for it, because the banner would still say "new" afterwards).
- The server clock and the database clock are assumed to agree to the second; the comparison uses instants, not calendar dates (a visit is a moment, not a day).

### US-SOZ-07 · View and compare a friend's collection · 🟨 new

Acceptance criteria:

- The shared collection appears as a grouped list of flat rows, one per species (US-QS-32, SG-LIST-03; owner decision 2026-12-13); "caught" means: the friend has a shared active specimen.
- Per row "you have it" (the neutral "Hast du") or "you lack it" (the single action "Wunsch erfassen"), from my ownership (US-POK-06). Filters "Alle", "Fehlen dir", "Hast du auch".
- No rank or leaderboard comparison (FR-POK-11). Facts are shown, no rating.
- Shared equipment appears as the friend's device list (US-EQU-12).

Assumptions, decided by the PO (revisable):

- The view has its own address per friend (`/friends/<friendship id>`, reached by "Sammlung ansehen" in the friend list) and reads only through `friendView`: only what the friend shares, only through a confirmed friendship, nothing while "Everything private" is on (P-05). `GET /friends/:id/collection` derives the cards on every request; an id that is not one of my friends is `friend.not_found`.
- A row is one species the friend shares (`ObjectRow`, no second row component): the thumbnail (the friend's photo when the friend shares one, else the catalog picture, else the drawn placeholder, Q-89), the German name as title (Q-76), the scientific name in italics on the meta level, and one meta line "1 Pflanze, 1 Steckling · seit 03.09.2026" with the shared specimens (the plants without the cuttings, the cuttings apart; a part only when there is one) and the earliest known catch date ("Fangdatum unbekannt" without one, P-08). The whole row is one link to the species page `/collection/species/<id>` (SG-TOUCH-02), also for a species I lack. A species that is unknown to friends (a private proposal) has no species page: its row is no link.
- The row ends with one trailing element (SG-LIST-04): the neutral "Hast du" for a species I have, compared by the Latin name from my own active specimens; the tinted button "Wunsch erfassen" for a species I lack, which sits beside the row link as the single trailing control; "Vergleich unbekannt" for a species that cannot be compared (neither lacked nor shared). The rows follow the grouped list of the other pages, not the look of the collector cards (US-POK-01); a friend's row only carries what the friend shares.
- The page names what the friend shares in one line, "<Name> teilt Art, Name, Fangdatum und Stecklinge.", and shows no line when the friend shares nothing; it makes no statement about rating or comparison (FR-SOZ-11).
- Filters: "Alle", "Fehlen dir" (`iHave` is false), "Hast du auch" (true); rows with an unknown comparison show under "Alle" only. No rank, no leaderboard, no rating, no comparison between friends (FR-SOZ-11, FR-POK-11). Every state says what to do next (P-09); an empty filter points back to "Alle".
- "Wunsch erfassen" on a species I lack records a wish by the Latin name through the existing wishlist operation, so its duplicate check applies; the wish does not yet record that a friend suggested it (no source field on the wish, US-WUN).
- The friend's device list (US-EQU-12) does not exist yet; the page says so. Everything else of the story is done.

### US-SOZ-08 · Offer a plant or cutting for swapping · 🟨 new

Module: the exchange (SOZ-08 to SOZ-11, SOZ-13) is its own module `swap` (ADR `docs/adr/0012-swap-module.md`, assumption decided by the PO): two-sided swap rows, states that only move forward, the handover only after both confirmations in one transaction, the cancelation when a friendship ends (SOZ-03) by a hook that the app root wires plus a lazy check on every transition.

Acceptance criteria:

- From the specimen card, "Offer for swapping" creates an offer: `Species`, specimen, `Type` (`cutting | plant | offshoot`), `Mode` (`swap | give away`), optional `Wish` and `Note`.
- Visible only to friends. A specimen has at most one open offer.
- Offering requires `Share = friends`; otherwise the dialog offers to set the sharing setting.
- **Health details:** automatically "treatment open" or "last treated: reason, date" from the treatments, without agent and notes. A specimen with an open pest treatment is offered only after explicit confirmation.
- Phase hint "currently dormancy phase", if applicable.
- Notice on species protection (e.g. CITES-listed cacti/orchids) when offering (FR-SOZ-09).
- Withdrawing at any time (`withdrawn`); open requests are canceled.

Assumptions, decided by the PO (revisable):

- The module is `swap` (ADR 0012). The offer is a tenant table of the giver; friends read open offers only through a database function of US-SOZ-09, never through the table. Health details and the dormancy phase are derived on every read (P-01).
- Entry point: until the specimen card of the redesigned "Sammlung" offers it, the dialog "Zum Tausch anbieten" lives on the page "Tauschbörse" (`/friends/exchange`, button "Zur Tauschbörse" on the page "Freunde"); the page is no destination of its own in the navigation. The button on the specimen card is open.
- An offer needs `Share = friends` of the specimen (`offer.not_shared`); the dialog shows this and offers to set the sharing with one tap. Only the keeper's own, active specimen can be offered; a foreign one is `specimen.not_found`, an archived one `specimen.archived`; a specimen has at most one open or reserved offer (database rule, `offer.already_open`).
- The treatments carry no pest category, so every open treatment counts as "treatment open": such a specimen is offered only after the explicit confirmation (`confirmTreatment`, `offer.treatment_open`). The health details name "Behandlung offen" or "Zuletzt behandelt: <reason>, <date>", never the agent and never a note; without any treatment the text is "Keine Behandlung bekannt", which does not say "healthy" (P-08).
- The phase hint "Zurzeit in der Ruhephase" comes from the care phase list of today in the viewer's time zone (NFR-08); a specimen without a phase shows none.
- The plant law notice (FR-SOZ-09) is one static text that mentions CITES as an example and says it is no legal advice; it informs and never blocks. There is no list of protected species in the system, so none is invented (P-08).
- Withdrawing works at any time while the offer is open or reserved, repeating it changes nothing, a handed-over offer is `offer.not_active`; withdrawn offers stay in the list (P-10). Canceling the open requests comes with the requests (US-SOZ-09, US-SOZ-10).
- Limits (assumption, starting values): wish 1 to 200 characters, note 1 to 500.
- On the page "Tauschbörse" the offer dialog stands above the lists of offers, requests and history (assumption, decided by the PO, revisable, #899).

### US-SOZ-09 · See offers from friends and request them · 🟨 new

Acceptance criteria:

- "Swap exchange": open offers of all friends with species, type, mode, health details, photo (if shared), chip "you lack it".
- Filters: light zone of the species (fits my distribution, US-LIC-02), "you lack it", type.
- "Request" creates a swap. For `swap` I can attach one of my own specimens with `Share = friends` as a counter-offer or leave the return open (free text). The other keeper sees only the species name of the counter-offer, never its stored name or marker (US-SOZ-04 SN-2).
- Only one open request from me per offer; own offers cannot be requested.
- If the species is on my **wishlist**, a hint appears; the list itself is not transmitted (FR-WUN-07).

State of implementation: partly done. The page "Tauschbörse" shows "Angebote von Freunden" above the dialog of US-SOZ-08 (`GET /exchange/offers?timeZone=…[&type=…][&lack=true]`): species (German and Latin name, "Art unbekannt" while the species is not approved or unknown, P-08; the offered specimen then carries the name "unbekannte Art", never its stored name or marker, FR-BES-11), giver (the name stored for the friend), type, mode, wish, note, health details (reason and date only, never agent or note, P-05), the dormancy hint, the chip "Fehlt dir" (the species is not among the caught ones; unknown for an unknown species) and the hint "Steht auf deiner Wunschliste" (asked per species through the port `WishHints`, never the list itself, FR-WUN-07; a wish counts when its folded name equals the folded Latin name, assumption). Filters: the offer kind, labelled "Angebotsform" in the filter and the offer form ("Alles", "Steckling", "Pflanze", "Ableger"; "Art" stays the species, SG-COPY-03, issue 2004), and "you lack it". What a friend shows is decided by the database function `friend_offers()` (migration 0044, like `friend_shares()`): both friendship rows confirmed, the specimen shared with friends, the offer open, nothing while the owner has "Everything private" on; own offers never appear, a stranger sees nothing. "Anfragen" runs the validating operation `swap.request` (`POST /offers/:id/request`, `Idempotency-Key`) which calls the function `request_swap()`: both sides of the swap are written in one transaction (table `swap`, one row per side, `swap_id` shared, DM-SOZ-03; the giver's row is written as the giver by switching the account inside the function). For the mode `swap` the requester may attach one own specimen with `Share = friends` as the counter-offer (the giver's row carries only the display name of its approved species, else "unbekannte Art", the requester's own row the display name of its own species, never the stored name or the marker, US-SOZ-04 SN-2; the species names of the offer reach the requester's row for an approved species only, SN-1) and/or free text (1 to 500 characters), or leave the return open; a gift takes no counter-offer (`swap.counter_not_allowed`, `swap.counter_not_shared`, `specimen.not_found`). Only one open request per requester and offer (`swap.already_requested`, a partial unique index); an own offer is `swap.own_offer`; an offer that is not an open, shared offer of a confirmed friend, also a foreign or unknown id, is `offer.not_found` and reveals nothing; a withdrawn offer is `offer.not_active`. The offer on the list then reads "Angefragt". Assumptions, decided by the PO (revisable): the filter by light zone (fits my distribution, US-LIC-02) stays out on purpose as long as there is no documented rule for "fits" (P-08); the photo of the offered specimen is not delivered in this phase, only the flag `photosShared` (access through the friendship can follow the pattern of US-WAC-05 later, P-05). **Missing:** the light zone filter (no rule for "fits"), the friend's photo (see above) and the manual test protocol; answering, the later states and the history are US-SOZ-10, US-SOZ-11 and US-SOZ-13.

Related: the epic TAU (`21-swipe-matching.md`) offers a swipe view of the offers that match the own wishlist (US-TAU-01 to US-TAU-07); a request still arises only through the operation of this story.

Shop offers (epic DEAL, `25-shop-offers-and-sale-alerts.md`) are not offers of friends and never appear here. Recipes that friends share (US-SUB-06) use the sharing setting of US-SOZ-04 and are not part of this exchange.

### US-SOZ-10 · Answer a swap request · 🟨 new

Acceptance criteria:

- Actions: **Accept**, **Decline** (optionally with a reason), **Propose something else** (change the counter-offer).
- Accepting sets the offer to `reserved`; further requests for the same offer are declined automatically ("already given").
- If an acceptance is withdrawn before the handover, the offer goes back to `open`; the other side is notified.
- States exactly `requested → accepted → handed over`, terminal `declined`, `canceled`, `withdrawn`. Transitions only in this direction (DM-SOZ-03).

State of implementation: partly done. "Anfragen" on the page "Tauschbörse" shows both sides (`GET /swaps`): "Anfragen an dich" (I am the giver) and "Deine Anfragen" (I am the requester), each with the state in words, the counter-offer, the reason of a decline and the cause of an automatic end ("Schon vergeben", "Ihr seid nicht mehr befreundet", "Das Angebot wurde zurückgezogen"). The giver can **accept**, **decline** (optional reason, up to 200 characters), **propose something else** (the counter-offer is replaced by free text on both sides, the request stays open; the requester sees "Vorschlag von <name>") and, once accepted, **withdraw the acceptance** (`cancel`); the requester can **withdraw** a request or an acceptance. All through the validating operation `swap.answer` (`POST /swaps/:id/answer`, `Idempotency-Key`) which calls the function `answer_swap()` (migration 0045): both rows change in one transaction. Accepting sets the offer to `reserved` (it leaves the exchange list) and declines the other open requests for it automatically with the cause `already_given`; withdrawing or canceling an acceptance sets the offer back to `open`. States only move forward (`requested -> accepted`, terminal `declined`, `canceled`, `withdrawn`); repeating an action that already holds changes nothing; a wrong state is `swap.wrong_state`, the other side's action `swap.not_allowed`, an unknown or foreign id `swap.not_found` (P-04). Withdrawing an offer cancels its open and accepted requests on both sides in the same transaction (`cancel_swaps_for_offer()`, cause `offer_withdrawn`). Ending a friendship cancels the open swaps with that friend (cause `friendship_ended`): the hook `afterEnd` of `friend.end`, which the app root fills with `cancel_orphaned_swaps()` (`social` never imports `swap`, ADR 0012), plus the check of the friendship on every transition and when the list is read, so a failing hook never leaves a living swap behind a dead friendship. **Missing:** the active notification of the other side (no notification exists yet: US-SOZ-12, epic MON; today the other side sees the state when it opens the page), the handover (US-SOZ-11), the history view (US-SOZ-13) and the manual test protocol.

### US-SOZ-11 · Confirm the handover, update collection and Pokédex · 🟨 new

Acceptance criteria:

- The handover counts only when **both** sides have confirmed "handed over".
- **Giver, plant:** the specimen is archived (US-BES-07) with `Archived_Reason: "Swapped with <display name>"` or `"Gifted to <display name>"`. It is thus missing from distribution, phases, Pokédex ownership.
- **Giver, cutting or offshoot (Q-149, owner decision 2026-11-14):** nothing is archived. The mother plant stays active with its status, location, measurements and treatments; the handover stays in the swap history (US-SOZ-13), whose giver row names the given specimen.
- Given an accepted swap of a **plant**, when both sides have confirmed the handover, then the giver's plant is archived with the reason above, and the recipient gets a new plant.
- Given an accepted swap of a **cutting** or **offshoot**, when both sides have confirmed the handover, then the giver's specimen stays active (distribution, phases and Pokédex ownership unchanged), the swap history shows the handover with the given specimen, and the recipient gets a new cutting.
- Given the giver's **plant** before the giver confirms, when the card is read, then it says "„<name>“ geht ins Archiv, sobald <Freund> bestätigt." while the friend has not confirmed, and "„<name>“ geht mit deiner Bestätigung ins Archiv." once the friend has confirmed (without a name: "Die Pflanze geht …", P-08). After the handover, while the plant is still archived, the card says "„<name>“ ist im Archiv." and links to the archive of the Sammlung (US-BES-07, owner answer Q-85); a plant restored from the archive shows no archive line. The completion line stays plain ("Die Übergabe ist abgeschlossen."), so the archive fact is named once. Given a cutting or offshoot, when the card is read, then no line speaks of the archive (P-10).
- **Recipient:** a new specimen is created under the rules of US-BES-02/03 (naming rule, marker), `Caught_At` = handover date (local), `Provenance` set, `Share = private`. For `cutting`/`offshoot`: `Status = Cutting` and cutting light (US-BES-04); for `plant` the species' zone applies.
- The recipient catches the species in the Pokédex automatically; "Newly caught" applies (US-POK-12).
- Measurements, treatments and location of the giver are **not** passed on; the recipient starts with an empty history.
- Both see the swap in the history (US-SOZ-13) and as an event "Swapped" in the feed.
- **Atomic:** the archiving of a plant and the creating run in one transaction. If one fails (e.g. name conflict), the swap stays at `accepted` and reports the reason; there is never a half state (FR-SOZ-05).

State of implementation: partly done. An accepted swap shows "Übergabe bestätigen" (giver) and "Erhalt bestätigen" (recipient) on the page "Tauschbörse"; each side confirms once (`POST /swaps/:id/handover { timeZone, marker? }`, `Idempotency-Key`, operation `swap.handover`); after my confirmation the card says who is awaited. The first confirmation is recorded on both rows (`confirm_handover()`, migration 0046) and nothing else happens; the confirmation that completes it runs **one transaction** (`runHandover` in `db/src/swap`): for a plant the giver's specimen is archived as the giver with the reason "Getauscht mit <name>" or "Verschenkt an <name>" (US-BES-07; the name is the one stored at the request, local date in the confirming person's time zone, NFR-08; a cutting or offshoot is not archived, Q-149, and the given specimen stays on the swap row as its history entry), the recipient gets a new specimen of the same species as the recipient (`asAccount`, the connection-taking functions `archiveSpecimenOn`, `createSpecimenOn`, `listSpecimensOn` of `collection`) under the naming rule (DM-BES-03): `Caught_At` = the local handover date, status `plant` for the type plant and `cutting` for cutting and offshoot (US-BES-04: cutting light follows from the status), location from the recipient's own care profile through the target-location port (growth location for a cutting, location of the current phase for a plant; unknown without a profile, P-08; the giver's location is never used), `Share = private` (no sharing row), nothing but the species is passed on (no measurements, treatments or location); `finish_handover()` then moves both rows to `handed_over`, records the specimen given and the one received (the provenance "from <name>" is derived from the received specimen's swap row, shown with the history, US-SOZ-13) and marks the offer `handed_over`. A refused step (taken name, species not visible to the recipient, specimen gone, marker missing) rolls everything back: the swap stays `accepted`, nobody's collection changes, the last confirmation is not kept, and the error names the reason (`specimen.name_taken`, `species.not_found`, `specimen.not_found`, `specimen.marker_required`, ...; P-10). Assumption, decided by the PO (revisable): the recipient names the marker for the new specimen at the own confirmation when the naming rule asks for one (the species is in the collection already; the field "Kennzeichen" on the card), and the markers of further existing specimens are not asked in the handover (it refuses with `specimen.markers_missing`: assign them in the collection first). The Pokédex derives the catch from the new specimen (nothing stored twice, P-01). The giver's card names the plant of an accepted or handed-over swap before the confirmation and, while it is archived, after the handover, with a row to the archive (issue 2052); the names come from `offeredNames()` for the giver's plants only, with the archived state (`specimenName`, `specimenArchived`, P-05). **Missing:** the event "Swapped" in the feed (the feed types "Potted" and "Swapped" belong to US-SOZ-05, a port of `social` filled by the app root), the handover of a cutting or offshoot on the plant's own "Verlauf" (the specimen has no event log; the swap history carries it), the history view and the display of the provenance (US-SOZ-13), the manual test protocol.

### US-SOZ-12 · Be notified about news · 🟨 new

Acceptance criteria:

- Triggers: new friendship request, request for my offer, acceptance/decline of my request, the other side confirmed the handover.
- New feed events trigger **no** individual message, only the banner (US-SOZ-06).
- Delivery by the rules of epic MON (US-MON-01, -08): only when action is needed, once per occasion and day. Without push, "Today" shows open points.

Assumptions, decided by the PO (revisable):

- Push and mail are not built: the channel decision E-10 ("web push + optional email") is decided for release R3, and the delivery machinery (reminders, device registration, mail sending, quiet hours, US-MON-01 and US-MON-08) does not exist. This story therefore delivers the in-app part only; the channel stays on the owner's list (E-10) and a message needs the reminders of epic MON.
- The in-app notice is "Du hast N offene Freundschaftsanfragen: <names>" with the way to the answer ("Anfragen ansehen"), shown on "Heute" above the banner about new plants (US-SOZ-06). It is derived on every visit from the open incoming requests, so it needs no state and disappears when they are answered. Only the display name is named (P-05). A failed load stays quiet there; the page "Freunde" lists the requests and says if it cannot load them (P-10).
- Not yet notified: the acceptance or decline of my own request (the sender sees the friend in the list, or "Nicht angenommen" under "Anfragen", US-SOZ-02), the triggers of the swap module (request for my offer, answer, the other side confirmed the handover: US-SOZ-08 to US-SOZ-11 do not exist), and the central "Today" list: its items are specimen-bound and `today` does not depend on `social` in the module matrix, so open requests are not part of it; changing the matrix is a reviewed decision of its own.
- New feed events trigger no individual message, only the banner (unchanged, US-SOZ-06). The switch "friends" of the notification settings (US-ACC-02) is saved and will apply to push and mail; the in-app notice is not switched off by it, because it is no message.

### US-SOZ-13 · Swap history · ✅ new

Acceptance criteria:

- "Swap history": completed and canceled processes with date, friend, given/received, status.
- The history remains after ending the friendship; the friend appears with the stored display name.
- A received specimen shows "from <display name>" (provenance).

State of implementation: done (the manual test protocol is missing). "Tauschverlauf" on the page "Tauschbörse" (`GET /swaps/history`) lists the finished swaps of the account (handed over, declined, canceled, withdrawn), newest first, each with the date (the handover instant, else the last decision, else the request; shown as the keeper's local calendar date, NFR-08), species ("Art unbekannt" while unknown, P-08), one line with the friend worded from the outcome ("Übergeben an <name>" / "Erhalten von <name>" for a handover only; "Anfrage von <name> abgelehnt" or "Anfrage an <name> abgelehnt", "Anfrage von <name> zurückgezogen" or "Anfrage an <name> zurückgezogen", "Tausch mit <name> abgebrochen" otherwise, SG-COPY-03, issue 2074; no status badge repeats it), type, mode, the reason of a decline and the cause of an automatic end. Open requests are not history, they stay on the requests list (US-SOZ-10). The friend is the display name stored in the swap row at the request, so the history stays unchanged after the friendship ended and a friend without a name reads "einem Freund" (P-08); a swap whose friendship ended is canceled first (the lazy check of ADR 0012). Each account reads only its own rows (P-04). The received specimen carries its provenance: the port `ProvenanceSource` of the cards (`collection` defines it, `swap` implements it from `received_specimen_id` of the handed-over swap row; no extra table) gives each specimen card of the recipient the line "Erhalten von <name> am <date>"; the giver's archived specimen has no card (US-BES-07). Assumption: the date of the card line is the UTC date of the handover instant.

### US-SOZ-14 · Share plant photos with friends · 🟨 new

As a plant keeper, I want to decide per shared plant whether my friends see its photo, so that friends see how my plant looks and nothing leaves my account that I did not release (P-05).

The photo is the latest measurement photo of the specimen, the same photo as on the keeper's own plant card. The choice is per specimen and uses the existing photo choice of the sharing (`photos` of `sharing.set`); there is no account-wide photo switch, and "Everything private" (US-ACC-02) already hides all photos. The story is in release R2 with priority P2. Until it ships, every photo stays private. The keeper switches `Share_Photos` in the layer "Was Freunde sehen" of the page "Freunde" (US-SOZ-04). Tests carry the story ID and the label of the criterion, for example "US-SOZ-14 SP-3".

Acceptance criteria:

- **SP-1 Default off.** Given a specimen that the keeper shares with friends (US-SOZ-04), when the keeper did not switch its photo on, then `Share_Photos` is off. A friend's view carries `photo: null` for it, and the photo route answers 404 `sharing.photo_not_found`.
- **SP-2 Per specimen.** Given a shared specimen, when the keeper switches its photo on, then the system stores `Share_Photos` on for this specimen only. Other specimens of the keeper keep their setting.
- **SP-3 Only for a shared specimen.** Given a private specimen, then the page shows its photo switch, but the switch is disabled and one short line next to it names the reason: a photo choice needs `Share = friends` (P-09). Given the keeper withdraws a shared specimen, then its `Share_Photos` is off. When the keeper shares it again, then the photo is off again until the keeper switches it on (unchanged rule of US-SOZ-04).
- **SP-4 What a friend sees.** Given `Share_Photos` on and a measurement photo of the specimen, when a confirmed friend reads the shared specimens, then the item carries the version of the photo in `photo`, and the friend reads the photo through its own route. Given no measurement photo, then `photo` is `null` and the friend sees the placeholder, never another photo (P-08).
- **SP-5 Latest photo.** Given `Share_Photos` on, when the keeper adds a newer measurement photo, then the friend gets the newer photo with the next read. The friend never gets an older photo or a photo of a measurement the keeper deleted.
- **SP-6 Withdraw at once.** Given a friend read the photo before, when the keeper switches `Share_Photos` off, withdraws the specimen, archives it or switches "Everything private" on, then the next request of the friend for that photo answers 404 `sharing.photo_not_found`. The answer of the photo route is `private, no-cache` with an ETag, so the friend's browser asks the server again on every use and shows no copy from its cache. What a friend saved by other means cannot be retrieved; the page says so (unchanged note of US-SOZ-04).
- **SP-7 One refusal.** Given a request for a photo that the friend may not see (not a friend, specimen not shared, `Share_Photos` off, archived, "Everything private", no photo, unknown id), then the answer is always the same 404 `sharing.photo_not_found`. It does not show which condition failed (P-05).
- **SP-8 Preview.** Given the keeper switches a photo on or off, when the save succeeds, then the preview "So sehen Freunde dich" reads again and shows what friends now get: the photo as the thumbnail of the row, or the placeholder (US-SOZ-04 PV-7, PV-8). When the save is refused, then the switch and the preview stay as they were and the page says so (P-10).
- **SP-9 Bulk action keeps the photo choice.** Given the bulk action "Share all specimens of this species" (US-SOZ-04), when the keeper uses it, then each specimen of the species that was already shared keeps its `Share_Photos` value, and each specimen that becomes shared by it starts with `Share_Photos` off. The validating operation `sharing.set_species` applies this rule; a call without a photo choice never switches a stored photo off (P-10).
- **SP-10 Feature switch.** Given the keeper switched the social feature off (P-12), then friends see no photo and the switch is not offered. The stored `Share_Photos` values stay and apply again when the keeper switches the feature on.

State of implementation: built (issue 2730); the manual test protocol is missing. The layer "Was Freunde sehen" shows a second switch under the share switch of each plant, "Foto von <name> teilen" (`PlantRows`, the existing `SwitchRow`). It writes `PUT /sharing/specimens/:id/photos` with `{ photos }` (`setSpecimenPhotos`, core `sharing.set_photos`, issue 2737), so only `Share_Photos` changes and the write never shares: a plant that is not shared any more is refused with `sharing.not_shared` (409) and nothing is written, so a stale tab cannot share a withdrawn plant again. On a plant that is not shared the switch is inactive (`aria-disabled`, so it keeps the focus and the reader says the reason with it) and the line "Nur für geteilte Pflanzen." names the reason (SP-3). A save reloads the page, so the switches and the preview "So sehen Freunde dich" read again; a refusal leaves both as they were and the outcome line shows its text (SP-8). `sharing.set_species` writes only the specimens that are not shared yet, with the photo off, so every shared specimen keeps its `Share_Photos`; a `photos` value in a bulk call changes nothing, because a bulk action never switches a photo on (SP-9). The page "Freunde" has no route while the social feature is off, so the switch is not offered then (SP-10). The help layer "Freunde und Freigaben" has no line about the photo. Wording (SG-COPY): "Foto von <name> teilen", "Nur für geteilte Pflanzen.", "Foto freigegeben: Freunde sehen das neueste Foto dieser Pflanze ab jetzt." and "Foto zurückgezogen: Freunde sehen es ab dem nächsten Abruf nicht mehr."

Scope and notes:

- The validating operations `sharing.set` (a share, with the photo choice) and `sharing.set_photos` (the photo switch of a shared plant, issue 2737) take the photo choice (P-03). The story adds the switch on the page, the write from the page and the rule of SP-9 in `sharing.set_species`; it needs no new data.
- The feed (US-SOZ-05) and the offers of the swap exchange (US-SOZ-08, US-SOZ-09) stay without the friend's photo in this story.
- The AI client cannot read or switch the photo choice: the sharing settings are never released to a connection (FR-KI-10).
- The wording of the switch and of the line of SP-3 is an owner question (SG-COPY).

## Data model

### DM-SOZ-01 Friendship

`Account A`, `Account B`, `Status` (`requested | confirmed | ended`), `Since`, stored display names of both sides.

### DM-SOZ-02 Offer

`Giver`, `Specimen`, `Type`, `Mode`, `Wish`, `Note`, `Health` (derived), `Status` (`open | reserved | handed over | withdrawn`), `Created_At`.

### DM-SOZ-03 Swap

`Offer`, `Requester`, `Counter-offer` (specimen or free text), `Status` (`requested | accepted | handed over | declined | canceled | withdrawn`), `Confirmed_Giver`, `Confirmed_Recipient`, timestamp per transition.

### DM-SOZ-04 Event (derived)

`Account`, `Type`, `Species`, `Specimen`, `Date`, `Photo?`. Computed from shared specimens, not freely maintained (NFR-04).

## Requirements

| ID        | Requirement                                                                                                                                                                                                       | Status                    |
| --------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------- |
| FR-SOZ-01 | **Private by default:** without a sharing setting no specimen, photo or location leaves the account (P-05).                                                                                                       | ⬜                        |
| FR-SOZ-02 | All social data lives in the shared data storage of the app; there is no separate "hub" any more. Access only via account and friendship (NFR-09).                                                                | ⬜                        |
| FR-SOZ-03 | If a data source fails (no network), social blocks show the last state with a note.                                                                                                                               | ⬜                        |
| FR-SOZ-04 | Swap states, sharing filters and feed derivation are pure logic with tests (P-01).                                                                                                                                | ⬜                        |
| FR-SOZ-05 | The handover is atomic: a plant is archived at the giver (a cutting or offshoot stays active) and the recipient's specimen is created in one transaction.                                                         | ⬜                        |
| FR-SOZ-06 | Changes run only through validating operations (P-03).                                                                                                                                                            | ⬜                        |
| FR-SOZ-07 | No invented data: date and catch status come from shared specimens; "unknown" instead of guessing (P-08).                                                                                                         | ⬜                        |
| FR-SOZ-08 | Display names are freely chosen and no proof of identity. Friendship and swap require the mutual confirmation of the person; no open user search.                                                                 | ⬜                        |
| FR-SOZ-09 | **Plant law and health:** notices on species protection and pest infestation when offering. They do not prevent offering and replace no legal review. Shipping across national borders is not part of the system. | ⬜                        |
| FR-SOZ-10 | Deletion: a keeper can delete and export their social data completely (US-ACC-04). Completed swaps remain with the partner with the stored display name.                                                          | ✅                        |
| FR-SOZ-11 | Out of scope: chat between friends, public profiles, leaderboards, selling for money, shipping handling, groups.                                                                                                  | ⬜ (deliberate, see E-07) |

## Open questions

1. Is `private`/`friends` per specimen enough, or are friend groups ("close friends") needed?
2. Should there later be a **comment/question function** on the offer (instead of external coordination)? Deliberately out of scope as long as there is no chat.
3. Selling for money deliberately excluded; confirm (E-07).
