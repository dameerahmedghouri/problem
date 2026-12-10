# System Architecture and End-to-End Data Flow

## 1. Purpose and design constraints

This document defines the first-release runtime architecture and traces how data moves through the platform. It is aligned with [01-PRODUCT-VISION-AND-BRD.md](./01-PRODUCT-VISION-AND-BRD.md), [02-TECH-STACK-DECISION-RECORD.md](./02-TECH-STACK-DECISION-RECORD.md), and [03-FEATURES-AND-FUNCTIONAL-SPEC.md](./03-FEATURES-AND-FUNCTIONAL-SPEC.md).

Architecture invariants:

- The Node/Express API is the authority for authentication, authorization, worker eligibility, category matching, bookings, and review eligibility.
- MongoDB is the durable source of truth. Redis, Socket.IO, push messages, and map vendors do not own booking state.
- Persist a valid business state change before emitting any notification.
- The worker has one primary skill in the MVP. Custom skill promotion is an explicit admin operation.
- The mobile app uses foreground location only. No continuous background GPS or live worker tracking is part of the MVP.
- Only authorized booking participants receive private booking data; public discovery never returns exact home coordinates or private issue photos.
- External providers are called only for their own capability: map presentation, address search/geocoding/routing, media, SMS OTP delivery, or push.

## 2. Logical system architecture

```mermaid
flowchart LR
    subgraph Clients
        M[React Native + Expo mobile app<br/>Customer and Worker]
        A[Next.js + TypeScript + Tailwind<br/>Admin portal]
    end

    subgraph Service["Application services"]
        API[Node.js + TypeScript<br/>Express REST API]
        WS[Socket.IO server<br/>JWT-authenticated rooms]
        NW[Notification/queue worker<br/>BullMQ processors]
        VAL[Validation, RBAC,<br/>domain services]
    end

    subgraph Data["Durable and shared data"]
        MDB[(MongoDB replica set<br/>Users, workers, categories,<br/>bookings, reviews, notifications, audit)]
        REDIS[(Redis<br/>rate limits, BullMQ,<br/>optional cache, socket adapter)]
    end

    subgraph Providers["External providers"]
        MAP[Mapbox map provider<br/>with restricted client token]
        GEO[Places / Geocoding / Routes<br/>only when enabled]
        MEDIA[Cloudinary<br/>authorized media storage]
        SMS[SMS OTP provider]
        PUSH[Push notification provider]
    end

    M -->|HTTPS REST| API
    M <-->|Authenticated Socket.IO| WS
    A -->|HTTPS REST| API
    API --> VAL
    WS --> VAL
    API --> WS
    VAL --> MDB
    API --> REDIS
    WS <--> REDIS
    NW <--> REDIS
    NW --> MDB
    API -->|signed upload authorization| MEDIA
    M -->|upload using short-lived authorization| MEDIA
    API -->|Deliver OTP| SMS
    NW --> PUSH
    M -->|map tiles and pins| MAP
    M -->|address lookup when enabled| GEO
    API -.->|server-side geocoding only if enabled| GEO
```

### 2.1 Component responsibilities

| Component | Responsibilities | Must not do |
|---|---|---|
| Mobile app | Render role-specific UX, collect user input, request foreground location, display map/list/profile/booking data, store session credential securely | Decide booking authorization, trust client-supplied role, calculate authoritative worker eligibility, or treat a socket event as durable state |
| Admin web | Provide protected category, verification, and moderation workflows | Hold admin secrets in public assets or bypass API authorization |
| Express API | Authenticate requests, validate data, enforce role/resource policy, execute domain rules, persist durable records, issue limited upload permissions | Trust client validation or expose internal fields |
| Socket.IO | Deliver authenticated, authorized, low-latency events to user/booking participants | Persist the only copy of a booking state or accept unauthorized room joins |
| MongoDB | Durable identity/profile/category/booking/review/notification/audit records and geospatial queries | Store image binaries, plaintext passwords, raw refresh tokens, or ephemeral socket state |
| Redis | Distributed rate-limit state, notification queue, optional short-lived discovery cache, Socket.IO adapter when scaled | Become the source of truth for users, bookings, ratings, or category taxonomy |
| Cloudinary | Store and deliver authorized media assets | Receive unvalidated unrestricted uploads or expose private issue photos publicly |
| Map/geocoding provider | Render maps, resolve addresses or routes when product features require it | Determine which worker is eligible or hold authoritative worker profiles |
| SMS OTP / push providers | Deliver phone verification codes or minimal notifications | Receive passwords, Korelo refresh tokens, exact issue data, or unnecessary personal/location data |

