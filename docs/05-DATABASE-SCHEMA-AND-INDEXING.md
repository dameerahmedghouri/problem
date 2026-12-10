# Database Schema and Indexing Specification

## 1. Purpose and conventions

This document defines MongoDB/Mongoose persistence for the MVP. It is aligned with the product and architecture documents in this folder.

### 1.1 Database conventions

- **Database:** MongoDB configured as a replica set or managed equivalent so multi-document transactions are available.
- **Identifiers:** MongoDB `ObjectId` for `_id` and references. API responses serialize identifiers as strings.
- **Dates:** BSON `Date`, stored and returned as UTC instants using ISO 8601.
- **Money:** Integer minor units (`amountMinor`) plus ISO 4217 currency; for the initial Pakistan pilot, currency is `PKR`. Do not use floating-point amounts.
- **Coordinates:** GeoJSON `Point`, WGS 84, coordinate order `[longitude, latitude]`.
- **Unknown optional values:** Prefer omitted/null optional fields; do not invent defaults such as a zero rating.
- **Schema validation:** Validate at the API boundary and with Mongoose. Database indexes enforce uniqueness where required.
- **Credentials:** Store bcrypt password hashes in MongoDB and refresh-token hashes in Redis; never persist raw passwords, OTP codes, or session tokens in MongoDB.
- **Deletion:** User/profile deactivation should preserve booking/review/audit integrity. Define personal-data erasure/anonymization per approved retention policy rather than cascading hard deletes.
- **Transactions:** No third-party HTTP call inside a transaction. Booking+notification, review+rating aggregate, and category promotion+audit changes commit atomically.

### 1.2 Collections

| Collection         | Purpose                                                                                                       | Primary owner          |
| ------------------ | ------------------------------------------------------------------------------------------------------------- | ---------------------- |
| `users`          | Authentication identity, role, account state, verification timestamps, password hash, push endpoints | Auth service           |
| `workerprofiles` | Worker's one skill, service location, availability, public profile, verification state, rating aggregate      | Worker service         |
| `categories`     | Official skill taxonomy, aliases, icon/order, promotion mapping and request count                             | Category/admin service |
| `bookings`       | Durable request, issue/location snapshot, status and transition history, agreed price if recorded             | Booking service        |
| `reviews`        | One customer review per completed booking and moderation state                                                | Review service         |
| `notifications`  | User-facing notification and durable outbox/queue-dispatch state                                              | Notification service   |
| `auditlogs`      | Append-only administrative/security/moderation events                                                         | Audit service          |
| `customskillsuggestions` | User-submitted taxonomy suggestions awaiting admin moderation; separate from worker profile skills | Category/admin service |

Worker-entered skills are stored on `WorkerProfile` and are immediately discoverable after profile publication. `CustomSkillSuggestion` records optional taxonomy suggestions submitted through the category suggestion endpoint; such a record does not publish or alter a worker profile. Admin demand views may aggregate suggestion records, worker profiles, bookings, and search analytics. A promoted custom skill maps through `Category.normalizedAliases` and `WorkerProfile.promotedCategoryId`.

## 2. TypeScript domain types

These are the canonical application-level shapes. Mongoose schema declarations must enforce the field requirements, enum values, defaults, and indexes described below.

```ts
import { Types } from "mongoose";

type Id = Types.ObjectId;
type GeoPoint = {
  type: "Point";
  coordinates: [longitude: number, latitude: number];
};

type UserRole = "CUSTOMER" | "WORKER" | "ADMIN";
type AccountStatus = "ACTIVE" | "SUSPENDED" | "DEACTIVATED";
type WorkerProfileStatus = "DRAFT" | "PUBLISHED" | "SUSPENDED" | "ARCHIVED";
type VerificationStatus =
  | "UNVERIFIED"
  | "PENDING_REVIEW"
  | "VERIFIED"
  | "REJECTED"
  | "SUSPENDED";
type BookingStatus =
  | "PENDING"
  | "ACCEPTED"
  | "REJECTED"
  | "EXPIRED"
  | "ON_THE_WAY"
  | "IN_PROGRESS"
  | "COMPLETED"
  | "CANCELLED";
type ReviewModerationStatus = "PUBLISHED" | "HIDDEN";
type NotificationStatus =
  | "QUEUED"
  | "PROCESSING"
  | "DELIVERED"
  | "RETRY"
  | "FAILED";

interface User {
  _id: Id;
  role: UserRole;
  accountStatus: AccountStatus;
  displayName: string;
  phoneE164?: string;
  phoneVerifiedAt?: Date;
  emailNormalized?: string;
  emailVerifiedAt?: Date;
  passwordHash?: string;
  pushTokens: Array<{
    token: string;
    platform: "IOS" | "ANDROID";
    updatedAt: Date;
    revokedAt?: Date;
  }>;
  createdAt: Date;
  updatedAt: Date;
  deactivatedAt?: Date;
}

interface WorkerProfile {
  _id: Id;
  userId: Id;
  profileStatus: WorkerProfileStatus;
  primaryCategory: Id | null;
  isCustomSkill: boolean;
  customSkillName: string | null;
  customSkillNormalized: string | null;
  promotedCategoryId: Id | null;
  location: GeoPoint | null;
  serviceRadiusKm?: number;
  isAvailable: boolean;
  bio?: string;
  experienceYears?: number;
  visitingCharge?: { amountMinor: number; currency: "PKR" };
  portfolioImages: Array<{
    assetId: string;
    secureUrl: string;
    altText?: string;
    sortOrder: number;
    createdAt: Date;
  }>;
  verificationStatus: VerificationStatus;
  verificationReviewedAt?: Date;
  averageRating: number | null;
  ratingSum: number;
  totalReviews: number;
  totalJobs: number;
  publishedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

interface Category {
  _id: Id;
  name: string;
  normalizedName: string;
  slug: string;
  normalizedAliases: string[];
  iconKey?: string;
  isActive: boolean;
  sortOrder: number;
  requestCount: number;
  createdBy: Id;
  updatedBy: Id;
  createdAt: Date;
  updatedAt: Date;
  deactivatedAt?: Date;
}

interface CustomSkillSuggestion {
  _id: Id;
  name: string;
  normalizedName: string;
  submittedBy: Id;
  submitterRole: "CUSTOMER" | "WORKER";
  status: "PENDING" | "PROMOTED" | "REJECTED";
  promotedCategoryId?: Id;
  reviewedBy?: Id;
  reviewedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

interface BookingStatusEvent {
  from: BookingStatus | null;
  to: BookingStatus;
  actorId: Id | null;
  actorType: "CUSTOMER" | "WORKER" | "SYSTEM" | "ADMIN";
  at: Date;
  reasonCode?: string;
  reasonText?: string;
}

interface Booking {
  _id: Id;
  customerId: Id;
  workerId: Id;
  workerProfileId: Id;
  idempotencyKey: string;
  requestedSkill: {
    kind: "OFFICIAL" | "CUSTOM" | "PROMOTED_CUSTOM";
    categoryId: Id | null;
    categoryNameSnapshot: string;
    customSkillNameSnapshot: string | null;
    normalizedSkillSnapshot: string;
  };
  issueDescription: string;
  problemImages: Array<{ assetId: string; uploadedAt: Date }>;
  serviceLocation: {
    point: GeoPoint;
    addressLabel: string;
    accessInstructions?: string;
  };
  preferredTime: { kind: "ASAP" } | { kind: "SCHEDULED"; at: Date };
  status: BookingStatus;
  statusHistory: BookingStatusEvent[];
  statusVersion: number;
  requestedAt: Date;
  expiresAt?: Date;
  acceptedAt?: Date;
  onTheWayAt?: Date;
  inProgressAt?: Date;
  completedAt?: Date;
  cancelledAt?: Date;
  cancellation?: {
    actorId: Id;
    actorType: "CUSTOMER" | "WORKER" | "ADMIN";
    reasonCode: string;
    reasonText?: string;
  };
  agreedPrice?: { amountMinor: number; currency: "PKR"; confirmedBy: Id[] };
  createdAt: Date;
  updatedAt: Date;
}

interface Review {
  _id: Id;
  bookingId: Id;
  customerId: Id;
  workerId: Id;
  workerProfileId: Id;
  rating: number;
  comment?: string;
  moderationStatus: ReviewModerationStatus;
  createdAt: Date;
  updatedAt: Date;
  hiddenAt?: Date;
  hiddenBy?: Id;
}

interface Notification {
  _id: Id;
  recipientId: Id;
  type:
    | "BOOKING_NEW_REQUEST"
    | "BOOKING_STATUS_UPDATED"
    | "REVIEW_REMINDER"
    | "ACCOUNT_SECURITY";
  bookingId?: Id;
  title: string;
  body: string;
  payload: Record<string, string>;
  channels: Array<"IN_APP" | "PUSH">;
  deliveryStatus: NotificationStatus;
  attempts: number;
  nextAttemptAt?: Date;
  deliveredAt?: Date;
  readAt?: Date;
  lastErrorCode?: string;
  createdAt: Date;
  expiresAt: Date;
}

interface AuditLog {
  _id: Id;
  caseId?: string;
  actorId: Id | null;
  actorType: "CUSTOMER" | "WORKER" | "ADMIN" | "SYSTEM";
  action: string;
  targetType: "USER" | "WORKER_PROFILE" | "CATEGORY" | "BOOKING" | "REVIEW";
  targetId: Id;
  requestId?: string;
  reasonCode?: string;
  reasonText?: string;
  beforeSummary?: Record<string, unknown>;
  afterSummary?: Record<string, unknown>;
  occurredAt: Date;
}
```

