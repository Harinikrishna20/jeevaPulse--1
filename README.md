# JeevaPulse

JeevaPulse is being built as an emergency blood coordination platform. This repository currently contains a React/Vite client, an Express API, MongoDB connection setup, authentication, donor coordination, volunteer offers for non-clinical support, blood requests with audited priority escalation and internal admin attention alerts, organization-scoped inventory management with scheduled alert notifications, verified-organization inventory transfers, in-app notifications with optional confirmed email delivery, organization-verified donation records, an admin-only experimental demand-trend baseline, and database-backed admin analytics with explicitly scoped fictional demo records. Request details include an explicit city-only OpenStreetMap link; embedded maps, precise geolocation, trained AI recommendations, and emergency dispatch automation are not implemented.

## Project layout

- `client/` — React application, page components, API client, and styling.
- `server/` — Express application, MongoDB connection, and API routes.
- `ai-service/` — reserved for a future Python forecasting and recommendation phase.
- `docs/` — [API reference](./docs/API.md) and [architecture overview](./docs/ARCHITECTURE.md).

## Requirements

- Node.js 20.19+ or 22.12+
- npm
- MongoDB Atlas URI or a local MongoDB instance (optional for the initial UI/API health check)

## Install

From the project root in PowerShell:

```powershell
npm install
Copy-Item server\.env.example server\.env
Copy-Item client\.env.example client\.env
```

Edit `server\.env` and configure:

- `MONGODB_URI` — your MongoDB connection string.
- `JWT_SECRET` — a private random value of at least 32 characters. Generate one in PowerShell:

  ```powershell
  $secretBytes = New-Object byte[] 48
  [System.Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($secretBytes)
  [Convert]::ToBase64String($secretBytes)
  ```

- `EMAIL_HOST`, `EMAIL_PORT`, `EMAIL_SECURE`, `EMAIL_USER`, `EMAIL_PASSWORD`, and `EMAIL_FROM` — SMTP settings needed for password recovery and optional, double-opt-in notification emails.
- `GOOGLE_CLIENT_ID` in `server\.env` and the same public client ID as `VITE_GOOGLE_CLIENT_ID` in `client\.env` — enables Google sign-in. Create an OAuth 2.0 Web application client in Google Cloud Console, add the frontend origins under **Authorized JavaScript origins** (for local development, `http://localhost:5173`), and use its client ID in both files. The client ID is public; do not put a client secret in Vite configuration. Restart the API and Vite after configuring it.
- `INVENTORY_EXPIRY_ALERT_DAYS` and `INVENTORY_LOW_STOCK_THRESHOLD` — optional inventory alert thresholds (defaults: 30 days and 5 units).

If you do not have a database yet, remove or leave `MONGODB_URI` blank; database-backed APIs report that the database is unavailable. Authentication routes require a configured JWT secret and MongoDB. Hospital account creation and inventory/transfer writes use MongoDB transactions, so use MongoDB Atlas or another replica-set deployment; a standalone local MongoDB server does not support these operations. Password recovery returns a configuration error until SMTP is configured. Google sign-in displays a setup notice until both Google client ID settings are added. Never commit `.env` files or share credentials.

For production, set `NODE_ENV=production`, `MONGODB_URI`, a randomly generated `JWT_SECRET` of at least 32 bytes, and `CLIENT_ORIGIN` to the exact HTTPS frontend origin (for example, `https://app.example.com`, with no path). The API fails startup if these requirements are not met; the development defaults are not accepted in production.

## Fictional demo dataset

The admin-only **Demo data** page and CLI manage clearly labelled fictional records; they do not represent actual platform usage, verified donations, real emergencies, or available blood. The seeder creates 100 unique donor accounts, 25 volunteers, 20 fictional Bengaluru-area organizations, requests, responses, donation demo records, notifications, and inventory batches across the previous seven days. Every record is tagged `isDemo: true`; accounts use `@example.com` addresses and non-routable-looking placeholder numbers.

