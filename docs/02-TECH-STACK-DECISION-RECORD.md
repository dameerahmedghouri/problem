# Technology Stack Decision Record

## 1. Purpose

This document records the recommended technology choices for the first release of the Local Services & Skilled Workers Marketplace, the reason for each choice, the alternatives considered, and the conditions under which a decision should be revisited.

The objective is to choose a coherent stack that a small team can build and operate. The MVP should not add infrastructure merely because it may be useful at large scale.

## 2. Decision summary

| Layer                            | MVP decision                                                                                                     | Why                                                                                                                                       |
| -------------------------------- | ---------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| Mobile app                       | React Native + Expo + TypeScript + Expo Router                                                                   | One mobile codebase, straightforward iteration, and suitable ecosystem for location, device permissions, and push notifications           |
| Admin web                        | Next.js + TypeScript + Tailwind CSS                                                                             | Dedicated responsive interface for category moderation, worker verification, and reports                                                  |
| API                              | Node.js LTS + TypeScript + Express                                                                               | Fits the JavaScript/TypeScript mobile stack and provides a simple, widely understood REST API foundation                                  |
| API style                        | Versioned REST JSON (`/api/v1`)                                                                                | Easy to inspect, test, document, and consume from mobile clients                                                                          |
| Database                         | MongoDB Atlas or managed MongoDB, with Mongoose and GeoJSON                                                      | Flexible worker/category documents and built-in geospatial indexes/query operators for nearby discovery                                   |
| Real-time                        | Socket.IO, introduced with booking status notifications                                                          | Useful for active booking updates; not required for initial discovery/auth work                                                           |
| Authentication                   | Short-lived JWT access tokens + rotating, revocable refresh tokens; bcrypt for passwords; backend-managed phone OTP through an SMS provider | Supports mobile sessions with explicit credential storage and verification controls |
| Mobile credential storage        | Expo SecureStore for access and refresh credentials                                                              | Uses platform secure storage rather than plain application preferences                                                                    |
| Map display                      | Mapbox Maps SDK for the current Android pilot configuration                                                    | Mapbox is the current provider choice; restrict the public client token and confirm coverage and cost before production                    |
| Device location                  | `expo-location`, foreground permission only in MVP                                                             | Uses device location without implementing a custom native location layer                                                                  |
| Address search/geocoding/routing | Mapbox services when required; enable only the needed capabilities                                            | Separates map tiles, address search, geocoding, routing, and backend worker search, each with its own cost and terms                      |
| Media                            | Cloudinary for portfolio and issue photos, subject to privacy, retention, and cost review                         | Keeps binaries out of MongoDB and provides managed upload/delivery/transformation                                                          |
| Cache/queue                      | Redis for shared rate limits, notification queue, and Socket.IO adapter when scaling; nearby-result cache only after measurement | Supports cross-instance state and retries without making cache authoritative business storage |
| Hosting                          | Managed Node hosting and managed MongoDB for pilot                                                               | Reduces initial server/database operations; select provider based on region, cost, backups, logs, and data-protection requirements        |
| Testing                          | Jest or Vitest for unit/integration tests; Supertest for Express endpoints; device-level checks for mobile flows | Covers domain rules and HTTP behavior without relying only on manual testing                                                              |
| Quality                          | ESLint + Prettier + TypeScript strict mode                                                                       | Consistent formatting and early feedback on common mistakes                                                                               |
| Source control                   | Git with protected main branch and short-lived feature branches                                                  | Reviewable, recoverable changes and a clear release history                                                                               |

## 3. Architecture outline

```text
┌──────────────────────────────┐
│ React Native / Expo app      │
│ Customer + Worker surfaces   │
│ Expo Router, SecureStore     │
│ Maps + foreground location  │
└──────────────┬───────────────┘
               │ HTTPS REST / Socket.IO (authenticated)
               ▼
┌──────────────────────────────┐
│ Node.js + TypeScript API     │
│ Express routes, validation,  │
│ auth, booking state rules    │
└───────┬───────────┬──────────┘
        │           │
        │           ├─────────────► Map/Places/Routes provider
        │           │                (only for enabled features)
        │           └─────────────► Object/media storage
        ▼
┌──────────────────────────────┐
│ MongoDB                      │
│ Users, categories, workers,  │
│ bookings, reviews            │
│ GeoJSON + 2dsphere indexes   │
└──────────────────────────────┘

  Redis ──► distributed rate limits, BullMQ notification queue, optional Socket.IO adapter
  Cloudinary ◄── authorized upload flow ── API
```

