# Security, Validation, and Error Handling

## 1. Purpose

This document defines the threat model, authorization matrix, validation rules, rate limits, media protection, centralized errors, logging, and operational security controls.

Security principles:

- server authorization is mandatory;
- every mutation validates actor, resource, and current state;
- secrets never enter source control, mobile bundles, logs, analytics, or socket payloads;
- trust signals are separated and not overstated;
- fail securely for authentication, OTP, booking, and file operations;
- private data is returned only to the permitted principals.

## 2. Threat model

| Asset/threat | Examples | Required control | Residual risk |
|---|---|---|---|
| Account/session | stolen password, OTP challenge, refresh token, admin session | bcrypt, short JWT, rotating refresh, SecureStore, revocation, MFA, anomaly/rate limits | credential theft and session hijacking remain possible |
| Authorization bypass | direct API call, forged role, cross-user booking/profile | signed claims plus server role/resource checks, no trust in client flags | implementation defects and authorization drift |
| Booking manipulation | stale status, duplicate request, cancel completed job | idempotency, status/version/ownership conditional update, transaction | concurrent race between external/system actions |
| Geolocation abuse | fake coordinates, misleading radius, location spam | bounds/range validation, manual area, server geo queries, change limits | coordinates cannot prove physical identity/presence |
| Review manipulation | self-review, duplicate, pre-completion review | booking ownership/completion validation, unique bookingId, aggregate transaction | coordinated real-account abuse |
| Custom-skill spam | XSS-like text, duplicates, misleading category | normalize, validate, admin moderation, no HTML rendering | natural-language ambiguity |
| File abuse | executable or polyglot upload, private-photo exposure, malware | server sign, allow MIME/size, verify content, private booking assets | zero-day/hostile provider behavior |
| Admin abuse | unauthorized decision, audit deletion, category misuse | server role, MFA, least privilege, audit append, restricted UI | insider misuse |
| Provider compromise | exposed map key, SMS OTP abuse, Cloudinary credential leak | restrictions, quotas, server secret storage, key rotation | provider outage/breach |
| Availability/queue abuse | retry storms, notification flood, cache poisoning | Redis limits, bounded retry, idempotent jobs, cache validation | denial of service and queue backlog |

## 3. Authentication architecture

### 3.1 JWT access token

Claims:

- `sub`: user ID;
- `role`: public role;
- `sid`: session ID;
- `iat` and `exp`;
- `iss`, `aud`;
- optional `sessionVersion`;
- optional `jti`.

Access-token lifetime recommended: 15 minutes. The exact lifetime must be configured in environment and included in login/refresh responses. Access token:

- is signed with a rotation-capable asymmetric key or sufficiently strong managed secret;
- is never returned in analytics/logging;
- is held in memory on the mobile app where practical;
- cannot grant `ADMIN` from client claims alone;
- is rejected if account status, session, or role version is invalid.

### 3.2 Refresh token

- signed JWT using a dedicated refresh-token secret and an explicit refresh-token use claim;
- contains only the user subject, session ID, issue/expiry times, and a random token ID;
- hash stored in Redis with a TTL; the client stores the token in Expo SecureStore;
- one active token per issued session;
- rotated atomically on every refresh;
- old token rejected and reuse revokes the associated session;
- absolute expiry and inactivity policy configured before launch;
- removed on logout/account/safety revocation.

The refresh token is stored in Expo SecureStore. A clear-device/session UI must revoke server state, not only clear local storage.

### 3.3 Passwords

- minimum 12 characters for launch unless product/privacy review sets a different stronger policy;
- bcrypt work factor selected for service hardware and benchmarked; no plaintext/reversible storage;
- common-password and breached-password check may be added but must not leak whether an account exists;
- lockout/rate limit by account and network after failed attempts;
- no password in URLs, logs, analytics, or notification text.

### 3.4 Backend-managed phone OTP