Demo generation is deliberately disabled by default. To enable it in a non-production environment, edit the existing `server\.env` (do not overwrite it) and set `DEMO_DATA_ENABLED=true`, `DEMO_DATABASE_NAME` to the exact database name in the connection, and `DEMO_ACCOUNT_PASSWORD` to a unique 12–72 character local demo password. Use only a database intended for demonstrations, never a production database. After enabling, restart the API. From the project root, run:

```powershell
npm run demo-data:counts --workspace server
npm run demo-data:seed --workspace server
```

Seeding is idempotent and only inserts records with fixed demo identifiers; it refuses collisions with non-demo accounts/records. Demo accounts share the local demo password from the environment. The authenticated admin page shows demo-only counts and the generated account date range. To remove **only** tagged demo documents, run:

```powershell
npm run demo-data:reset --workspace server
```

CLI and admin generation/reset are disabled when `NODE_ENV=production`, and also require the explicit enable flag plus exact database-name match. Do not use the generated donation acknowledgments or inventory as real-world proof/availability. Rotate any credentials that have been pasted into chat or otherwise disclosed.

## Run in development

From the project root:

```powershell
npm run dev
```

The client runs at `http://localhost:5173` and the API at `http://localhost:5000`. To run either service separately, use `npm run dev:client` or `npm run dev:server`.

The API health endpoint is `http://localhost:5000/api/health`. If `MONGODB_URI` is unset, the API still starts for development setup and reports the database as disconnected. If a URI is set but MongoDB cannot be reached, the server reports the connection error and exits rather than pretending the database is available. Use `/api/health/live` for liveness and `/api/health/ready` for readiness; readiness returns `503` while MongoDB is disconnected. Inventory batch creation and stock movements use MongoDB transactions, so use MongoDB Atlas or another replica-set deployment; a standalone local MongoDB server does not support these operations. Admin analytics require MongoDB and support today, 7-day, 30-day, and up-to-90-day custom UTC windows, with all, real-only, or fictional-demo-only scope.

## Authentication setup

Public registration creates only a common personal account with full name, email, password, and date of birth. A user can donate and request blood with that same account; donation profile details are collected only when they choose to donate. Google sign-in creates the same common account and prompts for date of birth if it is missing. The login page has separate User, Hospital, and Admin choices, each of which opens its own dashboard. Hospital accounts cannot register publicly: an administrator creates them from **Admin dashboard → Hospitals → Register Hospital**. The account is stored with the `hospital` role, a bcrypt-hashed password, a verified hospital directory record, and an active hospital-staff assignment. Administrators are provisioned only through the secure setup script.

Blood requests are assigned to a hospital only when the requester selects an active, verified directory suggestion; the API stores its MongoDB ID on the request. Typed hospital names are preserved for review but never create an assignment. An administrator can link an older unassigned request from its detail page by selecting a verified hospital record and confirming the action. Hospital portals query by that exact hospital ID, so another hospital cannot see the request.

Existing donor/requester accounts and legacy organization accounts can be migrated without deleting their records. First configure `MONGODB_URI`, back up the database, and inspect the dry-run counts:

```powershell
npm run migrate:unified-users --workspace server
```

After confirming the target database and reviewing the backup, apply the migration:

```powershell
npm run migrate:unified-users --workspace server -- --apply
```

The migration preserves user IDs, converts donor/requester roles to the common `user` role, creates missing donor profiles, links legacy organization accounts to hospital/staff records, and attaches old requests to pending hospital records. Requests without prior hospital verification remain unavailable to donors until a hospital staff member or administrator reviews them. Legacy users without a date of birth can complete it from their profile after signing in.

To provision the first administrator, set these variables in the current PowerShell session and run the one-time command. Use a unique password of at least 12 characters:

```powershell
$env:ADMIN_NAME = "JeevaPulse Administrator"
$env:ADMIN_EMAIL = "admin@example.com"
$env:ADMIN_PASSWORD = "use-a-unique-password-here"
npm run create-admin --workspace server
Remove-Item Env:ADMIN_NAME, Env:ADMIN_EMAIL, Env:ADMIN_PASSWORD
```

The script refuses to overwrite an existing account. Sign in at `/login` and choose **Admin Login**. From the dedicated admin dashboard, open **Hospitals** and use **Register Hospital** to enter the hospital name, email, phone, address, city, and an initial password (12–72 bytes). The new account can then use **Hospital Login**; deactivating it from the hospital account list blocks future logins. Existing hospital directory listings and legacy hospital/blood-bank accounts can still be managed through the review and staff-assignment tools.

To test the three dashboards without creating demo records:

1. Sign up normally and use **User Login**. Confirm that the user dashboard, donation profile, request flow, hospital directory, and activity pages use the same account. For an active, hospital-verified packed-red-cell request, use **Find donors** to search only opted-in profiles; direct attempts to open `/hospital-staff` or `/admin/dashboard` must be denied.
2. Provision the first administrator with `npm run create-admin --workspace server`, then use **Admin Login**. Confirm the separate admin dashboard, create a hospital under **Hospitals → Register Hospital**, and link any older unassigned request from its detail page by selecting and confirming the correct hospital.
3. Use the hospital email and initial password with **Hospital Login**. Confirm it opens `/hospital-staff`; deactivate it as admin and verify the next login is rejected with an inactive-account message. Reactivate it to restore access.
4. Confirm a hospital login cannot open `/admin/dashboard` and its hospital portal only shows requests assigned to its own account.

The application uses actual MongoDB records for its dashboards. No hospital account or operational statistic is pre-seeded by this workflow. The automated test suite stubs persistence for account workflow tests; it does not connect to your database.

Access tokens expire after 12 hours. The browser keeps them in session storage; signing out or changing a password revokes the token family through a per-account session version. This is a starter authentication flow, not a substitute for a production security review.

## Verify the setup

```powershell
npm run check
Invoke-RestMethod http://localhost:5000/api/health
```

`npm run check` runs the backend tests and production client build. The health response reports API and database state separately. The frontend displays those real service states; no operational statistics or sample availability are fabricated.

## Current phase

The application includes common personal accounts for both donation and request workflows; role-restricted admin and hospital staff portals; a verified hospital directory; pending hospital verification for new requests; request status histories; donor responses; opt-in donor contact and match-directory sharing; and a deterministic packed-red-cell compatibility aid. The compatibility aid uses self-reported donor groups and city-level matching only; it is not AI, medical approval, or a substitute for blood-bank testing and crossmatching. Request details include city-only OpenStreetMap links; precise geolocation, trained AI, emergency dispatch, and donation camp management are not implemented.

## Phase 3 API

- `GET/PATCH /api/donors/me` — read/update donor availability, self-reported last donation date, and optional phone-sharing consent.
- `GET /api/donors/me/responses` — list a donor's own responses.
- `GET/POST /api/blood-requests` — list permitted requests or create a request as a requester/verified hospital. Lists can be filtered by blood group, component, priority, city, hospital/organization name, and (for owner/admin views) status.
- `GET /api/blood-requests/:id` — retrieve details permitted to the signed-in user.
- `PATCH /api/blood-requests/:id/status` — cancel an owned request; verified hospital creators or administrators can progress/fulfill requests.
- `POST /api/blood-requests/:id/responses` and `DELETE /api/blood-requests/:id/responses/me` — express or withdraw donor interest.

Donor contact details are withheld from request coordinators unless the donor explicitly opts in. Patient references and coordination notes are only returned to the request owner/administrator, and must not contain identifying patient data. Blood-group filtering is a label filter—not a compatibility decision. Donor availability and donation dates are self-reported; clinical eligibility and compatibility must be confirmed by qualified healthcare professionals.

