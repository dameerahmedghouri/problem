# Product Vision and Business Requirements

## 1. Document purpose

This document defines the first release of an all-in-one local services marketplace. It is the product baseline for design, implementation, testing, and the pilot launch. The first release is intentionally limited to the workflows needed to find a suitable local worker, review their profile, request a job, follow its progress, and provide feedback.

## 2. Product vision

Make it easy for people to find and contact a suitable local service provider for everyday work, while giving independent workers a simple way to present their skills and receive local job requests.

The marketplace is not limited to a fixed list of trades. It starts with common services and permits a worker to enter an unlisted single skill, such as Barber, without selecting a misleading category. Common custom skills can later be promoted by an administrator into official searchable categories.

### Product principles

1. **Correct matching over a long category list:** Never label a worker with a skill they did not select.
2. **One understandable worker profile:** The MVP records one primary skill per worker. Multi-skill profiles are a later, explicit product change.
3. **Location-aware, not location-only:** Customers can assess skill, profile, availability, distance, and reviews before booking.
4. **Accessible on ordinary phones and networks:** Provide a list alternative to the map, concise forms, and useful loading/error states.
5. **Trust is visible and earned:** Distinguish an entered skill from an administrator-approved category, and distinguish both from identity/profile verification.
6. **A booking has an auditable lifecycle:** Only valid state transitions are allowed, and both parties can see the current status.

## 3. Product summary

| Item | Definition |
|---|---|
| Product | Mobile marketplace for nearby local services and skilled or general workers |
| Primary clients | Customer and worker mobile experiences; an administrator workflow is required for operations |
| Initial pilot | Nawabshah, Pakistan, as proposed in the project brief |
| Initial platform | Android-first pilot, with an architecture that does not prevent an iOS client |
| Business model | Not decided for the MVP; do not implement commissions, subscriptions, or payment collection until a separate decision is approved |
| Booking model | Customer sends a request to one selected worker; the worker accepts or rejects |
| MVP price handling | Customer and worker can agree a price outside the app; the app may record an agreed amount if both parties confirm it, but does not process a payment |
| Languages | English and Urdu/Roman Urdu readiness should be considered in UI architecture; exact launch translations require product approval |

## 4. Problem and opportunity

Customers currently may have difficulty finding a nearby, appropriate, and trustworthy person for a small or urgent job. Workers may depend on informal referrals and have little space to show their skills, service area, availability, work samples, and customer feedback.

The product addresses these problems by bringing service discovery, worker profiles, booking status, and post-job reviews into one consistent flow. Its category model must accommodate both known trades and local services that were not anticipated when the app was first launched.

### Market gap

The initial market gap is not a lack of directory listings alone: informal discovery often provides incomplete skill information, limited comparison, no consistent service history, and little recourse when a profile or review appears misleading. Service Finder aims to make local discovery more structured while remaining usable for independent workers who do not fit a fixed occupation list. This is a product hypothesis to validate in the pilot, not a claim that every competitor or local market lacks these capabilities.

## 5. Goals and non-goals

### MVP goals

- Let customers browse and search local workers by service, location, distance, availability, and rating.
- Show an interactive map and an equivalent list view.
- Let a worker create a profile with one primary skill, including an unlisted/custom skill.
- Let customers inspect a worker's profile and reviews before requesting work.
- Provide a booking request and a clear, controlled job status lifecycle.
- Allow a customer to review a worker only after a completed booking.
- Provide an operational path for administrators to moderate custom-skill suggestions and promote a recurring skill into an official category.
- Collect enough pilot metrics to assess whether discovery and booking are useful.

### Explicitly out of scope for the first release

- Multiple primary skills on one worker profile.
- In-app wallet, escrow, card payments, refunds, invoices, or commission settlement.
- Guaranteed background GPS tracking, continuous worker tracking, or turn-by-turn navigation.
- Automated worker dispatch to multiple providers or bidding/quotation marketplaces.
- Video calls, chat attachments beyond a booking issue photo, or a social feed.
- AI diagnosis, automatic pricing, or automatic category creation.
- Complex shift scheduling, payroll, or business fleet management.
- Promises of a specific response time, map API price, or third-party free quota.

## 6. Users and roles

### 6.1 Customer