- Registration accepts normalized Pakistani E.164 numbers (`+923XXXXXXXXX`). A client-supplied phone is unverified until the server challenge is completed.
- The server stores a short-lived Redis challenge containing the phone, role, display name, bcrypt password hash, a keyed OTP hash, expiry, and attempt count. It never stores the OTP in plaintext or returns it in an API response.
- OTP verification is atomic and single-use. Enforce a five-attempt maximum, a 60-second resend cooldown, expiry, and distributed IP/phone/challenge rate limits. Create the account and Korelo session only after successful verification.
- Never log OTP codes, password material, challenge contents, or raw phone numbers. Use generic registration responses where possible and return only stable error codes.
- Phone OTP establishes control of a phone number only; it is not legal identity, worker skill, or KYC verification.
- The current `mock` provider is development-only, does not deliver SMS, and uses `OTP_MOCK_CODE`. Production startup must reject `OTP_PROVIDER=mock`; configure and test a real SMS provider before public launch.

## 4. RBAC middleware matrix

| Operation | Anonymous | Customer | Worker | Admin |
|---|---:|---:|---:|---:|
| Register/login/phone OTP verification | allow | allow | allow | allow only via controlled process |
| Read active categories/suggestions | allow | allow | allow | allow |
| Nearby public discovery/profile | allow or optional auth | allow | allow | allow |
| Update own user | deny | allow own | allow own | allow own |
| Create worker profile | deny | deny | allow own | deny public |
| Update own availability/location | deny | deny | allow own | deny public |
| Create booking | deny | allow own | deny unless dual-role policy | deny public |
| Accept/reject booking | deny | deny | assigned worker only | no direct transition except audited correction |
| Cancel booking | deny | own booking only | assigned worker only | exceptional audited action |
| Submit review | deny | booking customer only | deny | deny public |
| Upload portfolio | deny | deny | own profile | controlled no public endpoint |
| Upload private booking issue photo | deny | own booking or draft | assigned worker view; not upload unless policy | restricted |
| Promote custom skill/category | deny | deny | deny | allow |
| Verify/suspend worker | deny | deny | deny | allow |
| Resolve reports | deny | deny | deny | allow |
| Hide/restore review | deny | deny | deny | allow |

Dual-role customer/worker accounts are not created merely to let public signup set Admin. A later dual-role model requires separate role entitlements and authorization tests.

## 5. Per-resource authorization

Every service method must:

1. verify account status;
2. verify role;
3. load resource;
4. verify ownership/participation/target access;
5. verify current state/version;
6. perform conditional write;
7. write audit record for privileged action;
8. emit only sanitized event.

Do not rely on route middleware as the only check. Domain/service and database conditional writes must be defensive.

Examples:

- Customer may read only `customerId === actorId`.
- Worker may read only `workerId === actorId` for private booking.
- Public worker profile omits private location, phone/email, KYC evidence, and internal verification notes.
- Booking state update is rejected unless status/version/actor/resource match.
- Review insert checks completed status and exact customer ID.

## 6. Zod validation

Zod is the recommended boundary validator. Joi is an acceptable alternative only if all boundaries are consistently migrated; the project should not install both for the same purpose.

### 6.1 Common primitives

- MongoDB ObjectId: 24 hexadecimal characters.
- E.164 phone: `^\+[1-9]\d{7,14}$`.
- Email: trimmed/lowercased, length max 254, syntactic validation.
- UTC date: ISO 8601 with offset/Z; scheduled booking time must be in an allowed configured future range.
- Longitude: `-180..180`.
- Latitude: `-90..90`.
- Pagination: integer `1..` and page size `1..50`.
- Radius: only `1, 3, 5, 10`.
- Rating: integer `1..5`.
- String: trim first, reject control characters and null bytes, enforce length.
- HTML: the API stores plain text and UI renders with a plain-text renderer, never `dangerouslySetInnerHTML`.

### 6.2 Custom skill schema

```ts
const customSkillSchema = z.object({
  name: z.string()
    .trim()
    .min(1)
    .max(60)
    .regex(/^[\p{L}\p{N}][\p{L}\p{N} /&()+.-]*$/u),
});
```