The API is the authority for identity, authorization, category matching, worker discovery, booking state, and review eligibility. The mobile app must not be trusted to enforce these rules. Map vendors provide presentation or mapping services; they do not determine which workers are eligible for a booking.

## 4. Detailed technology decisions

### 4.1 Mobile client: React Native, Expo, TypeScript

**Decision:** Build the customer and worker mobile experiences in one React Native application using Expo and TypeScript. Use Expo Router for file-based navigation.

**Why it fits this product**

- Customers and workers both need mobile access in the field.
- Location permission, camera/photo selection, and push notification support are common mobile requirements.
- A shared application can reuse authentication, profile, booking, and design components while presenting role-specific navigation.
- Expo reduces native build and device setup overhead for a small team. Use an Expo development build when a native module or provider configuration requires it; do not assume every native feature works in Expo Go.
- TypeScript enables shared API types and safer handling of booking states and user roles.

**Implementation boundaries**

- Keep API calls in a small typed client layer, not directly in every screen.
- Keep server validation authoritative; client validation is for usability.
- Store refresh credentials in SecureStore. Do not place secrets or long-lived credentials in source code or ordinary AsyncStorage.
- Do not request background location for the MVP.
- Use a list fallback for map-related errors and for accessibility.

**Alternatives considered**

- **Native Android/iOS applications:** Better platform-specific control but duplicates early implementation effort.
- **Flutter:** A valid cross-platform alternative, but would create a separate language/tooling choice without a demonstrated requirement.
- **Web-only/PWA:** Easier distribution in some cases, but less suitable for the intended location-centric field workflow and native map experience.

### 4.2 Backend: Node.js, TypeScript, Express

**Decision:** Implement a modular monolithic API using Node.js LTS, TypeScript, and Express.

**Why it fits**

- The mobile client and API can share TypeScript concepts and API contracts.
- The domain is composed of ordinary HTTP operations plus a small number of real-time booking events; microservices are not justified for the MVP.
- Express has a small conceptual footprint and allows validation, authentication, logging, and error handling to be explicit.

**Required backend conventions**

- Use `/api/v1` as the initial REST prefix.
- Validate all request bodies, query strings, and path parameters with a schema validation library before domain logic.
- Keep route handlers thin; put booking transitions, custom skill matching, and role checks in testable service/domain functions.
- Use centralized error middleware with stable error codes and a consistent JSON response envelope.
- Use structured logs and never log passwords, tokens, OTP codes, or unnecessary precise location data.
- Configure CORS, security headers, request size limits, and rate limits appropriate to the deployment.
- Expose a health/readiness endpoint that does not reveal secrets or internal infrastructure details.

**Alternatives considered**

- **Python/FastAPI:** Technically suitable, especially for a Python-oriented team. It would be a good choice if the maintainers prefer Python, but mixing it with the proposed TypeScript mobile stack adds another language/runtime without a product need.
- **NestJS:** Provides more framework conventions and dependency injection. Consider it if the API grows substantially or the team already uses it; Express is simpler for the first version.
- **Serverless functions:** Can reduce some server operations but complicate persistent Socket.IO connections and local development. Reconsider if deployment requirements favor event-driven/serverless operation.

### 4.3 API contract: versioned REST

**Decision:** Use JSON REST endpoints for account, category, worker, booking, review, and admin operations. Use Socket.IO only as a notification channel for selected live events.

**Rationale:** REST keeps persistent state operations easy to inspect and retry. Real-time messages are helpful for updates but should never be the only source of truth.

**Contract rules**

- Version URLs from the first public API (`/api/v1/...`).
- Define request/response types and error codes in the API specification before implementation.
- Return the persisted booking state after a successful transition.
- Treat a socket event as a signal to refresh/update the client, not as the only record of a transition.
- Support pagination and bounded result sizes for discovery and history.
- Protect retry-prone creation operations using an idempotency key or equivalent duplicate protection.

### 4.4 Database: MongoDB and Mongoose

**Decision:** Use MongoDB with Mongoose and GeoJSON points for worker service locations.

**Why it fits**

- The main data entities include flexible worker profile attributes, portfolio references, reviews, and booking snapshots.
- MongoDB's `2dsphere` indexes and geospatial query operators directly support radius-based worker discovery.
- A document database is approachable for a small MVP and allows category/skill metadata to evolve.