A person looking for a local service. A customer can create an account, discover workers, inspect profiles, submit and manage their own bookings, and review a completed job.

### 6.2 Worker

An individual offering a service. A worker can create a profile with exactly one primary skill in the MVP, set service location and availability, receive requests, manage bookings, and display eligible reviews and work samples.

The initial skill list may include Plumber, Electrician, Mazdoor/Laborer, Mechanic, Tailor, AC/Fridge Technician, Painter, and Carpenter. This is a starter list, not a closed taxonomy. An unlisted skill is entered as a custom skill.

### 6.3 Administrator

An authorized operations user who manages official categories, reviews custom-skill suggestions, verifies worker profiles when verification is enabled, and responds to reported profiles or reviews. Admin actions must be access-controlled and auditable.

### 6.4 Trust and anti-fraud model

Trust signals must be earned, independently defined, and explainable:

- **Account verified:** proves control of an email address or phone number; it does not prove trade skill or identity.
- **Identity/profile verified:** indicates that an administrator completed the documented identity/profile review; it does not guarantee job quality.
- **Official skill:** means the skill is part of the managed category taxonomy; it does not verify the worker's competence.
- **Review eligible:** a review is tied to a completed booking and can be created once by that booking's customer.

Prevent and detect abuse using server-side role and ownership checks, OTP/login rate limits, duplicate-account and suspicious-activity review, booking-bound reviews, immutable audit records for admin decisions, report/appeal handling, and moderation controls to hide a profile or review pending investigation. Do not promise perfect fraud prevention, infer identity from location, or treat a rating as proof of identity. Preserve evidence and action history; do not silently delete disputed records.

### 6.5 Account role policy

The MVP assigns each account exactly one immutable public role at registration: `CUSTOMER` or `WORKER`. Dual-role use and role switching are deferred; a worker account cannot create customer bookings, and a customer account cannot publish a worker profile. The backend derives booking-list scope and authorization from the authenticated account role, never from a client-selected role view. Do not silently grant administrator privileges through public signup.

## 7. Core journeys

### 7.1 Customer finds and books a worker

1. Customer opens Explore and grants foreground location permission, or enters an area manually.
2. Customer sees service categories and nearby workers in list or map view.
3. Customer filters by category/custom skill, radius, availability, or rating, or searches a service term.
4. Customer opens a worker profile and reviews skill, work samples, distance/area, availability, and reviews.
5. Customer submits a request with the selected service, issue description, location, preferred time, and optional problem photo.
6. Worker accepts or rejects. The customer sees the updated request state.
7. If accepted, the worker can update the job through the permitted lifecycle. The customer sees status updates.
8. Once completed, the customer may submit one rating and review for that booking.

### 7.2 Worker joins with an unlisted skill

1. Worker creates an account and chooses Worker.
2. Worker selects an official skill or chooses **Other / My skill is not listed**.
3. For Other, the worker enters a concise skill name (for example, Barber); the app validates and normalizes it for matching while preserving a user-friendly display name.
4. The worker completes the profile and sets a service location and availability.
5. The custom skill is searchable as a custom skill and is clearly labeled as such. It is never mapped to an unrelated official category.
6. Administrators can review aggregate demand and promote a recurring custom skill into an official category. Promotion must preserve or map existing worker profiles and searches without silently changing the worker's stated skill.

Category approval and identity/profile verification are separate concepts. Promoting a skill must not automatically verify a worker. If verification is used, its requirements and effect on visibility must be configured and communicated separately.

### 7.3 Worker handles a booking

1. Worker receives a request addressed to that worker.
2. Worker opens the issue, service, location, requested time, and any supplied problem photo.
3. Worker accepts or rejects while the request is pending.
4. After acceptance, worker can mark the job On the Way, then In Progress, then Completed.
5. Worker can cancel only where product policy permits and must provide a reason.

## 8. Functional requirements

Priority meanings: **P0** is required for the MVP; **P1** is valuable but may follow the pilot; **P2** is a later enhancement.

### 8.1 Authentication and onboarding