The server canonicalizes Unicode for search/display storage, removes leading/trailing spaces, and rejects or escalates suspicious prohibited terms. It does not accept HTML or arbitrary text recognized only on the client.

### 6.3 Worker profile schema

Cross-field validation:

- exactly one of `skill.kind=OFFICIAL` or `skill.kind=CUSTOM`;
- official skill requires `categoryId` and null custom name;
- custom skill requires `name` and null category ID;
- location is a valid point;
- availability is updated only through the dedicated worker-availability endpoint, not profile save;
- experience integer `0..80`;
- visiting charge integer minor units, non-negative, max configured;
- public bio 1–500 characters;
- portfolio asset count 0–12;
- single profile per worker enforced by unique index and service update.

### 6.4 Booking schema

- issue description 5–2000 plain-text characters;
- exact customer/assigned worker ownership;
- worker profile active/published;
- worker available for new request;
- skill matches the worker's official/custom/promoted skill;
- point range valid;
- address label 3–300 characters;
- access instructions max 500 characters;
- `ASAP` omits date; `SCHEDULED` has future date within configured horizon;
- problem image asset IDs are server-confirmed and private;
- idempotency key 8–128 characters.

### 6.5 Status transition schema

```ts
const statusTransitionSchema = z.object({
  status: z.enum([
    "ACCEPTED",
    "ON_THE_WAY",
    "IN_PROGRESS",
    "COMPLETED",
  ]),
  expectedStatus: z.enum([
    "PENDING",
    "ACCEPTED",
    "ON_THE_WAY",
    "IN_PROGRESS",
  ]),
  statusVersion: z.number().int().nonnegative(),
  reasonCode: z.string().max(80).nullish(),
  reasonText: z.string().trim().max(500).nullish(),
});
```

This schema is for `PATCH /bookings/:bookingId/status`; reject and cancel use dedicated route schemas. Reject requires `expectedStatus: "PENDING"` plus `statusVersion`; cancellation requires `expectedStatus` to be one of `PENDING`, `ACCEPTED`, `ON_THE_WAY`, or `IN_PROGRESS`, plus `statusVersion`. `EXPIRED` is written only by the system expiry worker and is valid in read DTOs, never as a client-submitted target status. Domain service performs transition matrix checks beyond Zod enums.

### 6.6 Review schema

- booking ID valid;
- rating integer 1–5;
- comment optional, 1–1000 characters;
- booking completed and owned by customer;
- no existing review.

### 6.7 Admin schema

- reason code is required for verification, category, suspension, report resolution, hide/restore;
- reason text max 500 characters;
- category slug lowercase URL-safe;
- alias canonicalization unique;
- target IDs valid;
- MFA role check in middleware/domain.

## 7. Rate limiting

Redis provides distributed counters. Each key must be opaque or hashed; never key counters directly by raw exact phone/location text alone.