## 3. Collection specifications

### 3.1 `User`

| Field                        | Type              | Required/default                             | Validation and meaning                                                                                          |
| ---------------------------- | ----------------- | -------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| `_id`                      | ObjectId          | generated                                    | Primary key                                                                                                     |
| `role`                     | enum              | required                                     | `CUSTOMER`, `WORKER`, or trusted `ADMIN`; public signup may create only the first two                     |
| `accountStatus`            | enum              | `ACTIVE`                                   | `SUSPENDED` denies protected actions; `DEACTIVATED` prevents normal sign-in                                 |
| `displayName`              | string            | required                                     | Trimmed, 1–80 characters; user-facing name, not a legal identity assertion                                     |
| `phoneE164`                | string            | optional until phone-auth policy requires it | Canonical E.164 format; unique when present                                                                     |
| `phoneVerifiedAt`          | Date              | absent initially                             | Set only after successful one-time verification                                                                 |
| `emailNormalized`          | string            | optional                                     | Trimmed/lowercase canonical value; unique when present                                                          |
| `emailVerifiedAt`          | Date              | optional                                     | Set only after email verification                                                                               |
| `passwordHash`             | string            | optional                                     | Bcrypt hash; never return from an API                                                                           |
| `refreshSessions`          | subdocument array | `[]`                                       | Stores opaque session ID and token hash only; prune expired/revoked records and cap active sessions per account |
| `pushTokens`               | subdocument array | `[]`                                       | Device token and platform; remove invalid/revoked tokens; never expose publicly                                 |
| `createdAt`, `updatedAt` | Date              | timestamps                                   | Managed by Mongoose                                                                                             |
| `deactivatedAt`            | Date              | optional                                     | Account lifecycle event; no cascade deletion of historical bookings                                             |

**Validation rules**

- At least one configured sign-in identifier must exist for an active account.
- At least one credential method is required: password hash or verified phone/other approved identity provider.
- `ADMIN` role is assigned only by controlled operational tooling, never public registration.
- OTP challenges and keyed OTP hashes are short-lived Redis data; refresh-token hashes and rotation state belong in Redis with a configured TTL. Do not embed session tokens in MongoDB documents.
- If phone/email changes, clear the matching verification timestamp until reverified.

### 3.2 `WorkerProfile`

| Field                          | Type                              | Required/default | Validation and meaning                                                                                  |
| ------------------------------ | --------------------------------- | ---------------- | ------------------------------------------------------------------------------------------------------- |
| `_id`                        | ObjectId                          | generated        | Primary key                                                                                             |
| `userId`                     | ObjectId ref `User`             | required, unique | One profile per worker account                                                                          |
| `profileStatus`              | enum                              | `DRAFT`        | `PUBLISHED`, `SUSPENDED`, or `ARCHIVED`                                                           |
| `primaryCategory`            | ObjectId ref `Category` or null | conditional      | Required for an official skill; null for an unpromoted custom skill                                     |
| `isCustomSkill`              | boolean                           | `false`        | True when skill originated as a worker-entered custom skill                                             |
| `customSkillName`            | string or null                    | null             | Original display name (e.g. `Barber`); trimmed, 1–60 characters                                      |
| `customSkillNormalized`      | string or null                    | null             | Canonical normalized matching key, e.g. `barber`                                                      |
| `promotedCategoryId`         | ObjectId ref `Category` or null | null             | Set after admin promotion; preserves custom text/provenance while matching official category            |
| `location`                   | GeoJSON Point or null             | null in draft    | Required before publish; `[longitude, latitude]`, longitude `[-180,180]`, latitude `[-90,90]`     |
| `serviceRadiusKm`            | number                            | optional         | Service preference; finite value in product-configured range                                            |
| `isAvailable`                | boolean                           | `false`        | New profiles default unavailable until worker explicitly publishes/sets availability                    |
| `bio`                        | string                            | optional         | Trimmed, max 500 characters                                                                             |
| `experienceYears`            | integer                           | optional         | `0..80`; self-reported                                                                                |
| `visitingCharge.amountMinor` | integer                           | optional         | Non-negative integer; not proof of final price/payment                                                  |
| `visitingCharge.currency`    | enum                              | `PKR`          | ISO currency; MVP accepts PKR unless product expands region                                             |
| `portfolioImages`            | subdocument array                 | `[]`           | Maximum 12; asset ID, approved secure URL, sort order; portfolio images are public                      |
| `verificationStatus`         | enum                              | `UNVERIFIED`   | Independent of category type; worker can be discoverable without identity verification under MVP policy |
| `verificationReviewedAt`     | Date                              | optional         | Admin decision timestamp                                                                                |
| `averageRating`              | number or null                    | null             | Materialized aggregate of published reviews; null means none                                            |
| `ratingSum`                  | number                            | `0`            | Sum of published star values; internal aggregate                                                        |
| `totalReviews`               | integer                           | `0`            | Count of published eligible reviews                                                                     |
| `totalJobs`                  | integer                           | `0`            | Count of completed bookings, incremented once per completion                                            |
| `publishedAt`                | Date                              | optional         | First publication time                                                                                  |
| `createdAt`, `updatedAt`   | Date                              | timestamps       | Managed by Mongoose                                                                                     |

**Skill invariants**

| Skill form            | `primaryCategory` | `isCustomSkill` | `customSkillName` / normalized | `promotedCategoryId` |
| --------------------- | ------------------: | ----------------: | -------------------------------- | ---------------------: |
| Official skill        |   Category ObjectId |         `false` | both null                        |                   null |
| Unlisted custom skill |                null |          `true` | both required                    |                   null |
| Promoted custom skill |                null |          `true` | both retained as origin          |      Category ObjectId |

An official category query matches `primaryCategory` or `promotedCategoryId`. A custom text query matches `customSkillNormalized`, whether or not its skill has subsequently been promoted. Discovery DTOs use `kind: "OFFICIAL"` for official profiles, `"CUSTOM"` for unpromoted custom profiles, and `"PROMOTED_CUSTOM"` when `promotedCategoryId` is set. A promoted skill displays the official category label and ID while retaining the worker-entered label in the profile for provenance and audit.

**Publication rules**

- A published profile has an active user, verified phone when phone verification is configured as mandatory, valid location, valid single skill, and display name.
- Identity/KYC verification is not a discovery gate by default. Suspended account/profile and safety moderation always remove the profile from discovery.
- `primaryCategory` must reference an active category at publication. Existing profiles may remain linked to an inactive category for history but are not returned in new discovery.
- `isCustomSkill=true` requires both custom fields; `primaryCategory` and custom fields cannot represent two current skills simultaneously.

### 3.3 `Category`

| Field                        | Type                  | Required/default | Validation and meaning                                                                                       |
| ---------------------------- | --------------------- | ---------------- | ------------------------------------------------------------------------------------------------------------ |
| `_id`                      | ObjectId              | generated        | Primary key                                                                                                  |
| `name`                     | string                | required         | Canonical display name, 1–80 characters                                                                     |
| `normalizedName`           | string                | required, unique | Trimmed/case-folded normalized canonical key                                                                 |
| `slug`                     | string                | required, unique | URL-safe lowercase identifier                                                                                |
| `normalizedAliases`        | string[]              | `[]`           | Normalized variants/custom skill keys mapped to this category; `$addToSet` updates                         |
| `iconKey`                  | string                | optional         | Reference to client/admin-managed icon catalog; never arbitrary executable content                           |
| `isActive`                 | boolean               | `true`         | Inactive category is hidden from new selection/discovery but historical references remain                    |
| `sortOrder`                | integer               | `0`            | Non-negative display order                                                                                   |
| `requestCount`             | integer               | `0`            | Lifetime count of bookings attributed to this official category when requested; no decrement on cancellation |
| `createdBy`, `updatedBy` | ObjectId ref `User` | required         | Admin identity                                                                                               |
| `createdAt`, `updatedAt` | Date                  | timestamps       | Managed by Mongoose                                                                                          |
| `deactivatedAt`            | Date                  | optional         | Set when deactivated                                                                                         |

**Category rules**

- Category documents represent official categories only. Worker-entered custom skills remain on worker profiles; optional taxonomy suggestions are separate `CustomSkillSuggestion` records.
- `normalizedName` and every alias are checked for uniqueness across all active categories in a transaction. MongoDB indexes enforce canonical uniqueness; service validation prevents alias/canonical collisions.
- A promotion creates/updates a category alias, sets `promotedCategoryId` on matching worker profiles, marks matching suggestions `PROMOTED`, and records the audit event in the same transaction (or an idempotent migration job at larger scale).
- Category rename does not rewrite booking snapshots.
- On booking creation for an official/promoted category, increment `requestCount` in the same transaction. Do not decrement on cancellation. Historical custom-skill bookings remain custom snapshots and are not rewritten/backfilled on promotion; admin demand reports use `normalizedSkillSnapshot` to include that history separately.
- `requestCount` is operationally useful but not authoritative analytics; it can be rebuilt from category-attributed booking snapshots.

