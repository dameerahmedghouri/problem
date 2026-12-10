# State Machines and Business Rules

## 1. Purpose

This document formalizes state transitions and the invariants that prevent invalid booking, verification, and moderation behavior. No state is changed only in the client or by a Socket.IO event.

All transition requests must include:

- authenticated actor;
- actor role;
- resource ID;
- current expected status;
- expected status version;
- optional reason code/text;
- idempotency key or safe conditional database update where applicable.

## 2. Booking lifecycle state machine

### 2.1 States

| State           | Type     | Meaning                                                            |
| --------------- | -------- | ------------------------------------------------------------------ |
| `PENDING`     | active   | Customer submitted the request; worker has not decided             |
| `ACCEPTED`    | active   | Assigned worker accepted                                           |
| `REJECTED`    | terminal | Assigned worker rejected                                           |
| `EXPIRED`     | terminal | Pending request exceeded configured expiry window                  |
| `ON_THE_WAY`  | active   | Worker started travel to the customer                              |
| `IN_PROGRESS` | active   | Worker began the booked work                                       |
| `COMPLETED`   | terminal | Assigned worker marked job complete and server recorded completion |
| `CANCELLED`   | terminal | Customer or worker cancelled subject to policy                     |

### 2.2 Mermaid state diagram

```mermaid
stateDiagram-v2
    [*] --> PENDING: customer create

    PENDING --> ACCEPTED: assigned worker accept
    PENDING --> REJECTED: assigned worker reject
    PENDING --> CANCELLED: participant cancel / allowed policy
    PENDING --> EXPIRED: configured system expiry

    ACCEPTED --> ON_THE_WAY: assigned worker progress
    ACCEPTED --> CANCELLED: participant cancel / allowed policy

    ON_THE_WAY --> IN_PROGRESS: assigned worker progress
    ON_THE_WAY --> CANCELLED: participant cancel / allowed policy

    IN_PROGRESS --> COMPLETED: assigned worker completes
    IN_PROGRESS --> CANCELLED: participant cancel / allowed policy

    REJECTED --> [*]
    EXPIRED --> [*]
    COMPLETED --> [*]
    CANCELLED --> [*]
```

### 2.3 Transition table

Every client transition carries both `expectedStatus` and `statusVersion`. The dedicated reject operation requires `expectedStatus=PENDING`; cancellation requires the actual current active status. The expiry worker is the only actor that may create `EXPIRED`, using the expected `PENDING` status and version.

| From            | To              | Actor                       | Preconditions                                                                           | Side effects                                                                                              |
| --------------- | --------------- | --------------------------- | --------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| `null`        | `PENDING`     | Customer                    | Active customer; active/discoverable worker; valid skill/location/time; idempotency key | Insert booking/status history, notification/outbox, and official category request increment if applicable |
| `PENDING`     | `ACCEPTED`    | Assigned worker             | Worker owns booking; request not expired; status/version match                          | Set `acceptedAt`, append history, enqueue participant notifications                                     |
| `PENDING`     | `REJECTED`    | Assigned worker             | Worker owns booking; request not expired; status/version match                          | Set terminal status, append reason, notify customer                                                       |
| `PENDING`     | `CANCELLED`   | Customer or assigned worker | Policy allows cancellation; status/version match                                        | Set cancellation actor/reason/time; terminal; notify participants                                         |
| `PENDING`     | `EXPIRED`     | System expiry worker        | `expiresAt <= now`; status/version match; expiry configured                           | Set expiry time/history; notify participants                                                              |
| `ACCEPTED`    | `ON_THE_WAY`  | Assigned worker             | Worker owns booking; status/version match                                               | Set `onTheWayAt`; notify customer                                                                       |
| `ACCEPTED`    | `CANCELLED`   | Customer or assigned worker | Policy allows cancellation; status/version match                                        | Set cancellation metadata; notify participants                                                            |
| `ON_THE_WAY`  | `IN_PROGRESS` | Assigned worker             | Worker owns booking; status/version match                                               | Set `inProgressAt`; notify customer                                                                     |
| `ON_THE_WAY`  | `CANCELLED`   | Customer or assigned worker | Policy allows cancellation; status/version match                                        | Set cancellation metadata; notify participants                                                            |
| `IN_PROGRESS` | `COMPLETED`   | Assigned worker             | Worker owns booking; status/version match                                               | Set `completedAt`, increment `totalJobs` once, enable review; notify customer                         |
| `IN_PROGRESS` | `CANCELLED`   | Customer or assigned worker | Policy allows cancellation; status/version match                                        | Set cancellation metadata; notify participants                                                            |
| terminal        | any             | Normal client               | Never allowed                                                                           | Return conflict/current state                                                                             |

