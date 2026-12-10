# UI/UX Screen Flows and Wireframes

## 1. Purpose

This document defines the mobile and web navigation, critical screen behavior, wireframes, loading/error/empty/offline states, and shared interaction rules for the MVP.

Design principles:

- Optimize for a low-bandwidth Android pilot and ordinary phone displays.
- Keep a list alternative whenever a map is used.
- Never hide the worker's skill or availability behind ambiguous icons.
- Use server-authoritative status and role information.
- Make critical actions clear, confirm destructive/cancellation actions, and preserve user-entered data after recoverable failures.
- Use language-independent status labels and icons only as supplemental cues.

## 2. Mobile navigation architecture

The mobile app uses Expo Router.

```text
app/
  _layout.tsx                 # root provider, session, theme, API/socket
  index.tsx                   # bootstrap and role routing
  (auth)/
    _layout.tsx
    welcome.tsx
    login.tsx
    register.tsx
    phone-verification.tsx
  (customer)/
    _layout.tsx               # Customer tabs
    (explore)/
      index.tsx               # search/discovery
      map.tsx                 # optional dedicated map route
      category/[slug].tsx
      worker/[workerId].tsx
    (bookings)/
      index.tsx
      [bookingId].tsx
      review/[bookingId].tsx
    profile/
      index.tsx
      account.tsx
      notifications.tsx
  (worker)/
    _layout.tsx               # Worker tabs
    dashboard/index.tsx
    requests/
      index.tsx
      [bookingId].tsx
    active/[bookingId].tsx
    profile/
      index.tsx
      edit.tsx
      portfolio.tsx
      verification.tsx
    profile/availability.tsx
  booking/
    create/[workerId].tsx
    preview/[workerId].tsx
  modals/
    location-picker.tsx
    image-viewer.tsx
    cancel-reason.tsx
    report.tsx
    terms.tsx
  +not-found.tsx
```

### 2.1 Root behavior

On startup:

1. Read whether a session exists in SecureStore.
2. Refresh access session as required.
3. If session valid, load `/users/me`.
4. Customer goes to Customer tabs.
5. Worker goes to Worker tabs.
6. A worker may open customer discovery if the product chooses a dual-navigation mode; otherwise worker discovery remains available by a separate explicit switch. The MVP uses role-appropriate navigation and server authorization.
7. Invalid/revoked session opens welcome/login.

## 3. Shared mobile states

Every data screen uses one of these states:

| State   | UI requirement                                                                                        |
| ------- | ----------------------------------------------------------------------------------------------------- |
| Loading | Skeleton or bounded progress indicator; retain existing content where refreshing                      |
| Empty   | Explain why the list is empty and provide a primary recovery action                                   |
| Error   | Describe the recoverable problem and provide retry; never expose stack/provider IDs                   |
| Offline | Show connectivity banner; show cached/durable data only if marked as such; queue no mutation silently |
| Success | Data from the API and explicit last-updated/empty/visibility context                                  |

Mutations provide:

- disabled submit while request is pending;
- visible retry if network fails;
- no false success before API commit;
- double-tap/double-submit prevention;
- idempotency key retained until successful server response.

## 4. Authentication screens

### 4.1 Welcome

```text
+------------------------------------------------+
| [Logo] Service Finder                          |
|                                                |
| Find trusted local workers near you.           |
|                                                |
| [Continue with Phone]                          |
| [Sign in with Email / Password]  (if enabled) |
| [Create Account]                               |
+------------------------------------------------+
```

Primary flow: Continue with Phone. No fake “verified” claim. No profile/location permission request on this screen.

### 4.2 Login

Fields: Pakistani phone number (`+92`) and password. OTP is used to verify a new registration, not as the password-login credential.

States:

- invalid credentials: generic authentication error;
- account suspended: recoverable explanation and support link;
- rate limiting: friendly wait message and no automatic retry loop;
- offline: retry action and no credential retention in analytics/logging.

### 4.3 Register

Form:

- Customer / Worker role selector;
- display name;
- Pakistani phone number, normalized to `+923XXXXXXXXX`;
- password (12–128 characters, at most 72 UTF-8 bytes) with strength feedback;
- consent/terms acknowledgment.

Registration starts a server-managed OTP challenge. The public role selector must not offer Admin. Creating a worker account opens profile setup after OTP verification, not immediate discovery unless required profile fields and verification gate pass.

