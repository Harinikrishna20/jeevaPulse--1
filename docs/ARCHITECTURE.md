# JeevaPulse architecture

## System overview

```text
React 19 / Vite browser client
        │ JSON over HTTP, bearer access token
        ▼
Express 5 API ── middleware: Helmet, CORS, body limit, rate limit,
        │          authentication, role authorization, validation
        ▼
Controllers ── domain services ── Mongoose models
        │                              │
        └──────────────────────────────▼
                              MongoDB replica set
```

The current application is a modular monolith: the React client and Express API are separate workspaces, while API controllers and Mongoose models are deployed together. `ai-service/`, embedded maps, precise geolocation, and dispatch integrations are not implemented. Blood compatibility suggestions are deterministic rules, not an AI model.

## Repository layout

- `client/src/pages/` — role-specific and shared screens.
- `client/src/context/` — browser authentication state.
- `client/src/services/api.js` — shared Axios client.
- `server/routes/` — HTTP paths, role gates, and request validation.
- `server/controllers/` — request orchestration and response serialization.
- `server/services/` — cross-controller operations such as notification and email delivery.
- `server/models/` — MongoDB schemas and indexes.
- `server/middleware/` — authentication, authorization, validation, database readiness, and error handling.
- `server/tests/` — Node test-runner unit tests for models, policies, and services.

## Request lifecycle

1. The browser calls the API with JSON and, for protected routes, `Authorization: Bearer <token>`.
2. Express applies security headers, configured CORS, a 10 KB JSON body limit, and rate limiting.
3. Database-backed routes check MongoDB readiness. Protected routes resolve the active user and token version.
4. Route middleware applies role/organization-verification checks and validates body, path, and query fields.
5. Controllers apply resource ownership and state-transition rules, call Mongoose models/services, and serialize public fields.
6. The centralized error handler returns a stable JSON error shape; unexpected server errors are logged.

## Identity and access

- `User` is the common personal identity for both blood donors and requesters. Donor activity is stored in `DonorProfile`; a single personal account may perform both workflows.
- An admin-created hospital login is a `User` with the `hospital` role, bcrypt-hashed password, a linked verified `Hospital` directory record, and one active `HospitalStaff` assignment. Staff access is checked against the assigned hospital and active status on each request.
- Public registration creates only the common `user` account and cannot create administrators or hospital accounts. Admin accounts are provisioned by the protected setup script. Legacy donor/requester roles are retained only for migrated records and are treated as common-user access.
- Login selects one of three account types (`user`, `hospital`, `admin`) and rejects mismatched credentials. Active hospital status is required; admins can edit, activate, deactivate, and reset hospital accounts through admin-only APIs.
- JWTs expire after 12 hours. A per-user token version supports logout and password-change revocation.
- Optional email notifications are disabled by default and require an authenticated opt-in plus one-time email confirmation. Confirmation tokens are hashed in storage, expire after 30 minutes, and are rate-limited; users can disable email delivery at any time.
- Resource reads use owner/recipient filters in addition to route-level roles. Notification queries are scoped to the authenticated recipient; donation records and certificates are scoped to the donor or selected organization.
- Donor phone sharing and match-directory sharing are separate, explicit opt-ins; volunteer phone sharing is also separate. Match suggestions reveal only name, self-reported blood group, city, and availability to the owner of the request. Patient references, request notes, and private priority reasons are not returned to donors or volunteers.

## Main data relationships

- `BloodRequest` belongs to a requester, optionally links to a hospital record, and contains hospital-verification plus status/priority histories.
- `Hospital` stores a directory listing and its independent verification state; selecting a directory listing does not verify a blood request.
- `HospitalStaff` links an administrator-assigned user to one hospital and an explicit set of permissions.
- `DonorResponse` and `VolunteerResponse` link a user to a request. Donor responses may reveal a phone only with donor consent; volunteer offers are non-clinical and may reveal a phone only with volunteer consent.
- `DonorProfile` stores donor availability and separate contact-sharing and match-directory consent preferences.
- `BloodInventory` belongs to an organization. `InventoryTransaction` stores stock movement and audit history.
- `InventoryTransfer` links source and destination organizations and snapshots the batch details.
- `DonationRecord` links a donor to the organization reviewing the donor-submitted record. Review actor/time are recorded; a certificate endpoint is available only to the donor after verification.
- `Notification` belongs to a recipient and stores a generic event message plus a related resource reference.

## Important state and transaction rules

