# Folder Structure and Phased Roadmap

## 1. Purpose

This document defines the repository layout, coding conventions, Git workflow, API envelope, and five-phase execution plan. It prevents implementation from starting in disconnected folders or adding infrastructure ahead of validated requirements.

## 2. Repository structure

The MVP is a modular monolith and three applications:

```text
service-finder/
├── docs/
│   ├── 01-PRODUCT-VISION-AND-BRD.md
│   ├── 02-TECH-STACK-DECISION-RECORD.md
│   ├── 03-FEATURES-AND-FUNCTIONAL-SPEC.md
│   ├── 04-SYSTEM-ARCHITECTURE-AND-DATA-FLOW.md
│   ├── 05-DATABASE-SCHEMA-AND-INDEXING.md
│   ├── 06-REST-API-SPECIFICATION.md
│   ├── 07-REALTIME-WEBSOCKET-SPEC.md
│   ├── 08-STATE-MACHINES-AND-BUSINESS-RULES.md
│   ├── 09-UI-UX-SCREEN-FLOWS-AND-WIREFRAMES.md
│   ├── 10-SECURITY-VALIDATION-AND-ERROR-HANDLING.md
│   ├── 11-TESTING-QA-AND-DEPLOYMENT-GUIDE.md
│   └── 12-FOLDER-STRUCTURE-AND-PHASED-ROADMAP.md
├── backend/
│   ├── src/
│   │   ├── app.ts
│   │   ├── server.ts
│   │   ├── config/
│   │   │   ├── env.ts
│   │   │   ├── mongo.ts
│   │   │   ├── redis.ts
│   │   │   ├── socket.ts
│   │   │   └── providers.ts
│   │   ├── middleware/
│   │   │   ├── auth.ts
│   │   │   ├── admin.ts
│   │   │   ├── validate.ts
│   │   │   ├── rate-limit.ts
│   │   │   ├── errors.ts
│   │   │   └── request-context.ts
│   │   ├── modules/
│   │   │   ├── auth/
│   │   │   │   ├── auth.controller.ts
│   │   │   │   ├── auth.service.ts
│   │   │   │   ├── auth.routes.ts
│   │   │   │   ├── auth.schemas.ts
│   │   │   │   └── auth.test.ts
│   │   │   ├── users/
│   │   │   ├── categories/
│   │   │   ├── workers/
│   │   │   ├── bookings/
│   │   │   ├── reviews/
│   │   │   ├── notifications/
│   │   │   ├── uploads/
│   │   │   ├── reports/
│   │   │   └── admin/
│   │   ├── models/
│   │   │   ├── user.model.ts
│   │   │   ├── worker-profile.model.ts
│   │   │   ├── category.model.ts
│   │   │   ├── booking.model.ts
│   │   │   ├── review.model.ts
│   │   │   ├── notification.model.ts
│   │   │   └── audit-log.model.ts
│   │   ├── domain/
│   │   │   ├── booking-state.ts
│   │   │   ├── verification-state.ts
│   │   │   ├── worker-skill.ts
│   │   │   ├── review-eligibility.ts
│   │   │   └── authorization.ts
│   │   ├── jobs/
│   │   │   ├── notification.queue.ts
│   │   │   ├── notification.worker.ts
│   │   │   └── booking-expiry.worker.ts
│   │   ├── providers/
│   │   │   ├── media.provider.ts
│   │   │   ├── push.provider.ts
│   │   │   └── map.provider.ts
│   │   ├── shared/
│   │   │   ├── api-error.ts
│   │   │   ├── response.ts
│   │   │   ├── logger.ts
│   │   │   ├── constants.ts
│   │   │   ├── phone.ts
│   │   │   └── object-id.ts
│   │   └── types/
│   ├── migrations/
│   │   ├── 001-create-indexes.ts
│   │   ├── 002-backfill-normalized-skills.ts
│   │   └── migration-manifest.ts
│   ├── test/
│   │   ├── setup/
│   │   ├── fixtures/
│   │   └── integration/
│   ├── Dockerfile
│   ├── package.json
│   ├── tsconfig.json
│   └── .env.example
├── mobile-app/
│   ├── app/
│   │   ├── _layout.tsx
│   │   ├── index.tsx
│   │   ├── (auth)/
│   │   ├── (customer)/
│   │   ├── (worker)/
│   │   ├── booking/
│   │   └── modals/
│   ├── src/
│   │   ├── api/
│   │   ├── components/
│   │   │   ├── map/
│   │   │   ├── worker/
│   │   │   ├── booking/
│   │   │   └── common/
│   │   ├── features/
│   │   │   ├── auth/
│   │   │   ├── discovery/
│   │   │   ├── workers/
│   │   │   ├── bookings/
│   │   │   └── reviews/
│   │   ├── hooks/
│   │   ├── providers/
│   │   ├── store/
│   │   ├── types/
│   │   ├── utils/
│   │   └── theme/
│   ├── assets/
│   ├── app.json
│   ├── package.json
│   ├── tsconfig.json
│   └── .env.example
├── admin-web/
│   ├── app/
│   │   ├── layout.tsx
│   │   ├── login/
│   │   ├── dashboard/
│   │   ├── categories/
│   │   ├── workers/
│   │   ├── reports/
│   │   ├── reviews/
│   │   ├── audit/
│   │   └── metrics/
│   ├── src/
│   │   ├── components/
│   │   ├── features/
│   │   ├── lib/
│   │   └── types/
│   ├── public/
│   ├── package.json
│   ├── tsconfig.json
│   └── .env.example
├── docker-compose.yml
├── docker-compose.override.yml
├── .github/
│   └── workflows/
│       ├── ci.yml
│       ├── backend-deploy.yml
│       └── web-deploy.yml
├── package.json
├── eslint.config.mjs
├── prettier.config.mjs
└── README.md
```