### 3.4 `CustomSkillSuggestion`

| Field | Type | Required/default | Validation and meaning |
|---|---|---|---|
| `_id` | ObjectId | generated | Primary key |
| `name` | string | required | Trimmed display spelling, 1–60 characters |
| `normalizedName` | string | required | Stable normalized key, 1–80 characters |
| `submittedBy` | ObjectId ref `User` | required | Authenticated submitter |
| `submitterRole` | enum | required | `CUSTOMER` or `WORKER` at submission |
| `status` | enum | `PENDING` | `PENDING`, `PROMOTED`, or `REJECTED` |
| `promotedCategoryId` | ObjectId ref `Category` | optional | Set when an administrator promotes this suggestion |
| `reviewedBy`, `reviewedAt` | ObjectId ref `User`, Date | optional | Moderator and decision time |
| `createdAt`, `updatedAt` | Date | timestamps | Managed by Mongoose |

Suggestions are moderation/demand records, not worker skills. Duplicate submissions may be retained and aggregated by `normalizedName`; promotion maps matching worker profiles independently and updates matching suggestion records in the same transaction.

### 3.5 `Booking`

| Field                                                                              | Type                           | Required/default   | Validation and meaning                                                                                            |
| ---------------------------------------------------------------------------------- | ------------------------------ | ------------------ | ----------------------------------------------------------------------------------------------------------------- |
| `_id`                                                                            | ObjectId                       | generated          | Primary key                                                                                                       |
| `customerId`                                                                     | ObjectId ref `User`          | required           | Must have `CUSTOMER` role and active account at creation                                                        |
| `workerId`                                                                       | ObjectId ref `User`          | required           | Assigned worker account                                                                                           |
| `workerProfileId`                                                                | ObjectId ref `WorkerProfile` | required           | Profile snapshot reference                                                                                        |
| `idempotencyKey`                                                                 | string                         | required           | Client-generated high-entropy request key, 8–128 chars; unique per customer                                      |
| `requestedSkill.kind`                                                            | enum                           | required           | `OFFICIAL`, `CUSTOM`, or `PROMOTED_CUSTOM`                                                                  |
| `requestedSkill.categoryId`                                                      | ObjectId or null               | conditional        | Official category or promoted category identifier                                                                 |
| `requestedSkill.categoryNameSnapshot`                                            | string                         | required           | Name displayed at request time, 1–80 chars                                                                       |
| `requestedSkill.customSkillNameSnapshot`                                         | string or null                 | conditional        | Custom display name where request originated from a custom skill                                                  |
| `requestedSkill.normalizedSkillSnapshot`                                         | string                         | required           | Search key snapshot                                                                                               |
| `issueDescription`                                                               | string                         | required           | Trimmed, 5–2000 characters; plain text                                                                           |
| `problemImages`                                                                  | subdocument array              | `[]`             | Max 5; private Cloudinary asset identifiers and upload timestamps; authorized signed URLs are generated on demand |
| `serviceLocation.point`                                                          | GeoJSON Point                  | required           | Exact service point; private to customer/assigned worker under policy                                             |
| `serviceLocation.addressLabel`                                                   | string                         | required           | 3–300 characters; user-entered or provider-resolved label                                                        |
| `serviceLocation.accessInstructions`                                             | string                         | optional           | Max 500 characters; private booking data                                                                          |
| `preferredTime.kind`                                                             | enum                           | required           | `ASAP` or `SCHEDULED`                                                                                         |
| `preferredTime.at`                                                               | Date                           | conditional        | Required for `SCHEDULED`, future time at creation within configured horizon; omitted for ASAP                   |
| `status`                                                                         | enum                           | `PENDING`        | Booking lifecycle enum                                                                                            |
| `statusHistory`                                                                  | subdocument array              | one creation event | Each transition records from/to, actor, time, actor type, optional reason                                         |
| `statusVersion`                                                                  | integer                        | `0`              | Incremented on every successful transition; supports stale-write detection                                        |
| `requestedAt`                                                                    | Date                           | server time        | Creation timestamp                                                                                                |
| `expiresAt`                                                                      | Date                           | optional           | Set only when pending expiry policy is configured                                                                 |
| `acceptedAt`, `onTheWayAt`, `inProgressAt`, `completedAt`, `cancelledAt` | Date                           | optional           | State-specific timestamps; must agree with status history                                                         |
| `cancellation`                                                                   | subdocument                    | optional           | Actor, type, required reason code, optional text; present iff cancelled                                           |
| `agreedPrice`                                                                    | subdocument                    | optional           | Integer amount minor units, PKR currency, and confirmed participant IDs; not a payment record                     |
| `createdAt`, `updatedAt`                                                       | Date                           | timestamps         | Managed by Mongoose                                                                                               |

**Booking rules**

- The worker/category label and custom skill are snapshotted. Category rename or promotion does not rewrite historic requests.
- `statusHistory[0]` is `{ from: null, to: "PENDING", actorType: "CUSTOMER" }`.
- `statusVersion` starts at 0 and increases exactly once per accepted transition.
- Status transition writes filter on `_id`, current status, current version, and authorized actor; stale requests receive conflict/current state.
- `REJECTED`, `EXPIRED`, `COMPLETED`, and `CANCELLED` are terminal for normal clients.
- `expiresAt` does not use a TTL deletion index. Expiry is performed by a worker that conditionally changes `PENDING` to `EXPIRED` and appends history.
- Booking records are not automatically deleted by TTL.
- `idempotencyKey` prevents retry duplicates; a repeated key with different request body returns conflict rather than silently changing the existing booking.
- Problem-photo access must be private/signed and limited to the booking participants and authorized support roles.

### 3.6 `Review`

| Field                        | Type                           | Required/default | Validation and meaning                              |
| ---------------------------- | ------------------------------ | ---------------- | --------------------------------------------------- |
| `_id`                      | ObjectId                       | generated        | Primary key                                         |
| `bookingId`                | ObjectId ref `Booking`       | required, unique | Enforces at most one review per booking             |
| `customerId`               | ObjectId ref `User`          | required         | Must equal booking customer                         |
| `workerId`                 | ObjectId ref `User`          | required         | Must equal booking worker                           |
| `workerProfileId`          | ObjectId ref `WorkerProfile` | required         | Profile whose aggregate is updated                  |
| `rating`                   | integer                        | required         | Inclusive range 1–5                                |
| `comment`                  | string                         | optional         | Trimmed plain text, 1–1000 characters when present |
| `moderationStatus`         | enum                           | `PUBLISHED`    | `PUBLISHED` or `HIDDEN`                         |
| `createdAt`, `updatedAt` | Date                           | timestamps       | Managed by Mongoose                                 |
| `hiddenAt`, `hiddenBy`   | Date/ObjectId                  | optional         | Required together when status is hidden             |

**Review rules**

- Server validates completed booking and exact customer/worker relationship before insert.
- Unique `bookingId` index protects against concurrent duplicate submissions.
- Only published reviews contribute to `averageRating`, `ratingSum`, and `totalReviews`.
- `HIDDEN` review remains stored for moderation/audit, but not in public review lists or aggregate.
- Review edits are not supported in MVP; moderation changes require an admin audit record.

### 3.7 `Notification`

| Field                       | Type                     | Required/default | Validation and meaning                                                                            |
| --------------------------- | ------------------------ | ---------------- | ------------------------------------------------------------------------------------------------- |
| `_id`                     | ObjectId                 | generated        | Durable notification/outbox ID and BullMQ job identity                                            |
| `recipientId`             | ObjectId ref `User`    | required         | Recipient                                                                                         |
| `type`                    | enum                     | required         | `BOOKING_NEW_REQUEST`, `BOOKING_STATUS_UPDATED`, `REVIEW_REMINDER`, `ACCOUNT_SECURITY`    |
| `bookingId`               | ObjectId ref `Booking` | optional         | Required for booking event types                                                                  |
| `title`                   | string                   | required         | Max 120 chars; avoid sensitive data                                                               |
| `body`                    | string                   | required         | Max 300 chars; no exact address, OTP, or private issue details                                    |
| `payload`                 | map of string            | `{}`           | Minimal navigation IDs only; no secrets or sensitive location                                     |
| `channels`                | enum array               | `["IN_APP"]`   | `IN_APP`, optional `PUSH`                                                                     |
| `deliveryStatus`          | enum                     | `QUEUED`       | `QUEUED`, `PROCESSING`, `DELIVERED`, `RETRY`, or `FAILED`; inbox read state is separate |
| `attempts`                | integer                  | `0`            | Non-negative; bounded by worker retry policy                                                      |
| `nextAttemptAt`           | Date                     | optional         | Queue retry scheduling                                                                            |
| `deliveredAt`, `readAt` | Date                     | optional         | Delivery/read state                                                                               |
| `lastErrorCode`           | string                   | optional         | Sanitized provider/application code only                                                          |
| `createdAt`               | Date                     | server time      | Created in same transaction as triggering booking transition where applicable                     |
| `expiresAt`               | Date                     | required         | In-app notification retention deadline; default 90 days from creation                             |