**Data design requirements**

- Represent a location as GeoJSON `Point` with coordinate order `[longitude, latitude]`, never `[latitude, longitude]`.
- Add a `2dsphere` index to the worker location field used in discovery.
- Add conventional indexes for active/available workers, category identifiers, booking ownership/status, and review uniqueness as justified by query patterns.
- Store references between users, worker profiles, bookings, and reviews where independent updates/history are needed.
- Snapshot the service/category display value on a booking so later category renames do not rewrite what the customer requested.
- Enforce one review per eligible booking with a unique database index, not only a client-side check.
- Do not store passwords in plaintext. Password hashing occurs in the application before persistence.
- Validate coordinate range, required fields, enum values, and document size at the API boundary and in the data layer where practical.
- Measure geo-search query plans and latency against representative data before claiming a performance target.

**Alternatives considered**

- **PostgreSQL + PostGIS:** Strong relational integrity and highly capable geographic queries. Prefer it if relational reporting, complex joins, financial transactions, or strict relational constraints become dominant. It is an equally valid technical choice, not an inferior database.
- **Firestore:** Fast managed application development but can be less natural for the required radius filtering and flexible discovery query combinations.
- **SQL Server/MySQL without a spatial design:** Not selected because location search is a core workflow and should use an explicitly supported geospatial index/query design.

### 4.5 Realtime: Socket.IO, phased

**Decision:** Add Socket.IO when the booking lifecycle is implemented. Use it for events such as a new request and a booking status change.

**Why:** Customers and workers benefit from timely booking updates, while Socket.IO provides rooms and reconnection behavior suitable for a Node application.

**Reliability and security rules**

- Authenticate the socket connection and authorize each room subscription on the server.
- Use rooms for a user's own updates and the specific booking's authorized participants.
- Persist and validate a booking transition before emitting an event.
- Reconnect by fetching the current booking from the REST API; do not assume every socket event arrived.
- Do not implement continuous worker GPS streaming in the MVP. A later location-sharing feature requires consent, clear duration, battery/privacy design, and separate acceptance criteria.
- For an initial pilot, an in-process Socket.IO server is acceptable if the deployment uses one API instance. If horizontally scaling, use a supported shared adapter/message bus and test delivery semantics before adding instances.

**Alternative:** Push notifications are required for background/offline alerts, not a replacement for durable API state or for in-app socket updates. Choose an appropriate push provider after platform and operational requirements are confirmed.

### 4.6 Authentication and account security

**Decision:** Use short-lived signed JWT access tokens and rotating, revocable refresh credentials. Hash passwords with bcrypt using a deployment-appropriate cost factor. The backend issues short-lived OTP challenges, stores only a keyed code hash, and creates the account only after successful verification. A real SMS provider is required for production; the current mock provider is local-development only.

**Mobile storage:** Keep refresh credentials in Expo SecureStore. Keep access credentials in memory where practical, and never commit credentials or provider keys to the repository. Persist only a hash of refresh tokens server-side so sessions can be revoked and token reuse can be detected.

**Phone verification:** Server-managed phone OTP verifies control of a phone number and is not equivalent to identity/KYC verification. Apply expiry, attempt limits, resend cooldowns, and distributed rate limits. Never log or return OTP codes.

**Authorization**

- Public registration can create only approved public roles (Customer or Worker).
- Admin roles are granted only by a trusted administrative process.
- A user may access only their own private account and bookings, except for explicit admin operations.
- Every booking action checks both actor role and booking ownership/assignment.

### 4.7 Maps, geocoding, routing, and location

**Decision:** Mapbox is the current map provider for development and testing; use its React Native Maps SDK with `expo-location` for foreground device location. Keep discovery queries in the API/database, not in the map vendor. Mapbox search, geocoding, and directions are separate optional capabilities and should be enabled only when the corresponding UX is approved.

These are separate capabilities and must not be treated as one interchangeable "Maps API":