Do not create microservice directories or a shared monorepo package unless implementation starts from a workspace framework. The modular monolith is the initial deployment unit.

## 3. Backend module boundaries

Each module should contain:

- route definitions;
- Zod schemas;
- controller adapters;
- domain/application service;
- repository/model interaction;
- module tests.

Suggested module dependencies:

- `auth` owns OTP registration, password login, refresh, and session management.
- `users` owns private account operations.
- `categories` owns official/custom skill taxonomy.
- `workers` owns worker profile, skill, location, availability.
- `bookings` owns booking creation/transitions.
- `reviews` owns review eligibility and aggregate update.
- `notifications` owns notification/outbox/inbox.
- `uploads` owns provider signed upload authorization.
- `reports` owns report cases.
- `admin` owns privileged decisions and audit integration.

Cross-module calls should use explicit services/interfaces, not direct HTTP calls. Models may be shared for persistence, but domain rules remain in named domain functions.

## 4. API response envelope

Success:

```json
{
  "success": true,
  "message": "Operation completed.",
  "data": {},
  "meta": {
    "requestId": "req_example"
  }
}
```

Error:

```json
{
  "success": false,
  "message": "The request could not be completed.",
  "data": null,
  "error": {
    "code": "ERR_BOOKING_002",
    "fieldErrors": [],
    "details": {}
  },
  "meta": {
    "requestId": "req_example"
  }
}
```

Rules:

- `204` may contain no body;
- `data` is absent or `null` consistently by endpoint contract;
- pagination metadata is optional;
- field errors contain field/code/message;
- details is not used for internal exceptions/secrets;
- unknown errors map to `ERR_INTERNAL`.

## 5. Naming conventions

### 5.1 Files

- Backend: kebab-case file names (`booking-state.ts`);
- React components: PascalCase (`WorkerCard.tsx`);
- Expo routes: lowercase and Expo Router conventions;
- test adjacent to implementation or in test/module mirrors;
- database Mongoose models: `<entity>.model.ts`.

### 5.2 Code symbols

- classes/interfaces: PascalCase;
- variables/functions: camelCase;
- constants: UPPER_SNAKE_CASE;
- API route names: plural REST nouns;
- error codes: `ERR_<DOMAIN>_<CONDITION>`;
- enum values: `UPPER_SNAKE_CASE`;
- Boolean fields: `is`, `has`, or `can` prefixed where practical.

### 5.3 Database

- collection names: plural lowercase (`workerprofiles`);
- Mongo fields: camelCase;
- ObjectId reference field names: `<entity>Id`;
- status fields: explicit enums;
- timestamp fields: `createdAt`, `updatedAt`, `deletedAt` only if applicable.

