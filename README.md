# Pixile Study

A browser-based academic workspace with assignments, class schedules, projects, grades, focus sessions and a local workload planner. The first workspace includes editable sample records. **Set up workspace** lets a student choose a name and remove the sample records.

## Run locally

Requires Node.js 24. From the repository root run:

```sh
npm ci
npm test
npm run dev
```

Open http://localhost:3000. The server creates the SQLite database in `.data/`. Keep this directory on persistent storage and back it up before migration. The schema lives in `drizzle/0000_workspace.sql`. The local server initializes the first migration idempotently. Run it as a development process on a trusted machine.

## Authentication adapter

The repository contained no Pixile Account implementation, issuer configuration or SSO contract. The shared API receives a verified owner identifier from its runtime adapter. Local development issues an opaque, random, HttpOnly, SameSite cookie. The database stores its digest and expiration. A separate browser profile gets a separate workspace. Hosted Sites uses the identity asserted by its trusted ingress. Never deploy that header adapter behind an ingress that forwards client-supplied identity headers.

A Pixile Account integration should verify its session at the server boundary and map its stable subject to the owner parameter of `api(request, db, owner)`. Authentication secrets belong in the runtime secret store. Sign-in identifiers must never come from client JSON. Deletion removes the application's workspace and feeds. A hosted identity provider manages its own underlying account.

## Deployment

Run `npm run build` to bundle the Worker, its browser assets and the ICS parser into `dist/server/index.js`. The Worker exports both fetch and scheduled handlers. Bind D1 as `DB` and apply the SQL migration before serving workspace requests. Deploy behind HTTPS. New migrations should be appended. The managed Site is owner-private. For standalone deployment, route the workspace through a verified identity adapter.

- `PORT` selects the local server port and defaults to 3000. The development script also accepts `--port`.
- `DB` is a Worker database binding. No API keys are required.
- The Node server checks for stale external calendars every ten minutes. A Worker deployment should invoke the scheduled handler every ten minutes. Each run refreshes up to ten sources older than thirty minutes. Worker calendar visits also trigger server-side refresh checks.
- The local process and hosted Worker share database queries, input checks, authorization and live feed generation.

## Calendar subscriptions

Create a subscription under **Calendar → Calendar subscriptions**. Each HTTPS request reads current server data. Choose a class and/or event category, control description exposure, copy a link, download a snapshot, regenerate a token or revoke it. Feed access is a bearer capability. Keep tokens out of access logs. External calendar clients choose their own refresh intervals.

The token endpoint must be reachable by a calendar provider. On an owner-private Site the outer sign-in gate also covers the feed endpoint. For working external subscriptions, deploy a feed-only HTTPS ingress to the same database with access restricted to the token route. Keep all workspace endpoints authenticated. The included development server exercises the token endpoint directly.

External import accepts HTTPS Google Calendar, Outlook and iCloud feed URLs on an allowlist. Redirects are rejected. Imports have timeout, size and recurrence bounds. Imported events are read-only. Recurring imports cover the previous 31 days and next 366 days.

## Offline and data handling

The service worker caches the application shell and artwork. A device-local workspace snapshot preserves assignments and pending edits. Reconnection retries writes with the last acknowledged database revision. A conflicting revision opens a resolver with local export and a choice between local and server versions. The offline cache remains on the browser profile. Use separate browser profiles on shared devices.

Files are restricted to PDFs, JPEGs, PNGs and text, validated on client and server, limited to 256 KiB each and downloaded as opaque files. The current workspace snapshot has a bounded request size and is also subject to the deployment database's row limits. Large-scale workloads require partitioning storage into individual records and moving attachments to object storage.

## Verification

`npm test` exercises scoped data access, conflicting writes, feed lifecycle, ICS encoding, time zones, duplicate detection, import restrictions, budget-aware planning, file validation, account deletion and DOM-level interaction tests. Browser installation, external provider refresh and real-device performance require deployment-specific acceptance testing.