### 2.4 Atomic transition implementation

For each transition, execute a conditional update conceptually:

```ts
type BookingTransitionResult =
  | { ok: true; bookingId: string; status: string; statusVersion: number }
  | { ok: false; code: "ERR_BOOKING_VERSION_CONFLICT" | "ERR_BOOKING_INVALID_TRANSITION"; currentStatus: string; currentVersion: number };
```

Pseudo query:

```js
findOneAndUpdate(
  {
    _id: bookingId,
    status: fromStatus,
    statusVersion: expectedVersion,
    workerId: actorWorkerId // only for worker transitions
  },
  {
    $set: { status: toStatus, updatedAt: now, [timestampField]: now },
    $inc: { statusVersion: 1 },
    $push: { statusHistory: transitionEvent }
  },
  { new: true }
)
```

The implementation must validate actor and transition in the domain/service layer before the write and use MongoDB transactions for completion/review-outbox/cancellation notification side effects. A conditional update losing to a concurrent request returns `409 ERR_BOOKING_VERSION_CONFLICT` and the current booking.

### 2.5 Worker accept/reject rules

- Only `PENDING`.
- Only the assigned worker.
- Worker account/profile is active, not suspended, and profile can own an assigned booking.
- Request must not be expired.
- Accept and reject are mutually exclusive. A first successful transition wins.
- `reasonText` is optional for rejection unless policy requires it.
- Standardized reason codes include `NOT_AVAILABLE`, `OUTSIDE_SERVICE_AREA`, `CUSTOMER_REQUEST_UNCLEAR`, `OTHER_APPROVED_REASON`.

### 2.6 Cancellation rules

No MVP money penalty or automatic trust/rating penalty is implemented until product/legal approval.

| Current state   | Customer cancellation                          | Worker cancellation      |
| --------------- | ---------------------------------------------- | ------------------------ |
| `PENDING`     | allowed with reason code                       | allowed with reason code |
| `ACCEPTED`    | allowed with reason code unless policy changes | allowed with reason code |
| `ON_THE_WAY`  | allowed with reason code unless policy changes | allowed with reason code |
| `IN_PROGRESS` | allowed with reason code unless policy changes | allowed with reason code |
| `COMPLETED`   | prohibited                                     | prohibited               |
| terminal        | prohibited                                     | prohibited               |

The actual launch may restrict cancellation during `ON_THE_WAY` or `IN_PROGRESS`; such policy must be configured server-side and the UI must render the same rules. Never use a UI-only cancellation rule.

Reason code is required. `reasonText` is max 500 characters and plain text.

### 2.7 Expiry rules

- Pending expiry timeout is a launch configuration, stored in the booking `expiresAt` field and environment/configuration policy.
- Default behavior before a launch decision: do not silently expire. Operations must set a concrete timeout before production if expiry is enabled.
- At expiry, only a `PENDING` + `expiresAt <= now` conditional update may create `EXPIRED`.
- At/after expiry, worker accept/reject returns conflict/current terminal state.
- No TTL deletion is used for bookings.
- Expiry emits no misleading “rejected” status.

### 2.8 Completion and review eligibility

Only a successful conditional transition to `COMPLETED` grants review eligibility. Completion:

1. sets `completedAt`;
2. increments `totalJobs` once for that booking;
3. appends history and notification/outbox;
4. preserves cancellation and payment fields;
5. enables exactly one booking-bound review.

A retry of completion after the first commit must return the current state without incrementing `totalJobs` again.

## 3. Double-booking and concurrency rules

### 3.1 Duplicate booking creation

- Require customer idempotency key.
- Unique compound index `(customerId, idempotencyKey)`.
- A retry with the exact request body returns the existing booking representation.
- A retry with a different worker, skill, issue, location, or time returns `409 ERR_BOOKING_IDEMPOTENCY_CONFLICT`.
- Validation still runs before an idempotency lookup; malformed input must not be hidden.