| Area | MVP key basis | Recommended limit | Response |
|---|---|---|---|
| Login | account identifier hash + IP/network bucket | 5/15 min per identifier, 30/15 min per IP | `429 ERR_RATE_LIMIT_LOGIN` |
| Registration OTP request | IP/network + hashed phone bucket | 10/hour per IP; 5/hour per phone | `429 ERR_RATE_LIMIT_REGISTRATION` |
| OTP resend | IP/network + challenge bucket | 20/hour per IP; 5/hour per challenge, plus 60-second cooldown | `429 ERR_RATE_LIMIT_OTP_RESEND` |
| OTP verification | IP/network + challenge bucket | 30/15 min per IP; 5 attempts per challenge | `429 ERR_RATE_LIMIT_OTP_ATTEMPTS` |
| Refresh | IP/network bucket | 60/15 min | `429 ERR_RATE_LIMIT_REFRESH` |
| Registration | IP/device bucket | 10/hour | `429 ERR_RATE_LIMIT_REGISTRATION` |
| Booking create | customer ID + IP bucket | 20/hour | `429 ERR_RATE_LIMIT_BOOKING_CREATE` |
| Status update | actor + booking + window | 10/min | `429 ERR_RATE_LIMIT_BOOKING_UPDATE` |
| Review create | customer ID | 10/hour | `429 ERR_RATE_LIMIT_REVIEW_CREATE` |
| Profile update | worker ID | 30/hour | `429 ERR_RATE_LIMIT_PROFILE_UPDATE` |
| Discovery | IP/user/device bucket | 120/5 min | `429 ERR_RATE_LIMIT_DISCOVERY` |
| Custom skill | account/IP bucket | 20/hour | `429 ERR_RATE_LIMIT_CUSTOM_SKILL` |
| Report/create | reporter ID | 20/day | `429 ERR_RATE_LIMIT_REPORT_CREATE` |
| Upload sign/confirm | actor/purpose | 30/hour | `429 ERR_RATE_LIMIT_UPLOAD` |
| Admin mutations | admin ID | 100/hour plus operation-level limit | `429 ERR_RATE_LIMIT_ADMIN` |
| Socket subscribe/ping | socket/account/room bucket | 30/min subscribe, 60/min ping | socket error |

Production limits must be load-tested and tuned. Login/OTP safety limits fail closed if Redis is unavailable. Non-security cache/discovery routes may bypass disposable cache, but must not silently disable authentication rate limits.

## 8. Media upload security

### 8.1 Authorization

- signing endpoint authenticates actor and purpose;
- portfolio upload validates worker owns the profile;
- issue-photo upload validates customer/booking context or assigned worker context where future allowed;
- upload policy expires in 5–15 minutes;
- public cloud delivery only for portfolio assets;
- private booking assets use Cloudinary private delivery/signed URL or equivalent provider controls;
- signed issue-photo URL reads verify booking participation and asset attachment, and expire within 5 minutes.

### 8.2 Validation

- allow only JPEG, PNG, and WebP for MVP unless product explicitly adds HEIC/PDF;
- maximum portfolio image 5 MB;
- maximum issue image 5 MB;
- max count/asset per profile/booking;
- verify provider MIME and actual content/signature;
- strip EXIF/location metadata where supported;
- reject SVG and executable/archive types;
- malware scanning must be considered for public launch if provider/security policy requires it.

### 8.3 Storage lifecycle

- temporary upload asset is not attachable until confirmed;
- confirmed asset updates only the owning profile/booking;
- delete requires ownership and provider acknowledgement;
- orphaned uploads have a TTL cleanup process;
- private issue photos are retained only for an approved period and not exposed to public profile/review APIs.

## 9. Geolocation and privacy security

- Device location is foreground-only.
- API validates longitude/latitude and radius.
- Public discovery hides exact worker location and exact customer address.
- Only customer/assigned worker can receive private booking location as permitted.
- Map provider receives no more location data than necessary.
- Geocoding API calls use server credentials; mobile keys are restricted.
- Coordinate values are not accepted as proof of identity or presence.
- Location change endpoint is rate-limited and logged as security/operational metadata without exact values in aggregate analytics.
- Redis cache stores sanitized discovery summaries, not exact private booking location.

## 10. Centralized error catalog

Every error includes stable `code`, generic `message`, optional field errors, and `requestId`. Internal details are logged but not exposed.

### 10.1 Request/auth errors