Notification records also serve as the durable outbox. A dispatcher scans `QUEUED`/retryable records and enqueues BullMQ jobs using `_id` as an idempotency key. A periodic recovery scan finds queued notification records that were committed before a process crash but not enqueued. `readAt` is the inbox read marker; it does not replace or rewrite delivery status.

`deliveryStatus` tracks dispatcher/provider delivery work. An in-app notification is available from the persisted row; a push delivery failure does not remove that inbox item. For an in-app-only notification, mark delivery complete after the notification row commits. `readAt` independently records whether the recipient opened the in-app item.

### 3.8 `AuditLog`

| Field                               | Type                          | Required/default | Validation and meaning                                                                                                                                      |
| ----------------------------------- | ----------------------------- | ---------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `_id`                             | ObjectId                      | generated        | Append-only record                                                                                                                                          |
| `caseId`                          | string                        | optional         | Groups report/open/review/resolve actions for one moderation case                                                                                           |
| `actorId`                         | ObjectId ref `User` or null | required         | Null only for system events                                                                                                                                 |
| `actorType`                       | enum                          | required         | `CUSTOMER`, `WORKER`, `ADMIN`, or `SYSTEM`                                                                                                          |
| `action`                          | string enum/catalog           | required         | Examples: `CATEGORY_PROMOTED`, `WORKER_VERIFICATION_CHANGED`, `PROFILE_REPORTED`, `REVIEW_HIDDEN`, `REPORT_RESOLVED`, `BOOKING_ADMIN_CORRECTED` |
| `targetType`                      | enum                          | required         | `USER`, `WORKER_PROFILE`, `CATEGORY`, `BOOKING`, or `REVIEW`                                                                                      |
| `targetId`                        | ObjectId                      | required         | Affected record                                                                                                                                             |
| `requestId`                       | string                        | optional         | Correlates API log trace without including secrets                                                                                                          |
| `reasonCode`, `reasonText`      | string                        | conditional      | Required for admin moderation/correction; max 500 chars                                                                                                     |
| `beforeSummary`, `afterSummary` | object                        | optional         | Allowlisted, redacted state summary; never credentials, OTP, KYC document contents, or exact location                                                       |
| `occurredAt`                      | Date                          | server time      | Immutable event time                                                                                                                                        |

**Audit rules**

- Application code exposes insert operations only; no user-facing update/delete endpoint.
- Admin actions write the business change and audit record in the same transaction.
- Reports are represented as append-only `PROFILE_REPORTED`/`REVIEW_REPORTED` events grouped by `caseId`, followed by later moderation/resolution events. Admin queue derives each case's latest status; reports are not proof of wrongdoing.
- Retention and privileged read access are defined by operational/legal policy. No TTL index is applied by default.

## 4. Mongoose schema implementation notes

Use schema-level timestamps, strict mode, and explicit subdocument schemas. The following definitions show the seven collections and their principal field-level rules. Cross-document, role, and conditional lifecycle rules remain enforced in service transactions as described below.