- Inventory movements are conditional atomic updates; inventory changes and audit records commit together. When a movement references a request, its reservation revision is updated in that same transaction.
- Inventory CSV imports are limited to verified organizations and use a server-side preview followed by a fresh validation and single transaction for all batch and received-transaction inserts.
- Transfer offer, receipt, rejection-return, and cancellation flows use MongoDB transactions to keep transfer state and inventory/audit changes consistent. Notifications for transfer actions are included in those transactions.
- Other notifications are persisted after the primary action. If that write fails, the API reports a warning instead of rolling back the already completed action.
- For opted-in users, email is sent only for newly inserted notifications. Transfer emails are sent after their database transaction commits; delivery failures never roll back the in-app notification or primary action.
- Request priority can only be raised on an active request. Escalations are self-reported coordination signals, not clinical triage.
- Packed red blood cell compatibility is computed by a small, tested ABO/Rh rule utility. The matcher joins active donor profiles to active user records, requires donor opt-in and matching city, excludes demo records and the requester, and prioritizes the exact blood group. It does not expose contact details; a response request is a deduplicated notification, and the donor decides whether to respond. Other blood components are not evaluated with these red-cell rules.
- Compatibility suggestions are preliminary and based on self-reported data. Hospital blood-bank testing and crossmatching remain required; no algorithmic result is medical approval.
- Creating or raising an emergency-priority request sends active administrators an in-app attention notification. This does not call emergency services, assign responders, or dispatch volunteers; users are instructed to contact local emergency services themselves for immediate danger.
- The admin-only demand outlook aggregates request units by blood group and component across the system, including requests later cancelled. Its experimental next-week baseline divides 28-day demand by four, reports a recent trend, and omits categories with fewer than three requests; it is not a trained AI model or a clinical/stock-allocation recommendation.
- The admin analytics service returns bounded UTC-window MongoDB counts and aggregates, with all/real/demo scopes. It fills daily series gaps with zeroes, limits custom periods to 90 days, and builds a recent activity feed without patient references, request notes, contact details, or notification bodies.
- A one-shot inventory alert job evaluates the same expiry and low-stock rules as the inventory API, then creates a count-only in-app notification per affected organization per UTC day. It must be invoked by an external scheduler; opted-in email is attempted after the alert is stored.
- Administrator audit events capture organization verification decisions and administrator-initiated request status/priority changes. They store actor/resource IDs, before/after state, and timestamps, but no free-form notes or patient references. Audit writes occur after successful updates and produce an explicit warning if persistence fails; the history is operational, not tamper-proof.
- Fictional demo entities reuse the existing MongoDB models and carry `isDemo: true`; an idempotent seeder uses deterministic IDs and preflights collisions with non-demo records. Demo generation/reset require an explicit non-production opt-in and an exact database-name allowlist. Reset filters every collection by `isDemo: true`; user-visible request, inventory, notification, organization, and donation responses carry the marker for clear labeling.
- Donation submissions stay pending until the selected verified organization reviews them. The generated acknowledgment is not medical or government proof.
- Volunteer offers are not dispatch assignments. The system does not contact emergency services, provide clinical decisions, or locate volunteers.
- Request details provide an explicit link that opens the request city in OpenStreetMap. No precise patient coordinates are collected or stored; the city is sent externally only after the user follows the link.

## Runtime configuration and boundaries

- Node.js 20.19+ or 22.12+, npm, and MongoDB are required for normal operation.
- `MONGODB_URI` is required for all database-backed APIs. Inventory/transfer transactions require a MongoDB replica set, such as Atlas.
- `JWT_SECRET` must be at least 32 bytes. Password recovery also requires SMTP configuration.
- Google sign-in is optional and requires the same Google OAuth Web client ID in server `GOOGLE_CLIENT_ID` and client `VITE_GOOGLE_CLIENT_ID`. The API validates Google ID tokens and never trusts client-supplied profile data.
- In production, startup requires `MONGODB_URI`, a non-empty 32-byte `JWT_SECRET`, and `CLIENT_ORIGIN` set to the exact HTTPS origin. `/api/health/live` and `/api/health/ready` provide separate liveness/readiness checks.
- Optional notification email delivery uses the same SMTP settings and requires the recipient to confirm their address.
- Configure a host scheduler to run `npm run inventory-alerts --workspace server` once daily from the project root; the API process does not start an in-memory scheduler.
- `CLIENT_ORIGIN` controls the allowed browser origin. Inventory alert thresholds are configurable through `INVENTORY_EXPIRY_ALERT_DAYS` and `INVENTORY_LOW_STOCK_THRESHOLD`.
- `GET /api/health` reports API and database connection status independently.
- Embedded maps, precise geolocation, trained AI forecasting/recommendations, emergency dispatch, general scheduled messaging, and clinical compatibility/eligibility decisions are outside the implemented system. Emergency requests trigger internal admin notifications only.

## Validation and testing

Run backend tests from the project root:

```powershell
npm test --workspace server
```

The client production build is `npm run build`; on Windows environments where Application Control blocks Rollup’s native binary, that build cannot run until the policy allows it. MongoDB-backed integration flows require a configured replica-set URI.