## Phase 6 emergency escalation

- `PATCH /api/blood-requests/:id/priority` — a request owner or administrator raises an active request from standard to urgent/emergency or urgent to emergency. A reason is optional; the change is recorded in the request's private priority audit history.
- Creating a request with urgent or emergency priority is recorded in that audit history; a reason is not required.

Priority can never be lowered through this workflow. Escalations are self-reported coordination signals, not clinical triage; emergency-priority requests create internal in-app admin attention notifications but do not page responders or contact emergency services. Emergency requests sort ahead of lower-priority requests in the existing request list. If there is immediate danger, contact local emergency services. Donor-facing request records show the priority but do not reveal private escalation reasons.

## Phase 4 inventory API

- `GET /api/inventory` and `GET /api/inventory/alerts` — verified organization inventory and current expiry/low-stock summaries; administrators can read across organizations.
- `GET /api/inventory/export?bloodGroup=...&component=...` — download filtered inventory as a UTF-8 CSV, capped at 10,000 batches; access uses the same organization/admin scope as inventory reads.
- `POST /api/inventory/import/preview` and `POST /api/inventory/import` — preview, then atomically import up to 100 batches from a verified organization's CSV template. Both accept raw `text/csv`; import rows create received-stock transaction records.
- `POST /api/inventory` — add a batch with a unique organization-scoped batch ID and collection/expiry dates.
- `POST /api/inventory/:id/transactions` — reserve, release, issue, or dispose units. Supply a UUID `Idempotency-Key`; reserve/issue require an in-progress request ID, release accepts an in-progress, cancelled, or fulfilled request ID, and disposal requires a reason.
- `GET /api/inventory/:id/transactions` — view the batch's transaction history.

Only verified hospital/blood-bank accounts can add or move stock. Reserve, release, and issue actions must reference a request in a permitted status; reserved and issued units are tracked against that request and batch. Conditional atomic updates prevent negative quantities; each stock change and its audit record commit together. Expired stock cannot be reserved or issued. Expired reserved units must first be released to available stock and then disposed; release does not make expired stock allocatable. Inventory can be filtered and downloaded as CSV; spreadsheet formulas are neutralized and exports over 10,000 batches must be narrowed with filters. CSV import requires the provided six-column template, validates all rows and organization-scoped duplicate IDs during preview, and commits all rows with received-stock audit records in one transaction or none. It is limited to 100 rows and requires the same MongoDB replica-set support as other inventory transactions. The `GET /api/inventory/alerts` endpoint reports current conditions. A one-shot daily job can send organization-scoped in-app alerts and optional confirmed emails; run `npm run inventory-alerts --workspace server` from the project root using an external scheduler. The job deduplicates per organization per UTC day and uses the same expiry/low-stock thresholds as the API. Inventory batches remain organization-scoped; the transfer API is the supported path for moving units between organizations.

## Phase 5 organization transfers

- `GET /api/transfers/organizations?search=...` — search verified destination organizations by name; contact details are not exposed.
- `POST /api/transfers` — offer units from an eligible batch to a verified organization. Supply a UUID `Idempotency-Key`; the offer reserves source units.
- `GET /api/transfers?direction=incoming|outgoing` — list transfers involving the signed-in organization.
- `PATCH /api/transfers/:id/decision` — the recipient accepts or rejects a pending offer. Accept only after physical receipt; acceptance atomically transfers the source units and creates a destination batch with the source batch's blood group, component, collection date, and expiry date.
- `PATCH /api/transfers/:id/cancel` — the sender cancels a pending offer while the units remain in its physical custody.
- `PATCH /api/transfers/:id/return` — after rejection, the sender confirms the units have physically returned; only then are they released to available stock.