| Capability                    | Proposed tool                                  | Required when                                                      |
| ----------------------------- | ---------------------------------------------- | ------------------------------------------------------------------ |
| Map rendering and pins        | `react-native-maps` with configured provider | Showing worker pins and map viewport                               |
| Device coordinates            | `expo-location` foreground permission        | Centering discovery or selecting service location                  |
| Address autocomplete          | Places API or a selected equivalent            | Search-by-address UX is included                                   |
| Address/coordinate conversion | Geocoding API or a selected equivalent         | A readable address must be derived from coordinates, or vice versa |
| Route and ETA                 | Routes/Directions API or a selected equivalent | The product explicitly shows an actual route/ETA                   |
| Nearby-worker matching        | Backend MongoDB geospatial query               | Always; this remains server-owned and independent of map vendor    |

#### Provider comparison and phased choice

| Capability | Mapbox path | Google Maps Platform path | MVP decision |
|---|---|---|---|
| Map display | Mapbox Maps SDK and a restricted client token | Maps SDK/provider through `react-native-maps` | Mapbox is selected for current development/testing; verify terms, coverage, and budget before production |
| Address autocomplete | Mapbox Search SDK/API | Places API | Enable only if address search is part of the approved UX |
| Geocoding | Mapbox Geocoding API | Geocoding API | Optional; allow a selected map pin or typed area when reverse geocoding is unnecessary |
| Routing/ETA | Mapbox Directions API | Routes API / Directions service | Not required for MVP discovery; add route/ETA only after product approval |
| Nearby-worker search | MongoDB `$near`/`$geoNear` with a `2dsphere` index | Same backend query; Google is not the worker database | MongoDB is authoritative for either mapping path |

**Phases**

1. **Development:** Use mock coordinates and the Mapbox development configuration. External services may be evaluated only within their terms.
2. **Pilot decision:** Confirm Mapbox coverage, geocoding quality, device performance, attribution requirements, service limits, and expected monthly cost in Nawabshah before production.
3. **Production:** Restrict keys, set quotas/budgets, monitor usage, and provide list/manual-location fallback. Never assume public Nominatim, public OSM tile servers, or the OSRM demo server provide an unlimited production service or SLA.

**Cost, reliability, and privacy controls**

- Map and place services may require a billing account and are usage-priced. Confirm current provider terms and pricing directly before production; do not assume a recurring free credit or unlimited free tier.
- Restrict API keys by platform, application identifier, API, and environment where supported. Keep server-side keys out of the mobile bundle.
- Configure budgets/alerts, usage quotas, and request monitoring before a pilot.
- Avoid a Places, geocoding, or routing API call for every worker pin. Use these services only for user-visible address/search or routing needs.
- Confirm each provider's terms for caching, attribution, map tiles, and displayed content.
- If an OpenStreetMap-based alternative is selected, do not treat the public Nominatim or tile servers as a production service with unlimited capacity. Use a provider whose terms and operational limits meet the expected use.
- If maps fail or the customer declines location permission, provide list results and manual area/address selection.
- Do not transmit a worker's precise location continuously. The MVP stores a service location and optionally updates it when the worker chooses to do so.

**Why not switch providers prematurely?** The pilot should validate that customers need map rendering and nearby discovery. Keep provider-specific calls behind small adapters so a provider can later be changed, but do not build a generic multi-provider routing platform in the MVP.

### 4.8 Media storage

**Decision:** Use Cloudinary for worker portfolio images and optional booking issue photos, subject to account configuration, pricing, privacy/retention review, and operational approval. Store only provider asset identifiers and necessary metadata in MongoDB, not image binaries.

Use signed or otherwise server-authorized uploads. Apply file type/size limits, verify actual media content rather than trusting file extensions, strip unnecessary metadata where supported, and define access controls and deletion/retention rules. Public portfolio assets may be publicly deliverable; issue photos must remain private to booking participants and authorized support staff. Keep provider credentials on the server.

### 4.9 Admin interface

**Decision:** Build the administrative web client with Next.js, TypeScript, and Tailwind CSS for category moderation, worker verification, and reports. It consumes the same versioned API as mobile and relies on server-enforced admin authorization; it is not a public marketplace web client.

**Why:** Admin tasks involve review queues, moderation details, and desktop-oriented workflows that are more efficient in a web client. Tailwind supports a responsive interface without introducing a second styling system. Protect admin sessions with secure cookie/session practices, CSRF defenses where cookie authentication is used, MFA for privileged accounts, and an audit log. Never expose admin credentials or privileged operations in the public mobile app.

### 4.10 Caching, queues, and background work

**Decision:** Include Redis for distributed rate-limit state and BullMQ-backed notification work. Configure a Socket.IO Redis adapter if and when the API runs more than one instance. Nearby-worker query caching remains disabled until metrics justify it and a freshness/invalidation contract is documented.