## 6. Coding standards

- TypeScript strict mode enabled in backend/mobile/admin.
- No `any`; use unknown and type guards.
- No forced casts used to bypass validation.
- Zod schemas are the public boundary but domain functions repeat critical invariants.
- Controller: auth/validation/response adaptation; no complex state machine logic.
- Service: domain state and authorization.
- Repository/model: persistence only.
- Routes: middleware, validation, controller call.
- Every external provider call behind an interface/adaptor.
- Every async mutation has a timeout and bounded retry.
- No secrets in source or public bundle.
- Structured logs and request correlation.
- Comments explain non-obvious invariants, not obvious code.
- Prefer small pure functions for states, normalization, and eligibility.

### 6.1 Error handling

- domain errors include stable code/category;
- centralized Express error middleware maps errors;
- external provider failures map to `502` or `503`;
- database duplicate/validation/transaction conflicts map to stable 409/422/500 classes;
- no raw stack/DB error in HTTP response;
- logs include request ID and sanitized actor/resource context.

### 6.2 Environment configuration

- validate environment variables at startup;
- no fallback to production secret in development;
- separate MongoDB/Redis/provider credentials;
- public map key is client-visible and restricted;
- provider API secrets stay server-only.

## 7. Git and branching workflow

### 7.1 Branches

- `main`: production;
- `dev`: integration;
- `feature/<ticket>-<short-name>`;
- `fix/<ticket>-<short-name>`;
- `docs/<short-name>`;
- `release/<version>`.

Hotfix branches branch from `main` and merge back to `main` and `dev`.

### 7.2 Pull requests

Every PR contains:

- purpose and linked issue/ticket;
- docs/API/schema impact;
- test evidence;
- migration and environment changes;
- security/privilege impact;
- rollback plan for deployment-affecting changes.

Main/dev require reviewed, passing CI and no unresolved merge conflicts.

### 7.3 Commit convention

Use Conventional Commits:

```text
feat(bookings): add atomic status transition
fix(auth): revoke refresh token family on reuse
docs(api): add custom skill routes
test(reviews): cover duplicate booking review
chore(ci): add mongo replica-set service
```

### 7.4 Commit rules

- small coherent commits;
- no generated secrets or `.env`;
- no application code in documentation-only PR unless explicitly linked;
- no force-push to protected branches;
- include required Copilot/AI attribution only when creating commits and the repository policy requires it.

## 8. Monorepo package tooling

Use a root package only for shared scripts and CI if the team chooses npm/pnpm workspaces. Recommended package scripts:

```json
{
  "scripts": {
    "format:check": "prettier --check .",
    "lint": "eslint .",
    "typecheck": "npm run typecheck --workspaces --if-present",
    "test": "npm run test --workspaces --if-present",
    "backend:dev": "npm run dev --workspace backend",
    "mobile:start": "npm run start --workspace mobile-app",
    "admin:dev": "npm run dev --workspace admin-web"
  }
}
```

Workspace configuration is not a reason to share business implementations between mobile/admin/backend in an unsafe way. API types/contracts may be generated or imported from a versioned contract package only if the build guarantees it cannot contain server secrets.

## 9. Five-phase execution roadmap

### Phase 0: Pre-development and setup

**Goal:** repository, tools, contract, infrastructure, and release process ready.

Deliverables:

- protected Git branches and CI;
- `/docs` suite reviewed;
- TypeScript strict configuration;
- ESLint/Prettier/format scripts;
- Docker Compose MongoDB replica set and Redis;
- backend health endpoint;
- environment schema and `.env.example`;
- error envelope/catalog;
- request logging/correlation;
- test databases and provider mocks.

Exit criteria:

- `docker compose up` starts database/cache/backend;
- `/health`/readiness responds;
- CI runs format/lint/typecheck/unit tests;
- no secrets or production data in repository;
- all unresolved product assumptions are assigned.

Estimated duration: 3–5 engineering days, adjusted for team/CI environment.

### Phase 1: Core backend and geo-search MVP

**Goal:** auth, worker profile, categories/custom skill, worker discovery.

Deliverables:

- User/auth/JWT/refresh/backend-managed OTP integration;
- worker profile and availability/location;
- official category/custom skill engine;
- geospatial MongoDB query and indexes;
- list-only discovery fallback;
- public/profile authorization;
- unit/integration/API tests.