### 4.4 Phone verification

```text
+------------------------------------------------+
| Verify phone                                   |
| Code sent to +92 *** 4567                      |
| [  -  -  -  -  -  - ]                          |
| [Verify]                                       |
| Resend in 00:45                                |
| Change number                                  |
+------------------------------------------------+
```

The code field accepts six numeric digits, masks the phone, expires after five minutes, and disables verification after five attempts. Resend remains disabled for 60 seconds and reuses the active challenge. Success creates the account and opens the appropriate role tree. Verification proves phone control, not identity/trade skill.

## 5. Customer mobile screens

### 5.1 Explore / discovery

```text
+------------------------------------------------+
| [Search: plumber, barber, issue...        ]   |
| [All] [Plumber] [Electrician] [Mazdoor] [+]   |
| Radius: [1] [3] [5] [10] km                    |
| [List] [Map]                 Filter >         |
+------------------------------------------------+
| Worker Card                                    |
| [Photo] Aamir Khan       850 m | Available    |
| Barber • Custom skill | 4.8 ★ (15)             |
| [View profile]                                 |
+------------------------------------------------+
| Worker Card                                    |
+------------------------------------------------+
```

Behavior:

- Prompt foreground location in context or show manual area selection.
- Category chips scroll horizontally.
- Search supports official and custom skills.
- Switching list/map retains query, filter, viewport/selection, and cursor.
- Sort by distance/rating only if server supports it.
- Location denied: show manual area selection and list remains usable.
- Map unavailable: hide/disable map tiles and show list; show a retry map action.
- No location/no search: show a selected-area prompt instead of claiming nearby workers.
- No result: state selected skill/radius and actions “Widen radius”, “Change area”, “Post custom issue”.

Bottom-sheet behavior:

- Pin tap opens compact worker preview.
- Drag states: collapsed/half/full.
- Swipe must not trigger booking accidentally.
- Profile action remains the primary route.
- Sheet includes worker name, skill kind, distance, availability, rating, and verification label.

### 5.2 Category detail/search

Route: `(customer)/(explore)/category/[slug].tsx`

```text
+------------------------------------------------+
| < Barber                                      |
| 18 workers within 5 km                        |
| [Available] [Rating] [Distance]               |
+------------------------------------------------+
| Worker list or map                             |
+------------------------------------------------+
```

Custom search results show `Custom skill` until officially promoted. A promoted category may show `Official category` and preserve the worker-entered origin in profile data.

### 5.3 Worker public profile

```text
+------------------------------------------------+
| < Worker Profile                 [Report]      |
| [Portfolio / Profile Photo Carousel]           |
| Aamir Khan                                      |
| Barber • Custom skill                           |
| 850 m • Available • 4.8 ★ (15)                 |
| [VERIFIED badge if verified]                   |
|                                                |
| Bio                                            |
| Experience: 6 years                            |
| Visiting charge: Rs. 500  (if supplied)        |
|                                                |
| [Work Gallery]                                  |
| [########] [########] [########]               |
|                                                |
| Reviews                                        |
| Ahmed A. • 5 ★                                  |
| "Arrived on time..."                            |
|                                                |
| [          Request / Book Now          ]        |
+------------------------------------------------+
```

Rules:

- Missing charge/rating/experience is absent or labeled “Not provided”, never fabricated.
- Verification badge appears only for server `VERIFIED`.
- Exact phone/address/KYC evidence is absent.
- Report action opens a reason form and confirmation.
- Portfolio images open full-screen viewer with close/swipe and alt text.

### 5.4 Booking creation

Route: `booking/create/[workerId].tsx`

```text
+------------------------------------------------+
| < Create booking                               |
| Worker: Aamir Khan                             |
| Skill: Barber                                  |
|                                                |
| Describe the issue/work *                      |
| [..........................................]   |
|                                                |
| Service location *                             |
| [Map pin / Search address]                     |
|                                                |
| Preferred time                                 |
| ( ) As soon as possible                        |
| ( ) Schedule                                   |
| [Add optional photo]                           |
|                                                |
| [Preview booking]                              |
+------------------------------------------------+
```

Preview screen:

```text
+------------------------------------------------+
| Confirm request                                |
| Worker: Aamir Khan                             |
| Skill: Barber                                  |
| Issue: [summary]                               |
| Area: [address/selected point]                 |
| Time: ASAP                                     |
|                                                |
| No payment is collected in this app.           |
|                                                |
| [Edit]                     [Send Request]     |
+------------------------------------------------+
```

Validation:

- issue 5–2000 characters;
- service location required;
- scheduled time in allowed future window;
- problem photo within size/type limits;
- skill must match selected worker;
- submit button disabled during API call;
- `Idempotency-Key` retained until success.

### 5.5 Booking list

Tabs: Pending, Active, Completed, Cancelled/Rejected.

Each card shows:

- worker name/photo;
- requested skill;
- status label;
- preferred time;
- last updated;
- primary action: Open details.

Empty states map to each tab:

- pending: “No requests waiting.”
- active: “No accepted or in-progress jobs.”
- completed: “Completed bookings appear here.”
- terminal: “No cancelled or rejected requests.”

### 5.6 Booking detail and live status

```text
+------------------------------------------------+
| < Booking details                              |
| Barber • Aamir Khan                            |
|                                                |
| PENDING  Accepted  On the way  In progress Done |
|                                                |
| Request received                                |
| Issue: Haircut and beard trim                  |
| Area: Nawabshah                                |
| Preferred: Today, 12:00 PM                     |
|                                                |
| [View in map] (if route feature enabled)       |
| [Cancel request]                               |
+------------------------------------------------+
```

Status labels remain in the same order. Terminal status uses a distinct error/neutral card:

- `REJECTED`: worker chose not to accept;
- `EXPIRED`: request expired under configured policy;
- `CANCELLED`: display actor and reason code;
- `COMPLETED`: offer review if eligible.

Booking detail refreshes via REST on reconnect/resume, even if Socket.IO event is missed.

### 5.7 Review screen

```text
+------------------------------------------------+
| < Rate [Worker Name]                           |
| [★ ★ ★ ★ ★]                                    |
| [Comment (optional)]                           |
| [Submit review]                                |
+------------------------------------------------+
```

Only available for completed bookings owned by the customer and with no existing review.

### 5.8 Notifications

```text
+------------------------------------------------+
| Notifications                    [Mark all read]|
+------------------------------------------------+
| ● New booking request | 2 min ago              |
|   Accepted: Barber | 20 min ago                |
+------------------------------------------------+
```

No exact address/photo/OTP appears in notification text. Tapping opens relevant booking or notification list fallback.

### 5.9 Customer profile/account

Shows display name, phone/email verification state, notification settings, privacy/support links, deactivation, and logout. Account deactivation confirmation requires explicit typed/confirm action and does not claim booking history is immediately erased.

## 6. Worker mobile screens

### 6.1 Worker dashboard

```text
+------------------------------------------------+
| Good morning, Aamir                            |
| Availability: [Available ●]                    |
|                                                |
| Pending requests                  3            |
| Active jobs                       1            |
| Completed                         12            |
+------------------------------------------------+
| [Review pending request]                       |
+------------------------------------------------+
```

The availability toggle persists through REST and never silently changes due to a Socket event.

### 6.2 Worker onboarding/profile setup

Steps:

1. Basic details.
2. Single skill:
   - official category;
   - or Other/Unlisted with custom name.
3. Service location/map pin.
4. Radius, availability, bio, charge.
5. Optional portfolio.
6. Verification status and review.

The skill screen must never force a worker into a similar-looking category:

```text
[Plumber] [Electrician] [Mazdoor] [Mechanic] ...
[Other / My skill is not listed]
Custom skill: [________________]
```

Before publish, show:

- one skill only;
- custom skill status (Custom, not official);
- exact service area;
- availability;
- identity verification status.

### 6.3 Incoming requests

```text
+------------------------------------------------+
| Incoming requests                              |
| Barber • 850 m                                 |
| "Haircut and beard trim at home"               |
| Today, 12:00 PM                                |
| [Reject]                     [Accept]          |
+------------------------------------------------+
```

Accept/reject actions require confirmation for reject. Stale requests show current server status and a `Refresh` action.

### 6.4 Worker booking detail

Displays:

- customer name and constrained contact/action;
- issue description;
- private service address and access instructions;
- preferred time;
- status controls.

State controls:

- `PENDING`: Accept/Reject;
- `ACCEPTED`: On the Way/Cancel;
- `ON_THE_WAY`: Start Job/Cancel;
- `IN_PROGRESS`: Complete/Cancel;
- terminal: no normal status mutation.