```ts
import { Schema, model } from "mongoose";

const strictOptions = { timestamps: true, strict: "throw" as const };

const geoPointSchema = new Schema(
  {
    type: { type: String, enum: ["Point"], required: true },
    coordinates: {
      type: [Number],
      required: true,
      validate: {
        validator: (value: number[]) =>
          value.length === 2 &&
          value[0] >= -180 && value[0] <= 180 &&
          value[1] >= -90 && value[1] <= 90,
        message: "Coordinates must be [longitude, latitude] in WGS 84 ranges.",
      },
    },
  },
  { _id: false },
);

const refreshSessionSchema = new Schema(
  {
    sessionId: { type: String, required: true, minlength: 8, maxlength: 128 },
    tokenHash: { type: String, required: true, minlength: 32, maxlength: 256 },
    createdAt: { type: Date, required: true, default: Date.now },
    expiresAt: { type: Date, required: true },
    lastUsedAt: Date,
    revokedAt: Date,
    deviceLabel: { type: String, trim: true, maxlength: 100 },
  },
  { _id: false },
);

const pushTokenSchema = new Schema(
  {
    token: { type: String, required: true, maxlength: 2048 },
    platform: { type: String, enum: ["IOS", "ANDROID"], required: true },
    updatedAt: { type: Date, required: true, default: Date.now },
    revokedAt: Date,
  },
  { _id: false },
);

export const UserSchema = new Schema(
  {
    role: {
      type: String,
      enum: ["CUSTOMER", "WORKER", "ADMIN"],
      required: true,
      immutable: true,
    },
    accountStatus: {
      type: String,
      enum: ["ACTIVE", "SUSPENDED", "DEACTIVATED"],
      default: "ACTIVE",
      required: true,
    },
    displayName: { type: String, required: true, trim: true, minlength: 1, maxlength: 80 },
    phoneE164: {
      type: String,
      trim: true,
      match: /^\+[1-9]\d{7,14}$/,
    },
    phoneVerifiedAt: Date,
    emailNormalized: {
      type: String,
      trim: true,
      lowercase: true,
      maxlength: 254,
    },
    emailVerifiedAt: Date,
    passwordHash: {
      type: String,
      select: false,
      match: /^\$2[aby]\$\d{2}\$[./A-Za-z0-9]{53}$/,
    },
    refreshSessions: { type: [refreshSessionSchema], default: [] },
    pushTokens: { type: [pushTokenSchema], default: [] },
    deactivatedAt: Date,
  },
  strictOptions,
);

const portfolioImageSchema = new Schema(
  {
    assetId: { type: String, required: true, maxlength: 200 },
    secureUrl: { type: String, required: true, maxlength: 2048 },
    altText: { type: String, trim: true, maxlength: 200 },
    sortOrder: { type: Number, required: true, min: 0, default: 0 },
    createdAt: { type: Date, required: true, default: Date.now },
  },
  { _id: false },
);

const visitingChargeSchema = new Schema(
  {
    amountMinor: { type: Number, required: true, min: 0, validate: Number.isSafeInteger },
    currency: { type: String, enum: ["PKR"], required: true, default: "PKR" },
  },
  { _id: false },
);

export const WorkerProfileSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    profileStatus: {
      type: String,
      enum: ["DRAFT", "PUBLISHED", "SUSPENDED", "ARCHIVED"],
      default: "DRAFT",
      required: true,
    },
    primaryCategory: { type: Schema.Types.ObjectId, ref: "Category", default: null },
    isCustomSkill: { type: Boolean, default: false, required: true },
    customSkillName: { type: String, trim: true, maxlength: 60, default: null },
    customSkillNormalized: { type: String, trim: true, maxlength: 80, default: null },
    promotedCategoryId: { type: Schema.Types.ObjectId, ref: "Category", default: null },
    location: { type: geoPointSchema, default: null },
    serviceRadiusKm: { type: Number, min: 1, max: 100 },
    isAvailable: { type: Boolean, default: false, required: true },
    bio: { type: String, trim: true, maxlength: 500 },
    experienceYears: { type: Number, min: 0, max: 80, validate: Number.isInteger },
    visitingCharge: { type: visitingChargeSchema, default: undefined },
    portfolioImages: {
      type: [portfolioImageSchema],
      default: [],
      validate: (images: unknown[]) => images.length <= 12,
    },
    verificationStatus: {
      type: String,
      enum: ["UNVERIFIED", "PENDING_REVIEW", "VERIFIED", "REJECTED", "SUSPENDED"],
      default: "UNVERIFIED",
      required: true,
    },
    averageRating: { type: Number, min: 1, max: 5, default: null },
    ratingSum: { type: Number, min: 0, default: 0 },
    totalReviews: { type: Number, min: 0, default: 0 },
    totalJobs: { type: Number, min: 0, default: 0 },
    verificationReviewedAt: Date,
    publishedAt: Date,
  },
  strictOptions,
);

export const CategorySchema = new Schema(
  {
    name: { type: String, required: true, trim: true, minlength: 1, maxlength: 80 },
    normalizedName: { type: String, required: true, trim: true, lowercase: true, maxlength: 100 },
    slug: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
      match: /^[a-z0-9]+(?:-[a-z0-9]+)*$/,
      maxlength: 100,
    },
    normalizedAliases: {
      type: [{ type: String, trim: true, lowercase: true, maxlength: 100 }],
      default: [],
      validate: (aliases: string[]) => aliases.length <= 50,
    },
    iconKey: { type: String, trim: true, maxlength: 100 },
    isActive: { type: Boolean, default: true, required: true },
    sortOrder: { type: Number, min: 0, validate: Number.isInteger, default: 0 },
    requestCount: { type: Number, min: 0, validate: Number.isSafeInteger, default: 0 },
    createdBy: { type: Schema.Types.ObjectId, ref: "User", required: true },
    updatedBy: { type: Schema.Types.ObjectId, ref: "User", required: true },
    deactivatedAt: Date,
  },
  strictOptions,
);

export const CustomSkillSuggestionSchema = new Schema(
  {
    name: { type: String, required: true, trim: true, minlength: 1, maxlength: 60 },
    normalizedName: { type: String, required: true, trim: true, lowercase: true, maxlength: 80 },
    submittedBy: { type: Schema.Types.ObjectId, ref: "User", required: true },
    submitterRole: { type: String, enum: ["CUSTOMER", "WORKER"], required: true },
    status: { type: String, enum: ["PENDING", "PROMOTED", "REJECTED"], default: "PENDING", required: true },
    promotedCategoryId: { type: Schema.Types.ObjectId, ref: "Category" },
    reviewedBy: { type: Schema.Types.ObjectId, ref: "User" },
    reviewedAt: Date,
  },
  strictOptions,
);

const skillSnapshotSchema = new Schema(
  {
    kind: {
      type: String,
      enum: ["OFFICIAL", "CUSTOM", "PROMOTED_CUSTOM"],
      required: true,
    },
    categoryId: { type: Schema.Types.ObjectId, ref: "Category", default: null },
    categoryNameSnapshot: { type: String, required: true, trim: true, maxlength: 80 },
    customSkillNameSnapshot: { type: String, trim: true, maxlength: 60, default: null },
    normalizedSkillSnapshot: { type: String, required: true, trim: true, maxlength: 100 },
  },
  { _id: false },
);

const bookingImageSchema = new Schema(
  {
    assetId: { type: String, required: true, maxlength: 200 },
    uploadedAt: { type: Date, required: true, default: Date.now },
  },
  { _id: false },
);

const serviceLocationSchema = new Schema(
  {
    point: { type: geoPointSchema, required: true },
    addressLabel: { type: String, required: true, trim: true, minlength: 3, maxlength: 300 },
    accessInstructions: { type: String, trim: true, maxlength: 500 },
  },
  { _id: false },
);

const preferredTimeSchema = new Schema(
  {
    kind: { type: String, enum: ["ASAP", "SCHEDULED"], required: true },
    at: Date,
  },
  { _id: false },
);

const bookingStatusEventSchema = new Schema(
  {
    from: {
      type: String,
      enum: ["PENDING", "ACCEPTED", "REJECTED", "EXPIRED", "ON_THE_WAY", "IN_PROGRESS", "COMPLETED", "CANCELLED"],
      default: null,
    },
    to: {
      type: String,
      enum: ["PENDING", "ACCEPTED", "REJECTED", "EXPIRED", "ON_THE_WAY", "IN_PROGRESS", "COMPLETED", "CANCELLED"],
      required: true,
    },
    actorId: { type: Schema.Types.ObjectId, ref: "User", default: null },
    actorType: { type: String, enum: ["CUSTOMER", "WORKER", "SYSTEM", "ADMIN"], required: true },
    at: { type: Date, required: true, default: Date.now },
    reasonCode: { type: String, trim: true, maxlength: 80 },
    reasonText: { type: String, trim: true, maxlength: 500 },
  },
  { _id: false },
);

const cancellationSchema = new Schema(
  {
    actorId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    actorType: { type: String, enum: ["CUSTOMER", "WORKER", "ADMIN"], required: true },
    reasonCode: { type: String, required: true, trim: true, maxlength: 80 },
    reasonText: { type: String, trim: true, maxlength: 500 },
  },
  { _id: false },
);

const agreedPriceSchema = new Schema(
  {
    amountMinor: { type: Number, required: true, min: 0, validate: Number.isSafeInteger },
    currency: { type: String, enum: ["PKR"], required: true },
    confirmedBy: [{ type: Schema.Types.ObjectId, ref: "User" }],
  },
  { _id: false },
);

export const BookingSchema = new Schema(
  {
    customerId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    workerId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    workerProfileId: { type: Schema.Types.ObjectId, ref: "WorkerProfile", required: true },
    idempotencyKey: { type: String, required: true, trim: true, minlength: 8, maxlength: 128 },
    requestedSkill: { type: skillSnapshotSchema, required: true },
    issueDescription: { type: String, required: true, trim: true, minlength: 5, maxlength: 2000 },
    problemImages: {
      type: [bookingImageSchema],
      default: [],
      validate: (images: unknown[]) => images.length <= 5,
    },
    serviceLocation: { type: serviceLocationSchema, required: true },
    preferredTime: { type: preferredTimeSchema, required: true },
    status: {
      type: String,
      enum: ["PENDING", "ACCEPTED", "REJECTED", "EXPIRED", "ON_THE_WAY", "IN_PROGRESS", "COMPLETED", "CANCELLED"],
      default: "PENDING",
      required: true,
    },
    statusHistory: { type: [bookingStatusEventSchema], required: true },
    statusVersion: { type: Number, min: 0, validate: Number.isSafeInteger, default: 0 },
    requestedAt: { type: Date, required: true, default: Date.now },
    expiresAt: Date,
    acceptedAt: Date,
    onTheWayAt: Date,
    inProgressAt: Date,
    completedAt: Date,
    cancelledAt: Date,
    cancellation: { type: cancellationSchema, default: undefined },
    agreedPrice: { type: agreedPriceSchema, default: undefined },
  },
  strictOptions,
);

export const ReviewSchema = new Schema(
  {
    bookingId: { type: Schema.Types.ObjectId, ref: "Booking", required: true },
    customerId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    workerId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    workerProfileId: { type: Schema.Types.ObjectId, ref: "WorkerProfile", required: true },
    rating: { type: Number, required: true, min: 1, max: 5, validate: Number.isInteger },
    comment: { type: String, trim: true, minlength: 1, maxlength: 1000 },
    moderationStatus: { type: String, enum: ["PUBLISHED", "HIDDEN"], default: "PUBLISHED", required: true },
    hiddenAt: Date,
    hiddenBy: { type: Schema.Types.ObjectId, ref: "User" },
  },
  strictOptions,
);

export const NotificationSchema = new Schema(
  {
    recipientId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    type: {
      type: String,
      enum: ["BOOKING_NEW_REQUEST", "BOOKING_STATUS_UPDATED", "REVIEW_REMINDER", "ACCOUNT_SECURITY"],
      required: true,
    },
    bookingId: { type: Schema.Types.ObjectId, ref: "Booking" },
    title: { type: String, required: true, trim: true, maxlength: 120 },
    body: { type: String, required: true, trim: true, maxlength: 300 },
    payload: { type: Map, of: String, default: {} },
    channels: {
      type: [{ type: String, enum: ["IN_APP", "PUSH"] }],
      default: ["IN_APP"],
    },
    deliveryStatus: {
      type: String,
      enum: ["QUEUED", "PROCESSING", "DELIVERED", "RETRY", "FAILED"],
      default: "QUEUED",
      required: true,
    },
    attempts: { type: Number, min: 0, validate: Number.isSafeInteger, default: 0 },
    nextAttemptAt: Date,
    deliveredAt: Date,
    readAt: Date,
    lastErrorCode: { type: String, trim: true, maxlength: 100 },
    expiresAt: {
      type: Date,
      required: true,
      default: () => new Date(Date.now() + 90 * 24 * 60 * 60 * 1000),
    },
  },
  strictOptions,
);

export const AuditLogSchema = new Schema(
  {
    caseId: { type: String, trim: true, maxlength: 128 },
    actorId: { type: Schema.Types.ObjectId, ref: "User", default: null },
    actorType: { type: String, enum: ["CUSTOMER", "WORKER", "ADMIN", "SYSTEM"], required: true },
    action: {
      type: String,
      enum: [
        "CATEGORY_CREATED",
        "CATEGORY_PROMOTED",
        "CATEGORY_DEACTIVATED",
        "WORKER_VERIFICATION_CHANGED",
        "PROFILE_REPORTED",
        "REVIEW_REPORTED",
        "REVIEW_HIDDEN",
        "REVIEW_RESTORED",
        "REPORT_RESOLVED",
        "BOOKING_ADMIN_CORRECTED",
        "ACCOUNT_SUSPENDED",
      ],
      required: true,
    },
    targetType: {
      type: String,
      enum: ["USER", "WORKER_PROFILE", "CATEGORY", "BOOKING", "REVIEW"],
      required: true,
    },
    targetId: { type: Schema.Types.ObjectId, required: true },
    requestId: { type: String, trim: true, maxlength: 128 },
    reasonCode: { type: String, trim: true, maxlength: 80 },
    reasonText: { type: String, trim: true, maxlength: 500 },
    beforeSummary: { type: Schema.Types.Mixed },
    afterSummary: { type: Schema.Types.Mixed },
    occurredAt: { type: Date, required: true, default: Date.now },
  },
  { strict: "throw", versionKey: false },
);

UserSchema.index(
  { phoneE164: 1 },
  { name: "users_phone_unique", unique: true, partialFilterExpression: { phoneE164: { $type: "string" } } },
);
UserSchema.index(
  { emailNormalized: 1 },
  { name: "users_email_unique", unique: true, partialFilterExpression: { emailNormalized: { $type: "string" } } },
);
UserSchema.index({ role: 1, accountStatus: 1, createdAt: -1 }, { name: "users_role_status_created" });
UserSchema.index({ "pushTokens.token": 1 }, { name: "users_push_token_lookup" });

WorkerProfileSchema.index({ userId: 1 }, { name: "workerprofiles_user_unique", unique: true });
WorkerProfileSchema.index(
  { location: "2dsphere", profileStatus: 1, isAvailable: 1, primaryCategory: 1 },
  { name: "workerprofiles_geo_official" },
);
WorkerProfileSchema.index(
  { location: "2dsphere", profileStatus: 1, isAvailable: 1, customSkillNormalized: 1 },
  { name: "workerprofiles_geo_custom" },
);
WorkerProfileSchema.index(
  { location: "2dsphere", profileStatus: 1, isAvailable: 1, promotedCategoryId: 1 },
  { name: "workerprofiles_geo_promoted_category" },
);
WorkerProfileSchema.index(
  { primaryCategory: 1, profileStatus: 1, isAvailable: 1 },
  { name: "workerprofiles_category_status_availability" },
);
WorkerProfileSchema.index(
  { customSkillNormalized: 1, profileStatus: 1, isAvailable: 1 },
  { name: "workerprofiles_custom_status_availability" },
);
WorkerProfileSchema.index(
  { customSkillName: "text" },
  { name: "workerprofiles_custom_skill_text" },
);
WorkerProfileSchema.index({ averageRating: -1, totalReviews: -1 }, { name: "workerprofiles_rating" });
WorkerProfileSchema.index({ profileStatus: 1, updatedAt: -1 }, { name: "workerprofiles_status_updated" });

CategorySchema.index({ slug: 1 }, { name: "categories_slug_unique", unique: true });
CategorySchema.index({ normalizedName: 1 }, { name: "categories_normalized_name_unique", unique: true });
CategorySchema.index({ normalizedAliases: 1 }, { name: "categories_alias_lookup" });
CategorySchema.index({ isActive: 1, sortOrder: 1, name: 1 }, { name: "categories_active_sort" });
CategorySchema.index(
  { name: "text", normalizedAliases: "text" },
  { name: "categories_name_alias_text" },
);
CustomSkillSuggestionSchema.index(
  { normalizedName: 1, status: 1, createdAt: -1 },
  { name: "customskillsuggestions_normalized_status_created" },
);

BookingSchema.index(
  { customerId: 1, idempotencyKey: 1 },
  { name: "bookings_customer_idempotency_unique", unique: true },
);
BookingSchema.index({ customerId: 1, createdAt: -1 }, { name: "bookings_customer_created" });
BookingSchema.index({ customerId: 1, status: 1, createdAt: -1 }, { name: "bookings_customer_status_created" });
BookingSchema.index({ workerId: 1, status: 1, createdAt: -1 }, { name: "bookings_worker_status_created" });
BookingSchema.index({ status: 1, expiresAt: 1 }, { name: "bookings_status_expiry" });
BookingSchema.index(
  { "requestedSkill.categoryId": 1, createdAt: -1 },
  { name: "bookings_category_created" },
);
BookingSchema.index(
  { "requestedSkill.normalizedSkillSnapshot": 1, createdAt: -1 },
  { name: "bookings_skill_key_created" },
);

ReviewSchema.index({ bookingId: 1 }, { name: "reviews_booking_unique", unique: true });
ReviewSchema.index(
  { workerId: 1, moderationStatus: 1, createdAt: -1 },
  { name: "reviews_worker_public_created" },
);
ReviewSchema.index(
  { workerProfileId: 1, moderationStatus: 1, createdAt: -1 },
  { name: "reviews_profile_public_created" },
);
ReviewSchema.index({ customerId: 1, createdAt: -1 }, { name: "reviews_customer_created" });

NotificationSchema.index({ recipientId: 1, createdAt: -1 }, { name: "notifications_recipient_created" });
NotificationSchema.index(
  { recipientId: 1, readAt: 1, createdAt: -1 },
  { name: "notifications_recipient_read_created" },
);
NotificationSchema.index(
  { recipientId: 1, deliveryStatus: 1, createdAt: -1 },
  { name: "notifications_recipient_delivery_created" },
);
NotificationSchema.index(
  { deliveryStatus: 1, nextAttemptAt: 1, createdAt: 1 },
  { name: "notifications_outbox_dispatch" },
);
NotificationSchema.index({ expiresAt: 1 }, { name: "notifications_expiry_ttl", expireAfterSeconds: 0 });
NotificationSchema.index(
  { bookingId: 1, type: 1, createdAt: -1 },
  { name: "notifications_booking_type" },
);

AuditLogSchema.index(
  { targetType: 1, targetId: 1, occurredAt: -1 },
  { name: "auditlogs_target_time" },
);
AuditLogSchema.index({ actorId: 1, occurredAt: -1 }, { name: "auditlogs_actor_time" });
AuditLogSchema.index(
  { caseId: 1, occurredAt: -1 },
  { name: "auditlogs_case_time", partialFilterExpression: { caseId: { $type: "string" } } },
);
AuditLogSchema.index({ action: 1, occurredAt: -1 }, { name: "auditlogs_action_time" });
AuditLogSchema.index({ requestId: 1 }, { name: "auditlogs_request_id", sparse: true });

export const UserModel = model("User", UserSchema);
export const WorkerProfileModel = model("WorkerProfile", WorkerProfileSchema);
export const CategoryModel = model("Category", CategorySchema);
export const BookingModel = model("Booking", BookingSchema);
export const ReviewModel = model("Review", ReviewSchema);
export const NotificationModel = model("Notification", NotificationSchema);
export const AuditLogModel = model("AuditLog", AuditLogSchema);
```

