---
name: date-and-timezone
description: Use when code stores, compares, derives or shows a calendar date: the caught date (Gefangen_Am), due dates, reminders, care phases, "today" or "yesterday" labels. Keeps dates as local calendar dates in the user's timezone and never derives them from UTC (NFR-08, QG-D4, prototype bug B-01).
---

# Dates and timezones

Rule (NFR-08): every calendar date is the local date of the user. Phases, due dates and reminders use the timezone of the user's profile (FR-ACC, set from the device at onboarding). The prototype bug B-01 came from `new Date().toISOString().slice(0, 10)`: it yields the UTC date, which is yesterday or tomorrow around midnight.

Current state: the date helpers are in `app/packages/core/src/kernel/input/date.ts` (`localToday`, `localClock`, `localInstant`, `daysBetween`, `isTimeZone`, `isCalendarDate`). The account data holds `time_zone`. The web package passes `currentTimeZone()` from `app/packages/web/src/shared/data/time-zone.ts` to them (the zone of the profile, until one is chosen the zone of the device); its `todayLocal()` replaces `localToday` only on the eager path, which must not import core. The ESLint rule `noUtcDateSlice` in `app/eslint.config.js` refuses the literal UTC slice.

1. Never use `toISOString().slice(0, 10)`, `new Date().toJSON()` or `getUTC*` to get a calendar date. Search before committing: `git grep -n "toISOString" -- app/packages`.
2. Use these helpers. Add a missing one to the same file as a pure function that takes the timezone and the clock as arguments (no I/O, AB-1). Time comes from an injected clock, never from `Date.now()` inside the domain, so tests are deterministic.
3. Represent a calendar date as a `YYYY-MM-DD` string (database column type `date`, not `timestamptz`); represent a moment as `timestamptz`. Do not convert between the two without the user's timezone. Validate the timezone name as an IANA zone in the operation schema.
4. Date arithmetic (days since, due in n days) works on calendar dates, not on 24-hour blocks, so daylight-saving changes do not shift results.
5. Tests, named with the story ID: the same instant near midnight gives different local dates for `Europe/Berlin` and `Pacific/Auckland`; a day with a daylight-saving switch (2026-03-29 in Berlin) counts one calendar day; the stored date does not change when read in another timezone.
6. Show dates in the UI in the user's locale with the same timezone; mention "unbekannt" for a missing date, never a default (P-08).
7. The lint rule catches only the literal slice of `toISOString()`. Check other UTC derivations, for example date arithmetic on UTC fields, by hand.
8. Both sides of a month or day comparison use the same zone. The operator cost check on the server takes the month in UTC, while the seed uses the keeper's zone, so the two read different months in the last hours of a month: a seed made at 00:30 on the 1st in Berlin is still the last day of the month in UTC. Compute both sides in the keeper's zone and name that rule where the comparison is.

## Check

```bash
make test
```

Expected: the timezone tests (near midnight, daylight saving) pass; the search from step 1 finds no calendar-date use of `toISOString`.