## 3. Shared data and security boundaries

### 3.1 Trust boundaries

1. Device to API: TLS, access-token verification, schema validation, rate limiting, and per-resource authorization.
2. Device to map/media providers: platform-restricted map keys or short-lived signed upload authorization; do not send API secrets in client bundles.
3. API to MongoDB/Redis: private network or TLS, least-privilege credentials, input-safe query construction, monitoring.
4. Admin portal to API: authenticated privileged session, MFA for administrators, CSRF defenses when cookie-based sessions are used, and audit records for mutations.
5. API to SMS provider: server-side credentials, bounded retries, delivery quotas, and redacted provider errors.

### 3.2 Data classification

| Data | Classification | Access rule |
|---|---|---|
| Public worker name, skill, approximate service area, portfolio, public reviews | Public profile data | Return only fields explicitly approved for public profile |
| Phone/email, exact customer address, issue description/photos, booking notes | Private account/booking data | Customer and assigned worker only at the permitted lifecycle stage; restricted support access is audited |
| Password hash, refresh-token hash, OTP challenge hash, push token | Credential/device data | Password and refresh-token hashes are backend-only; OTP codes and challenge contents must never be logged |
| Identity/KYC evidence and internal review notes | Highly restricted | Separate access policy; not returned to customers/workers; collect only under an approved retention/legal process |
| Audit records | Restricted operational record | Admin/support readers with a business need; append-only and access logged |

## 4. Auth and token refresh data flow

The API owns the registration OTP challenge and does not create an account or session until the code is verified. Phone verification does not prove legal identity or trade skill.

```mermaid
sequenceDiagram
    autonumber
    actor U as Customer or Worker
    participant C as Mobile Client
    participant A as Express Auth API
    participant SMS as SMS OTP provider
    participant V as Validation + Rate Limit
    participant D as MongoDB
    participant R as Redis session state
    participant S as Expo SecureStore

    U->>C: Enter +92 phone, role, display name, and password
    C->>A: POST /api/v1/auth/register
    A->>V: Validate E.164 phone and apply IP/phone limits
    V-->>A: Valid request
    A->>R: Store expiring challenge and keyed OTP hash
    A->>SMS: Deliver OTP
    SMS-->>U: Verification code
    U->>C: Enter six-digit code
    C->>A: POST /api/v1/auth/verify-otp {challengeId, code}
    A->>V: Apply challenge/IP attempt limits
    A->>R: Atomically verify and consume challenge
    R-->>A: Valid, unexpired challenge
    A->>D: Create verified account with bcrypt password hash
    opt Existing account password sign-in
        U->>C: Enter phone/password
        C->>A: POST /api/v1/auth/login
        A->>V: Validate credentials and apply login limits
        A->>D: Read account by normalized phone
        D-->>A: Account + passwordHash + account status
        A->>A: bcrypt compare; enforce active account and role
    end
    A->>A: Sign short-lived access JWT and refresh JWT with separate secrets
    A->>R: Store refresh-token hash and session TTL
    R-->>A: Session persisted
    A-->>C: Access token + refresh token + minimal user profile
    C->>S: Store access and refresh tokens in SecureStore
    C->>C: Hold access token in memory where practical

    Note over C,A: On access-token expiry, use refresh flow
    C->>A: POST /api/v1/auth/refresh with refresh token
    A->>V: Validate request and apply refresh rate limit
    A->>R: Find matching refresh-token hash/session
    R-->>A: Active session or no match
    A->>A: Reject revoked/expired/reused token; rotate token on success
    A->>R: Revoke old hash and store new refresh-token hash
    R-->>A: Rotation persisted
    A-->>C: New access token + new refresh token
    C->>S: Replace refresh token
```