The application must add cross-field validation because Mongoose path validators alone cannot fully enforce the conditional skill invariants, `preferredTime` shape, cancellation/status consistency, review/booking ownership, or allowed transitions. Repeat essential invariants in service transactions and cover them with integration tests. Apply the index definitions in the following section to the schemas using named `schema.index()` declarations or equivalent migration-managed index code.

## 5. Exact index plan

Index names below are recommended stable names for migration/monitoring. Build large indexes through a controlled migration and observe resource impact.

### 5.1 `users`

| Index name                    | Key/options                                                         | Purpose                                                                          |
| ----------------------------- | ------------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| `users_phone_unique`        | `{ phoneE164: 1 }`, unique, partial where field is a string       | Unique phone per account while allowing accounts without a phone                 |
| `users_email_unique`        | `{ emailNormalized: 1 }`, unique, partial where field is a string | Unique normalized email while allowing phone-only accounts                       |
| `users_role_status_created` | `{ role: 1, accountStatus: 1, createdAt: -1 }`                    | Admin account operations and bounded user listings                               |
| `users_push_token_lookup`   | `{ "pushTokens.token": 1 }`                                       | Locate/remove invalid token from provider response; do not expose query publicly |

Enforce canonical phone/email normalization before index insert. A duplicate-key error maps to a safe conflict response, not a raw database error.

### 5.2 `workerprofiles`

| Index name                                      | Key/options                                                                              | Purpose                                                                                            |
| ----------------------------------------------- | ---------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| `workerprofiles_user_unique`                  | `{ userId: 1 }`, unique                                                                | One worker profile per account                                                                     |
| `workerprofiles_geo_official`                 | `{ location: "2dsphere", profileStatus: 1, isAvailable: 1, primaryCategory: 1 }`       | Nearby available workers for an official skill                                                     |
| `workerprofiles_geo_custom`                   | `{ location: "2dsphere", profileStatus: 1, isAvailable: 1, customSkillNormalized: 1 }` | Nearby workers for an unlisted custom skill                                                        |
| `workerprofiles_geo_promoted_category`        | `{ location: "2dsphere", profileStatus: 1, isAvailable: 1, promotedCategoryId: 1 }`    | Nearby custom-origin workers mapped to an official category                                        |
| `workerprofiles_category_status_availability` | `{ primaryCategory: 1, profileStatus: 1, isAvailable: 1 }`                             | Non-geospatial category/admin filtering                                                            |
| `workerprofiles_custom_status_availability`   | `{ customSkillNormalized: 1, profileStatus: 1, isAvailable: 1 }`                       | Custom skill suggestions, exact search and admin demand                                            |
| `workerprofiles_custom_skill_text`            | `{ customSkillName: "text" }`, default language as selected                            | Token-based custom skill lookup/suggestion; not used as a substitute for exact normalized matching |
| `workerprofiles_rating`                       | `{ averageRating: -1, totalReviews: -1 }`                                              | Optional rating sort after location/category candidate selection                                   |
| `workerprofiles_status_updated`               | `{ profileStatus: 1, updatedAt: -1 }`                                                  | Admin queue and profile operations                                                                 |

