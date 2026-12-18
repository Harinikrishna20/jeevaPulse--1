# JeevaPulse API reference

This reference describes the implemented Express API. It is maintained alongside the routes; validation and authorization in the server are authoritative.

## Conventions

- Local base URL: `http://localhost:5000/api`.
- Send and receive JSON unless an endpoint returns no content.
- Protected routes require `Authorization: Bearer <access-token>`. Access tokens expire after 12 hours.
- All routes except `GET /health` require a connected MongoDB database. Database-dependent requests return `503` while MongoDB is unavailable.
- Query parameters are validated; paginated endpoints return `page`, `limit`, `totalItems`, and `totalPages`.
- The server limits JSON request bodies to 10 KB and applies a general limit of 300 requests per 15 minutes. Login is limited to 10 attempts per 15 minutes, password-reset requests to 5 per hour, email-notification opt-in requests to 3 per hour, and confirmation-token checks to 10 per hour. Per-account email confirmation resends also have a 10-minute cooldown; disabling email notifications is not subject to the opt-in limit.
- Route validation errors return `400` with `{ "error": "Validation failed", "details": [{ "field": "...", "message": "..." }] }`. Database duplicate-key conflicts return `409`; authentication/authorization failures return `401`/`403`. Other errors return `{ "error": "..." }`; unexpected failures return a generic `500`.
- Some actions may succeed even if a follow-up in-app notification or opted-in email cannot be delivered. Such responses include `notificationWarning`; the primary action and saved in-app notification remain intact when email delivery fails.

### Roles

Public registration creates only the common `user` account type. A personal account can both donate and request blood; the API keeps donor details in a separate profile. `POST /auth/login` accepts optional `accountType` values `user`, `hospital`, or `admin` (omitting it defaults to `user` for API compatibility) and rejects credentials belonging to a different type. Hospital accounts cannot register publicly: an administrator creates them through the hospital-account endpoints below. Admin accounts are provisioned out of band. Unlisted role permissions are denied.

## Health

| Method and path | Access | Description |
|---|---|---|
| `GET /health` | Public | Returns API status and MongoDB connection status. |
| `GET /health/live` | Public | Liveness probe; returns `200` when the API process can serve requests. |
| `GET /health/ready` | Public | Readiness probe; returns `200` when MongoDB is connected, otherwise `503`. |

## Public platform summary

| Method and path | Access | Description |
|---|---|---|
| `GET /public/summary` | Public, rate-limited | Returns aggregate counts for active donor accounts, available donors, verified active facilities, active/emergency/fulfilled requests, and verified donations. Includes up to eight generic recent activity entries. Demo records and personal details are excluded. |

## Authentication and profile

| Method and path | Access | Description / body |
|---|---|---|
| `POST /auth/register` | Public | Creates a common personal account. Required: `fullName`, `email`, `password`, `dateOfBirth`. Returns an access token and user. It does not collect donor or patient details. |
| `POST /auth/login` | Public | Body: `email`, `password`, optional `accountType` (`user`, `hospital`, or `admin`; defaults to `user`). Credentials must match the selected type. Hospital login requires an active account and active hospital assignment. Returns an access token and user. |
| `POST /auth/google` | Public, rate-limited | Verifies a Google Identity Services ID credential server-side and returns an access token for the common personal account. Body: `credential`. If date of birth is missing, complete it through `PATCH /profile/me`. Existing accounts are linked only when Google confirms the same email address. Requires `GOOGLE_CLIENT_ID` on the API and matching `VITE_GOOGLE_CLIENT_ID` on the client. |
| `GET /auth/me` | Authenticated | Returns the current user. |
| `POST /auth/logout` | Authenticated | Revokes the current token family. Returns `204`. |
| `POST /auth/change-password` | Authenticated | Body: `currentPassword`, `newPassword`. Revokes existing tokens. Returns `204`. |
| `POST /auth/password-reset/request` | Public | Body: `email`. Returns a generic `202` response to avoid account enumeration. Requires SMTP configuration. |
| `POST /auth/password-reset/confirm` | Public | Body: `token`, `newPassword`. Returns `204` on success. |
| `PATCH /profile/me` | Authenticated | Updates supplied fields among `fullName`, `phone`, `city`, `dateOfBirth`, and `bloodGroup`. |
| `POST /profile/me/email-notifications` | Authenticated, rate-limited | Body: `enabled` (boolean). Email notifications are disabled by default; enabling sends a double-opt-in confirmation to the account address. Disabling takes effect immediately. |
| `POST /profile/email-notifications/verify` | Public, rate-limited | Body: `token`. Confirms the email address and enables notifications. Confirmation tokens expire after 30 minutes and can only be used once. |