### 3.2 Simultaneous booking updates

- First successful conditional transition wins.
- Losers receive `409` and the current status/version.
- No socket event is emitted for a losing update.
- Status history is append-only.
- The API must not return success with a stale status.

### 3.3 Worker multiple-job policy

MVP permits multiple pending/active requests unless operations explicitly adds a stricter rule. If a future policy permits only one active job:

- define active statuses (`ACCEPTED`, `ON_THE_WAY`, `IN_PROGRESS`);
- enforce with a partial unique index or transaction lock;
- test index/transaction failure behavior;
- update UI, API, and this state machine.

## 4. Worker verification state machine

### 4.1 States

| State              | Meaning                                                            |
| ------------------ | ------------------------------------------------------------------ |
| `UNVERIFIED`     | No verification decision, initial state                            |
| `PENDING_REVIEW` | Worker submitted evidence or admin-selected review started         |
| `VERIFIED`       | Admin approved the documented profile/identity process             |
| `REJECTED`       | Admin rejected evidence/request                                    |
| `SUSPENDED`      | Verified/unverified worker verification record suspended by policy |

### 4.2 Mermaid diagram

```mermaid
stateDiagram-v2
    [*] --> UNVERIFIED: profile created

    UNVERIFIED --> PENDING_REVIEW: evidence submitted
    UNVERIFIED --> VERIFIED: approved under policy
    UNVERIFIED --> REJECTED: rejected under policy

    PENDING_REVIEW --> VERIFIED: admin approves
    PENDING_REVIEW --> REJECTED: admin rejects
    PENDING_REVIEW --> UNVERIFIED: evidence withdrawn / reset
    PENDING_REVIEW --> SUSPENDED: safety suspension

    VERIFIED --> SUSPENDED: safety/account suspension
    VERIFIED --> PENDING_REVIEW: re-verification required
    VERIFIED --> UNVERIFIED: controlled reset

    REJECTED --> PENDING_REVIEW: worker resubmits
    REJECTED --> SUSPENDED: safety suspension

    SUSPENDED --> PENDING_REVIEW: reinstatement review
    SUSPENDED --> UNVERIFIED: controlled reset
    SUSPENDED --> VERIFIED: reinstated with retained/renewed approval
```

### 4.3 Transition table

| From                              | To                 | Actor                       | Preconditions                                  | Result                                                                             |
| --------------------------------- | ------------------ | --------------------------- | ---------------------------------------------- | ---------------------------------------------------------------------------------- |
| `UNVERIFIED`                    | `PENDING_REVIEW` | Worker                      | Approved evidence submission allowed           | Append audit/request state, no discoverability change unless policy says otherwise |
| `UNVERIFIED`                    | `VERIFIED`       | Admin                       | Required evidence/identity policy passed       | Set reviewed timestamp and badge eligible                                          |
| `UNVERIFIED`/`PENDING_REVIEW` | `REJECTED`       | Admin                       | Reviewer documents reason                      | Worker receives safe next step                                                     |
| `PENDING_REVIEW`                | `VERIFIED`       | Admin                       | Required evidence approved                     | Set badge state                                                                    |
| `PENDING_REVIEW`                | `UNVERIFIED`     | Worker/Admin                | Withdrawal/reset policy                        | Evidence state removed/retained according to retention policy                      |
| any non-suspended                 | `SUSPENDED`      | Admin/System safety process | Reason and case; no report alone is sufficient | Remove discovery/public action as configured                                       |
| `SUSPENDED`                     | `PENDING_REVIEW` | Admin/worker                | Reinstatement application approved             | Re-review begins                                                                   |
| `SUSPENDED`                     | `VERIFIED`       | Admin                       | Reinstatement requirements passed              | Restore verified badge; separate from profile suspension                           |
| `REJECTED`                      | `PENDING_REVIEW` | Worker                      | Resubmission permitted                         | Re-review                                                                          |

### 4.4 Verification separation rules

