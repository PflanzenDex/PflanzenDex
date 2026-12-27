# 0027 · Keepers propose catalog corrections, a reviewer decides

- **Status:** accepted by the project owner on 2026-12-27 (issue #613, option 1)
- **Decision record:** E-26 in `docs/specs/product/16-releases-and-decisions.md`
- **Refs:** US-BES-14 to US-BES-16, FR-BES-19, FR-BES-21, DM-BES-07, DM-BES-08

## Context

All keepers share one species catalog, so a wrong value is wrong for everyone. Keepers notice such values first. The question was who may change a shared value.

## Decision

1. Keepers propose corrections. A reason is always required. A source is required only for a proposed value in the fields that US-BES-14 lists: light demand, dormancy, temperature, humidity and toxicity.
2. Votes only sort the review list. They never change the catalog.
3. A reviewer decides.
4. The owner looks at this decision again before the opening (stage 2).
5. When a keeper's account is deleted, only the accepted corrections stay, with their values and their sources. The reason is replaced by the neutral citation "keeper correction". Open and rejected proposals and all votes go with the account. No contributor's name or id is shown to other keepers, also not while the account exists. For variegated forms a source is required for every correction, whatever the field (US-VAR-05, stricter than item 1). Decided by the owner on 2026-12-27; see ADR 0030 and US-ACC-04.

## Alternatives

| Option                                                  | Verdict                                            |
| ------------------------------------------------------- | -------------------------------------------------- |
| Direct edits as in a wiki, with revert                  | Not chosen. An option for the look before stage 2. |
| Reputation that lets trusted keepers accept corrections | Not chosen. An option for the look before stage 2. |

## Consequences

- No correction reaches the catalog without a reviewer, so the reviewer's time limits the pace.
- There is no score or rank per person.
