# 0031 · No virus scanner for uploaded photos

- **Status:** accepted by the project owner on 2026-12-27 (issue #36)
- **Decision record:** E-17 in `docs/specs/product/18-architecture-and-quality-gates.md`
- **Refs:** US-WAC-06, FR-WAC-09, NFR-12

## Context

Once strangers use the app, they upload files. The app re-encodes every photo as a new picture and does not store the original file.

## Decision

There is no virus scanner.

## Consequences

- Every upload path must re-encode the photo and drop the original.
- Before the opening, a security review confirms that no upload path skips this step. Issue #36 stays open until then.
