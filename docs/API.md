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

Public registration supports `donor`, `requester`, `volunteer`, `hospital`, and `blood_bank`. Administrators are provisioned out of band. Hospital and blood-bank accounts must be administrator-verified before using organization routes. Unlisted role permissions are denied.

## Health

| Method and path | Access | Description |
|---|---|---|
| `GET /health` | Public | Returns API status and MongoDB connection status. |
| `GET /health/live` | Public | Liveness probe; returns `200` when the API process can serve requests. |
| `GET /health/ready` | Public | Readiness probe; returns `200` when MongoDB is connected, otherwise `503`. |

## Authentication and profile

| Method and path | Access | Description / body |
|---|---|---|
| `POST /auth/register` | Public | Creates an account. Body: `fullName`, `email`, `password`, `role`; optional `phone`, `city`, `bloodGroup`; `organizationName` is required for hospital/blood-bank roles. Returns an access token and user. |
| `POST /auth/login` | Public | Body: `email`, `password`. Returns an access token and user. |
| `GET /auth/me` | Authenticated | Returns the current user. |
| `POST /auth/logout` | Authenticated | Revokes the current token family. Returns `204`. |
| `POST /auth/change-password` | Authenticated | Body: `currentPassword`, `newPassword`. Revokes existing tokens. Returns `204`. |
| `POST /auth/password-reset/request` | Public | Body: `email`. Returns a generic `202` response to avoid account enumeration. Requires SMTP configuration. |
| `POST /auth/password-reset/confirm` | Public | Body: `token`, `newPassword`. Returns `204` on success. |
| `PATCH /profile/me` | Authenticated | Updates supplied fields among `fullName`, `phone`, `city`, and (donors only) `bloodGroup`. |
| `POST /profile/me/email-notifications` | Authenticated, rate-limited | Body: `enabled` (boolean). Email notifications are disabled by default; enabling sends a double-opt-in confirmation to the account address. Disabling takes effect immediately. |
| `POST /profile/email-notifications/verify` | Public, rate-limited | Body: `token`. Confirms the email address and enables notifications. Confirmation tokens expire after 30 minutes and can only be used once. |

Passwords must contain 8–72 UTF-8 bytes. Organization accounts register with `verificationStatus: "pending"`.

## Donors

| Method and path | Access | Description / body |
|---|---|---|
| `GET /donors/me` | Donor | Returns donor settings and profile information. |
| `PATCH /donors/me` | Donor | Updates supplied fields among `availability` (`available`, `unavailable`, `paused`), `shareContactOnResponse` (boolean), and `lastDonationAt` (date or empty string to clear). |
| `GET /donors/me/responses` | Donor | Lists the donor’s own request responses. |

## Volunteers

| Method and path | Access | Description / body |
|---|---|---|
| `GET /volunteers/me/responses` | Volunteer | Lists the volunteer’s own offers. |

Volunteer offers are created, withdrawn, and updated through the blood-request routes below. Phone sharing is opt-in. Offers are not assignments or dispatch instructions.

## Blood requests

| Method and path | Access | Description / body |
|---|---|---|
| `GET /blood-requests` | Donor, volunteer, requester, verified hospital, admin | Lists requests. Supports `page`, `limit` (maximum 50), `bloodGroup`, `component`, `priority`, `city`, `hospitalName`, and `status` (for requester/hospital/admin views). `hospitalName` and `city` use literal, case-insensitive partial matching. Donors and volunteers only receive active requests, except that a respondent can reopen their own request details. |
| `POST /blood-requests` | Requester, verified hospital | Creates a request. Required: `bloodGroup`, `component`, `quantity`, `city`; optional: `priority`, `priorityReason`, `hospitalName`, `patientReference`, `requiredBy`, `notes`. Urgent/emergency priority requires a 10–300 character reason. Emergency priority sends active administrators an in-app attention notification; notification failure is returned as `notificationWarning` after the request is saved. |
| `GET /blood-requests/:id` | Donor, volunteer, requester, verified hospital, admin | Returns request details permitted to the caller. Patient references, coordination notes, and private priority reasons are limited to the request owner/admin. |
| `PATCH /blood-requests/:id/status` | Requester, verified hospital, admin | Body: `status` (`in_progress`, `fulfilled`, or `cancelled`), optional `note`. Permissions depend on ownership and role. |
| `PATCH /blood-requests/:id/priority` | Requester, verified hospital, admin | Raises an active request’s priority. Body: `priority` (`urgent` or `emergency`), `reason` (10–300 characters). Priority cannot be lowered. Raising to emergency sends active administrators an in-app attention notification; it does not dispatch responders. |
| `POST /blood-requests/:id/responses` | Donor | Expresses interest in an active request. Donor availability must be `available`. |
| `DELETE /blood-requests/:id/responses/me` | Donor | Withdraws the donor’s response. |
| `POST /blood-requests/:id/volunteer-responses` | Volunteer | Offers non-clinical coordination support. Optional body: `sharePhone` (boolean, defaults to false). |
| `PATCH /blood-requests/:id/volunteer-responses/me` | Volunteer | Body: `sharePhone` (boolean). A phone number must be on the volunteer’s profile to opt in. |
| `DELETE /blood-requests/:id/volunteer-responses/me` | Volunteer | Withdraws the volunteer offer and turns off phone sharing. |

Donor phone numbers are only shared when the donor enabled contact sharing and responded. Volunteer phone numbers are only shared when the volunteer opted in. Blood-group labels are filters, not compatibility decisions.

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
| `GET /donations/organizations` | Donor | Lists active, verified hospitals and blood banks. |
| `GET /donations/me` | Donor | Lists the donor’s own records. |
| `POST /donations` | Donor | Submits a donation dated today or earlier for review. Body: `organizationId`, `donationDate` (`YYYY-MM-DD`), optional `referenceCode`. |
| `GET /donations/organization` | Verified hospital/blood bank | Lists pending records submitted to that organization. |
| `PATCH /donations/:id/verification` | Verified hospital/blood bank | Reviews its own pending record. Body: `status` (`verified` or `rejected`); rejection requires `rejectionReason` (10–300 characters). |
| `GET /donations/:id/certificate` | Donor who owns a verified record | Returns the verified donation acknowledgment details. |

The printable acknowledgment is a platform record, not a medical or government certificate.

## Administrator organization review

| Method and path | Access | Description / body |
|---|---|---|
| `GET /admin/analytics?period=7d&scope=all` | Admin | Returns database-backed platform metrics, daily activity, blood-group demand, hospital activity, and recent activity. `period`: `today`, `7d`, `30d`, or `custom`; custom requires `startDate` and `endDate` as `YYYY-MM-DD` and is limited to 90 UTC days. `scope`: `all`, `real` (exclude `isDemo: true`), or `demo` (only fictional records). |
| `GET /admin/demand-forecast` | Admin | Returns a 28-day system-wide aggregate demand baseline for the next seven days. Only blood group/component categories with at least three requests are included. |
| `GET /admin/organizations` | Admin | Lists hospital/blood-bank accounts by `status` (`pending`, `verified`, `rejected`), `page`, and `limit` (maximum 50). Defaults to pending. |
| `PATCH /admin/organizations/:id/verification` | Admin | Body: `verificationStatus` (`verified` or `rejected`). A changed decision triggers an in-app notification. |
| `GET /admin/audit-log` | Admin | Lists audit events. Supports `action` (`organization_verification`, `request_status_change`, `request_priority_escalation`), `page`, and `limit` (maximum 50). |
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
