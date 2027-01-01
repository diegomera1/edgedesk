# EdgeDesk

**In development** · Local Worker demo · [Español](README.es.md)

[Watch the local demo · 51 s](docs/demo.mp4) · [English captions](docs/demo.en.vtt) · [Subtítulos en español](docs/demo.es.vtt)

Two support teams can have the same ticket number without sharing a single conversation. EdgeDesk is a working, multi-organization help desk for investigating that boundary across the UI, API, database, private attachments and notifications.

![The support inbox with an agent-only note](docs/images/inbox.png)

## Local start

Use Node 24.22.3 or a compatible 24 LTS release. The local tools generate a random ignored key for an isolated identity fixture. No Cloudflare account, mail API or remote OAuth app is needed.

```sh
npm ci --ignore-scripts
npm run setup
npm run build
npm run dev
```

Open [127.0.0.1:6212](http://127.0.0.1:6212) and choose a workspace and a fictional member. The screen lists only enabled demo identities. Use the sign-out button to change teams. The Worker serves the compiled SPA, so rebuild after editing the React client. `Ctrl+C` stops the server. Development state is in the ignored `.local/state` folder. Setup is repeatable. Never pass remote bindings or production credentials.

## A three-minute interview demo

1. Choose **Kite Studio → Morgan Ellis**. Open #1048 and leave an internal note. Switch to Reply and insert a saved response. Upload a small synthetic TXT file. Attachments are visible to everyone authorized to read the parent ticket.
2. Review **Audit log** and **Insights**. Open a second browser profile as **Mila Brooks**. Her mailbox receives the reply and file event. Internal notes stay on the team side.
3. Open **Tide Works → Casey Silva**. Ticket #1048 describes a warehouse schedule instead of the export issue. The automated tests use the actual other team's identifier and verify that lookup, mutation and download are denied.
4. As an admin, try to disable an agent with open work. Reassign it first. Disabling then revokes current sessions.

[Local sign-in](docs/images/sign-in.png) · [Customer view](docs/images/customer.png) · [Audit log](docs/images/audit.png) · [Metrics](docs/images/metrics.png) · [Mobile](docs/images/mobile.png)

## Engineering walkthrough

![Who can download ticket 1048?](docs/decision.en.svg)

Use the same ticket number in two organizations. The Worker resolves membership from the session and checks access to the parent ticket before reading the attachment. Repeat the attempt with the other organization’s identity.

[Reproduce the checks](docs/evidence.md) · [Study guide](docs/study.md) · [AI assistance](docs/AI-ASSISTANCE.md)

## Architecture

```mermaid
flowchart LR
  Browser[React Router and TanStack Query] --> Worker[Hono Worker]
  Browser --> IdP[Local OIDC fixture]
  IdP --> Worker
  Worker --> DB[(D1 membership and tickets)]
  Worker --> R2[(R2 private bytes)]
  Worker --> KV[(KV reply templates)]
  DB --> Outbox[Durable outbox]
  Outbox --> Queue[Queues binding]
  Queue --> Sink[(D1 test mailbox)]
  Recovery[Scheduled recovery] --> Outbox
```

Every application query derives its organization from the active member. A customer can only see their own tickets. D1 batches connect successful mutations to an audit record and a transactional outbox. Queue delivery may repeat. The inbox has a primary key per event.

## Checks and boundaries

```sh
npm run lint
npm test
npx playwright install chromium
npm run e2e
```

To use installed Chrome, set `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH` to its executable. A separate ephemeral state directory and port 6412 are used for integration tests. `npm run e2e` builds the client, type-checks both environments, applies migrations, seeds fixtures, starts workerd and runs API/browser checks. The checked-in workflow performs local validation only.

- The OIDC fixture models authorization code, state, nonce, PKCE, signed ID token validation and server sessions. It is a local test identity provider inside the Worker. No external provider or production identity has been verified.
- The mailbox is a database-backed test sink. No outbound email, live R2 bucket, hosted preview or deployment was created. Cloud charges for these checks were USD 0.
- The list is capped at 200 results, the audit view at 100 and the mailbox at 80. Private downloads accept a maximum of 1 MiB and require access to the parent. There is no malware scanner. Do not use real files.
- Wrangler does not run local cron schedules automatically. Test recovery manually while the local server is running with `curl -fsS http://127.0.0.1:6212/cdn-cgi/local/scheduled`. A manager can also retry undelivered mail for their own organization.
- MIT covers the original code. DM Sans, Space Grotesk and Lucide retain their respective licenses.

[OpenAPI](contract/openapi.yaml) · [Authorization](docs/adr/001-access.md) · [Delivery](docs/adr/002-delivery.md) · [Checks](docs/evidence.md) · [Interview guide](docs/study.md) · [AI usage](docs/AI-ASSISTANCE.md)
