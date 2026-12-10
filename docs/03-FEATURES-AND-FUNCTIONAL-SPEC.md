# Features and Functional Specification

## 1. Purpose and relationship to the BRD

This specification turns the product goals in [01-PRODUCT-VISION-AND-BRD.md](./01-PRODUCT-VISION-AND-BRD.md) into implementable user-facing behavior and acceptance criteria. The initial release is a location-aware marketplace, not a general-purpose social network, payment processor, or workforce management suite.

Priority definitions:

- **MVP / P0:** Required before the pilot can accept real customer and worker activity.
- **Next / P1:** Valuable, but may be released after the core pilot workflows are validated.
- **Later / P2:** Explicitly deferred; must not be added incidentally during MVP implementation.

Unless stated otherwise, every workflow must provide visible `loading`, `empty`, `error`, and recoverable `offline` states, preserve user-entered work where safe, and enforce permissions on the server as well as in the UI.

## 2. Product rules that apply across roles

1. A worker has **exactly one primary skill in the MVP**. Multiple primary skills are not supported by registration, APIs, profile display, or discovery in this release.
2. The worker's skill is either:
   - an active official `Category`; or
   - a custom skill entered through **Other / Unlisted Skill**.
3. A custom skill is valid and searchable immediately after profile publication. It is not mislabeled as Plumber, Electrician, Mazdoor, or another unrelated category.
4. An administrator may promote a custom skill into an official category. Promotion changes taxonomy status; it does not verify the worker's identity or trade competence.
5. Account/phone verification, worker identity verification, official category membership, and customer reviews are distinct trust signals and must never be shown as interchangeable.
6. A booking is between one customer and one selected worker. Multi-worker broadcast, bidding, and automated dispatch are not MVP behaviors.
7. MongoDB/API booking state is authoritative. Socket messages and push notifications are delivery mechanisms, not the durable record.
8. The app does not collect or hold payment in the MVP. Price can be discussed and optionally recorded as an agreed amount, but the platform does not claim that a recorded amount was paid.
9. The MVP uses foreground location only. It does not continuously track a worker or customer in the background.
10. Admin powers are server-authorized and audited. No client-side role flag is sufficient authorization.
11. Each account has one immutable public role, `CUSTOMER` or `WORKER`, in the MVP. Dual-role use and role switching are deferred; customer and worker APIs derive scope from the authenticated account.

**Publication gate:** A worker becomes discoverable after completing the configured phone verification and required profile fields. Identity/KYC review is not a discovery gate in the MVP by default; the profile displays its actual verification state. A suspension or safety moderation action can still remove the profile from discovery. If law or a later product decision requires identity verification before discovery, that gate must be explicitly approved and communicated before launch.

## 3. Personas and needs

### 3.1 Customer

Wants to describe a repair, trade, or local task, find nearby suitable workers, compare profile and trust information, request service, and understand what happens next.

### 3.2 Worker

Wants to join without being forced into an inaccurate skill, present a trustworthy profile, control availability, receive relevant requests, and manage agreed jobs.

### 3.3 Administrator / operations reviewer

Wants to keep categories useful, review unlisted skill demand, verify workers when the policy permits, and handle reports without exposing customer/worker data unnecessarily.

## 4. Customer feature specification

### 4.1 Account creation and sign-in — P0

**User story:** As a customer, I want to create and access my account so that my bookings and reviews are associated with me.

**Functional behavior**

- Offer backend-managed Pakistani phone OTP verification and password sign-in; new registrations set a Korelo password and complete a server-managed OTP challenge.
- Explain the difference between verifying phone control and verifying a worker's identity.
- Require the customer role during customer onboarding.
- Keep account recovery and session expiry understandable; do not reveal whether an unverified phone/email belongs to another account.
- The client stores session credentials only in platform-protected storage as specified by the stack decision.

**Acceptance criteria**

- A valid user can register, complete the configured verification step, sign in, and sign out.
- Invalid, expired, or rate-limited phone verification attempts fail with a recoverable message and do not authenticate.
- An unauthenticated user cannot create a booking or review through direct API calls.
- Customer-only screens do not expose worker or admin controls.
- Session refresh failure returns the user to sign-in without displaying protected cached content.

### 4.2 Service discovery: home, category, search, map, and list — P0

**User story:** As a customer, I want to see appropriate nearby workers by service so that I can choose someone who may handle my task.