### 4.1 Auth flow rules

- Normalize Pakistani phone numbers to E.164 and emails to a canonical comparison form before lookup.
- Treat the submitted phone as unverified until the server challenge is completed.
- Store only a keyed OTP hash and short-lived challenge fields in Redis; expire challenges, enforce a five-attempt limit and a 60-second resend cooldown, and consume successful challenges atomically.
- Apply distributed IP, phone, and challenge limits. Never log codes, challenge contents, passwords, or raw phone numbers.
- The current mock provider is development-only, does not deliver SMS, and is forbidden in production. A real SMS provider must be configured before public launch.
- Passwords are compared to bcrypt hashes; the original password is never persisted.
- JWT claims contain only the minimum identity, role, and session/version claims needed by the API. Do not put sensitive profile data in a token.
- Refresh JWT uses a separate signing secret and contains only the subject, session ID, token-use, expiry, and random token ID. Redis stores its hash and rotates it atomically on success.
- Reuse of a previously rotated/revoked refresh token revokes the associated token family/session and requires reauthentication.
- Logout revokes the refresh session server-side and clears secure client storage.
- Role changes, suspensions, and admin account revocation must invalidate or version out existing sessions.

## 5. Nearby worker discovery data flow

The Redis cache is an optional cache-aside optimization. It is disabled by default until the team has measured a need and documented freshness behavior. When enabled, the response cache contains only sanitized discovery fields and has a short TTL; MongoDB remains authoritative.

```mermaid
sequenceDiagram
    autonumber
    actor U as Customer
    participant C as Mobile Client
    participant L as Foreground Location
    participant A as Express Discovery API
    participant V as Validation + Auth
    participant R as Redis
    participant M as MongoDB 2dsphere
    participant P as Map Provider

    U->>C: Open Explore, select skill and radius
    C->>L: Request foreground location or use manual pin
    L-->>C: Coordinates or permission denied
    C->>A: GET /api/v1/workers/nearby?lat&lng&radius&skill...
    A->>V: Validate coordinate order/range, radius allowlist, filters, auth
    V-->>A: Valid normalized discovery query
    A->>A: Normalize skill to category ID/custom-skill key
    opt Discovery response cache is enabled
        A->>R: GET key(hash(normalized filters + exact normalized center + radius + query version))
        alt Valid cache hit
            R-->>A: Sanitized, unexpired worker result page
        else Miss/expired
            R-->>A: Miss
            A->>M: $geoNear using location 2dsphere; filter published+available+skill
            M-->>A: Worker IDs, distances and public projection
            A->>R: SET sanitized result with short TTL
        end
    end
    opt Cache disabled or cache miss
        A->>M: $geoNear using location 2dsphere; filter published+available+skill
        M-->>A: Worker IDs, distances and public projection
    end
    A->>A: Remove private fields; apply pagination/sort; produce response DTO
    A-->>C: Nearby worker cards + approximate coordinates + distances
    C->>P: Render map tiles and returned pins
    P-->>C: Map tiles
    C->>U: Render map pins and equivalent list results
```

### 5.1 Discovery processing rules