`$geoNear` must be the first aggregation stage. Apply `maxDistance` in meters, filter `profileStatus=PUBLISHED` and `isAvailable=true`, and project only public fields. The exact query plan must be checked with `explain("executionStats")` for the supported MongoDB version. If one compound geospatial index cannot efficiently serve a query shape, split official/custom/promoted searches and merge/deduplicate results by profile ID rather than relying on an unverified plan.

### 5.3 `categories`

| Index name                            | Key/options                                     | Purpose                                                    |
| ------------------------------------- | ----------------------------------------------- | ---------------------------------------------------------- |
| `categories_slug_unique`            | `{ slug: 1 }`, unique                         | Stable unique route identifier                             |
| `categories_normalized_name_unique` | `{ normalizedName: 1 }`, unique               | Prevent duplicate canonical names                          |
| `categories_alias_lookup`           | `{ normalizedAliases: 1 }`                    | Resolve normalized custom aliases to official categories   |
| `categories_active_sort`            | `{ isActive: 1, sortOrder: 1, name: 1 }`      | Active category chips in stable display order              |
| `categories_name_alias_text`        | `{ name: "text", normalizedAliases: "text" }` | Token search for category suggestions and phrase discovery |

MongoDB unique multikey behavior does not alone enforce that an alias in one document cannot equal another document's canonical `normalizedName`; category create/promote service must check canonical names and aliases transactionally.

### 5.4 `customskillsuggestions`

| Index name | Key/options | Purpose |
|---|---|---|
| `customskillsuggestions_normalized_status_created` | `{ normalizedName: 1, status: 1, createdAt: -1 }` | Admin moderation and aggregation of taxonomy suggestions |

### 5.5 `bookings`

| Index name                                                                                                                                                                                                                           | Key/options                                                        | Purpose                                             |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------ | --------------------------------------------------- |
| `bookings_customer_idempotency_unique`                                                                                                                                                                                             | `{ customerId: 1, idempotencyKey: 1 }`, unique                   | Retry-safe booking creation                         |
| `bookings_customer_created`                                                                                                                                                                                                        | `{ customerId: 1, createdAt: -1 }`                               | Customer booking history                            |
| `bookings_customer_status_created`                                                                                                                                                                                                 | `{ customerId: 1, status: 1, createdAt: -1 }`                    | Customer status tabs                                |
| `bookings_worker_status_created`                                                                                                                                                                                                   | `{ workerId: 1, status: 1, createdAt: -1 }`                      | Worker incoming/active/history queues               |
| `bookings_status_expiry`                                                                                                                                                                                                           | `{ status: 1, expiresAt: 1 }`                                    | Worker scans configured pending expirations         |
| `bookings_category_created`                                                                                                                                                                                                        | `{ "requestedSkill.categoryId": 1, createdAt: -1 }`              | Category demand counts and category reporting       |
| `bookings_skill_key_created`                                                                                                                                                                                                       | `{ "requestedSkill.normalizedSkillSnapshot": 1, createdAt: -1 }` | Historical custom-skill demand and promotion review |
| No unique single-active-booking index is created in the MVP because workers may have multiple pending/active jobs. No TTL index is allowed on bookings. Expiry changes state and preserves the record; it never deletes the booking. |                                                                    |                                                     |

### 5.6 `reviews`

| Index name                         | Key/options                                                    | Purpose                                        |
| ---------------------------------- | -------------------------------------------------------------- | ---------------------------------------------- |
| `reviews_booking_unique`         | `{ bookingId: 1 }`, unique                                   | One review per booking                         |
| `reviews_worker_public_created`  | `{ workerId: 1, moderationStatus: 1, createdAt: -1 }`        | Public worker review history                   |
| `reviews_profile_public_created` | `{ workerProfileId: 1, moderationStatus: 1, createdAt: -1 }` | Profile review retrieval                       |
| `reviews_customer_created`       | `{ customerId: 1, createdAt: -1 }`                           | Customer review history and moderation support |

### 5.7 `notifications`

| Index name                                   | Key/options                                               | Purpose                                          |
| -------------------------------------------- | --------------------------------------------------------- | ------------------------------------------------ |
| `notifications_recipient_created`          | `{ recipientId: 1, createdAt: -1 }`                     | In-app notification feed                         |
| `notifications_recipient_read_created`     | `{ recipientId: 1, readAt: 1, createdAt: -1 }`          | Unread in-app inbox views                        |
| `notifications_recipient_delivery_created` | `{ recipientId: 1, deliveryStatus: 1, createdAt: -1 }`  | Queued/delivery status view                      |
| `notifications_outbox_dispatch`            | `{ deliveryStatus: 1, nextAttemptAt: 1, createdAt: 1 }` | Dispatcher recovery scan                         |
| `notifications_expiry_ttl`                 | `{ expiresAt: 1 }`, `expireAfterSeconds: 0`           | Delete expired notification records only         |
| `notifications_booking_type`               | `{ bookingId: 1, type: 1, createdAt: -1 }`              | Idempotent notification lookup for booking event |

TTL deletion is asynchronous and only applies to notifications. Booking and audit records are not deleted by TTL.

### 5.8 `auditlogs`

| Index name                | Key/options                                                    | Purpose                                    |
| ------------------------- | -------------------------------------------------------------- | ------------------------------------------ |
| `auditlogs_target_time` | `{ targetType: 1, targetId: 1, occurredAt: -1 }`             | Target audit history                       |
| `auditlogs_actor_time`  | `{ actorId: 1, occurredAt: -1 }`                             | Admin/security activity review             |
| `auditlogs_case_time`   | `{ caseId: 1, occurredAt: -1 }`, partial where caseId exists | Moderation case timeline                   |
| `auditlogs_action_time` | `{ action: 1, occurredAt: -1 }`                              | Category/verification/report operations    |
| `auditlogs_request_id`  | `{ requestId: 1 }`, sparse                                   | Correlate an action to structured API logs |

No TTL index is applied to audit logs by default. Retention and archival are governed by a documented policy.

## 6. Sample documents

Samples use valid-looking 24-character ObjectId strings and ISO timestamps for readability. Secrets, KYC documents, and raw tokens are intentionally omitted.

### 6.1 `users`

```json
{
  "_id": "665000000000000000000001",
  "role": "WORKER",
  "accountStatus": "ACTIVE",
  "displayName": "Aamir Khan",
  "phoneE164": "+923001234567",
  "phoneVerifiedAt": "2026-12-01T10:00:00.000Z",
  "refreshSessions": [
    {
      "sessionId": "ses_7f6d3c5a",
      "tokenHash": "sha256:example-hash-only",
      "createdAt": "2026-12-01T10:00:00.000Z",
      "expiresAt": "2027-01-01T10:00:00.000Z",
      "lastUsedAt": "2026-12-05T08:30:00.000Z",
      "deviceLabel": "Android phone"
    }
  ],
  "pushTokens": [
    {
      "token": "provider-token-reference",
      "platform": "ANDROID",
      "updatedAt": "2026-12-01T10:01:00.000Z"
    }
  ],
  "createdAt": "2026-12-01T09:55:00.000Z",
  "updatedAt": "2026-12-05T08:30:00.000Z"
}
```

### 6.2 `workerprofiles` (custom Barber, not yet promoted)

```json
{
  "_id": "665000000000000000000101",
  "userId": "665000000000000000000001",
  "profileStatus": "PUBLISHED",
  "primaryCategory": null,
  "isCustomSkill": true,
  "customSkillName": "Barber",
  "customSkillNormalized": "barber",
  "promotedCategoryId": null,
  "location": {
    "type": "Point",
    "coordinates": [68.4096, 26.2483]
  },
  "serviceRadiusKm": 5,
  "isAvailable": true,
  "bio": "Men's haircut and beard grooming.",
  "experienceYears": 6,
  "visitingCharge": {
    "amountMinor": 50000,
    "currency": "PKR"
  },
  "portfolioImages": [],
  "verificationStatus": "UNVERIFIED",
  "averageRating": null,
  "ratingSum": 0,
  "totalReviews": 0,
  "totalJobs": 0,
  "publishedAt": "2026-12-01T10:05:00.000Z",
  "createdAt": "2026-12-01T10:00:00.000Z",
  "updatedAt": "2026-12-01T10:05:00.000Z"
}
```

### 6.3 `categories`

```json
{
  "_id": "665000000000000000000201",
  "name": "Plumber",
  "normalizedName": "plumber",
  "slug": "plumber",
  "normalizedAliases": ["plumbing", "pipe repair"],
  "iconKey": "plumbing",
  "isActive": true,
  "sortOrder": 1,
  "requestCount": 125,
  "createdBy": "665000000000000000000901",
  "updatedBy": "665000000000000000000901",
  "createdAt": "2026-11-01T10:00:00.000Z",
  "updatedAt": "2026-12-04T10:00:00.000Z"
}
```

After Barber promotion, the Category record has `name: "Barber"`, `normalizedName: "barber"`, and the matching worker profile receives `promotedCategoryId` set to that Category ObjectId; its original custom name remains intact.

### 6.4 `bookings`