**Initial official category examples**

Plumber, Electrician, Mazdoor/Laborer, Mechanic, Tailor, AC/Fridge Technician, Painter, and Carpenter. This is a starter set, not a complete list or a hard-coded product limit.

**Functional behavior**

- Show active official category chips; use a horizontally scrollable chip row and a discoverable all-categories/search entry point rather than shrinking labels.
- Include an explicit **Other / Search any service** path so an unlisted trade is not hidden.
- Search should match official category names, approved aliases, and normalized custom-skill names.
- Search terms can also be used as issue descriptions during booking. Free-form issue text is not guaranteed to match a worker's capability.
- Let the customer choose list or map view without losing active category, search term, radius, sort, or availability filters.
- Use a selected radius from 1 km, 3 km, 5 km, or 10 km. The server validates allowed values and applies geo filtering.
- Support sort by distance. Rating and availability filters may be offered in the MVP only if result semantics are clear and consistently implemented.
- Result cards show name, single primary skill, approximate distance, availability state, rating/review count or "No reviews yet", and verification status where applicable.
- Pins identify worker category/skill and open a profile preview or bottom sheet. Selecting a card highlights its map pin and vice versa.
- Do not show exact private home coordinates as a public profile location. Display an approximate location/service area.

**Acceptance criteria**

- A customer may search from device foreground location or manually selected location.
- Denying device location permission does not block list discovery; the customer can choose an area or map point.
- Only active/discoverable worker profiles whose location falls within the selected radius and whose skill matches the query are returned.
- Custom-skilled workers can appear for a normalized matching custom-skill query even before the skill is an official chip.
- If there are no results, show the selected service and area and offer a way to widen the radius or change the search.
- Map tile/provider failure shows an error/fallback while list discovery and booking history remain usable.
- Changing from map to list preserves filters and does not issue duplicate requests unnecessarily.
- Location permission is requested in context and the purpose is explained.

### 4.3 Worker profile and trust information — P0

**User story:** As a customer, I want to inspect a worker's experience and history before requesting service.

**Profile content**

- Display name and profile image, if provided.
- Exactly one primary skill with a visible official/custom designation where relevant.
- Short bio, years of experience, service area, approximate distance, availability, and visiting/base charge when the worker supplied those fields.
- Worker identity/profile verification state, accurately labeled.
- Portfolio gallery, when enabled; especially useful for work such as tailoring, painting, carpentry, and decoration.
- Rating average and review count, with "No reviews yet" when empty.
- Customer reviews associated with completed bookings and not hidden by moderation.
- A report-profile action.

**Acceptance criteria**

- Missing optional data is not invented or represented as a positive trust signal.
- Custom skill does not display as an official category until category promotion is complete.
- A profile is labeled verified only when a server-controlled verification state is `VERIFIED`.
- Customer can return to the same search context after viewing a profile.
- Portfolio images are ordered deterministically and open in a usable viewer; invalid or unavailable assets show a recoverable state.
- Profile/report content does not expose identity documents, private contact details, exact worker home coordinates, or internal moderation notes.

### 4.4 Booking request creation — P0

**User story:** As a customer, I want to describe my job and request one selected worker so that the worker can decide whether to take it.

**Required request information**

- Selected worker.
- Requested service label/category snapshot matching that worker's skill.
- Concise issue/job description.
- Service location (map point and/or validated human-readable address/area).
- Preferred service time, including an explicit "as soon as possible" choice.
- Optional problem photo only if media upload is enabled.
- Optional contact/onsite instructions only when needed; never expose them to unrelated workers.

**Flow**

1. Customer selects **Book** from a worker profile.
2. App shows the skill being requested and selected worker.
3. Customer enters job description and service location/time.
4. Client validates required fields and displays a final review screen.
5. API validates worker availability/discoverability, ownership, required fields, supported service label, and idempotency key.
6. API persists a `PENDING` booking before any event/notification is sent.
7. Customer sees the persisted booking and its request status.

**Acceptance criteria**

- Customer cannot create a booking for an unavailable, suspended, deleted, or otherwise non-discoverable worker.
- A custom-skilled worker can be booked by the custom skill they registered with; the booking snapshots the requested skill label.
- Retrying the same idempotent request does not create multiple bookings.
- Customer can review the recipient and service location before submission.
- If the request fails, the customer receives an actionable error and the form retains non-sensitive input where safe.
- Booking creation does not represent a payment, quote, or service guarantee.