| ID | Priority | Requirement | Acceptance criteria |
|---|---|---|---|
| AUTH-01 | P0 | A user can register and sign in using the approved authentication method. | Invalid credentials are rejected; successful sign-in returns the correct account and role; secrets are never returned in API responses. |
| AUTH-02 | P0 | A new user selects Customer or Worker during onboarding. | Protected operations enforce the server-side role, regardless of client UI. |
| AUTH-03 | P0 | A worker supplies the minimum profile needed for discovery: display name, one skill, service location, and contact method. | A worker cannot publish a profile with no skill or invalid coordinates. |
| AUTH-04 | P1 | Phone ownership is verified through a server-managed, expiring OTP challenge. | A real SMS provider, resend cooldown, attempt limits, and production abuse controls are required before launch; the mock is development-only. |
| AUTH-05 | P1 | Worker identity/profile verification can be reviewed by an administrator. | Status and verification badge are distinct from category status; every admin decision is attributable. |

### 8.2 Categories and custom skills

| ID | Priority | Requirement | Acceptance criteria |
|---|---|---|---|
| CAT-01 | P0 | The app displays active official service categories. | Inactive categories are not offered for new worker onboarding or normal discovery. |
| CAT-02 | P0 | A worker has exactly one primary skill in the MVP. | The API rejects multiple skills; the data model leaves a clear migration path for a future multi-skill feature without implementing it now. |
| CAT-03 | P0 | A worker can enter an unlisted custom skill. | The worker is not forced into an inaccurate official category; the custom skill is persisted and searchable. |
| CAT-04 | P0 | Customer search can match official category names and custom-skill names. | Matching is case-insensitive and whitespace-normalized; results identify whether the displayed skill is official or custom. |
| CAT-05 | P1 | Admin can promote an eligible custom skill to an official category. | Promotion is an explicit, audited action; existing workers remain discoverable and their skill is not lost. |
| CAT-06 | P1 | Admin can merge duplicate spellings/aliases (for example, singular/plural or common transliteration variants). | Merge preserves worker references, request history, and searchability. |

### 8.3 Worker discovery and map

| ID | Priority | Requirement | Acceptance criteria |
|---|---|---|---|
| DISC-01 | P0 | Customer can view workers as a list and on a map. | Switching views preserves the current search/filter state; list view remains usable if map tiles fail. |
| DISC-02 | P0 | Discovery uses the worker's service location and a selected radius. | Search is geographically bounded; the server validates radius and coordinates. |
| DISC-03 | P0 | Customer can filter by one official category or custom skill and sort by distance. | A worker appears only if their single primary skill matches the requested service or the search term matches their custom skill. |
| DISC-04 | P1 | Customer can sort/filter by rating and availability. | Missing ratings are not represented as a five-star rating; availability is clearly time-sensitive. |
| DISC-05 | P0 | Customer can search by service term. | Search supports official category names, custom skill names, and a limited set of curated aliases; arbitrary issue text may be used for request details but does not promise semantic matching. |
| DISC-06 | P0 | Customer can deny location access and still search by a manually selected area/address. | Permission denial does not trap the customer or prevent all discovery. |
| DISC-07 | P0 | The app requests foreground location only when needed for discovery or booking. | No background tracking is performed in the MVP. Location use is explained before requesting permission. |

### 8.4 Worker profile

| ID | Priority | Requirement | Acceptance criteria |
|---|---|---|---|
| PROF-01 | P0 | Public profile shows name, one skill, service area/distance, availability, experience (if provided), starting/visiting charge (if provided), and rating summary. | Unknown or unprovided values are labeled as unavailable rather than fabricated. |
| PROF-02 | P1 | Worker can add a short bio and portfolio images. | Images follow size/type limits and are served through managed media storage; removal prevents future public access where supported. |
| PROF-03 | P0 | Profile shows verification status accurately. | A badge appears only when the server says the worker is verified; custom category status does not imply verification. |
| PROF-04 | P0 | Profile shows eligible customer reviews. | Reviews are linked to completed bookings and cannot be duplicated for the same booking. |
| PROF-05 | P0 | Worker can set availability and update service location. | Availability and location updates are authenticated, validated, and not treated as continuous live GPS tracking. |

### 8.5 Booking and job status