| Code | HTTP | Meaning |
|---|---|---|
| `ERR_REQUEST_INVALID_JSON` | 400 | JSON malformed or invalid content type |
| `ERR_REQUEST_FIELD_MISSING` | 400 | Required field absent |
| `ERR_REQUEST_FIELD_INVALID` | 422 | Field present but semantically invalid |
| `ERR_REQUEST_PATH_INVALID` | 400 | Invalid path identifier |
| `ERR_REQUEST_QUERY_INVALID` | 400 | Invalid query parameter |
| `ERR_AUTH_ACCESS_TOKEN_INVALID` | 401 | Token missing/signature invalid |
| `ERR_AUTH_ACCESS_TOKEN_EXPIRED` | 401 | Access token expired |
| `ERR_AUTH_REFRESH_TOKEN_INVALID` | 401 | Refresh token invalid |
| `ERR_AUTH_REFRESH_TOKEN_EXPIRED` | 401 | Refresh token expired |
| `ERR_AUTH_REFRESH_TOKEN_REUSED` | 401 | Token reuse/family revocation |
| `ERR_AUTH_INVALID_CREDENTIALS` | 401 | Credential mismatch |
| `ERR_AUTH_OTP_INVALID` | 400 | OTP is incorrect |
| `ERR_AUTH_OTP_CHALLENGE_NOT_FOUND` | 404 | OTP challenge expired, was consumed, or does not exist |
| `ERR_AUTH_ACCOUNT_SUSPENDED` | 403 | Account suspended |
| `ERR_AUTH_ACCOUNT_DEACTIVATED` | 403 | Account deactivated |
| `ERR_RATE_LIMIT_LOGIN` | 429 | Login attempt limit exceeded |
| `ERR_RATE_LIMIT_REGISTRATION` | 429 | Registration attempt limit exceeded |
| `ERR_RATE_LIMIT_OTP_ATTEMPTS` | 429 | OTP verification attempt limit exceeded |
| `ERR_RATE_LIMIT_OTP_RESEND` | 429 | OTP resend cooldown or rate limit exceeded |
| `ERR_RATE_LIMIT_REFRESH` | 429 | Refresh attempt limit exceeded |
| `ERR_AUTH_RATE_LIMIT_UNAVAILABLE` | 503 | Authentication rate limiter unavailable |

### 10.2 Role/resource errors

| Code | HTTP | Meaning |
|---|---|---|
| `ERR_AUTH_WORKER_ROLE_REQUIRED` | 403 | Worker endpoint used by wrong role |
| `ERR_AUTH_CUSTOMER_ROLE_REQUIRED` | 403 | Customer endpoint used by wrong role |
| `ERR_AUTH_ASSIGNED_WORKER_REQUIRED` | 403 | Worker is not assigned |
| `ERR_AUTH_ADMIN_ROLE_REQUIRED` | 403 | Admin role absent |
| `ERR_AUTH_ADMIN_MFA_REQUIRED` | 403 | Privileged MFA missing/expired |
| `ERR_BOOKING_PARTICIPANT_REQUIRED` | 403 | User not customer/assigned worker |
| `ERR_UPLOAD_DELETE_FORBIDDEN` | 403 | Caller does not own upload |
| `ERR_REPORT_SELF_TARGET_FORBIDDEN` | 403 | User attempted to report own profile/review |

### 10.3 Booking/state errors

| Code | HTTP | Meaning |
|---|---|---|
| `ERR_BOOKING_NOT_FOUND` | 404 | Booking hidden/not found |
| `ERR_BOOKING_VERSION_CONFLICT` | 409 | Status/version changed concurrently |
| `ERR_BOOKING_ALREADY_CHANGED` | 409 | Actor tried a stale operation |
| `ERR_BOOKING_STATUS_CONFLICT` | 409 | Current status prevents action |
| `ERR_BOOKING_INVALID_TRANSITION` | 422 | Transition not in legal matrix |
| `ERR_BOOKING_002` | 422 | Canonical booking state machine violation |
| `ERR_BOOKING_COMPLETED_NOT_CANCELLABLE` | 422 | Completed job cannot cancel |
| `ERR_BOOKING_IDEMPOTENCY_CONFLICT` | 409 | Key reused with different payload |
| `ERR_BOOKING_WORKER_UNAVAILABLE` | 409 | Worker no longer eligible |
| `ERR_BOOKING_REASON_REQUIRED` | 422 | Cancellation/rejection reason missing |

### 10.4 Worker/category/review errors