1. The client sends latitude and longitude as separate named query parameters. API maps them to GeoJSON `[longitude, latitude]`.
2. API rejects out-of-range coordinates, unsupported radius values, invalid pagination, and malformed category/skill filters.
3. Resolve exact official category names/aliases or custom skill names to normalized keys before geospatial matching. Text search is a candidate-resolution aid; it is not semantic issue diagnosis.
4. MongoDB query filters to `profileStatus=PUBLISHED`, `isAvailable=true`, and non-suspended eligible accounts, then applies radius and skill matching.
5. Response DTO omits exact worker home coordinates, phone/email, verification evidence, private media, and internal notes. Public worker coordinates are rounded to 3 decimal places (roughly 100 m); displayed distance is rounded to the nearest 100 m. Compute matching and distance from the exact stored point, never from the public approximation.
6. If Redis cache is enabled, key material is a one-way digest of normalized query parameters; do not put raw address, phone, or exact coordinates in key strings. Cache must be invalidated when a worker's availability, location, skill, or publication status changes, or rely on a very short documented TTL.
7. Redis failure is a cache miss, not a discovery failure. MongoDB query failure is reported as an API error; no stale-success fallback is returned unless a separately approved stale-data policy exists.
8. The map provider renders returned coordinates only. The API's worker IDs and skill/availability filters remain authoritative.

## 6. Unlisted custom skill registration and category promotion

Example: a worker registers as a Barber before Barber is an official category.

```mermaid
sequenceDiagram
    autonumber
    actor W as Worker
    participant C as Mobile Client
    participant A as Express API
    participant V as Validation + Skill Normalizer
    participant D as MongoDB
    actor ADM as Administrator
    participant WEB as Next.js Admin Portal

    W->>C: Select Worker, choose Other, enter "Barber"
    C->>A: PUT /api/v1/workers/me/profile
    A->>V: Validate account, one-skill rule, text limits, normalize
    V-->>A: displayName="Barber", normalizedKey="barber"
    A->>D: Verify phone/account; check no forbidden/suspended state
    A->>D: Save WorkerProfile customSkillName + customSkillNormalized
    D-->>A: Profile persisted and published
    A-->>C: Profile response; skillKind=CUSTOM; discoverable=true
    C-->>W: Confirmation that profile can appear in matching searches
    Note over D: No Category document required for custom skill discovery
    Note over C,D: Optional POST /api/v1/categories/custom-skills records a taxonomy suggestion only; it is not required to publish a worker skill

    ADM->>WEB: Review custom skill demand and aliases
    WEB->>A: POST /api/v1/admin/categories/promote-custom-skill
    A->>V: Validate admin role, normalized key, unique slug/name
    A->>D: Start transaction
    A->>D: Create official Category with normalized aliases
    A->>D: Set matching profiles' promotedCategoryId
    A->>D: Append AuditLog promotion record
    A->>D: Commit transaction
    D-->>A: Promotion committed
    A-->>WEB: Category + affected profile count
    WEB-->>ADM: Promotion result
    Note over C,D: Existing workers remain discoverable by custom key and official category
```

### 6.1 Custom skill rules

- Normalize by trimming and case-folding with a stable Unicode normalization rule; preserve the worker's display spelling separately.
- Enforce maximum length and reject blank/control-character input. A user-entered custom skill is data, never an executable query fragment.
- A custom skill is discoverable after successful worker profile publication and configured phone verification; it does not wait for admin category approval.
- `POST /api/v1/categories/custom-skills` records a taxonomy suggestion for admin review only. It does not create or publish a worker skill; workers publish directly through `PUT /api/v1/workers/me/profile`, without first submitting a suggestion.
- Profiles keep `customSkillName` and `customSkillNormalized`. When a category is promoted, set `promotedCategoryId` rather than rewriting the worker's original text or historical bookings.
- Official category lookup matches either `primaryCategory` or `promotedCategoryId`; custom text search continues to match `customSkillNormalized`.
- The category stores normalized aliases so spelling variants can resolve to the canonical category. Enforce alias uniqueness in the service transaction across canonical names and aliases.
- Create the category, associate matching profiles, and append the audit record in a MongoDB transaction. For a dataset too large for one transaction, use an idempotent migration job with a promotion status and do not claim completion until all profiles are mapped.
- Promotion never changes the profile's verification state.

## 7. Booking creation and live status data flow

