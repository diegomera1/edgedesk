# Security policy for EdgeDesk

This repository is intended for source review and isolated demonstrations. Run it on loopback. Never expose the demo server or its sample accounts to the internet. Use only local, synthetic fixtures. Do not paste credentials or real records into issues, logs, screenshots or pull requests. Keep local settings and generated data out of Git.

## Trust boundary

Local identities are synthetic and selectable only through a loopback-only provider fixture. Session IDs are opaque and stored as digests. Authorization is resolved from current D1 membership, never an organization supplied by a browser. Verify the parent ticket before touching R2. Notes and private drafts are distinct from public replies. No credential or queue body should be logged. Do not connect this demonstration identity system to a real tenant or expose it with a tunnel.

## Reporting

Report concerns privately to the repository owner through an established private channel. If GitHub private vulnerability reporting is available, use it. Include the affected commit, expected and observed behavior, and a minimal synthetic regression case. Do not test anyone else’s service. If credentials are ever disclosed, notify their owner privately and arrange revocation before any cleanup.

Only the current development branch is maintained. Review security advisories and rerun negative cases before any release.
