# Contributing to EdgeDesk

Start with the English or Spanish README and the architecture decision records. Open a focused branch. Describe the failing case first, then implement the smallest change that fixes it. Include a negative test and a short note on the tradeoff. Keep user-facing changes keyboard accessible, verify a narrow viewport, and use fictional fixtures.

## Local gates

Use Node 24, `npm ci --ignore-scripts`, `npm run setup`, `npm run lint`, `npm test` and `npm run e2e`. Install Chromium for Playwright or use the documented binary override. For a permission change, add tests for another organization, a customer under the same organization and a disabled staff session. Exercise duplicate delivery or queue failure for event changes.

Keep lockfiles in sync. Use a separate database or local state for tests. Never run cleanup scripts against shared resources. Document any AI assistance, the code you inspected yourself, the checks you ran, and what remains unverified. Commit messages should describe an actual change. Do not publish packages, data or deployments from CI.