| ID | Priority | Requirement | Acceptance criteria |
|---|---|---|---|
| BOOK-01 | P0 | Customer can request one selected worker for an official or custom skill. | Request includes worker, service label, issue description, service location, and preferred time or an explicit "as soon as possible" choice. |
| BOOK-02 | P1 | Customer can attach an optional issue photo. | File type/size are restricted; media access follows booking privacy rules. |
| BOOK-03 | P0 | Worker can accept or reject a pending booking. | Only the addressed worker can decide; repeated/conflicting decisions are rejected. |
| BOOK-04 | P0 | Booking status follows the state machine defined below. | Invalid transitions are rejected by the server, not merely hidden in the UI. |
| BOOK-05 | P0 | Customer and worker can view their booking history and current status. | Each party sees only bookings they are authorized to access. |
| BOOK-06 | P0 | Either party can cancel only according to the cancellation policy. | Cancellation records actor, reason, and time; completed bookings cannot be cancelled. |
| BOOK-07 | P1 | Pending requests expire after a configured timeout. | Expiry is visible to both parties and cannot be mistaken for worker rejection. |
| BOOK-08 | P0 | The app can notify both parties of booking changes. | Persistent booking state is authoritative; push/socket delivery failure does not lose the booking update. |

#### Booking state machine

```text
PENDING -> ACCEPTED -> ON_THE_WAY -> IN_PROGRESS -> COMPLETED
   |           |            |             |
   +-> REJECTED +------------+-------------+-> CANCELLED
   +-> CANCELLED (subject to cancellation policy)
   +-> EXPIRED (configured system expiry)
```

Rules:

- `PENDING` is created by the customer.
- Only the assigned worker may transition `PENDING` to `ACCEPTED` or `REJECTED`.
- Only an accepted booking may progress to `ON_THE_WAY`, then `IN_PROGRESS`, then `COMPLETED`.
- A cancellation is allowed only before completion and is recorded with actor and reason.
- `REJECTED`, `EXPIRED`, `CANCELLED`, and `COMPLETED` are terminal for the MVP.
- Every transition records timestamp and actor. The server validates current state and authorization atomically to prevent race conditions.
- A timeout may change an old `PENDING` request to `EXPIRED`; this is a distinct terminal status and is enabled only when the expiry policy is configured.

### 8.6 Ratings, reporting, and trust

| ID | Priority | Requirement | Acceptance criteria |
|---|---|---|---|
| TRUST-01 | P0 | Customer can rate a worker from 1 to 5 stars after completion. | A customer can create at most one review for a booking; pre-completion submissions are rejected. |
| TRUST-02 | P0 | Review includes an optional concise comment. | Text length and content are validated; review author and booking are visible only as allowed by product privacy policy. |
| TRUST-03 | P0 | Worker average and review count are computed from eligible reviews. | Empty rating history is shown as "No reviews"; average is not client-editable. |
| TRUST-04 | P1 | User can report a suspicious profile or review. | Report is stored with target, reporter, reason, and timestamp and is available to authorized admin. |
| TRUST-05 | P1 | Admin can hide or restore a reported item. | Action is audited; hiding does not erase the underlying record or booking history. |

### 8.7 Administration and operations

| ID | Priority | Requirement | Acceptance criteria |
|---|---|---|---|
| ADMIN-01 | P0 | Admin-only operations are protected from public users. | Authorization is enforced on the server for every admin endpoint. |
| ADMIN-02 | P1 | Admin can review custom-skill suggestions and aggregate demand. | A suggestion may be promoted, merged, or rejected with an audit record. |
| ADMIN-03 | P1 | Admin can manage official category name, slug, display order, icon reference, and active state. | Category changes are validated and do not orphan worker profiles/bookings. |
| ADMIN-04 | P1 | Admin can review worker verification and reports. | Decisions and status changes include administrator identity and timestamp. |
| ADMIN-05 | P1 | Admin can inspect basic operational metrics. | Metrics contain aggregate counts; sensitive customer/worker data is not exposed without a business need. |

## 9. Non-functional requirements