**Why:** Authentication abuse controls must work across API instances; notification retries should not depend on an in-memory process; and Socket.IO rooms need shared fan-out when horizontally scaled. Redis is not the source of truth for users, bookings, reviews, or categories—those remain in MongoDB.

**Operational rules:** Configure access control, TLS where required, persistence/availability based on queue durability needs, memory limits, eviction policy, and monitoring. Queue jobs must be idempotent and retry-bounded; permanent failures must be observable. Do not place sensitive profile or exact location data into cache keys or job payloads unless required and protected. If nearby-result caching is later enabled, use a short documented TTL and invalidate on availability, location, or category changes.

### 4.11 Hosting, operations, and environments

**Decision:** Use managed hosting for the Node API and managed MongoDB for the pilot. Choose providers based on region latency, data residency obligations, backups, restore testing, logs, monitoring, support, and total cost.

Maintain separate development, staging, and production configuration. Store secrets in the hosting provider's secret manager/environment configuration. Configure database backups and test restoration before onboarding real users. Use TLS for all public traffic. Keep production credentials and real customer data out of development fixtures.

### 4.12 Testing and quality tooling

**Decision:** Use TypeScript strict mode, ESLint, Prettier, and automated tests from the beginning.

- Unit tests: category normalization, role/ownership policies, booking state machine, rating eligibility.
- API integration tests: authentication, request validation, geo-search bounds, booking authorization, duplicate protection, and review uniqueness.
- Mobile checks: onboarding, permission denial, list/map fallback, booking refresh, and role-specific navigation on supported devices.
- Contract checks: API request/response examples remain aligned with implementation.
- Manual pilot checks: map-provider key restrictions, actual-device location accuracy, image upload behavior, background/foreground transitions, and network loss/reconnect behavior.

Choose Jest or Vitest based on the package/tooling already used by the repository. Do not install both without a concrete reason. Supertest can exercise Express endpoints without a device.

## 5. Suggested repository boundaries

The exact structure should follow the repository's existing conventions. If starting from an empty repository, a simple structure is sufficient:

```text
docs/
backend/
  src/
    config/
    middleware/
    modules/
      auth/
      categories/
      workers/
      bookings/
      reviews/
    shared/
  test/
mobile-app/
  app/
  src/
    api/
    components/
    features/
    hooks/
    types/
admin-web/
  app/
  src/
    components/
    features/
    lib/
```

Create the `admin-web` and Redis service configuration as part of the corresponding approved implementation phase. Do not create microservice folders; the MVP remains a modular monolith.

## 6. API and data design constraints

### 6.1 Core domain entities

The implementation is expected to include these conceptual records; this is a stack decision document, not the final schema/API contract:

- **User:** identity, authentication metadata, role, account status, timestamps.
- **Worker profile:** user reference, exactly one primary official category or custom skill, GeoJSON service location, availability, optional profile fields, verification state, rating summary or computed review aggregate.
- **Category:** canonical name/slug, active state, display metadata, aliases or custom-skill promotion mapping.
- **Booking:** customer and worker references, requested service snapshot, issue details, service location, status and transition history, cancellation metadata, optional agreed-price record, timestamps.
- **Review:** unique eligible booking reference, customer and worker references, rating, optional comment, moderation state, timestamps.

The exact schema, indexes, endpoint payloads, and socket event catalog belong in the later system design/API documents before implementation.

### 6.2 Custom skill behavior

- Store whether the skill is an official category or a custom skill; do not overload a category ID with free-form text.
- Normalize a search key (case and whitespace) while retaining the display name entered/approved for UI.
- A custom skill is immediately searchable as a custom skill, consistent with the product brief.
- A custom skill becomes an official category only through an explicit admin promotion; promotion must preserve historical booking labels and existing worker discoverability.
- Admin demand thresholds are configuration/product policy, not hard-coded assumptions.

### 6.3 Geospatial behavior

- Coordinates use WGS 84 longitude/latitude order in GeoJSON.
- A discovery request must have a valid center and bounded radius or a valid manually selected area.
- Server query must constrain to active, discoverable worker profiles and apply the requested service filter.
- Do not disclose more coordinate precision to a customer than the product needs. Exact job address is shared only with the selected worker when appropriate for an accepted booking.
- Add indexes from actual query patterns and verify them with explain plans and representative data.