```json
{
  "_id": "665000000000000000000301",
  "customerId": "665000000000000000000011",
  "workerId": "665000000000000000000001",
  "workerProfileId": "665000000000000000000101",
  "idempotencyKey": "booking-create-9c2a8f4b51",
  "requestedSkill": {
    "kind": "CUSTOM",
    "categoryId": null,
    "categoryNameSnapshot": "Barber",
    "customSkillNameSnapshot": "Barber",
    "normalizedSkillSnapshot": "barber"
  },
  "issueDescription": "Haircut and beard trim at home.",
  "problemImages": [],
  "serviceLocation": {
    "point": {
      "type": "Point",
      "coordinates": [68.414, 26.251]
    },
    "addressLabel": "Nawabshah, Sindh",
    "accessInstructions": "Call when outside."
  },
  "preferredTime": {
    "kind": "SCHEDULED",
    "at": "2026-12-06T12:00:00.000Z"
  },
  "status": "PENDING",
  "statusHistory": [
    {
      "from": null,
      "to": "PENDING",
      "actorId": "665000000000000000000011",
      "actorType": "CUSTOMER",
      "at": "2026-12-05T08:00:00.000Z"
    }
  ],
  "statusVersion": 0,
  "requestedAt": "2026-12-05T08:00:00.000Z",
  "createdAt": "2026-12-05T08:00:00.000Z",
  "updatedAt": "2026-12-05T08:00:00.000Z"
}
```

### 6.5 `reviews`

```json
{
  "_id": "665000000000000000000401",
  "bookingId": "665000000000000000000302",
  "customerId": "665000000000000000000011",
  "workerId": "665000000000000000000001",
  "workerProfileId": "665000000000000000000101",
  "rating": 5,
  "comment": "Arrived on time and did a neat job.",
  "moderationStatus": "PUBLISHED",
  "createdAt": "2026-12-06T14:00:00.000Z",
  "updatedAt": "2026-12-06T14:00:00.000Z"
}
```

### 6.6 `notifications`

```json
{
  "_id": "665000000000000000000501",
  "recipientId": "665000000000000000000001",
  "type": "BOOKING_NEW_REQUEST",
  "bookingId": "665000000000000000000301",
  "title": "New service request",
  "body": "A customer requested a service. Open the app to review details.",
  "payload": {
    "bookingId": "665000000000000000000301"
  },
  "channels": ["IN_APP", "PUSH"],
  "deliveryStatus": "QUEUED",
  "attempts": 0,
  "createdAt": "2026-12-05T08:00:00.000Z",
  "expiresAt": "2027-03-05T08:00:00.000Z"
}
```

### 6.7 `auditlogs`

```json
{
  "_id": "665000000000000000000601",
  "caseId": "category-promotion-barber-2026-12",
  "actorId": "665000000000000000000901",
  "actorType": "ADMIN",
  "action": "CATEGORY_PROMOTED",
  "targetType": "CATEGORY",
  "targetId": "665000000000000000000202",
  "requestId": "req_01JEXAMPLE8M9",
  "reasonCode": "REPEATED_CUSTOM_SKILL",
  "reasonText": "Promoted after category review.",
  "beforeSummary": {
    "normalizedSkill": "barber",
    "affectedProfiles": 14
  },
  "afterSummary": {
    "categorySlug": "barber",
    "mappedProfiles": 14
  },
  "occurredAt": "2026-12-05T09:00:00.000Z"
}
```

## 7. Geospatial discovery query contract

### 7.1 Input and query construction

API input:

```json
{
  "center": { "latitude": 26.2483, "longitude": 68.4096 },
  "radiusKm": 5,
  "categoryId": "665000000000000000000201",
  "customSkill": null,
  "pageSize": 20,
  "after": null
}
```

After validation and resolution, construct an aggregation whose first stage is `$geoNear`. Put the skill predicate in `$geoNear.query`, not in a later `$match`. Run separate indexed searches for official, promoted-custom, and unpromoted-custom skills, then merge and deduplicate by profile ID before global distance sorting and cursor pagination. Simplified official-category branch:

```js
[
  {
    $geoNear: {
      near: { type: "Point", coordinates: [68.4096, 26.2483] },
      key: "location",
      distanceField: "distanceMeters",
      maxDistance: 5000,
      spherical: true,
      query: {
        profileStatus: "PUBLISHED",
        isAvailable: true,
        primaryCategory: ObjectId("665000000000000000000201")
      }
    }
  },
  {
    $project: {
      userId: 1,
      primaryCategory: 1,
      isCustomSkill: 1,
      customSkillName: 1,
      promotedCategoryId: 1,
      location: 1,
      averageRating: 1,
      totalReviews: 1,
      verificationStatus: 1,
      distanceMeters: 1
    }
  },
  { $limit: 21 }
]
```

The promoted-category branch uses `promotedCategoryId` in `$geoNear.query`; the custom-skill branch uses `customSkillNormalized`. The application then joins the minimum public user/category fields, filters suspended/deactivated user accounts, rounds returned worker coordinates to 3 decimal places and distances to the nearest 100 m, and returns at most `pageSize` results plus a next-page cursor. The exact field path and query plan must be validated against the deployed MongoDB version and indexes; do not copy this simplified pipeline without integration tests.

### 7.2 Geospatial requirements

- GeoJSON coordinate order is always `[longitude, latitude]`.
- `radiusKm` is one of `1`, `3`, `5`, or `10`, converted to meters for `$geoNear`.
- Customer manual location must be a selected map point or provider-resolved address; raw text is not a coordinate.
- Worker location is their service location, not a live GPS location.
- Public worker coordinates are rounded to 3 decimal places (roughly 100 m), and public distance is rounded to the nearest 100 m. Use exact coordinates only for server-side matching; never expose them in public discovery or profile DTOs.
- For custom-skill discovery, filter by `customSkillNormalized`; for a promoted category, also match `promotedCategoryId`.
- Ensure `profileStatus=PUBLISHED`, `isAvailable=true`, user `accountStatus=ACTIVE`, and category eligibility.
- Public projection must never include phone, email, refresh sessions, exact issue locations, KYC fields, or moderation notes.
- Cursor pagination should use distance plus stable `_id` tie-break ordering. Avoid large unbounded `skip` values.
- Geospatial indexes must be validated with `explain("executionStats")` and representative data, including radius boundaries and unavailable profiles.

## 8. Data lifecycle and consistency rules

1. **User deactivation:** Mark account/profile non-discoverable; retain historical bookings and reviews subject to retention policy. Anonymize personal fields only through an approved controlled process.
2. **Category deactivation:** Hide from onboarding and new discovery; retain category references and booking snapshots.
3. **Worker skill change:** Update current profile skill under the one-skill invariant. Historic bookings retain their skill snapshot.
4. **Custom skill promotion:** Transaction creates/updates category, maps matching profiles with `promotedCategoryId`, and adds audit record. Historical custom-skill bookings remain unchanged; their normalized snapshot supports admin demand review. Idempotent rerun must not double-count profiles or create duplicate categories.
5. **Booking completion:** Conditional status transition appends a completion event and increments `totalJobs` exactly once.
6. **Booking cancellation/expiry:** Update state and transition history; never delete the record.
7. **Review creation:** Transaction inserts unique review and updates rating aggregate.
8. **Review moderation:** Hide/restore record, audit action, and recompute the published aggregate.
9. **Notification:** Durable Notification/outbox row is inserted with the related transaction; queue dispatch/delivery retries update that row. TTL cleanup affects only expired notifications.
10. **Audit:** Append-only; do not store credentials, raw provider errors, identity-document contents, or exact location in before/after summaries.

## 9. Migration and index rollout

1. Deploy schema code that can read old and new fields before making new fields mandatory.
2. Backfill normalized phone/email and custom-skill keys with a dry run and collision report.
3. Resolve duplicate canonical category names/aliases before building unique indexes.
4. Backfill booking idempotency keys only if legacy bookings exist; legacy rows may require a separate partial index during transition.
5. Create ordinary indexes first, monitor build impact, then geospatial/text/unique indexes in the planned order.
6. Verify unique index build failures are handled as data-quality conflicts; do not drop constraints to make deployment pass.
7. Run `explain("executionStats")` for official skill, custom skill, promoted custom skill, and no-skill nearby queries.
8. Validate transaction support, retry semantics, index definitions, and restore procedure in staging before production.
9. Keep an index manifest in migration code and compare deployed indexes to the manifest during release checks.

## 10. Required database tests

- User phone/email uniqueness, normalization, and optional-field behavior.
- Worker skill cross-field invariants for official, custom, and promoted-custom cases.
- GeoJSON coordinate order/range and draft-vs-published location requirements.
- Official/custom/promoted geospatial search within and outside each radius.
- Exclusion of unavailable, unpublished, suspended, and deactivated profiles.
- Booking idempotency, state version conflicts, expiry without deletion, and transition history.
- Concurrent review insertion produces one review and one aggregate increment.
- Hidden review does not contribute to public aggregate; restoring it recomputes correctly.
- Notification outbox recovery after queue outage and duplicate enqueue.
- Audit log insert-only behavior and query by target/case.
- Category promotion transaction is idempotent and preserves worker-entered skill text and historical booking snapshots.
