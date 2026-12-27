# 0025 · No blind second review

- **Status:** accepted by the project owner on 2026-12-27 (issue #37)
- **Decision record:** E-18 in `docs/specs/product/18-architecture-and-quality-gates.md`
- **Refs:** US-DEV-05 (`docs/specs/product/19-development-process-and-automation.md`)

## Context

The spec planned an optional review in two stages, as at Tombola. A first reviewer does not know the principles register, and a failure analysis follows. Today every ticket gets a review. A change that touches data protection also gets a security review.

## Decision

There is no blind second review. The review on every ticket and the security review for data protection are enough.

## Consequences

- US-DEV-05 describes only the reviews that run today.
- The blind review can come back if too many bugs slip through. No number is set for "too many".