```mermaid
sequenceDiagram
    autonumber
    actor CU as Customer
    participant MC as Customer Mobile
    participant API as Express API
    participant DB as MongoDB
    participant Q as Redis + BullMQ
    participant N as Notification Worker
    participant WS as Socket.IO Server
    actor WK as Worker
    participant MW as Worker Mobile

    CU->>MC: Review worker, issue, service location and time
    MC->>API: POST /api/v1/bookings + access JWT + idempotency key
    API->>API: Validate schema, role, IDs, issue/location, key
    API->>DB: Read worker/profile/skill and verify available + published
    DB-->>API: Eligible worker and skill snapshot
    API->>DB: Transaction: insert PENDING Booking + Notification(outbox); increment official Category.requestCount if applicable
    DB-->>API: Booking persisted
    API-->>MC: 201 booking DTO with PENDING status
    API->>Q: Enqueue notification by durable Notification ID
    Q-->>N: New booking notification job
    N->>DB: Load minimal recipient/booking notification data
    N->>WS: Emit booking:new_request to authorized worker room
    WS-->>MW: New request event
    MW->>API: GET booking details (authorized worker)
    API->>DB: Read private booking details
    DB-->>API: Booking + permitted customer/location details
    API-->>MW: Request details

    WK->>MW: Accept request
    MW->>API: PATCH /api/v1/bookings/{id}/status {status: ACCEPTED}
    API->>DB: Conditional update where status=PENDING and workerId=actor
    DB-->>API: Persisted ACCEPTED + transition history + Notification
    API-->>MW: Updated booking state
    API->>Q: Enqueue status notification
    N->>WS: Emit booking:status_updated to booking/user rooms
    WS-->>MC: Customer receives ACCEPTED

    loop Each allowed worker status transition
        WK->>MW: ON_THE_WAY, then IN_PROGRESS, then COMPLETED
        MW->>API: PATCH status with expected current state/version
        API->>DB: Atomic legal transition + history
        DB-->>API: New durable status
        API-->>MW: Current booking state
        API->>Q: Enqueue status notification
        N->>WS: Emit update to authorized booking participants
        WS-->>MC: Live status event
    end
    MC->>API: GET booking after reconnect/resume
    API->>DB: Fetch authoritative current booking
    DB-->>API: Current state
    API-->>MC: Reconciled booking status

    Note over MC,MW: MVP sends status events only; continuous/live GPS is not enabled
```

### 7.1 Booking and notification consistency

- Validate the authenticated customer, assigned worker, worker publication/availability, chosen skill, location, time choice, request limits, and idempotency key before creation.
- In one MongoDB transaction, insert the booking and a durable notification/outbox record. Only return success after the transaction commits.
- A background dispatcher enqueues durable notification records into BullMQ. A periodic recovery scan finds queued notification records that were committed before a process crash but not enqueued.
- Queue job ID is derived from the Notification `_id`; duplicate enqueue is harmless. Notification delivery state is updated idempotently.
- Status update uses a conditional atomic write: expected current status, actor ownership, and legal next state must all match. Each successful transition appends history and its notification record in a transaction.
- Socket rooms are joined only after JWT authentication and authorization against booking participants. Emit only after durable commit.
- On disconnect/reconnect, clients retrieve booking details through REST. Socket event loss never reverts or loses the persisted status.
- **GPS boundary:** No `worker:location_ping` is emitted in the MVP. If a future feature adds active-job location sharing, it requires explicit consent, time-bounded visibility, privacy/battery review, and a separate schema/event contract.

## 8. Post-job rating and average-rating flow

```mermaid
sequenceDiagram
    autonumber
    actor CU as Customer
    participant C as Customer Mobile
    participant A as Express Review API
    participant D as MongoDB
    participant WS as Socket.IO

    CU->>C: Submit 1-5 stars and optional comment
    C->>A: POST /api/v1/bookings/{id}/review
    A->>A: Validate JWT, rating range, comment limits
    A->>D: Load booking and confirm customer ownership + COMPLETED
    D-->>A: Eligible booking and worker ID
    A->>D: Transaction: insert unique Review by bookingId
    A->>D: Recompute visible review sum/count/average for worker
    A->>D: Update WorkerProfile aggregate
    A->>D: Append audit data only for moderation/security actions
    D-->>A: Commit review and aggregate
    A-->>C: 201 review + updated rating summary
    A->>WS: Emit worker:rating_updated (public summary only)
    WS-->>C: Optional profile refresh signal
    C-->>CU: Show submitted review and refreshed summary
```