The action to progress is one tap after confirmation. Worker must not receive continuous GPS tracking requirement.

### 6.5 Portfolio management

```text
+------------------------------------------------+
| Portfolio                                     |
| [Add photo]                                    |
| [Photo] [Photo] [Photo]                        |
| [+]                                            |
+------------------------------------------------+
```

Maximum 12. Show upload progress, validation failure, retry, and remove confirmation. Removed public assets must stop appearing in the public profile according to provider deletion status.

### 6.6 Worker verification

Shows `UNVERIFIED`, `PENDING_REVIEW`, `VERIFIED`, `REJECTED`, or `SUSPENDED`. Identity evidence remains restricted. A reject state shows a safe next action/reason code. Verification is separate from official/custom skill.

## 7. Modals and confirmations

| Modal             | Required content                                                                   |
| ----------------- | ---------------------------------------------------------------------------------- |
| Location picker   | map/pin or manual area, permission explanation, confirm/cancel                     |
| Cancel booking    | reason options, optional text, impact of cancellation (no monetary claim), confirm |
| Reject booking    | reason options, optional text, confirm                                             |
| Report            | target type, allowed reason codes, optional details, submit/confirmation           |
| Review            | 1–5 controls, optional comment, submit                                            |
| Image viewer      | close, alt text, no edit action                                                    |
| Logout/deactivate | destructive action and session consequences                                        |

## 8. Admin web routes

Next.js + TypeScript + Tailwind CSS protected admin portal.

```text
/admin/login
/admin/dashboard
/admin/categories
/admin/categories/custom
/admin/categories/custom/[normalizedName]/review
/admin/categories/[categoryId]/edit
/admin/workers
/admin/workers/[workerProfileId]
/admin/workers/[workerProfileId]/verification
/admin/reports
/admin/reports/[caseId]
/admin/reviews/[reviewId]
/admin/audit
/admin/metrics
```

### 8.1 Admin login

- organization-approved privileged account;
- MFA required before production;
- generic login failure;
- session expiry/revoke visible;
- CSRF protection for cookie auth.

### 8.2 Dashboard

Cards/sections:

- open reports;
- pending verification;
- custom-skill suggestions;
- discovery/booking aggregate metrics;
- API/queue/provider operational health.

No raw customer exact location or issue text on summary cards.

### 8.3 Custom skill queue

Table columns: normalized name, display variants, profile count, search count, booking count, first/last seen, status.

Actions: promote, merge, reject/hide. Promotion confirmation shows impact count and category fields. No automatic category creation merely from repeated text.

### 8.4 Worker verification queue

List and detail: profile summary, verification status, case, internal evidence through a restricted viewer, reason code, review/approve/reject.

No public worker profile page contains this evidence.

### 8.5 Reports

Case detail: target summary, reports aggregated, event timeline, current target state, no-action/ hide/suspend outcome. An appeal status and audit trail are shown.

### 8.6 Category management

Table/editor for name, slug, aliases, icon key, sort order, active state. Inline changes require reason and audit. Deactivated category remains a valid historical reference.

### 8.7 Audit and metrics

Audit supports filtering by actor, action, target, case, date. Metrics show aggregates only. Admin UI must not export exact private location or issue text unless a separate approved restricted export workflow exists.

## 9. Responsive and accessibility rules

- Minimum touch target 44x44 CSS pixels.
- Labels do not rely on red/green alone.
- Status has text and icon/color.
- Focus order follows visual order; keyboard operability for admin.
- All buttons/images/maps have accessible names.
- Map has an equivalent list and keyboard/table control.
- Font scale must not clip primary actions or status text.
- Loading skeletons avoid layout shift where practical.
- Supports light/dark mode if theme infrastructure adds it; no status meaning is color-only.
- Externalized strings support English/Urdu and RTL testing before pilot.

## 10. UX telemetry

Allowed events:

- screen open;
- search initiated;
- category selected;
- discovery result count bucket;
- profile open;
- booking create submit/result;
- status screen open;
- review open/submission;
- map/list fallback;
- permission granted/denied (boolean only).

Do not put exact location, issue description/photo, phone/email, OTP, JWT, or address in analytics. Consent/privacy requirements must be implemented before production analytics.