| Area | Requirement |
|---|---|
| Performance | Typical nearby discovery should feel responsive on a pilot-sized dataset. Measure API latency and tune indexes with representative data; do not promise a sub-100ms production result before measurement. |
| Availability | API and database errors must be reported clearly. A map-provider failure must not make list discovery or existing bookings inaccessible. |
| Security | Enforce role and resource authorization server-side; validate inputs; hash passwords; protect secrets; rate-limit authentication and abuse-prone endpoints. |
| Privacy | Ask for the minimum location and profile data needed. Do not collect background location in the MVP. Restrict issue photos and contact details to the parties who need them. |
| Reliability | Store booking transitions durably before sending notifications. Clients must be able to refresh and recover the authoritative booking state. |
| Accessibility | Use readable text, touch targets, color-independent status labels, and screen-reader labels for controls and map alternatives. |
| Localization | Keep UI text externalized and support Urdu/English text direction and font needs where practical; verify layouts with actual translations before launch. |
| Observability | Record structured operational logs, request IDs, errors, and key funnel counts without logging passwords, tokens, OTPs, or unnecessary personal/location data. |
| Maintainability | Use typed interfaces, modular backend features, API versioning, schema migrations/compatibility planning, and automated tests for state transitions and authorization. |

## 10. Product policies and edge cases

- **Location unavailable:** Offer manual area selection; do not substitute a fabricated location.
- **No nearby workers:** Show the selected area/radius and let the customer widen the radius or search another area.
- **Worker becomes unavailable:** Prevent new requests when unavailable; existing accepted bookings remain visible and actionable.
- **Worker has no rating:** Show "No reviews yet", not a zero-star or perfect score.
- **Custom skill spelling variants:** Normalize for matching, retain a canonical display label, and allow admin merge. Do not create a new official category automatically from every spelling.
- **Unclear service request:** Customer may describe the issue and attach a photo; this is not a guarantee that a particular worker can perform the work.
- **Duplicate booking submission:** Use an idempotency strategy or equivalent duplicate protection so retries do not create unintended multiple requests.
- **Conflicting status updates:** Reject stale or invalid transitions and return the current booking state.
- **User deletes or disables account:** Define retention and deletion behavior before launch, especially for booking, review, and legal records.
- **Unsafe or prohibited work:** Admin needs a way to deactivate categories or suspend profiles; a user report must not be treated as proof without review.

## 11. Success measures

Instrument these measures during the pilot; set numeric targets after a baseline is collected:

- Customer onboarding completion rate.
- Percentage of discovery sessions that return at least one result.
- Search-to-profile-view and profile-view-to-booking-request conversion.
- Worker request response rate and median time to response.
- Booking acceptance, completion, cancellation, and expiry rates.
- Percentage of completed bookings that receive a review.
- Custom-skill search volume, repeated suggestions, and category-promotion outcomes.
- API error rate, discovery latency percentiles, crash-free sessions, and map/list fallback usage.
- Reports per active profile and time to admin review.

Analytics must be privacy-conscious and documented. Location coordinates and issue descriptions should not be sent to analytics as raw event properties.

## 12. Assumptions and decisions requiring product confirmation

This baseline adopts the following assumptions so development can begin without inventing behavior:

1. Nawabshah is the initial pilot area, based on the provided project brief.
2. Android is the first launch target; iOS remains a supported future target.
3. The MVP does not take or hold payments.
4. A customer books one selected worker per request.
5. A worker has exactly one primary skill in the MVP.
6. Custom skills can be searched without being promoted to an official category.
7. Category promotion is an administrator action; any numeric demand threshold is configurable and must be agreed before implementation.
8. A worker must complete configured phone verification and required profile fields before discovery. Identity/KYC review is a separate trust badge and does not block initial discovery by default; suspension or safety moderation can still remove a profile from discovery. Any stricter KYC gate requires an explicit product/legal decision before launch.
9. A production SMS OTP provider, map provider account, privacy notice, cancellation policy, and data-retention policy must be configured before public launch.

## 13. MVP release acceptance checklist

- Customer and worker can register/sign in and see role-appropriate screens.
- Worker can create a single-skill profile using an official skill or a custom skill.
- Customer can search official and custom skills and browse nearby results in list and map views.
- Customer can open a worker profile and see accurate profile/rating/verification information.
- Customer can request a booking and worker can accept/reject it.
- Authorized parties can advance/cancel the booking only through valid transitions.
- Booking state survives app restart and can be reloaded if real-time delivery is missed.
- Customer can submit one review only after a completed booking.
- Admin actions for category and worker operations cannot be invoked by customer/worker accounts.
- Core flows have automated tests for authorization, geo-search boundaries, custom skill matching, duplicate requests/reviews, and booking state transitions.
- Map, location, media, OTP, and privacy behavior has been tested on actual supported devices before pilot release.