Passwords must contain 8–72 UTF-8 bytes (admin-created hospital passwords require 12–72 bytes). Public hospital-directory submissions remain pending until admin review and do not create login accounts.

## Hospital directory

| Method and path | Access | Description / query |
|---|---|---|
| `GET /hospitals?q=Ap&limit=8` | Public | Searches verified, active, non-demo hospitals by hospital name, address, city, or state prefix. `q` is limited to 80 characters; `limit` is 1–20. An empty query returns no items. |
| `GET /hospitals/:id` | Public | Returns public directory details for one verified, active, non-demo hospital. |
| `POST /hospitals/submissions` | Authenticated common user, rate-limited | Submits hospital details for administrator review. Submission is not verification and does not make the hospital publicly searchable until approved. |

The current organization profile stores city-level location only; addresses, postal codes, and coordinates are not available. No external directory provider is configured.

## Donors

| Method and path | Access | Description / body |
|---|---|---|
| `GET /donors/me` | Authenticated common user | Returns donor settings and profile information. |
| `PATCH /donors/me` | Authenticated common user | Updates supplied fields among `bloodGroup`, `phone`, `city`, `availability` (`available`, `unavailable`, `paused`), `shareContactOnResponse` (boolean), `shareInMatchDirectory` (boolean), and `lastDonationAt` (date or empty string to clear). Match-directory sharing is opt-in and reveals only name, self-reported blood group, city, and availability to the owner of a matching request; it never shares phone/email. |
| `GET /donors/me/responses` | Authenticated common user | Lists the user's own request responses. |

## Volunteers

| Method and path | Access | Description / body |
|---|---|---|
| `GET /volunteers/me/responses` | Volunteer | Lists the volunteer’s own offers. |

Volunteer offers are created, withdrawn, and updated through the blood-request routes below. Phone sharing is opt-in. Offers are not assignments or dispatch instructions.

## Blood requests

| Method and path | Access | Description / body |
|---|---|---|
| `GET /blood-requests` | Common user, verified hospital, admin | Lists requests. Supports `page`, `limit` (maximum 50), `bloodGroup`, `component`, `priority`, `city`, `hospitalName`, and `status` (for owner/hospital/admin views). `hospitalName` and `city` use literal, case-insensitive partial matching. Donors only receive active, hospital-verified requests, except that a respondent can reopen their own request details. |
| `POST /blood-requests` | Authenticated common user, verified hospital | Creates a request. Required for personal users: `bloodGroup`, `component`, `quantity`, `city`, `patientName`, and `contactPhone`. A request is assigned only when `hospitalId` refers to an active, verified hospital; typed hospital text remains unassigned until an administrator explicitly links it. New requests are pending hospital verification and are not visible to donors until verified. An optional priority reason, if supplied, must be 10–300 characters. Emergency priority sends active administrators an in-app attention notification; notification failure is returned as `notificationWarning` after the request is saved. |
| `POST /blood-requests/guest` | Public, limited to 3 requests per hour per IP | Creates an account-free request. Body: `patientName`, `contactPhone`, `bloodGroup`, `component`, `quantity`, `city`, `hospitalName`; optional `priority`, `priorityReason`, `requiredBy`. A supplied priority reason must be 10–300 characters. Returns a one-time tracking token; clients place it in the URL fragment so it is not sent in normal HTTP requests or referrers. Guest tracking expires after 30 days. Phone numbers are not OTP-verified. |
| `POST /blood-requests/guest/track` | Public, rate-limited | Body: `token` (64 hex characters). Returns private request details and donor/volunteer responses to the bearer of the tracking link. |
| `POST /blood-requests/:id/guest-cancel` | Public, rate-limited | Body: `token`. Cancels an active guest request after validating its tracking token. |
| `GET /blood-requests/:id` | Donor, volunteer, requester, verified hospital, admin | Returns request details permitted to the caller. Patient references, coordination notes, and private priority reasons are limited to the request owner/admin. |
| `GET /blood-requests/:id/compatibility` | Request owner | Returns rule-based preliminary packed-red-cell donor-group matches from active, available, non-demo donor profiles that opted into match-directory sharing. Matching is city-level and excludes the requester. Donor results are returned only after hospital verification while the request is active; results are limited to 100 cards while the count reports all matches. |
| `POST /blood-requests/:id/compatibility/:donorId/contact` | Request owner | Sends one deduplicated in-app notification to an eligible donor. Allowed only for active, hospital-verified packed-red-cell requests. The donor chooses whether to respond; the request owner does not receive donor contact details from this action. |
| `PATCH /blood-requests/:id/status` | Requester, verified hospital, admin | Body: `status` (`in_progress`, `fulfilled`, or `cancelled`), optional `note`. Permissions depend on ownership and role. |
| `PATCH /blood-requests/:id/priority` | Requester, verified hospital, admin | Raises an active request’s priority. Body: `priority` (`urgent` or `emergency`), `reason` (10–300 characters). Priority cannot be lowered. Raising to emergency sends active administrators an in-app attention notification; it does not dispatch responders. |
| `POST /blood-requests/:id/responses` | Donor | Expresses interest in an active request. Donor availability must be `available`. |
| `DELETE /blood-requests/:id/responses/me` | Donor | Withdraws the donor’s response. |
| `POST /blood-requests/:id/volunteer-responses` | Volunteer | Offers non-clinical coordination support. Optional body: `sharePhone` (boolean, defaults to false). |
| `PATCH /blood-requests/:id/volunteer-responses/me` | Volunteer | Body: `sharePhone` (boolean). A phone number must be on the volunteer’s profile to opt in. |
| `DELETE /blood-requests/:id/volunteer-responses/me` | Volunteer | Withdraws the volunteer offer and turns off phone sharing. |

