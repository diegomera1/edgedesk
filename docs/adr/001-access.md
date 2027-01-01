# ADR 001 · Treat organization and role as server state

**Accepted for local evaluation**

A human-readable case number is only unique inside an organization. A globally unique ID alone is also not authorization.

## Decision

A local identity fixture performs an authorization-code round trip. The Worker stores a short-lived state digest, verifier and nonce. The callback consumes the flow and the one-time code. The token verifier checks issuer, audience, expiry, algorithm and nonce. The opaque session cookie references a short-lived D1 row. The current membership and role are reloaded on each request. Non-read requests check Origin and a CSRF header.

- `worker/queries.ts` provides the common predicate and bind values. Staff see their organization. Customers also need a matching requester ID.
- D1 composite foreign keys bind references to the same organization even if a write bypasses a UI precondition.
- `worker/files.ts` resolves the parent and the stored object metadata before R2 access. The object key is generated on the server. File names are download metadata, never storage paths.
- The KV cache contains only canned text, keyed by organization. A stale key cannot grant access.
- The browser stores unsent text only in the current desk's memory, keyed separately for each ticket and visibility. Attachments are shared, never private notes.

## Alternatives and limits

A database per organization would reduce some classes of cross-tenant mistakes at the cost of more migrations and routing. D1 does not supply row policies here, so every new query must preserve explicit scoping. Synthetic identities are deliberate fixtures, not a production sign-in service. A deployment would need a real identity provider and tenant provisioning, review of all session and object policies, request budgets and retention controls.

[OIDC Core](https://openid.net/specs/openid-connect-core-1_0.html) · [PKCE](https://www.rfc-editor.org/rfc/rfc7636.html) · [KV consistency](https://developers.cloudflare.com/kv/concepts/how-kv-works/)
