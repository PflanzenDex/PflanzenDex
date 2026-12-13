---
id: PRIN-005
title: Cyclomatic complexity is at most 15, in the core at most 10
maturity: gated
spec: [FR-QG-04, E-15, US-QG-08]
---

## Why it is better

Business rules live in the core; branching-heavy functions there are the hardest to test and the most likely to hide defects.

## How it is measured

ESLint `complexity` reports the offending function; the target is 0 functions above the limit (starting values, an assumption per E-15). Cognitive complexity from E-15 is not enforced yet.

## Checked by

`app/eslint.config.js`.

## Gate

`make gates` (step `pnpm run lint`), repeated in `make ci`; in CI the job `app-gates` of `.github/workflows/ci.yml` runs it (`make ci-gates`) and `ci-status` requires it.

## Evidence

Thresholds are configured once, in `app/eslint.config.js` (FR-QG-18).
