# 0023 · AI clients reach the app over MCP and the normal sign-in service

- **Status:** accepted by the project owner on 2026-12-27 (issue #23). It makes the decision in principle of 2026-10-02 final.
- **Decision record:** E-04 in `docs/specs/product/16-releases-and-decisions.md`
- **Refs:** E-03 (sign-in service), ADR [0013](0013-ai-module.md) (module `ai`), FR-KI-06, FR-KI-12, FR-KI-13, `docs/records/spikes/te-15-oauth/result.md`

## Context

The app has no built-in AI. The keeper's own AI client reaches the operations of the app. E-04 fixed the rights model in October. The protocol was only a proposal, and the row kept a test on real clients open.

Spike TE-15 gives the known state of the clients. The Claude connection through a client-ID metadata document failed. ChatGPT and Claude Code were not tested, and Gemini is unchecked.

## Decision

1. The interface is MCP over streamable HTTP. It is an adapter over the validating operations (P-03).
2. The normal sign-in service (E-03) is the authorization server. There are no personal access tokens.
3. The rights are the scopes `read`, `drafts` and `write`. The default is `drafts`.
4. A problem with a further AI client becomes its own issue. It does not reopen E-04.

## Consequences

- E-04 no longer waits for a client test. This decision proves no client connection.
- The conformance test of FR-KI-06 stays a requirement.
- The open connection work stays in TE-16.
