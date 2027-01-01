# Local verification

Verified on 31 December 2026 in Ecuador. Application and test boundary at `2a6c3c9`. The project is in development and has not been deployed.

| Probe | Observed result |
| --- | --- |
| Environment | Node 24.22.3, Wrangler 4.177.0, local workerd, D1, R2, KV and Queues bindings, Chrome on macOS |
| Database | Three migrations and an idempotent synthetic seed. Initial ticket counts were eight in Kite Studio and two in Tide Works. Both use ticket number 1048. |
| Unit and contract suite | Six Vitest tests passed. Coverage includes signed identity tokens, audience/nonce/expiry, transitions, byte checks, deferred publishing, consumer retry and the 21-operation OpenAPI route inventory. |
| Integration and UI | Ten Playwright tests passed with ephemeral local state. Seven exercise HTTP directly and three drive the interface. |
| Tenant separation | A member of A could not read, edit, reply to or upload against B's ticket. Cross-organization assignment, team edits and three non-owning file access paths returned 404. |
| User boundaries | A same-organization customer cannot read a different customer’s ticket. Agent-only notes are absent from the customer response. Two browser sessions verified the public reply and download separately from the private draft. |
| Concurrent change | One update succeeded and the other returned 409. A single updated event and a single message were observed for the winner. Replayed create and reply requests did not duplicate rows. |
| Staff administration | Attempts to demote oneself or disable a working agent were refused. Reassignment allowed disabling. The next request from the prior session returned 401. |
| Recovery | The local scheduled handler returned HTTP 200 when invoked manually. Failure and retry decisions were also exercised with test doubles, not an induced provider outage. |
| Accessibility | axe WCAG 2.0/2.1 A and AA rules on sampled states, keyboard Escape, narrow layout at 390 × 844 CSS pixels. No full audit or physical-device test is claimed. |
| Code checks | TypeScript, Biome and browser build passed. npm audit reported zero findings after pinning ws 8.23.4. OSV matched no known advisories across 210 public npm package/version pairs during the check. |

## Reproduction

Use `npm ci --ignore-scripts`, `npm run setup`, `npm run lint`, `npm test` and `npm run e2e`. For the recorded sequence, open the example support inbox and use the [walkthrough](../README.md#a-three-minute-interview-demo). The local [customer capture](images/customer.png) omits the note that is visible to [staff](images/inbox.png).

No cross-region latency, external identity provider, remote SMTP, live bucket, hosted build or production availability has been measured.