Donor phone numbers are only shared when the donor enabled contact sharing and responded. Volunteer phone numbers are only shared when the volunteer opted in. The compatibility aid uses red blood cell group rules only for packed red blood cell requests; it does not apply to whole blood, plasma, or platelets. It uses self-reported groups and is not an AI model or medical approval. The hospital blood bank must confirm compatibility through appropriate testing and crossmatching.

### Hospital staff portal

| Method and path | Access | Description |
|---|---|---|
| `GET /hospital-staff/dashboard` | Active staff with `requests:read` | Returns actual counts and recent request activity for the assigned hospital only. |
| `GET /hospital-staff/requests` | Active staff with `requests:read` | Lists requests for the assigned hospital only; supports pagination, workflow status, and search. |
| `PATCH /hospital-staff/requests/:id/verification` | Active staff with `requests:verify` | Verifies or rejects a request belonging to the assigned hospital. Rejection requires a reason. Selecting a hospital from the directory does not verify a request. |
| `PATCH /hospital-staff/requests/:id/status` | Active staff with `requests:update` | Moves a verified request through blood-arranged and completed states. |
| `PATCH /hospital-staff/contact` | Active staff with `bloodBank:update` | Updates the assigned hospital's contact and location details. |

Admins manage hospital directory verification and staff assignment under `/admin/hospitals` and `/admin/hospitals/:id/staff`. Admin-created hospital accounts are linked to one hospital and can access only their assigned hospital's records.

The request detail page offers an explicit OpenStreetMap link using the request city only. The client does not collect or store precise patient coordinates; the city is sent to OpenStreetMap only when a user opens the link.

## Inventory

All inventory routes require a verified hospital/blood-bank account, except reads which also allow administrators.

| Method and path | Access | Description / body |
|---|---|---|
| `GET /inventory` | Verified hospital/blood bank, admin | Lists batches. Supports `page`, `limit` (maximum 100), `bloodGroup`, `component`; admins may also filter by `organizationId`. |
| `GET /inventory/export` | Verified hospital/blood bank, admin | Downloads matching inventory as UTF-8 CSV. Supports `bloodGroup`, `component`; admins may also filter by `organizationId`. Limited to 10,000 batches. |
| `POST /inventory/import/preview` | Verified hospital/blood bank | Raw `text/csv` body. Validates the import template and returns valid rows plus row-specific errors without writing inventory. |
| `POST /inventory/import` | Verified hospital/blood bank | Raw `text/csv` body. Revalidates, then imports all rows and creates received-stock transaction records in one MongoDB transaction. |
| `GET /inventory/alerts` | Verified hospital/blood bank, admin | Returns near-expiry, expired, and low-stock batches with active thresholds. |
| `POST /inventory` | Verified hospital/blood bank | Creates a batch. Body: `batchId`, `bloodGroup`, `component`, `collectionDate`, `expiryDate`, `quantity`. |
| `GET /inventory/:id/transactions` | Verified hospital/blood bank, admin | Lists a batch’s paginated audit history. Supports `page` and `limit` (maximum 100). |
| `POST /inventory/:id/transactions` | Verified hospital/blood bank | Moves stock. Header: `Idempotency-Key` (UUID). Body: `type` (`reserve`, `release`, `issue`, `dispose`), `quantity`; `requestId` is required for reserve/release/issue and `reason` for disposal. |