| Code | HTTP | Meaning |
|---|---|---|
| `ERR_WORKER_PROFILE_NOT_FOUND` | 404 | Worker profile hidden/not found |
| `ERR_WORKER_PROFILE_SUSPENDED` | 403 | Worker profile suspended |
| `ERR_WORKER_LOCATION_INVALID` | 422 | Coordinate/radius invalid |
| `ERR_WORKER_SKILL_INVALID` | 422 | Skill mode/combination invalid |
| `ERR_WORKER_MULTIPLE_SKILLS` | 409 | More than one primary skill |
| `ERR_CATEGORY_NOT_FOUND` | 404 | Category hidden/not found |
| `ERR_CATEGORY_SLUG_CONFLICT` | 409 | Slug already used |
| `ERR_CUSTOM_SKILL_INVALID` | 422 | Custom skill text malformed |
| `ERR_REVIEW_NOT_COMPLETED` | 422 | Review before completion |
| `ERR_REVIEW_RATING_INVALID` | 422 | Rating outside integer 1–5 |
| `ERR_REVIEW_ALREADY_EXISTS` | 409 | Unique booking review exists |

### 10.5 Upload and provider errors

| Code | HTTP | Meaning |
|---|---|---|
| `ERR_UPLOAD_MIME_NOT_ALLOWED` | 422 | Media type rejected |
| `ERR_UPLOAD_SIZE_TOO_LARGE` | 422 | Asset exceeds limit |
| `ERR_UPLOAD_ASSET_NOT_FOUND` | 404 | Provider asset missing |
| `ERR_BOOKING_ISSUE_MEDIA_NOT_FOUND` | 404 | Asset is not attached to the requested booking |
| `ERR_UPLOAD_CONFIRMATION_FORBIDDEN` | 403 | Caller not owner/context |
| `ERR_UPLOAD_PROVIDER_FAILED` | 502 | Cloudinary/provider failure |
| `ERR_AUTH_OTP_UNAVAILABLE` | 503 | OTP challenge storage is unavailable |
| `ERR_AUTH_OTP_DELIVERY_FAILED` | 502 | Configured OTP delivery provider failed |
| `ERR_DISCOVERY_DATABASE_UNAVAILABLE` | 503 | MongoDB unavailable |

### 10.6 Centralized handling rules

- map domain errors to one stable code;
- validate before logging a complete payload;
- no stack trace or database namespace in response;
- log request ID, route, actor hash/user ID, error code, duration, provider code, and sanitized field names;
- never log password, OTP, access/refresh token, raw authorization, issue-photo URL, exact location, or KYC evidence;
- all `5xx` responses use a generic message and request ID.

## 11. Security logging and audit

Security logs include:

- login success/failure code;
- OTP request/verification outcome (never code, challenge contents, or raw phone number);
- refresh reuse/revoke event;
- role/account status change;
- booking authorization failure;
- review duplicate/pre-completion attempt;
- admin action and case ID;
- upload sign/confirm/delete outcome;
- rate limit trigger;
- provider timeout/error code.

AuditLog stores administrative and safety decisions, not routine application logs. Required entries:

- category create/promote/deactivate/merge;
- worker verification decision;
- profile suspension/restoration;
- review hide/restore;
- report resolution;
- exceptional admin booking correction.

## 12. Security headers and middleware

- HTTPS redirect/TLS termination;
- HSTS in production;
- secure, HttpOnly, SameSite cookies if cookie sessions are used;
- CSRF token for state-changing cookie-authenticated admin requests;
- CORS allowlist for exact mobile/admin origins;
- JSON body limit;
- URL/query parameter limit;
- request timeout;
- Helmet or equivalent security headers;
- compression only for appropriate response types;
- no cache for private/auth/booking/admin responses;
- cache-control/authorization on private media.

## 13. Provider key management

Each key has:

- environment-specific value;
- platform/API restriction;
- least privilege;
- rotation procedure;
- budget/quotas;
- owner;
- audit/event alert;
- no server key in Expo or public web bundle.

Public mobile map key may be restricted by application package/signing ID/API. SMS provider credentials remain server-side and must not be included in mobile configuration.