Exit criteria:

- customer and worker can authenticate;
- a worker can publish one official/custom skill;
- Barber custom skill appears in search immediately;
- unavailable/suspended profiles excluded;
- `$geoNear`/2dsphere query validated;
- role and profile authorization tested.

Estimated duration: 2–3 weeks for a small team.

### Phase 2: Mobile core UI and booking creation

**Goal:** customer and worker mobile journeys from discovery to booking.

Deliverables:

- Expo Router auth/customer/worker navigation;
- search chips/category/search/map/list;
- location permission/manual pin flow;
- worker profile/portfolio viewer;
- booking create/preview/detail;
- booking history;
- loading/empty/error/offline states;
- accessibility baseline.

Exit criteria:

- Android devices pass map/list smoke test;
- booking request returns persisted PENDING;
- worker sees assigned request;
- double-tap/idempotency does not duplicate;
- mobile secrets and private location display verified.

Estimated duration: 2–3 weeks.

### Phase 3: Real-time booking lifecycle

**Goal:** server-authoritative accepted-to-completed journey and notification recovery.

Deliverables:

- booking state/domain transition;
- accept/reject/cancel/expiry;
- Socket.IO rooms/events;
- Redis BullMQ notification jobs;
- reconnect reconciliation;
- push notification provider integration;
- race/expiry/concurrency tests.

Exit criteria:

- every transition passes ownership/status/version matrix;
- both parties see the same persisted status;
- Socket loss is repaired by REST;
- duplicate queue jobs do not change state twice;
- no live GPS transmitted.

Estimated duration: 1–2 weeks.

### Phase 4: Trust, media, and admin operations

**Goal:** ratings, portfolio, verification, moderation, and category promotion.

Deliverables:

- Cloudinary signed upload flow;
- portfolio gallery;
- review create/list/hide/restore;
- rating aggregate recalculation;
- Next.js admin portal;
- custom category promotion/merge;
- verification/report/audit flows;
- MFA privileged session.

Exit criteria:

- review only after completion and once per booking;
- hidden review excluded from aggregate;
- custom Barber category promotion is audited and reversible/mapped;
- private issue photos remain restricted;
- admin role cannot be created by public signup.

Estimated duration: 2–3 weeks.

### Phase 5: Hardening, launch, and pilot

**Goal:** operational reliability and controlled Nawabshah pilot.

Deliverables:

- load/security/concurrency tests;
- Redis/Socket scaling decision;
- backup/restore;
- provider cost/quota verification;
- privacy retention deletion;
- staged deployment;
- runbook/incident/rollback;
- app store/play release assets if approved.

Exit criteria:

- production launch checklist complete;
- pilot support owner assigned;
- no critical/high unresolved security findings;
- acceptance matrix passes;
- metrics/logging and alerts active;
- pilot rollback test complete.

Estimated duration: 2–3 weeks, plus external provider/store review lead time.

## 10. Phase dependencies

```mermaid
flowchart LR
    P0[Phase 0: Setup] --> P1[Phase 1: Backend and Geo]
    P1 --> P2[Phase 2: Mobile Core]
    P1 --> P3[Phase 3: Realtime]
    P2 --> P3
    P3 --> P4[Phase 4: Trust and Admin]
    P4 --> P5[Phase 5: Hardening and Pilot]
```

Work may overlap only when dependencies are stable. No Booking UI/Socket implementation should begin before status and API contracts are approved. No admin promotion UI should begin before category promotion API/audit schema is implemented.

## 11. Definition of done

A feature is not done until:

- documented behavior and acceptance criteria exist;
- API/client types match;
- unit and integration tests cover the edge case;
- authorization is server tested;
- loading/empty/error/offline states exist;
- no sensitive field leaks;
- migration/index impact is documented;
- observability and alerting are defined;
- review/QA approves.

## 12. Scope-change process

Scope changes require:

1. product owner decision;
2. privacy/security impact review;
3. updated BRD/features/API/schema/socket/UI docs;
4. migration/contract compatibility plan;
5. test and roadmap impact;
6. approval before code.

No direct implementation of payments, multi-skill profiles, live GPS, chat, bidding, or AI triage is part of the roadmap without this process.