### 4.5 Booking tracking, changes, and cancellation — P0

**User story:** As a customer, I want to see whether my request is pending, accepted, underway, completed, rejected, expired, or cancelled.

**Customer controls**

- Open booking details and refresh authoritative status.
- Cancel an eligible booking with a required reason.
- Contact/onsite instructions are visible only to the assigned worker according to the sharing policy.
- Receive in-app and, when configured, push notification for status changes.
- Report a problem/profile from the booking context.

**Acceptance criteria**

- Customer can view only their own bookings.
- Customer cancellation is allowed only by the server's state/policy rules; a completed job cannot be cancelled.
- A request rejection, expiry, or cancellation is presented as a distinct status and not described as an accepted booking.
- If real-time delivery is missed, reopening or refreshing the booking fetches the latest persisted state.
- A stale update is not applied over a newer server version.

### 4.6 Ratings and reviews — P0

**User story:** As a customer, I want to review the worker after a completed job so that future customers can make a better-informed choice.

**Functional behavior**

- One review per completed booking; rating is an integer from 1 through 5.
- Comment is optional and subject to length and content rules.
- Review form becomes available only when status is `COMPLETED`.
- Review submission is linked to booking, customer, and worker on the server; clients cannot choose unrelated IDs.
- Customer can report a review. Editing/deletion policy must be explicit; absent an approved policy, customers cannot silently replace a submitted rating and must contact support for moderation.
- Worker rating summary is derived from eligible visible reviews, with a clear count and no fabricated default score.

**Acceptance criteria**

- Review submission before completion, by a non-customer participant, or more than once for the booking is rejected.
- A successful review is reflected in the worker's profile after the server recalculates or refreshes the aggregate.
- Hiding a review during moderation does not erase the audit record or underlying booking.

## 5. Worker feature specification

### 5.1 Worker onboarding and skill selection — P0

**User story:** As a worker, I want to create an accurate profile even if my trade is not yet listed.

**Onboarding sequence**

1. Register/sign in and select the Worker role.
2. Enter basic profile details and a reachable contact method.
3. Choose exactly one active official category, or select **Other / My skill is not listed**.
4. For Other, enter the skill display name (example: `Barber`). The system creates/uses a normalized custom-skill record/key and preserves the display spelling.
5. Enter service location, service area/maximum distance where supported, optional experience/bio/visiting fee, and availability.
6. Review profile visibility and submit/publish.
7. Complete phone verification and, where required by policy, worker identity verification.

**Acceptance criteria**

- No registration path forces a worker to choose an unrelated official category.
- Exactly one skill is saved in the MVP; attempts to submit multiple primary skills are rejected.
- Skill input is trimmed, length-limited, safe for display, and normalized for case/whitespace matching. Suspicious, duplicate, or prohibited terms can be flagged for admin moderation.
- A custom skill is searchable immediately after the worker's profile is published; no administrator approval or category promotion is required. The same account-verification and profile-publication gate applies to official and custom skills.
- Custom skill status is visibly distinct from official category status, but does not by itself block publication.
- A profile with missing required contact, skill, or valid service location cannot become discoverable.
- Category promotion maps existing custom-skill users without losing their original profile or booking history.

### 5.2 Worker profile editing and portfolio — P0/P1

**User story:** As a worker, I want to keep my service profile accurate and show examples of my work.

**Functional behavior**

- Worker can edit allowed profile fields, service location, one primary skill, charge display, bio, and availability.
- Skill changes use the same official/custom selection rules and do not rewrite historic booking snapshots.
- Portfolio gallery is P1 unless the product owner approves image upload as an MVP dependency.
- Worker may add/remove a bounded number of images; each image has an upload status and can be retried if upload fails.
- Profile identity and verification data are not displayed publicly.

**Acceptance criteria**

- Only the owning worker can edit their profile.
- Location updates validate coordinate bounds and update discovery indexes.
- Changing skill cannot create a second active primary skill.
- Removing a portfolio asset prevents it from appearing in the public profile and follows the configured provider deletion process.
- Unsaved changes are clearly distinguished from saved profile data.

### 5.3 Availability — P0

**User story:** As a worker, I want to pause and resume new requests without losing access to an accepted job.

