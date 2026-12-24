---
id: PRIN-021
title: UI texts come from message tables, without exceptions
maturity: gated
spec: [FR-QG-26, QG-C8, FR-QG-17]
---

## Why it is better

Texts in message tables can be reviewed, translated and kept consistent; a literal text in a component cannot. Every component is migrated, so the gate allows no literal and no exception.

## How it is measured

Literal UI texts per file, counted by the ESLint rule `ui-text/no-literal-text`. The target is zero in every file, and there is no baseline that could allow one (issue 2944): every `.tsx` file of `app/packages/web` reads its texts from a message table, and a new literal fails the gate. Texts in `.ts` modules (text maps, schema messages) are outside the rule (issue 3038).

## Checked by

`app/tools/check/code/ui-text/check-ui-text.mjs`, `app/tools/check/code/ui-text/eslint-ui-text.mjs`.

## Gate

`make gates` (step `pnpm run ui-text`, plus the ESLint rule in `make lint`), repeated in `make ci`; in CI the job `app-gates` of `.github/workflows/ci.yml` runs it (`make ci-gates`) and `ci-status` requires it.

## Evidence

Tests in `app/tools/check/code/ui-text/check-ui-text.test.mjs`. The check looks at where a text sits, not whether its German wording is right.