### 8.1 Rating consistency rules

- Review creation is allowed only for the customer of a `COMPLETED` booking.
- Unique index on `Review.bookingId` prevents duplicate reviews under concurrent requests.
- Insert the review and update `WorkerProfile` rating aggregate in a MongoDB transaction. If a transaction retries, the unique booking constraint prevents a second review.
- Aggregate only reviews whose moderation status is `PUBLISHED`.
- Store `averageRating` rounded half-up to two decimal places from integer `ratingSum / totalReviews`; keep the unrounded integer sum/count as the source for recalculation. The UI may format the value to one decimal place.
- When a review is hidden/restored, recompute the affected worker's aggregate from eligible reviews; do not apply a simple delta unless the operation is idempotent.
- `totalJobs` increments once when a booking first transitions to `COMPLETED`, in the same transaction as the transition.
- Realtime rating event contains only worker ID, average, and count. It contains no customer identity or review private data.

## 9. Failure, retry, and consistency behavior

| Failure | Required behavior |
|---|---|
| Redis unavailable during rate-limit check | Apply documented fail-closed behavior to high-risk auth endpoints or use a bounded emergency limiter; do not silently disable all controls. Non-security cache lookup can be bypassed to MongoDB. |
| Redis unavailable during notification enqueue | Notification record remains durable in MongoDB; recovery dispatcher retries when queue recovers. API's committed booking is not rolled back because socket delivery failed. |
| Socket disconnected | Persist state normally; client reconciles through REST on reconnect/resume. |
| MongoDB transaction fails | Return an explicit retryable/server error; do not emit success or socket update. |
| Map/geocoding provider fails | Use list/manual-pin fallback; never fabricate address or coordinates. |
| Cloudinary upload fails | Preserve the draft metadata locally where safe; report failure and permit retry; do not publish a broken asset reference as a successful upload. |
| SMS OTP provider unavailable or quota-limited | Show a recoverable provider error, honor the resend cooldown, and do not create a Korelo session without a valid OTP challenge. |
| Push delivery fails | Retain notification state and bounded retry result; booking state remains unaffected. |
| Duplicate HTTP retry | Idempotency key or unique constraint returns the original resource/result rather than duplicating business actions. |

## 10. Transaction, consistency, and scaling notes

- MongoDB deployment must support multi-document transactions (replica set or managed equivalent), because booking+notification, review+rating aggregate, and category promotion+audit updates need consistent commits.
- Transactions should be short; no external provider call occurs inside a transaction.
- Never hold a MongoDB transaction open while calling an SMS provider, Cloudinary, map, push, Redis, or Socket.IO.
- Use an outbox/Notification record to bridge MongoDB commit and Redis queue delivery.
- Redis cache entries are disposable and must be reconstructible from MongoDB.
- One API instance is acceptable for an early pilot, but rate limiting and queues still use Redis as documented. Horizontal Socket.IO scaling requires the Redis adapter and load-balancer affinity/transport configuration as required by the deployment.
- Monitor transaction retry rates, queue backlog, notification delivery outcomes, geospatial query plans, cache hit rate if enabled, and socket reconnection behavior.

## 11. Implementation sequence

1. Provision MongoDB with transaction support and Redis with access control.
2. Implement schemas/indexes and transaction retry helper.
3. Implement auth and role/resource authorization.
4. Implement official/custom skill resolution, worker publication, and geospatial discovery.
5. Implement booking transaction plus durable notification/outbox record.
6. Add queue dispatcher and authorized Socket.IO rooms.
7. Implement review transaction and rating aggregate.
8. Add admin category promotion with audit trail.
9. Validate all diagrams against API contracts, state machine, privacy controls, and failure tests before production.