**Functional behavior**

- Worker can set `AVAILABLE`/`UNAVAILABLE` using a clear toggle and see the saved state.
- Unavailable profiles are excluded from new discovery/bookings.
- Existing bookings remain accessible and continue through their lifecycle.
- A worker with an accepted/in-progress job can still receive requests only if product rules permit; default MVP policy is to set unavailable manually and not auto-change state.
- Availability is not a continuous location signal and does not prove that the worker is physically at the service location.

**Acceptance criteria**

- Availability update is authenticated, idempotent where practical, and reflected in discovery promptly.
- A failed update shows that the old state is still active; the UI must not optimistically claim a persisted change after server failure.
- A worker cannot accept a new request while unavailable unless an explicit override policy is approved.

### 5.4 Incoming booking request — P0

**User story:** As a worker, I want to review a request before accepting so that I can decide whether the job fits my service and schedule.

**Request details**

- Requested skill snapshot, issue description, requested time, approximate/service location as appropriate, and optional issue photo.
- Customer information needed to evaluate/perform the job, limited by privacy rules.
- Request expiry deadline when expiry is configured.

**Actions**

- Accept a pending request.
- Reject a pending request, with an optional standardized reason.
- View request details and current status.

**Acceptance criteria**

- Only the assigned worker can accept/reject.
- The action succeeds only if status is still `PENDING` and the request has not expired.
- A second device/action cannot overwrite the first decision.
- Rejection reason is not shown publicly unless an explicit product rule says otherwise.
- On loss of connectivity, worker can retry after refresh and sees whether another action already changed the state.

### 5.5 Worker job lifecycle controls — P0

**User story:** As a worker, I want clear controls to communicate progress to the customer.

After acceptance, the worker can advance a booking in this order:

`ACCEPTED` → `ON_THE_WAY` → `IN_PROGRESS` → `COMPLETED`

Worker can reject only from `PENDING`. Worker cancellation follows the cancellation policy and requires a reason. Terminal states cannot be reopened by a normal client operation.

**Acceptance criteria**

- Server validates role, assigned worker, current state, and legal next state for every change.
- Transition time and actor are persisted.
- Worker receives the current server state if an attempted update is stale or invalid.
- Completing a job records completion time and enables customer review eligibility.
- The worker is not required to share background GPS or a live route in the MVP.

## 6. Administrator feature specification

### 6.1 Secure access and audit — P0

**User story:** As an administrator, I want to perform operational actions with least privilege and a reliable audit trail.

**Acceptance criteria**

- Public registration cannot create or promote an admin.
- Every admin API operation checks server-side role and account status.
- Sensitive admin actions require a reason and create an audit record containing actor, target, action, timestamp, and before/after state as appropriate.
- Admin session policy supports strong authentication and revocation; MFA is required before public launch for privileged accounts.
- Admin pages do not expose secrets, identity documents, or unrelated user records.

### 6.2 Custom skill review and category promotion — P0 capability / P1 management UI

**User story:** As an administrator, I want to see repeated unlisted skills and promote a genuine recurring trade into an official category.

**Workflow**

1. Inspect custom-skill suggestions and aggregate worker/search/request counts.
2. Review normalized name, display variants, possible duplicate category, and reports.
3. Choose **Promote**, **Merge into existing category**, or **Reject/Hide** with a reason.
4. For promotion, enter official display name, unique slug, optional alias list, icon reference, active state, and ordering.
5. Confirm the impact summary: affected worker profiles, search mappings, and historical bookings.
6. Commit the operation atomically or through an idempotent migration job; record the admin audit event.

**Rules and acceptance criteria**

- A threshold for promotion is configurable policy, not a hard-coded promise. Admin may review demand signals, but numbers alone do not automatically create a category.
- Promotion never changes the worker's verification state.
- Existing profiles remain discoverable under the official category after promotion.
- Historical bookings retain the service label and taxonomy identifier captured when booked.
- Slugs are unique; duplicate/case-variant category creation is prevented.
- Rejected custom suggestions can still be handled according to moderation policy; rejection must not silently erase associated worker profiles.

### 6.3 Worker verification and moderation — P1

**User story:** As an administrator, I want to review a worker's verification evidence and reports without overstating what a badge proves.

**Functional behavior**