## 7. Security, privacy, and operational baseline

- Keep all API and provider secrets out of source control and the client application.
- Apply server-side authorization for customer, worker, and admin routes.
- Hash passwords with an approved password-hashing algorithm; rate-limit login, OTP request/resend/verification, custom-skill submission, booking, review, and reporting endpoints as appropriate.
- Validate uploaded files and use private access or signed URLs for sensitive booking images.
- Use TLS, database access controls, least-privilege service credentials, backups, and tested restore procedures.
- Separate identity verification data from public profile fields. Do not collect CNIC/identity documents unless there is a defined operational/legal need and a secure retention process.
- Define deletion, retention, moderation, and support processes before public launch.
- Use dependency updates and vulnerability scanning in CI when repository setup begins.
- Document incidents and have a way to disable a compromised account, API key, category, or integration.

## 8. Cost and scale posture

The MVP should minimize fixed infrastructure, not pretend that third-party services are free. Likely variable costs include managed hosting, MongoDB, SMS OTP delivery, map/place/routing requests, image storage/delivery, and push delivery.

Before launch:

1. Estimate expected active users, searches per user, map sessions, image uploads, SMS OTP attempts, and booking notifications.
2. Check current provider pricing and usage policies.
3. Configure spending alerts and API quotas.
4. Monitor actual use by environment.
5. Review the stack only when measured cost, latency, throughput, reliability, or operational burden requires it.

Start with one modular API deployment and a managed database. Scale the API horizontally only after session/socket behavior, shared event delivery, database limits, and observability have been addressed. Do not promise sub-100ms geo queries until measured with representative data in the selected hosting region.

## 9. Alternatives comparison

| Decision area | Selected for MVP                                  | Alternative                                                 | When the alternative is preferable                                                                                       |
| ------------- | ------------------------------------------------- | ----------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| Mobile        | Expo + React Native                               | Native Android/iOS or Flutter                               | Platform-specific requirements or team expertise justify the extra implementation change                                 |
| Backend       | Node + TypeScript + Express                       | FastAPI or NestJS                                           | Python team/domain integration favors FastAPI; stronger prescribed framework conventions favor NestJS                    |
| Database      | MongoDB geospatial                                | PostgreSQL + PostGIS                                        | Relational consistency/reporting and complex joins outweigh document flexibility                                         |
| Map           | Google Maps Platform pilot candidate; OSM-compatible contracted provider evaluated as alternative | MapLibre + contracted OSM-compatible tiles, Nominatim/OSRM evaluation services, or another commercial provider | Cost, licensing, regional coverage, offline requirements, terms, or map styling make another provider a better fit |
| Realtime      | Socket.IO for booking events                      | Polling, managed realtime service                           | Polling is adequate at very low volume; managed service is preferable if operating persistent connections is undesirable |
| Queue/cache   | Redis for shared rate limits and notification queue; geo-result cache gated | Managed queue or no queue with inline processing | Provider policy, reliability, operational capacity, and measured task volume justify a different choice |
| Admin         | Next.js + TypeScript + Tailwind CSS               | Server-rendered internal tool or another web framework     | Existing company platform or team expertise reduces risk without weakening server-side authorization                    |

No alternative is universally "best"; the chosen stack optimizes for the stated MVP, team simplicity, and local discovery requirements.

## 10. Implementation sequence

1. Confirm this stack and product assumptions, especially authentication/OTP, payments exclusion, target platform, map provider/billing, and verification policy.
2. Establish TypeScript project tooling, environment configuration, API error format, validation, logging, and test runner.
3. Implement auth/roles and core user/category/worker data.
4. Implement worker geo-search and custom-skill matching; test coordinate order, radius boundaries, and unavailable profiles.
5. Build customer discovery and worker profile screens with list-first fallback and map support.
6. Implement booking creation and server-validated state transitions.
7. Add Socket.IO notifications only after REST-based booking state is durable and tested.
8. Add reviews, media uploads, and admin category/verification operations according to approved product scope.
9. Validate deployment, provider key restrictions, backups, cost alerts, privacy, and device behavior before pilot.

## 11. Decision status and revisit triggers

**Status:** Recommended baseline for the MVP; implementation should begin after product owner review.

Revisit a decision when evidence shows one of the following:

- The team has stronger existing expertise or code in another stack.
- MongoDB geo-search or data consistency requirements are not met; benchmark PostgreSQL/PostGIS before migration.
- The selected map provider lacks acceptable coverage, terms, cost, or reliability in the pilot.
- A production SMS OTP provider cannot meet delivery, privacy, reliability, and cost requirements in the target region.
- Persistent socket connections create operational issues or need multiple instances.
- Background tasks become durable business workflows that cannot safely run inline.
- Multi-skill worker profiles become a validated product requirement.
- In-app payment, escrow, or commission handling is approved as a distinct business and compliance project.

Every revisit should record the changed evidence, options evaluated, migration impact, and approval before implementation.

## 12. Architecture Decision Records

These records capture the decision for the stated MVP. "Not selected" means not chosen for this release, not technically unsuitable in every context.

### ADR-001: Cross-platform mobile client

- **Status:** Accepted.
- **Decision:** React Native with Expo, Expo Router, and TypeScript.
- **Why:** The first product needs both customer and worker mobile surfaces, location permission, maps, camera/media selection, and push capability. Expo reduces native build and device setup overhead while React Native allows native-backed UI.
- **Flutter not selected:** Flutter is a valid cross-platform option, but adds Dart and a second ecosystem without a stated team or product advantage. Reconsider if the team has materially stronger Flutter expertise or a required Flutter-only capability.
- **Native Android/iOS not selected:** Native clients offer maximum platform control but require two implementations and increase MVP delivery/maintenance effort. Reconsider if platform-specific requirements or performance constraints justify the additional cost.
- **Web/PWA not selected as the sole client:** It does not provide the intended native map/device workflow as directly; it may be added as a complementary customer discovery surface later.

### ADR-002: Administrative web application

- **Status:** Accepted.
- **Decision:** Next.js, TypeScript, and Tailwind CSS for the protected admin portal.
- **Why:** Category moderation, worker verification, and reports are review/table-oriented operations that benefit from desktop layouts and reusable web routing. Tailwind supports a responsive admin interface with a small styling surface.
- **Alternatives not selected:** Putting admin actions in the public mobile app increases privilege exposure and creates a poor review workflow. A custom server-rendered internal tool may be suitable if the team already operates one, but must preserve the same API authorization and audit requirements.
- **Security boundary:** The web UI is not a security boundary; all admin permissions are checked by the API. Privileged accounts require MFA before public launch.

### ADR-003: Backend framework and runtime

- **Status:** Accepted.
- **Decision:** Node.js LTS, TypeScript, and Express as a modular monolith.
- **Why:** The mobile and admin clients already use TypeScript; a single backend process can serve REST and Socket.IO without introducing microservice complexity. Express is intentionally small, making validation and middleware behavior explicit.
- **FastAPI not selected:** It is a strong option for a Python-first team and is not rejected on capability. This project has no stated Python-specific workload, so a separate Python runtime would increase language and contract duplication. Choose it instead if verified team expertise or a later ML/data service changes that tradeoff.
- **NestJS not selected:** Its conventions and dependency injection benefit larger teams, but add framework structure before the MVP requires it. Reconsider if the codebase/team size makes explicit Express conventions difficult to maintain.
- **Serverless not selected for the primary API:** Persistent Socket.IO connections and predictable local testing are more straightforward in a long-running service. Background tasks may still use managed services later.

### ADR-004: Geospatial persistence

- **Status:** Accepted, subject to query-plan validation.
- **Decision:** MongoDB with Mongoose, GeoJSON `Point`, and a `2dsphere` index for worker service locations.
- **Why:** Nearby search is a first-class feature and MongoDB supplies the required radius-oriented geospatial operators. Flexible profile/category metadata also fits the early product model.
- **PostgreSQL/PostGIS not selected:** PostGIS is highly capable and offers strong relational constraints and complex spatial operations. MongoDB is chosen for the MVP's simpler query shape and document model, not because PostGIS is weaker. Benchmark PostGIS if reporting, relational integrity, transactional joins, or complex geographic analysis becomes central.
- **Required validation:** Use realistic test data and `explain()` to verify intended indexes, filtering, sort behavior, and latency. If those measurements fail the product's targets, revisit the decision rather than assuming an index guarantees performance.

### ADR-005: Live booking updates