Reserve/issue require an active, unexpired batch and an in-progress request. Release requires sufficient units reserved against that request. Expired reservations must be released before disposal. Stock movements and audit records use MongoDB transactions.

The CSV export contains organization, batch, component, date, stock-count, and state fields only. It applies the same organization scope as inventory reads, disables caching, and neutralizes spreadsheet-formula prefixes in text fields.

Import CSV must use exactly this header: `Batch ID,Blood group,Component,Collection date,Expiry date,Units received`. Dates must be ISO dates or timestamps; batch IDs must be unique within the organization. Preview does not modify inventory. The final import rechecks duplicates and all row rules, accepts at most 100 rows and 256 KB, and commits all batches and `received` transaction records atomically. A duplicate created after preview returns `409`; correct the file and preview again. The CSV report export is not an import template.

The `GET /inventory/alerts` endpoint returns current organization-scoped alert conditions. For daily in-app notifications and optional email copies, configure an external scheduler to run `npm run inventory-alerts --workspace server` from the project root once per day. The one-shot job checks active verified organizations, uses the same environment thresholds, sends one count-only alert per organization per UTC day when needed, and does not change inventory. Email warnings are logged while saved in-app alerts remain available.

## Organization transfers

All transfer routes require a verified hospital/blood-bank account. Transfers are between verified organizations.

| Method and path | Access | Description / body |
|---|---|---|
| `GET /transfers/organizations?search=...` | Verified hospital/blood bank | Searches verified destination organizations by name. Search terms must be at least two characters. |
| `GET /transfers` | Verified hospital/blood bank | Lists transfers. Supports `direction` (`incoming` or `outgoing`), `page`, and `limit` (maximum 100). |
| `POST /transfers` | Verified hospital/blood bank | Header: `Idempotency-Key` (UUID). Body: `inventoryItemId`, `destinationOrganizationId`, `quantity`, optional `note`. Reserves eligible stock. |
| `PATCH /transfers/:id/decision` | Verified hospital/blood bank | Recipient body: `decision` (`accept` or `reject`), optional `note`. Accept only after physical receipt. |
| `PATCH /transfers/:id/cancel` | Verified hospital/blood bank | Sender cancels a pending offer while retaining physical custody. Optional body: `note`. |
| `PATCH /transfers/:id/return` | Verified hospital/blood bank | Sender confirms physical return after rejection. Optional body: `note`. |

Transfer state and inventory audit writes commit in the same MongoDB transaction. A replica-set deployment is required. Opted-in notification emails are sent only after the transaction commits; delivery failures are reported in `notificationWarning`.

## Donations

| Method and path | Access | Description / body |
|---|---|---|
| `GET /donations/organizations?q=Ap` | Donor | Searches active, verified hospitals and blood banks by organization-name or city prefix, returning at most 20. Demo records, when present, are marked in the response. |
| `GET /donations/me` | Donor | Lists the donor’s own records. |
| `POST /donations` | Donor | Submits a donation dated today or earlier for review. Body: `organizationId`, `donationDate` (`YYYY-MM-DD`), optional `referenceCode`. |
| `GET /donations/organization` | Verified hospital/blood bank | Lists pending records submitted to that organization. |
| `PATCH /donations/:id/verification` | Verified hospital/blood bank | Reviews its own pending record. Body: `status` (`verified` or `rejected`); rejection requires `rejectionReason` (10–300 characters). |
| `GET /donations/:id/certificate` | Donor who owns a verified record | Returns the verified donation acknowledgment details. |

The printable acknowledgment is a platform record, not a medical or government certificate.

## Administrator hospital and organization review