- Verification lifecycle: `UNVERIFIED` → `PENDING_REVIEW` → `VERIFIED` or `REJECTED`; a verified account may become `SUSPENDED`.
- Store reviewer, decision timestamp, reason code, and limited internal notes.
- Handle identity documents only when a documented legal/operational basis, secure storage, restricted access, retention/deletion schedule, and regional compliance review exist.
- Profile and review reports enter a moderation queue with status and outcome.

**Acceptance criteria**

- Verification decisions are auditable and not user-editable.
- Rejected/suspended states have clear internal reason and user-facing next step where appropriate.
- Suspending a worker immediately prevents new discoverability/bookings under the approved policy but does not erase existing bookings or history.
- Verification documents are never exposed to customers or ordinary workers.

### 6.4 Category and report operations — P1

- Admin may activate/deactivate an official category without deleting historical references.
- Admin may merge duplicate aliases/categories with preserved references and a redirect/mapping for discovery.
- Admin may inspect reported workers/reviews, hide content pending investigation, restore content, or suspend a profile where policy authorizes it.
- Every moderation action records reason, actor, time, and target.
- Reports are not proof of wrongdoing; use a documented review and appeal process.

## 7. Booking lifecycle and cancellation product rules

### 7.1 Statuses

`PENDING`, `ACCEPTED`, `REJECTED`, `EXPIRED`, `ON_THE_WAY`, `IN_PROGRESS`, `COMPLETED`, `CANCELLED`.

### 7.2 Allowed transitions

| Current state | Allowed next state | Actor |
|---|---|---|
| `PENDING` | `ACCEPTED`, `REJECTED`, `CANCELLED`, `EXPIRED` | Assigned worker for accept/reject; customer or assigned worker for cancellation subject to policy; system for configured expiry |
| `ACCEPTED` | `ON_THE_WAY`, `CANCELLED` | Assigned worker for progress; customer or worker for cancellation subject to policy |
| `ON_THE_WAY` | `IN_PROGRESS`, `CANCELLED` | Assigned worker for progress; either party for cancellation subject to policy |
| `IN_PROGRESS` | `COMPLETED`, `CANCELLED` | Assigned worker for completion; either party for cancellation subject to policy |
| `REJECTED`, `EXPIRED`, `COMPLETED`, `CANCELLED` | No normal transition | Terminal |

All transitions must be authorized and atomic. Record prior/new state, actor, timestamp, and cancellation/expiry metadata. Admin correction is exceptional, reason-required, audited, and not a customer-facing normal transition.

`EXPIRED` is created only by the configured system expiry process. It is returned by booking reads and may be used as a list status filter, but normal client status-update requests cannot set it.

### 7.3 Cancellation and expiry policy

The MVP must support cancellation with reason and actor. **No monetary penalty, customer fee, worker fee, or automatic rating penalty is applied until the product owner approves a written policy and any applicable legal review.** The app must not imply a financial penalty exists when it does not.

Pending request expiry is configurable. Before launch, operations must set a concrete timeout, reminder behavior, and whether a worker can act just before/after expiry. If no timeout is configured, the system must not silently expire requests.

### 7.4 Double-booking and concurrency

- Every accept operation uses a conditional atomic update against the current `PENDING` state and an unexpired request.
- Repeated requests with the same idempotency key return the existing booking result.
- MVP permits a worker to have multiple simultaneous pending requests unless a stricter concurrency rule is approved; the worker's manual availability control remains authoritative.
- If the product later prevents multiple active jobs, define the exact active statuses and enforce the constraint atomically before rollout.
- Concurrent customer and worker cancellation/status actions resolve by first successful conditional transition; later callers receive the current state and a conflict response.

## 8. Search, matching, and data behavior

### 8.1 Skill matching

- Exact official category selection matches workers on that active category ID.
- A custom skill query matches normalized custom skill name and approved aliases.
- A broad text query may match names/aliases using the search implementation selected in the database design; it does not claim semantic understanding of arbitrary issue descriptions.
- Search results include a label sufficient to tell official category and custom skill apart.
- Worker profiles marked unavailable, suspended, deleted, or otherwise not discoverable are excluded.

### 8.2 Location

