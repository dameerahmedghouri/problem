ana mo biel connect kar dea usb sa ab tum emualter on akr akmara mobela ma app chalaon sampe 

# Testing, QA, and Deployment Guide

## 1. Purpose

This document specifies unit, integration, API, mobile, security, concurrency, and deployment validation required before pilot. It includes Docker Compose for local development, GitHub Actions CI, environment variables, and production readiness checks.

## 2. Test strategy

### 2.1 Test levels

| Level       | Scope                                                                                           | Tools                                            |
| ----------- | ----------------------------------------------------------------------------------------------- | ------------------------------------------------ |
| Unit        | normalization, schema invariants, state transition, role helpers, price/coordinate/review rules | Jest or Vitest                                   |
| Integration | Mongoose models, MongoDB transactions, Redis adapters/limits, provider mocks                    | Jest/Vitest                                      |
| API         | full HTTP stack, auth, role, validation, idempotency, error envelope                            | Jest + Supertest                                 |
| Socket      | handshake, rooms, reconnection, event dedupe, stale state                                       | Socket.IO test client                            |
| Mobile      | Expo navigation, permission denial, offline, map/list, booking UX                               | Jest/Testing Library + device smoke tests        |
| End-to-end  | customer discovery through booking/review                                                       | staging devices plus deterministic test accounts |
| Security    | auth abuse, RBAC, file validation, CORS, injection, secret scan                                 | OWASP test cases, npm audit/dependency scanner   |

Jest and Vitest are alternatives; do not install both as competing runners. Supertest covers Express HTTP behavior. A real MongoDB/Redis test instance is required for transaction/geospatial tests; mocks are insufficient.

## 3. Test environment

The test environment must provide:

- isolated MongoDB replica set or managed test cluster;
- isolated Redis database;
- mocked OTP provider for automated tests and local registration smoke tests; production SMS delivery tests before pilot;
- fake/recorded Cloudinary or provider abstraction;
- fake push provider;
- fake map/geocoding provider or mock map adapter;
- deterministic clocks;
- seeded categories, users, profiles, and bookings;
- no production API keys/customer data.

Clock injection is required for OTP challenge expiry/resend, booking expiry, JWT expiry, notification retry, and TTL tests. The development mock does not deliver SMS; exercise the configured production provider in a controlled staging environment before pilot.

## 4. Unit test matrix

### 4.1 Authentication

- phone/email normalization;
- password hash compare;
- JWT claims and expiry;
- refresh rotation;
- refresh reuse revocation;
- registration OTP challenge expiry, one-time consumption, incorrect-attempt limit, resend cooldown, and Redis outage;
- account role/active status.

### 4.2 Custom skill and category

- whitespace/case/unicode normalized key;
- custom text no official category;
- exactly one skill;
- official category cross-field valid;
- promoted category preserves custom text;
- duplicate slug/alias detection;
- promotion idempotency.

### 4.3 Geo

- `[longitude, latitude]` conversion;
- longitude/latitude bounds;
- radius allowlist;
- exclude outside radius;
- unavailable/profile/suspended filtering;
- cursor tie-break;
- public response projection excludes private fields.

### 4.4 Booking

- PENDING creation;
- legal and illegal transitions;
- terminal state immutability;
- status version increment;
- accept/reject ownership;
- customer/worker cancellation;
- expiry only in PENDING;
- completion once;
- idempotency duplicate/different payload.

### 4.5 Review

- pre-completion rejected;
- wrong customer rejected;
- rating integer 1–5;
- comment length;
- unique booking index;
- public aggregate published-only;
- hide/restore aggregate recalculation.

### 4.6 Media

- MIME/size/type allowlist;
- asset ownership;
- private issue photo cannot be public;
- orphan upload cleanup;
- confirm/delete state.

## 5. API integration test matrix

Test each endpoint in [06-REST-API-SPECIFICATION.md](./06-REST-API-SPECIFICATION.md) for:

- missing/expired/malformed JWT;
- wrong role;
- suspended/deactivated account;
- cross-resource actor;
- invalid JSON/field;
- `400/401/403/404/409/422/429/500/502/503` paths where applicable;
- stable error code and redacted response;
- request ID.

Critical scenarios:

| Scenario                                             | Expected                                                                |
| ---------------------------------------------------- | ----------------------------------------------------------------------- |
| Register public Admin role                           | `403`                                                                 |
| Customer reads other customer booking                | `403/404` as privacy policy                                           |
| Worker accepts booking assigned to another worker    | `403`                                                                 |
| Worker accepts stale PENDING status                  | `409`                                                                 |
| Concurrent accept requests                           | one success, one conflict                                               |
| Customer retries create with same key/body           | existing booking, no duplicate                                          |
| Customer retries create with same key/different body | `409`                                                                 |
| Complete booking twice                               | second is current-state success or conflict, no duplicate job/count     |
| Review duplicate                                     | unique conflict                                                         |
| Suspended worker published profile                   | excluded from discovery                                                 |
| Custom `Barber` search before promotion            | result found as CUSTOM                                                  |
| Promote Barber                                       | profile remains and becomes searchable via official and custom mappings |
| Hidden review                                        | excluded from public review and aggregate                               |

## 6. Socket tests

- valid customer/worker handshake;
- invalid/expired/revoked JWT rejected;
- customer cannot join another customer's room;
- worker cannot join another worker's booking;
- arbitrary room join ignored/rejected;
- no client can emit state/status mutation;
- duplicate event ID produces one UI update;
- stale status version ignored;
- reconnect returns REST current status;
- Redis/Socket adapter test across two API nodes;
- account suspension disconnects/requires reauth.

## 7. Concurrency tests

Use multiple processes/threads in staging/test:

1. simultaneous booking accept/reject;
2. simultaneous customer/worker cancellation;
3. duplicate review insert;
4. duplicate booking key;
5. completion plus review submission;
6. category promotion plus worker profile skill update;
7. availability/location update plus discovery query;
8. notification enqueue duplicate/crash recovery;
9. review hide/restore plus aggregate recalculation;
10. booking expiry plus accept action.

Assertions require exactly one winning state change, no duplicate aggregate/outbox rows, and current-state conflict returned to losers.

## 8. Mobile QA matrix

### 8.1 Devices

- Android 10–latest for supported target range;
- at least low/mid-range Android device;
- 5-inch and large display;
- portrait only in MVP unless product approves landscape;
- light/physical device permissions;
- app foreground/background/terminated states.

### 8.1.1 Run on a connected Android phone

With the phone connected and authorized in ADB, run these commands from the repository root. Start the project in Expo Go mode; these commands do not build or install a custom native client:

```bash
adb devices
adb reverse tcp:3000 tcp:3000
adb reverse tcp:8081 tcp:8081
cd mobile-app
EXPO_PUBLIC_API_URL=http://127.0.0.1:3000/api/v1 npx expo start --localhost --android
```

Start the backend on port `3000` first. The backend must use the development-only mock OTP provider for local registration; it does not send SMS.

### 8.2 Functional scenarios

- no location permission;
- location granted then denied while screen open;
- GPS unavailable;
- manual map pin;
- map tile failure;
- list/map switching;
- no network/disconnect mid mutation;
- reconnect;
- app killed/reopened while socket disconnected;
- one-tap submit/double tap;
- image upload and retry;
- secure storage unavailable;
- phone formatting, password strength, OTP resend cooldown, and rate-limit feedback;
- worker availability toggle;
- custom skill profile;
- category promotion existing profile.

### 8.3 UI checks

- 44 px touch targets;
- text scale;
- RTL/Urdu layout if translations enabled;
- terminal status no ambiguous color;
- skeleton/empty/error/offline states;
- no layout overflow on 360 px width;
- no private exact location in public profile;
- no secrets in screenshots/logcat.

## 9. Security QA

- run npm/dependency vulnerability check;
- secret scanner against Git history and working tree;
- JWT expiry/reuse tests;
- MFA admin enforcement;
- CORS and CSRF tests;
- file upload polyglot/oversize/mime tests;
- content rendering XSS tests;
- noSQL injection payload test;
- booking/status/review authorization tests;
- rate-limit Redis outage test;
- geo-spoof/projection test;
- private media signed URL expiry test;
- audit append/immutable behavior test;
- provider key restriction test.

All security findings are assigned severity and owner, reproduced safely, and retested after fix.

## 10. Observability

Log structured JSON fields:

- `timestamp`;
- `requestId`;
- `method/path` or socket event;
- `actorIdHash` or actor ID for authorized server logs;
- `role`;
- `statusCode/errorCode`;
- `durationMs`;
- `bookingIdHash` for correlation if needed;
- `providerCode` for sanitized provider outcomes.

Never log passwords, OTP codes, raw refresh/access tokens, exact private issue location, private media URLs, or KYC evidence.

Dashboards:

- API latency/error rate;
- OTP provider delivery failure/quota and auth abuse;
- MongoDB geospatial query plans/latency;
- booking funnel and illegal-transition attempts;
- socket connect/reconnect/fan-out;
- queue backlog/retry/dead-letter;
- notification delivery success;
- upload/provider failure;
- map/geocoding usage/cost.

## 11. Local Docker Compose

Use `backend/.env.example` as the environment template. MongoDB Atlas is the primary database; local Compose starts Redis and the API, which reads its Atlas connection URI from `backend/.env`.

```yaml
services:
  redis:
    image: redis:7-alpine
    command: ["redis-server", "--appendonly", "yes"]
    ports:
      - "6379:6379"
    volumes:
      - redis_data:/data
    healthcheck:
      test: ["CMD", "redis-cli", "ping"]
      interval: 10s
      timeout: 5s
      retries: 10

  backend:
    build:
      context: ./backend
    env_file:
      - ./backend/.env
    environment:
      REDIS_URL: redis://redis:6379
      REDIS_TLS: "false"
    ports:
      - "3000:3000"
    depends_on:
      redis:
        condition: service_healthy

volumes:
  redis_data:
```

Local commands:

```bash
cp backend/.env.example backend/.env
# Set MONGODB_URI and provide development JWT keys.
docker compose up -d redis
docker compose up --build backend
curl http://localhost:3000/health
curl http://localhost:3000/ready
```

The backend Docker image should run a non-root user, use a read-only root filesystem where possible, avoid `.env` in the image, and expose only the required port. `/ready` reports unavailable until both Atlas and Redis are connected.

## 12. Environment variables

Copy `backend/.env.example` to `backend/.env` and keep the actual `.env` out of Git.

```dotenv
# Environment
NODE_ENV=development
PORT=3000
API_BASE_URL=http://localhost:3000
SOCKET_PATH=/socket.io
LOG_LEVEL=info

# MongoDB Atlas
MONGODB_URI=mongodb+srv://<username>:<password>@<cluster-host>/<database>?retryWrites=true&w=majority

# Redis
REDIS_URL=redis://redis:6379
REDIS_TLS=false

# JWT
JWT_ACCESS_SECRET=replace_with_long_random_development_secret
JWT_REFRESH_SECRET=replace_with_long_random_development_secret
JWT_ISSUER=service-finder
JWT_AUDIENCE=service-finder-mobile-admin
JWT_ACCESS_TTL_SECONDS=900
JWT_REFRESH_TTL_SECONDS=2592000

# Password
BCRYPT_COST=12

# Phone OTP (development only; production rejects OTP_PROVIDER=mock)
OTP_PROVIDER=mock
OTP_MOCK_CODE=000000
OTP_HASH_SECRET=replace_with_a_random_32_character_secret
OTP_TTL_SECONDS=300
OTP_MAX_ATTEMPTS=5
OTP_RESEND_COOLDOWN_SECONDS=60
OTP_RATE_LIMIT_COUNT=5
OTP_RATE_LIMIT_WINDOW_SECONDS=3600

# Media
MEDIA_PROVIDER=cloudinary
CLOUDINARY_CLOUD_NAME=
CLOUDINARY_API_KEY=
CLOUDINARY_API_SECRET=
CLOUDINARY_UPLOAD_PRESET=
UPLOAD_MAX_BYTES=5242880

# Maps
MAP_PROVIDER=mapbox
GOOGLE_MAPS_ANDROID_API_KEY=
GOOGLE_PLACES_API_KEY=
GOOGLE_GEOCODING_API_KEY=
GOOGLE_ROUTES_API_KEY=
MAPBOX_ACCESS_TOKEN=
MAP_KEY_RESTRICTIONS=
MAP_USAGE_QUOTA_DAILY=

# Push
PUSH_PROVIDER=fcm
PUSH_PROVIDER_CREDENTIALS=

# Booking
BOOKING_PENDING_EXPIRY_SECONDS=86400
BOOKING_SCHEDULE_MAX_DAYS=90
CUSTOM_SKILL_PROMOTION_ENABLED=false

# Rate limiting
RATE_LIMIT_REDIS_PREFIX=service-finder:ratelimit
REGISTRATION_LIMIT_COUNT=10
REGISTRATION_LIMIT_WINDOW_SECONDS=3600

# Admin
ADMIN_MFA_REQUIRED=true
ADMIN_SESSION_TTL_SECONDS=3600

# CORS
CORS_ALLOWED_ORIGINS=http://localhost:8081,http://localhost:3001
```

Mobile `.env.example`:

```dotenv
EXPO_PUBLIC_API_URL=http://localhost:3000/api/v1
EXPO_PUBLIC_SOCKET_URL=http://localhost:3000
EXPO_PUBLIC_ENVIRONMENT=development
```

Never put server secrets or provider credentials behind `EXPO_PUBLIC_`. Admin `.env.example` contains server-only session/MFA/API configuration and is not served to browser source.

## 13. CI pipeline

GitHub Actions should run on pull request and protected branch push.

```yaml
name: ci

on:
  pull_request:
  push:
    branches: [main, dev]

jobs:
  backend:
    runs-on: ubuntu-latest
    services:
      mongodb:
        image: mongo:7
        ports:
          - 27017:27017
      redis:
        image: redis:7
        ports:
          - 6379:6379
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 20
          cache: npm
      - run: npm ci
      - run: npm run format:check
      - run: npm run lint
      - run: npm run typecheck
      - run: npm test -- --runInBand
      - run: npm run test:integration

  secret-and-security:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - run: npx secretlint .
      - run: npm audit --omit=dev
      - run: docker build -t service-finder-api ./backend
```

Mobile/admin CI should separately:

- install;
- format/lint/typecheck;
- run unit/component tests;
- run Expo config/export or web build;
- run accessibility/component tests where available.

Branch protection requires CI success. Build artifacts and test secrets must be uploaded only as configured and never include environment credentials.

## 14. Deployment phases

### 14.1 Staging

- separate MongoDB/Redis providers;
- replica-set support;
- HTTPS and restricted CORS;
- Production SMS provider staging test and delivery/rate-limit checks;
- restricted map/provider budgets;
- managed signed-upload credentials;
- seed synthetic workers/bookings;
- staging-only push tokens;
- database backup/restore test;
- two-node Socket.IO test if scaling.

### 14.2 Production

- minimum two API instances only after Redis Socket adapter and load testing;
- HTTPS at load balancer/CDN;
- private MongoDB/Redis network;
- TLS, VPC/firewall, and least-privilege credentials;
- rolling deployment and health/readiness probes;
- queue worker separated or managed as deployment service;
- provider budget alerts;
- log aggregation and redaction;
- backup encryption and tested restoration;
- incident/rollback plan.

## 15. Database migration and rollout

1. backup database;
2. deploy backward-compatible schema code;
3. run dry-run migration;
4. backfill normalized fields;
5. build normal indexes;
6. build geospatial/text/unique indexes in controlled windows;
7. verify index manifest;
8. run transaction/integrity check;
9. deploy API;
10. smoke test geospatial and booking flows;
11. monitor and rollback application, not blindly delete migrations.

Never make a migration depend on an external provider call.

## 16. Production launch checklist

- [ ] `.env` secrets are set only in secret manager/provider console.
- [ ] MongoDB replica set and transaction support confirmed.
- [ ] MongoDB backup/restore tested.
- [ ] Redis auth/TLS/persistence/eviction configured.
- [ ] JWT and refresh key rotation procedure documented.
- [ ] A real SMS OTP provider is configured and delivery/rate limits are tested in the target region.
- [ ] Phone/password launch mode and account recovery approved.
- [ ] Map key restrictions and budget alerts enabled.
- [ ] Provider terms/attribution verified.
- [ ] list fallback tested if map unavailable.
- [ ] Cloudinary/private media retention configured.
- [ ] admin MFA and audit logging enabled.
- [ ] custom skill/verification gate confirmed.
- [ ] booking expiry timeout and cancellation policy configured.
- [ ] payment claims do not imply in-app payment.
- [ ] privacy notice/data retention/deletion process approved.
- [ ] CORS/CSRF/TLS security headers validated.
- [ ] queue retry/dead-letter and notification crash recovery tested.
- [ ] state race tests pass.
- [ ] staged device smoke test passes.
- [ ] rollback and incident contacts documented.

## 17. Pilot rollback

Rollback trigger examples:

- booking/worker profile data corruption;
- wrong role or cross-user data exposure;
- payment or cancellation misinformation;
- provider outage with no fallback;
- geospatial query overload;
- queue backlog or notification storm;
- auth refresh reuse defect.

Rollback process:

1. stop unsafe deploy/traffic;
2. preserve database/audit evidence;
3. revert application binary;
4. do not run destructive schema reverse migration without review;
5. restore read-only mode if write operations are unsafe;
6. revoke affected tokens/keys;
7. notify operations/users through approved channels;
8. root-cause, retest, and document.