Cancelling a pending offer releases its reservation. Rejection leaves the source units reserved until physical return is confirmed, preventing stock from appearing available while it may be elsewhere. An expired batch cannot be accepted; the sender can cancel it if still in its custody, or the recipient can reject it and the sender can confirm its return before disposal. Transfer writes and both organizations' inventory audit records use MongoDB transactions, so a replica-set deployment is required. This workflow records receipt confirmation but does not track dispatch or in-transit custody. Transfer notes are shared with both organizations and must not contain patient-identifying information.

## Phase 7 in-app notifications

- `GET /api/notifications?page=1&limit=20&unreadOnly=true` — view your own notifications and unread count.
- `GET /api/notifications/unread-count` — read your current unread count.
- `PATCH /api/notifications/:id/read` and `PATCH /api/notifications/read-all` — mark your notifications as read.

Notifications are generated for donor responses, volunteer offers, request status/priority changes, inventory transfer offers/updates, scheduled inventory alerts, donation record submissions/reviews, and organization verification decisions. Transfer notifications commit in the same MongoDB transaction as the transfer action; opted-in email copies are sent only after commit. Other notification writes run after the primary action; if persistence or email delivery fails, the API returns a warning while preserving the saved action and in-app notification. Messages omit donor contact details, patient references, and private escalation reasons. Email copies require an explicit preference and confirmed address. The authenticated workspace shows a notification feed and periodically refreshed unread badge. Push and external messaging are not implemented.

## Phase 8 donation verification

- `GET /api/donations/organizations` — list active, verified hospitals and blood banks for donors.
- `POST /api/donations` and `GET /api/donations/me` — submit and review your own donation records. Submissions are self-reported and remain pending until the selected organization reviews them. A rejected record can be resubmitted for the same date.
- `GET /api/donations/organization` — view pending records submitted to the authenticated verified organization.
- `PATCH /api/donations/:id/verification` — organization representatives verify or reject records; rejection requires an explanation.
- `GET /api/donations/:id/certificate` — retrieve the certificate details for your own verified record.

Only the selected organization can review a pending record, and only its donor can retrieve its certificate. The printable acknowledgment identifies the donor, organization, date, and verifier; it is a JeevaPulse record, not a medical document or proof of clinical eligibility or transfusion compatibility. Do not enter patient or sensitive medical information in organization reference codes or rejection explanations.

## Phase 9 volunteer coordination

- Volunteers can browse active blood requests, offer non-clinical coordination help, withdraw their offer, and review their own offer history.
- Request owners and administrators can see interested volunteers. A volunteer’s phone number is hidden unless they explicitly opt in; volunteers can revoke that sharing choice from the request page.
- `POST /api/blood-requests/:id/volunteer-responses`, `DELETE /api/blood-requests/:id/volunteer-responses/me`, and `PATCH /api/blood-requests/:id/volunteer-responses/me` — create/withdraw an offer or update contact-sharing consent.
- `GET /api/volunteers/me/responses` — list your volunteer offers.

Volunteer offers are not assignments or dispatch instructions. The platform does not locate volunteers, provide clinical guidance, or contact emergency services.

## Phase 10 organization review

- `GET /api/admin/organizations?status=pending&page=1&limit=20` — administrator-only, paginated list of hospital and blood-bank accounts by verification status.
- `PATCH /api/admin/organizations/:id/verification` — verify or reject an organization account. The organization receives an in-app notification of a changed decision.

Verification is an administrator action; JeevaPulse does not validate organization credentials or provide document-based identity proof. Confirm credentials using trusted sources before enabling organization features.

## Phase 15 administrator audit history

- `GET /api/admin/audit-log?action=organization_verification&page=1&limit=20` — administrator-only, paginated history of organization verification decisions and administrator-initiated request status/priority changes.

Entries include the administrator, resource ID, before/after state, and timestamp. They deliberately exclude patient references, escalation reasons, and free-form notes. Events are recorded after a successful change; if the audit write fails, the API returns an `auditWarning`. The history begins at deployment and is an operational audit trail, not a tamper-proof compliance archive.