- Coordinates use GeoJSON `Point`, WGS 84, `[longitude, latitude]`.
- Radius is selected from allowed values and validated server-side.
- Device location is foreground-only and permission may be declined.
- Customer can manually choose an area/point. A text address must not be treated as coordinates until it has been resolved through a selected geocoding capability or the customer places a pin.
- Worker public discovery shows approximate service location. Exact service address is shared only with the assigned worker at the appropriate booking stage.
- Location is not emitted continuously over Socket.IO in MVP.

### 8.3 Rating calculation

- Rating eligibility is based on a completed booking and the booking's customer.
- One review exists per booking; enforce this in storage as well as business logic.
- Only eligible, non-hidden reviews contribute to the public average/count.
- No review history is presented as "No reviews yet"; do not use zero to mean no rating.
- A moderation hide/unhide operation recalculates the public aggregate without deleting the audit record.

## 9. Notifications and real-time behavior

Events worth notifying in MVP:

- Worker receives a new assigned booking request.
- Customer receives accept/reject/cancel/expiry/progress/completion updates.
- Worker receives customer cancellation.
- Customer receives a post-completion review reminder only if a notification channel is enabled.

Rules:

- Persist state first; emit after successful commit.
- Deliver in-app socket updates to authorized user/booking rooms.
- Use push notifications for offline/background notification only after provider setup and user permission.
- Notifications contain minimal sensitive content. Do not put exact address, issue photos, OTP, access tokens, or identity information in a push payload.
- Client reconnect always fetches authoritative state via REST.
- Duplicate notifications must not create duplicate bookings or state transitions.

## 10. Anti-fraud, abuse, and moderation behaviors

| Threat/abuse | Product/system behavior |
|---|---|
| Fake customer/worker signup | OTP challenge expiry/attempt limits, API login/registration limits, account status, anomaly review; no public admin signup |
| Review manipulation | Completed-booking eligibility; one review per booking; report/hide workflow; no self-review |
| Skill/category misrepresentation | Single skill, official/custom distinction, moderation, report pathway; category promotion is separate from identity verification |
| Spam custom skills | Normalization, length limits, duplicate detection, rate limits, admin review/merge/hide |
| Booking spam | Authenticated create, bounded request rate, idempotency, customer history/report controls |
| Location spoofing | Treat coordinates as user-supplied hints, not identity proof; validate bounds and rate changes; do not promise GPS authenticity |
| Image abuse | Authorized uploads, content/type/size validation, private booking media, report/moderation, removal path |
| Stolen account/admin access | Refresh rotation/revocation, privileged MFA, least privilege, audit logs, session revocation |
| False report | Do not automatically punish on report alone; review evidence, document outcome, support appeal |

Automated fraud scoring, biometric verification, and continuous location surveillance are out of MVP scope.

## 11. Cross-cutting acceptance matrix

| Area | Must-pass scenario |
|---|---|
| Role access | Customer direct API call to worker/admin endpoint is denied; worker can mutate only their own profile and assigned bookings |
| Custom skill | Barber can publish under Other, appears for matching search, is not mislabeled, and remains findable after admin promotion |
| Geo search | Coordinates use longitude/latitude; outside-radius, unavailable, suspended, and wrong-skill workers are excluded |
| Network failure | Failed booking/status save is not presented as successful; refresh restores persisted server state |
| Duplicate requests | Retry with same idempotency key does not create a second booking |
| Concurrency | Only one legal transition wins; stale updates receive conflict/current state |
| Review | Review before completion, from wrong customer, duplicate review, or invalid star value is rejected |
| Moderation | Hide/restore actions are authorized, reasoned, audited, and do not erase historical booking references |
| Privacy | Exact location and private issue media are not returned in public discovery/profile responses |
| Map failure | List discovery remains available and an actionable map error is shown |

## 12. Deferred capabilities and release boundaries

The following are deliberately excluded from the MVP even if the data model leaves room for future evolution:

- Multi-skill worker accounts.
- Payments, commission settlement, escrow, refunds, and wallet.
- Worker bidding, quotes from multiple workers, or automatic matching/dispatch.
- In-app chat, voice/video calls, and general messaging.
- Background GPS, continuous route sharing, and live ETA.
- Automated category creation or uncontrolled crowdsourced category chips.
- AI-based issue classification/pricing.
- Subscription plans, advertising, and loyalty/reward points.
- Complex worker calendars, shifts, and recurring appointments.

Any addition requires a documented product decision, privacy/security review where applicable, updated acceptance criteria, and a migration/compatibility plan before implementation.