- **Status:** Accepted.
- **Decision:** Socket.IO for authenticated in-app booking events; REST remains authoritative.
- **Why:** The main realtime requirement is communicating booking request/status changes between a small set of authorized participants. Socket.IO supports rooms, acknowledgements, and reconnection behavior in the Node runtime.
- **Firebase Realtime Database/Firestore not selected:** These can provide managed realtime delivery, but would duplicate backend authorization/data semantics or require careful synchronization with the MongoDB booking source. Reconsider if operating sockets becomes more expensive than a managed service and a single authoritative data model can be maintained.
- **Polling not selected as the primary active-booking UX:** Polling is simpler and remains a fallback, but repeated requests add latency and unnecessary traffic. It can be used as a temporary or low-frequency recovery mechanism.
- **Reliability rule:** Persist a valid state transition first, then emit. On reconnect, clients fetch the current booking via REST. Multi-instance deployment requires a shared Socket.IO adapter before scaling.

### ADR-006: Redis for shared operational state and jobs

- **Status:** Accepted with bounded MVP scope.
- **Decision:** Redis supports distributed rate-limit counters and BullMQ notification jobs; add the Socket.IO Redis adapter when multiple API instances are deployed.
- **Why:** These uses need shared state or retries that must survive API process changes. Nearby search results are not initially cached because availability/location freshness and invalidation are correctness-sensitive.
- **Alternatives not selected:** In-process counters/queues fail across instances and lose volatile work on restart. A separate message broker such as RabbitMQ is not justified for the initial job volume and would add operational setup.
- **Boundary:** MongoDB remains the source of truth. Redis eviction/outage must not erase bookings or reviews. Queue jobs are idempotent, retry-bounded, observable, and contain minimum necessary personal data.

### ADR-007: Maps, geocoding, and routing providers

- **Status:** Phased; production provider requires a launch-time cost/coverage check.
- **Decision:** Use Mapbox for current map development/testing and `expo-location` for foreground device location. Select search, geocoding, and directions only where a specific product requirement needs them. Keep worker matching in MongoDB.
- **Google Maps Platform strengths:** Integrated SDKs and mature map/place/routing offerings. Tradeoffs are billing, API key management, vendor terms, and potential usage costs.
- **OSM/Nominatim/OSRM strengths:** Open map data and flexible self-hosting/provider choices can reduce vendor lock-in and may fit a constrained budget. Tradeoffs include tile/geocoder/routing operations, coverage and quality variation, attribution/licensing, and service-specific limits.
- **Public endpoint constraint:** Public Nominatim, community tile servers, and the OSRM demo service are not assumed to be unlimited, production-backed services. Use them only within their published policies for evaluation; production requires an explicitly suitable provider or self-hosting.
- **Rejection rationale:** No provider is rejected universally. The project will not use multiple providers or build a generic routing abstraction until a measured cost, coverage, or reliability requirement justifies it.

### ADR-008: Image/media storage

- **Status:** Accepted, subject to privacy and regional review.
- **Decision:** Cloudinary for portfolio images and optional booking issue photos; MongoDB stores asset references and metadata only.
- **Why:** Managed image upload/delivery and transformation reduce application operations and avoid binary data in the primary database.
- **Alternatives not selected:** Local API filesystem storage is not durable or shareable across horizontally scaled instances. Direct general-purpose object storage remains viable if Cloudinary pricing, privacy, or region requirements do not meet launch needs.
- **Access distinction:** Portfolio media may be public by design. Booking issue images are private to authorized booking participants/support. Use server-authorized upload flows and defined deletion/retention.

### ADR-009: Authentication and phone ownership

- **Status:** Accepted, provider procurement required before production.
- **Decision:** JWT access tokens with short expiry plus rotating, revocable refresh tokens; bcrypt for password credentials; backend-managed OTP for phone ownership verification; Expo SecureStore for mobile credentials.
- **Why:** This separates short-lived API authorization from long-lived mobile sessions and permits server-side revocation/reuse detection. Backend-managed OTP allows the Expo Go client to verify phone ownership without native Firebase modules.
- **Alternatives not selected:** Long-lived access tokens increase impact of theft. Plaintext or reversible passwords are prohibited. Self-hosted SMS delivery without a suitable provider is not reliable enough for production.
- **Limits:** Phone OTP does not verify a person's legal identity, trade skill, or trustworthiness. Identity/KYC review is a separate policy and data-protection process.
- **Launch gate:** Select and configure a real SMS provider, implement API-side registration/login/OTP limits, test delivery and abuse controls in the target region, and document account recovery before pilot. The development mock is not production-ready and production startup rejects it.