| Method and path | Access | Description / body |
|---|---|---|
| `GET /admin/analytics?period=7d&scope=all` | Admin | Returns database-backed platform metrics, daily activity, blood-group demand, hospital activity, and recent activity. `period`: `today`, `7d`, `30d`, or `custom`; custom requires `startDate` and `endDate` as `YYYY-MM-DD` and is limited to 90 UTC days. `scope`: `all`, `real` (exclude `isDemo: true`), or `demo` (only fictional records). |
| `GET /admin/demand-forecast` | Admin | Returns a 28-day system-wide aggregate demand baseline for the next seven days. Only blood group/component categories with at least three requests are included. |
| `GET /admin/hospitals` | Admin | Lists hospital records, optionally filtered by `status`, `q`, `page`, and `limit`. |
| `PATCH /admin/hospitals/:id/verification` | Admin | Sets a hospital directory listing to `verified` or `rejected`. |
| `GET /admin/hospitals/:id/staff` | Admin | Lists staff assignments and permissions for a hospital. |
| `POST /admin/hospitals/:id/staff` | Admin | Assigns an existing active user to one hospital. Body: `email`, optional `permissions`. |
| `PATCH /admin/blood-requests/:id/hospital` | Admin | Links an unassigned active request to a selected active, verified hospital. Body: `hospitalId`. This is an explicit assignment; matching names do not link requests automatically. |
| `GET /admin/users?q=...&status=active&page=1&limit=20` | Admin | Lists common user accounts with pagination and optional name/email search or active-status filter. |
| `GET /admin/hospital-accounts` | Admin | Lists hospital login accounts and their active status. |
| `POST /admin/hospital-accounts` | Admin | Creates an active hospital login, verified directory record, and staff assignment. Body: `hospitalName`, `email`, `phone`, `address`, `city`, `password` (12–72 UTF-8 bytes). Passwords are bcrypt-hashed. |
| `PATCH /admin/hospital-accounts/:id` | Admin | Updates hospital details, resets `password`, or toggles `isActive`. Deactivation invalidates existing tokens and blocks login. |
| `PATCH /admin/blood-requests/:id/verification` | Admin | Verifies or rejects a request linked to a hospital record. Rejection requires a reason. |
| `GET /admin/organizations` | Admin | Lists hospital/blood-bank accounts by `status` (`pending`, `verified`, `rejected`), `page`, and `limit` (maximum 50). Defaults to pending. |
| `PATCH /admin/organizations/:id/verification` | Admin | Body: `verificationStatus` (`verified` or `rejected`). A changed decision triggers an in-app notification. |
| `GET /admin/audit-log` | Admin | Lists audit events. Supports `action`, `page`, and `limit` (maximum 50). |
| `GET /admin/demo-data` | Admin, demo management enabled | Returns counts and date range for records tagged `isDemo: true`. |
| `POST /admin/demo-data/generate` | Admin, demo management enabled, non-production | Idempotently creates the fictional demo dataset. Requires `DEMO_ACCOUNT_PASSWORD` and an exact `DEMO_DATABASE_NAME` match. |
| `DELETE /admin/demo-data` | Admin, demo management enabled, non-production | Deletes only records with `isDemo: true` and returns per-collection deleted counts. |

JeevaPulse does not validate organization credentials; administrators must verify them through trusted sources.

The demand forecast aggregates all requests created in the window, including requests later cancelled, by blood group and component; it excludes city, request identifiers, and personal details. It is an experimental statistical baseline, not a trained AI model, clinical recommendation, inventory instruction, or emergency alert.

The audit history records organization verification decisions and administrator-initiated request status/priority changes after the primary update succeeds. Entries contain the actor, resource ID, before/after state, and timestamp; they omit patient references, escalation reasons, and free-form notes. If the audit write fails after the action succeeds, the response includes `auditWarning`. The API provides read-only access to this operational history; it is not a tamper-proof compliance archive and has no events from before deployment.

Demo data management is disabled unless `DEMO_DATA_ENABLED=true`, the MongoDB connection's database name exactly matches `DEMO_DATABASE_NAME`, and `NODE_ENV` is not `production`. The generated records are fictional and explicitly marked; they must not be presented as real activity, donations, emergencies, or available stock.

The admin analytics endpoint uses UTC date windows and database counts/aggregations; recent activity omits patient references, request notes, contact details, and notification message bodies. Donation counts include verified records only. Selecting `scope=all` or `scope=demo` includes fictional demo records and must be presented with the returned `includesDemoData` flag; use `scope=real` to exclude them. Counts are operational reporting, not clinical or inventory recommendations.

## Notifications

| Method and path | Access | Description / body |
|---|---|---|
| `GET /notifications` | Authenticated | Lists the caller’s notifications. Supports `page`, `limit` (maximum 50), and `unreadOnly` (boolean). Includes `unreadCount`. |
| `GET /notifications/unread-count` | Authenticated | Returns `{ "unreadCount": number }`. |
| `PATCH /notifications/:id/read` | Authenticated, own notification | Marks one notification as read. |
| `PATCH /notifications/read-all` | Authenticated | Marks all caller notifications as read. |

In-app notifications are always available. Optional notification emails are sent immediately only to users who confirmed their account email and opted in; email content contains the generic notification title/message, not patient references or contact details. If email delivery fails, the action and in-app notification remain saved and the API returns `notificationWarning`. `emergency_attention` notifications go to active administrators when an emergency-priority request is created or raised; the alert does not place calls or assign responders. `inventory_alert` notifications are generated by the one-shot daily runner for organizations with active expiry or low-stock conditions. Push, embedded maps, precise geolocation, trained AI recommendations, and emergency dispatch are not implemented.