- A custom skill promotion does not change verification.
- Verification does not prove trade quality or guarantee safety.
- `UNVERIFIED` worker may be discoverable in MVP under the approved publication gate.
- A separate profile `SUSPENDED` state removes discovery.
- Verification evidence is never returned in public/mobile profile APIs.
- Reviewer, timestamp, reason code, and audit record are mandatory for admin decisions.

## 5. Profile publication and availability state

Publication is a separate lifecycle from verification.

```mermaid
stateDiagram-v2
    [*] --> DRAFT: create worker profile
    DRAFT --> PUBLISHED: required fields valid + account allowed
    PUBLISHED --> SUSPENDED: safety/admin suspension
    PUBLISHED --> ARCHIVED: owner/account/deactivation
    SUSPENDED --> PUBLISHED: reinstatement
    SUSPENDED --> ARCHIVED: owner/account/archive
    DRAFT --> ARCHIVED: owner abandons/deactivates
```

Publication requirements:

- active account;
- exactly one official or custom primary skill;
- valid service location;
- display name;
- configured phone verification complete;
- no profile suspension.

Identity verification is not required for discovery under the approved default policy. If a stricter policy is later adopted, update this table and API gates before deployment.

Availability is orthogonal:

| Profile                  | `isAvailable=true`                          | `isAvailable=false`          |
| ------------------------ | --------------------------------------------- | ------------------------------ |
| PUBLISHED/active         | eligible for new nearby discovery and booking | not eligible for new discovery |
| DRAFT/SUSPENDED/ARCHIVED | never eligible                                | never eligible                 |

An accepted/in-progress booking remains accessible even if availability becomes false or the profile is suspended, subject to safety policy.

## 6. Review state and eligibility

```mermaid
stateDiagram-v2
    [*] --> NOT_AVAILABLE: booking not completed
    NOT_AVAILABLE --> ELIGIBLE: booking COMPLETED
    ELIGIBLE --> PUBLISHED: customer submits unique valid review
    ELIGIBLE --> EXPIRED_OR_CLOSED: moderation/configured closure policy
    PUBLISHED --> HIDDEN: admin moderation
    HIDDEN --> PUBLISHED: admin restore
```

Rules:

- One review per booking.
- Only booking customer.
- Booking must be `COMPLETED`.
- Rating integer `1..5`.
- Optional comment 1–1000 characters.
- Hidden/restored review remains stored.
- Hidden review is excluded from public list and aggregate.
- Review editing is not allowed in MVP. Deletion occurs only through an approved moderation/data-retention process.
- Review write and worker aggregate update use a transaction/unique index.

## 7. Custom skill promotion state

```mermaid
stateDiagram-v2
    [*] --> CUSTOM: worker enters unlisted skill
    CUSTOM --> CUSTOM_PROMOTABLE: demand/review threshold met
    CUSTOM_PROMOTABLE --> OFFICIAL: admin promotes
    CUSTOM_PROMOTABLE --> MERGED: admin merges into existing category
    CUSTOM_PROMOTABLE --> REJECTED_OR_HIDDEN: admin rejects/hides
    CUSTOM --> REJECTED_OR_HIDDEN: policy/moderation rejects
    OFFICIAL --> [*]
    MERGED --> [*]
    REJECTED_OR_HIDDEN --> [*]
```

Promotion rules:

- Any threshold is configurable product policy and is not automatically created by an upload or one worker.
- Promotion preserves worker-entered custom text and booking snapshots.
- Promotion maps matching profiles to a category and sets `promotedCategoryId`.
- Promotion does not verify worker identity or competence.
- Re-promotion is idempotent and must not create duplicate category/alias records.

## 8. Moderation/report state

```mermaid
stateDiagram-v2
    [*] --> OPEN: report submitted
    OPEN --> IN_REVIEW: admin opens
    IN_REVIEW --> NO_ACTION: insufficient evidence/false report
    IN_REVIEW --> ACTION_TAKEN: hide/suspend/remove with reason
    NO_ACTION --> [*]
    ACTION_TAKEN --> APPEALABLE: policy permits appeal
    APPEALABLE --> UPHELD: appeal rejected
    APPEALABLE --> OVERTURNED: appeal approved
    UPHELD --> [*]
    OVERTURNED --> [*]
```

A report is evidence for review, not proof. User can report profile/review; repeated reports are aggregated into a case. Hide/suspend actions require auditable administrator action and reason code.
