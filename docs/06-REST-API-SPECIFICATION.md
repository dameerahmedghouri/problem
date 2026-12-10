# REST API Specification

## 1. API conventions

- **Base URL:** `https://<host>/api/v1`
- **Date format:** UTC ISO 8601, for example `2026-12-05T08:00:00.000Z`
- **Identifier format:** MongoDB ObjectId serialized as a 24-character string
- **Content type:** `application/json`; multipart/media endpoints use `multipart/form-data` or signed-upload fields described below
- **Authentication:** Bearer access JWT in `Authorization: Bearer <access_token>`
- **Idempotency:** Mutation endpoints that create a resource accept `Idempotency-Key: <opaque-key>`, especially bookings
- **Pagination:** `page`, `pageSize`, or a cursor in `GET` queries. Default `pageSize=20`; maximum `pageSize=50`
- **Coordinates:** API JSON uses `longitude` and `latitude` named fields unless a GeoJSON object is explicitly shown
- **Sensitive responses:** Password hash, refresh-token hash, OTP code, identity evidence, internal moderation notes, and exact private location fields are never returned

### 1.1 Success envelope

```json
{
  "success": true,
  "message": "Human-readable success message",
  "data": {},
  "meta": {
    "requestId": "req_example",
    "page": 1,
    "pageSize": 20,
    "total": 1,
    "nextCursor": null
  }
}
```

`meta` is omitted when no pagination or request metadata is needed. `nextCursor` is opaque and must not be interpreted by the client.

### 1.2 Error envelope

```json
{
  "success": false,
  "message": "The request could not be completed.",
  "data": null,
  "error": {
    "code": "ERR_BOOKING_002",
    "fieldErrors": [
      {
        "field": "status",
        "code": "INVALID_TRANSITION",
        "message": "PENDING cannot transition to COMPLETED."
      }
    ],
    "details": {}
  },
  "meta": {
    "requestId": "req_example"
  }
}
```

Field-level `fieldErrors` is omitted when no field maps to the error. Details contains no secrets or internal stack traces.

### 1.3 Standard HTTP status behavior

| Status  | Meaning                                                                         |
| ------- | ------------------------------------------------------------------------------- |
| `200` | Read or update succeeded                                                        |
| `201` | A resource was created                                                          |
| `204` | Operation succeeded with no response body; logout/read reset paths may use this |
| `400` | Malformed JSON, invalid query/path values, or operation-level bad request       |
| `401` | Missing, expired, malformed, revoked, or reused credential                      |
| `403` | Authenticated principal lacks role/resource permission or account is suspended  |
| `404` | Resource does not exist or is deliberately hidden to protect privacy            |
| `409` | Duplicate/idempotency conflict or concurrent state conflict                     |
| `422` | Well-formed data is semantically invalid                                        |
| `429` | Rate limit exceeded                                                             |
| `500` | Unexpected API failure; generic message and request ID are returned             |
| `502` | Required external provider failed after bounded retry                           |
| `503` | Required service is unavailable                                                 |

An endpoint table lists additional status applicability. “-” means the status is not expected for a correctly implemented request.

## 2. Authentication and session routes

### 2.1 Register account

**Endpoint:** `POST /api/v1/auth/register`

**Auth:** None

**Middleware:** request-size limit, IP and phone registration rate limits, JSON schema validation

**Request**

```json
{
  "phoneNumber": "+923001234567",
  "role": "customer",
  "displayName": "Ahmed Ali",
  "password": "CorrectHorseBattery1!"
}
```

`phoneNumber` must be normalized Pakistani E.164 (`+923XXXXXXXXX`). `role` is `customer` or `worker` only; `displayName` is 1–80 characters; `password` is 12–128 characters and at most 72 UTF-8 bytes. `email` is optional and, when provided, must be valid and at most 254 characters. Public registration cannot create an admin. The API stores a short-lived Redis challenge with a bcrypt password hash and keyed OTP hash; it does not create an account or session until OTP verification succeeds.

**202 accepted**

```json
{
  "success": true,
  "message": "If eligible, a verification code has been sent.",
  "data": {
    "challengeId": "b9ac54fa-9c0e-4787-8e23-3767a13bad4f",
    "expiresInSeconds": 300,
    "resendAfterSeconds": 60
  }
}
```

| Status  | Response code(s)                                                                                                                            |
| ------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| `400` | `ERR_REQUEST_INVALID_JSON`, `ERR_REQUEST_MALFORMED`                                                                                     |
| `422` | `ERR_AUTH_INVALID_ROLE`, `ERR_AUTH_DISPLAY_NAME`, `ERR_AUTH_PASSWORD_WEAK`, `ERR_REQUEST_FIELD_INVALID`                         |
| `429` | `ERR_RATE_LIMIT_REGISTRATION`                                                                                                             |
| `502` | `ERR_AUTH_OTP_DELIVERY_FAILED`                                                                                                           |
| `503` | `ERR_AUTH_OTP_UNAVAILABLE`, `ERR_AUTH_RATE_LIMIT_UNAVAILABLE`                                                                      |
| `500` | `ERR_INTERNAL`                                                                                                                            |

### 2.2 Resend registration OTP

**Endpoint:** `POST /api/v1/auth/resend-otp`

**Auth:** None

**Request**

```json
{
  "challengeId": "b9ac54fa-9c0e-4787-8e23-3767a13bad4f"
}
```

Resending is limited to once every 60 seconds per challenge and extends challenge expiry. The server never returns or logs an OTP.

**Responses:** `200` with the updated `challengeId`, `expiresInSeconds`, and `resendAfterSeconds`; `404 ERR_AUTH_OTP_CHALLENGE_NOT_FOUND` for an expired challenge; `429 ERR_RATE_LIMIT_OTP_RESEND` during cooldown or rate limiting.

### 2.3 Verify registration OTP

**Endpoint:** `POST /api/v1/auth/verify-otp`

**Auth:** None

**Request**

```json
{
  "challengeId": "b9ac54fa-9c0e-4787-8e23-3767a13bad4f",
  "code": "123456"
}
```

The code is six digits. The server enforces a maximum of five attempts, consumes the challenge atomically on success, creates the user with `phoneVerifiedAt`, and only then issues the Korelo session. A challenge is single-use.

**200 success:** standard session response with `accessToken`, `refreshToken`, `sessionId`, `expiresIn`, and minimal user profile.

| Status  | Response code(s) |
| ------- | ---------------- |
| `400` | `ERR_AUTH_OTP_INVALID`, `ERR_REQUEST_FIELD_INVALID` |
| `404` | `ERR_AUTH_OTP_CHALLENGE_NOT_FOUND` |
| `409` | `ERR_AUTH_PHONE_EXISTS`, `ERR_AUTH_EMAIL_EXISTS`, `ERR_AUTH_IDENTIFIER_EXISTS` |
| `429` | `ERR_RATE_LIMIT_OTP_ATTEMPTS` |
| `503` | `ERR_AUTH_OTP_UNAVAILABLE`, `ERR_AUTH_RATE_LIMIT_UNAVAILABLE` |
| `500` | `ERR_INTERNAL` |

### 2.4 Password sign-in

**Endpoint:** `POST /api/v1/auth/login`

**Auth:** None

**Request**

```json
{
  "identifier": "+923001234567",
  "password": "CorrectHorseBattery1!"
}
```

**200 success:** standard session response with `accessToken`, `refreshToken`, `sessionId`, `expiresIn`, and minimal user profile.

| Status  | Response code |
| ------- | ------------- |
| `400` | `ERR_REQUEST_INVALID_JSON`, `ERR_REQUEST_FIELD_MISSING` |
| `401` | `ERR_AUTH_INVALID_CREDENTIALS` |
| `403` | `ERR_AUTH_ACCOUNT_DEACTIVATED`, `ERR_AUTH_PHONE_UNVERIFIED` |
| `422` | `ERR_REQUEST_FIELD_INVALID` |
| `429` | `ERR_RATE_LIMIT_LOGIN` |
| `500` | `ERR_INTERNAL` |

### 2.5 Refresh session

**Endpoint:** `POST /api/v1/auth/refresh`

**Auth:** Refresh token in signed request body over TLS

**Request**

```json
{
  "refreshToken": "signed_refresh_jwt"
}
```

**200 success**

```json
{
  "success": true,
  "message": "Session refreshed.",
  "data": {
    "accessToken": "eyJ...",
    "refreshToken": "rotated_signed_refresh_jwt",
    "expiresIn": 900
  }
}
```

| Status  | Codes                                                                                                     |
| ------- | --------------------------------------------------------------------------------------------------------- |
| `400` | `ERR_REQUEST_INVALID_JSON`                                                                              |
| `401` | `ERR_AUTH_REFRESH_TOKEN_INVALID`, `ERR_AUTH_REFRESH_TOKEN_EXPIRED`, `ERR_AUTH_REFRESH_TOKEN_REUSED` |
| `403` | `ERR_AUTH_ACCOUNT_SUSPENDED`                                                                            |
| `422` | `ERR_REQUEST_FIELD_INVALID`                                                                             |
| `429` | `ERR_RATE_LIMIT_REFRESH`                                                                                |
| `500` | `ERR_INTERNAL`                                                                                          |

Refresh reuse revokes the refresh-token family/session and requires reauthentication.

### 2.5 Logout

**Endpoint:** `POST /api/v1/auth/logout`

**Auth:** Bearer access JWT

**Request**

```json
{
  "sessionId": "ses_7f6d3c5a",
  "logoutAll": false
}
```

**204:** no response body.

| Status  | Codes                                                                |
| ------- | -------------------------------------------------------------------- |
| `401` | `ERR_AUTH_ACCESS_TOKEN_INVALID`, `ERR_AUTH_ACCESS_TOKEN_EXPIRED` |
| `403` | `ERR_AUTH_LOGOUT_SESSION_FORBIDDEN`                                |
| `404` | `ERR_AUTH_SESSION_NOT_FOUND`                                       |
| `500` | `ERR_INTERNAL`                                                     |

### 2.6 Me

**Endpoint:** `GET /api/v1/users/me`

**Auth:** Bearer access JWT

**200 success**

```json
{
  "success": true,
  "message": "Profile loaded.",
  "data": {
    "id": "665000000000000000000011",
    "role": "customer",
    "displayName": "Ahmed Ali",
    "accountStatus": "ACTIVE",
    "phoneVerified": true,
    "emailVerified": false,
    "createdAt": "2026-12-01T09:55:00.000Z"
  }
}
```

| Status  | Codes                                                                |
| ------- | -------------------------------------------------------------------- |
| `401` | `ERR_AUTH_ACCESS_TOKEN_INVALID`, `ERR_AUTH_ACCESS_TOKEN_EXPIRED` |
| `403` | `ERR_AUTH_ACCOUNT_SUSPENDED`, `ERR_AUTH_ACCOUNT_DEACTIVATED`     |
| `404` | `ERR_USER_NOT_FOUND`                                               |
| `500` | `ERR_INTERNAL`                                                     |

## 3. User routes

### 3.1 Update current user

**Endpoint:** `PATCH /api/v1/users/me`

**Auth:** Bearer access JWT

**Request**

```json
{
  "displayName": "Ahmed Khan"
}
```

**200 success:** `{ "success": true, "message": "Profile updated.", "data": { ... } }`

| Status  | Codes                                                                |
| ------- | -------------------------------------------------------------------- |
| `400` | `ERR_REQUEST_INVALID_JSON`, `ERR_REQUEST_FIELD_MISSING`          |
| `401` | `ERR_AUTH_ACCESS_TOKEN_INVALID`, `ERR_AUTH_ACCESS_TOKEN_EXPIRED` |
| `403` | `ERR_AUTH_ACCOUNT_FORBIDDEN`                                       |
| `404` | `ERR_USER_NOT_FOUND`                                               |
| `422` | `ERR_USER_DISPLAY_NAME_INVALID`                                    |
| `409` | `ERR_USER_UPDATE_CONFLICT`                                         |
| `500` | `ERR_INTERNAL`                                                     |

### 3.2 Change phone

Phone-number changes are not exposed in the current MVP API. A future implementation must use a server-managed OTP challenge and must not accept a Firebase ID token or treat a client-supplied number as verified.

### 3.3 Deactivate account

**Endpoint:** `POST /api/v1/users/me/deactivate`

**Auth:** Bearer access JWT

**Request**

```json
{
  "reason": "No longer using the app"
}
```

**200 success**

```json
{
  "success": true,
  "message": "Account deactivated.",
  "data": {
    "accountStatus": "DEACTIVATED",
    "deactivatedAt": "2026-12-05T09:00:00.000Z"
  }
}
```

| Status  | Codes                                       |
| ------- | ------------------------------------------- |
| `400` | `ERR_REQUEST_INVALID_JSON`                |
| `401` | `ERR_AUTH_ACCESS_TOKEN_INVALID`           |
| `403` | `ERR_AUTH_ACTIVE_JOB_BLOCKS_DEACTIVATION` |
| `404` | `ERR_USER_NOT_FOUND`                      |
| `409` | `ERR_USER_ALREADY_DEACTIVATED`            |
| `422` | `ERR_REQUEST_FIELD_INVALID`               |
| `500` | `ERR_INTERNAL`                            |

## 4. Category routes

### 4.1 List active categories

**Endpoint:** `GET /api/v1/categories`

**Auth:** Optional bearer JWT

**Query:** `search`, `page`, `pageSize`

**200 success**

```json
{
  "success": true,
  "message": "Categories loaded.",
  "data": [
    {
      "id": "665000000000000000000201",
      "name": "Plumber",
      "slug": "plumber",
      "iconKey": "plumbing",
      "sortOrder": 1,
      "isActive": true
    }
  ],
  "meta": {
    "requestId": "req_example",
    "page": 1,
    "pageSize": 20,
    "total": 8,
    "nextCursor": null
  }
}
```

| Status  | Codes                                                         |
| ------- | ------------------------------------------------------------- |
| `400` | `ERR_CATEGORY_QUERY_INVALID`                                |
| `401` | `ERR_AUTH_ACCESS_TOKEN_INVALID` if malformed optional token |
| `422` | `ERR_REQUEST_FIELD_INVALID`                                 |
| `429` | `ERR_RATE_LIMIT_DISCOVERY`                                  |
| `500` | `ERR_INTERNAL`                                              |

### 4.2 Search category suggestions

**Endpoint:** `GET /api/v1/categories/suggestions`

**Auth:** Optional bearer JWT

**Query:** `q` required, 1–80 characters; `limit` 1–20

**200 success**

```json
{
  "success": true,
  "message": "Suggestions loaded.",
  "data": {
    "official": [
      { "id": "665000000000000000000201", "name": "Plumber", "slug": "plumber", "type": "OFFICIAL" }
    ],
    "custom": [
      { "name": "Barber", "normalizedName": "barber", "type": "CUSTOM" }
    ]
  }
}
```

| Status  | Codes                             |
| ------- | --------------------------------- |
| `400` | `ERR_REQUEST_FIELD_MISSING`     |
| `401` | `ERR_AUTH_ACCESS_TOKEN_INVALID` |
| `422` | `ERR_CATEGORY_SEARCH_INVALID`   |
| `429` | `ERR_RATE_LIMIT_SEARCH`         |
| `500` | `ERR_INTERNAL`                  |

### 4.3 Suggest custom skill for taxonomy review

**Endpoint:** `POST /api/v1/categories/custom-skills`

**Auth:** Bearer JWT; `CUSTOMER` or `WORKER`

**Request**

```json
{
  "name": "Barber"
}
```

**201 success**

```json
{
  "success": true,
  "message": "Custom skill suggestion recorded.",
  "data": {
    "id": "665000000000000000000601",
    "name": "Barber",
    "normalizedName": "barber",
    "isOfficial": false,
    "status": "PENDING"
  }
}
```

This endpoint stores a `CustomSkillSuggestion` for admin taxonomy review; it does not create, publish, or modify a worker profile skill. Workers can publish a custom skill directly through `PUT /workers/me/profile` without calling this endpoint. The worker profile and taxonomy suggestion are independent records; only a published profile makes that worker discoverable. Promotion updates matching suggestion records and matching worker profiles, but does not rewrite historical booking snapshots.

| Status  | Codes                                                       |
| ------- | ----------------------------------------------------------- |
| `400` | `ERR_REQUEST_INVALID_JSON`                                |
| `401` | `ERR_AUTH_ACCESS_TOKEN_INVALID`                           |
| `403` | `ERR_AUTH_ACCOUNT_FORBIDDEN`                              |
| `409` | `ERR_CUSTOM_SKILL_ALREADY_OFFICIAL`                       |
| `422` | `ERR_CUSTOM_SKILL_INVALID`, `ERR_CUSTOM_SKILL_TOO_LONG` |
| `429` | `ERR_RATE_LIMIT_CUSTOM_SKILL`                             |
| `500` | `ERR_INTERNAL`                                            |

## 5. Worker and discovery routes

### 5.1 Get/create/update worker profile

**Create/update endpoint:** `PUT /api/v1/workers/me/profile`

**Auth:** Bearer JWT, role `WORKER`

**Request**

```json
{
  "displayName": "Aamir Khan",
  "skill": {
    "kind": "CUSTOM",
    "name": "Barber"
  },
  "location": {
    "longitude": 68.4096,
    "latitude": 26.2483
  },
  "serviceRadiusKm": 5,
  "bio": "Men's haircut and beard grooming.",
  "experienceYears": 6,
  "visitingCharge": {
    "amountMinor": 50000,
    "currency": "PKR"
  }
}
```

Official skill variant:

```json
{
  "skill": {
    "kind": "OFFICIAL",
    "categoryId": "665000000000000000000201"
  }
}
```

Exactly one skill is allowed. The server rejects arrays, multiple skills, and custom names combined with a category ID.
`serviceRadiusKm` must be one of `1`, `3`, `5`, or `10`. Availability is managed only by the separate endpoint in §5.3 and is not accepted in this profile request.

**200 success**

```json
{
  "success": true,
  "message": "Worker profile saved.",
  "data": {
    "id": "665000000000000000000101",
    "userId": "665000000000000000000001",
    "profileStatus": "PUBLISHED",
    "primaryCategory": null,
    "skill": {
      "kind": "CUSTOM",
      "name": "Barber",
      "normalizedName": "barber",
      "categoryId": null,
      "promotedCategoryId": null
    },
    "location": {
      "longitude": 68.4096,
      "latitude": 26.2483
    },
    "isAvailable": true,
    "verificationStatus": "UNVERIFIED",
    "averageRating": null,
    "totalReviews": 0,
    "totalJobs": 0,
    "publishedAt": "2026-12-01T10:05:00.000Z"
  }
}
```

The skill DTO mapping is shared across private profile, public profile, and nearby-search responses: an official skill uses `kind: "OFFICIAL"` and `categoryId`; an unpromoted custom skill uses `kind: "CUSTOM"` with `categoryId` and `promotedCategoryId` null; a promoted custom skill uses `kind: "PROMOTED_CUSTOM"`, the canonical category label, and both IDs set to the promoted category ID. Promotion does not rewrite the worker's stored custom name or historical booking snapshots.

| Status  | Codes                                                                                                                     |
| ------- | ------------------------------------------------------------------------------------------------------------------------- |
| `400` | `ERR_REQUEST_INVALID_JSON`, `ERR_REQUEST_FIELD_MISSING`                                                               |
| `401` | `ERR_AUTH_ACCESS_TOKEN_INVALID`                                                                                         |
| `403` | `ERR_AUTH_WORKER_ROLE_REQUIRED`, `ERR_WORKER_PROFILE_SUSPENDED`, `ERR_AUTH_ACCOUNT_SUSPENDED`                       |
| `404` | `ERR_USER_NOT_FOUND`, `ERR_CATEGORY_NOT_FOUND`                                                                        |
| `409` | `ERR_WORKER_PROFILE_CONFLICT`, `ERR_WORKER_MULTIPLE_SKILLS`                                                           |
| `422` | `ERR_WORKER_LOCATION_INVALID`, `ERR_WORKER_SKILL_INVALID`, `ERR_WORKER_BIO_TOO_LONG`, `ERR_WORKER_CHARGE_INVALID` |
| `429` | `ERR_RATE_LIMIT_PROFILE_UPDATE`                                                                                         |
| `500` | `ERR_INTERNAL`                                                                                                          |

### 5.2 Get my worker profile

**Endpoint:** `GET /api/v1/workers/me/profile`

**Auth:** Bearer JWT, role `WORKER`

**200 success:** private worker profile DTO including `portfolioImages`, `publishedAt`, and verification status. No identity evidence or internal verification notes.

| Status  | Codes                                                             |
| ------- | ----------------------------------------------------------------- |
| `401` | `ERR_AUTH_ACCESS_TOKEN_INVALID`                                 |
| `403` | `ERR_AUTH_WORKER_ROLE_REQUIRED`, `ERR_AUTH_ACCOUNT_SUSPENDED` |
| `404` | `ERR_WORKER_PROFILE_NOT_FOUND`                                  |
| `500` | `ERR_INTERNAL`                                                  |

### 5.3 Toggle availability

**Endpoint:** `PATCH /api/v1/workers/me/availability`

**Auth:** Bearer JWT, role `WORKER`

**Request**

```json
{
  "isAvailable": true
}
```

**200 success**

```json
{
  "success": true,
  "message": "Availability updated.",
  "data": {
    "isAvailable": true,
    "updatedAt": "2026-12-05T09:00:00.000Z"
  }
}
```

| Status  | Codes                                                               |
| ------- | ------------------------------------------------------------------- |
| `400` | `ERR_REQUEST_INVALID_JSON`, `ERR_REQUEST_FIELD_MISSING`         |
| `401` | `ERR_AUTH_ACCESS_TOKEN_INVALID`                                   |
| `403` | `ERR_AUTH_WORKER_ROLE_REQUIRED`, `ERR_WORKER_PROFILE_SUSPENDED` |
| `404` | `ERR_WORKER_PROFILE_NOT_FOUND`                                    |
| `422` | `ERR_REQUEST_FIELD_INVALID`                                       |
| `500` | `ERR_INTERNAL`                                                    |

### 5.4 Update live discovery location

**Endpoint:** `PATCH /api/v1/workers/me/location`

**Auth:** Bearer JWT, role `WORKER`

**Request**

```json
{
  "longitude": 68.4096,
  "latitude": 26.2483,
  "serviceRadiusKm": 5
}
```

**200 success:** `{ "success": true, "message": "Service location updated.", "data": { "longitude": 68.4096, "latitude": 26.2483, "serviceRadiusKm": 5 } }`

| Status  | Codes                                                          |
| ------- | -------------------------------------------------------------- |
| `400` | `ERR_REQUEST_INVALID_JSON`, `ERR_REQUEST_FIELD_MISSING`    |
| `401` | `ERR_AUTH_ACCESS_TOKEN_INVALID`                              |
| `403` | `ERR_AUTH_WORKER_ROLE_REQUIRED`                              |
| `404` | `ERR_WORKER_PROFILE_NOT_FOUND`                               |
| `409` | `ERR_WORKER_LOCATION_UPDATE_CONFLICT`                        |
| `422` | `ERR_WORKER_LOCATION_INVALID`, `ERR_WORKER_RADIUS_INVALID` |
| `429` | `ERR_RATE_LIMIT_LOCATION_UPDATE`                             |
| `500` | `ERR_INTERNAL`                                               |

### 5.5 Nearby geo-search

**Endpoint:** `GET /api/v1/workers/nearby`

**Auth:** Optional JWT

**Query:** `latitude`, `longitude`, `radiusKm` one of `1/3/5/10`, `categoryId` optional, `customSkill` optional, `q` optional, `availableOnly=true`, `sort=distance|rating`, `pageSize`, `cursor`

**200 success**

```json
{
  "success": true,
  "message": "Nearby workers loaded.",
  "data": [
    {
      "id": "665000000000000000000101",
      "userId": "665000000000000000000001",
      "displayName": "Aamir Khan",
      "skill": {
        "kind": "CUSTOM",
        "name": "Barber",
        "categoryId": null,
        "promotedCategoryId": null
      },
      "distanceMeters": 100,
      "isAvailable": true,
      "verificationStatus": "UNVERIFIED",
      "averageRating": null,
      "totalReviews": 0,
      "location": {
        "longitude": 68.410,
        "latitude": 26.249
      }
    }
  ],
  "meta": {
    "requestId": "req_example",
    "pageSize": 20,
    "nextCursor": null,
    "center": {
      "longitude": 68.4096,
      "latitude": 26.2483
    },
    "radiusKm": 5
  }
}
```

For official skills, `skill.kind` is `OFFICIAL` with `categoryId`; for unpromoted custom skills it is `CUSTOM` with both IDs null; for a promoted custom skill it is `PROMOTED_CUSTOM`, `categoryId` and `promotedCategoryId` both identify the official category, and `name` is its canonical label. Public coordinates are rounded to 3 decimal places and `distanceMeters` to the nearest 100 m; neither reveals the exact stored worker location. The response never contains phone, email, address instructions, KYC evidence, or private portfolio metadata.

| Status  | Codes                                                                                               |
| ------- | --------------------------------------------------------------------------------------------------- |
| `400` | `ERR_REQUEST_QUERY_INVALID`, `ERR_WORKER_SEARCH_RADIUS_INVALID`                                 |
| `401` | `ERR_AUTH_ACCESS_TOKEN_INVALID`                                                                   |
| `422` | `ERR_WORKER_LOCATION_INVALID`, `ERR_WORKER_SKILL_FILTER_INVALID`, `ERR_REQUEST_FIELD_INVALID` |
| `429` | `ERR_RATE_LIMIT_DISCOVERY`                                                                        |
| `503` | `ERR_DISCOVERY_DATABASE_UNAVAILABLE`, `ERR_DISCOVERY_INDEX_UNAVAILABLE`                         |
| `500` | `ERR_INTERNAL`                                                                                    |

### 5.6 Public worker profile

**Endpoint:** `GET /api/v1/workers/:workerId/profile`

**Auth:** Optional JWT

**200 success**

```json
{
  "success": true,
  "message": "Worker profile loaded.",
  "data": {
    "id": "665000000000000000000101",
    "displayName": "Aamir Khan",
    "skill": {
      "kind": "CUSTOM",
      "name": "Barber",
      "categoryId": null,
      "promotedCategoryId": null
    },
    "location": {
      "areaLabel": "Nawabshah",
      "distanceMeters": 900
    },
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
    "totalReviews": 0,
    "totalJobs": 0
  }
}
```

Public profile distance, when returned, is rounded to the nearest 100 m; public profiles do not return worker coordinates.

| Status  | Codes                                   |
| ------- | --------------------------------------- |
| `400` | `ERR_REQUEST_PATH_INVALID`            |
| `401` | `ERR_AUTH_ACCESS_TOKEN_INVALID`       |
| `404` | `ERR_WORKER_PROFILE_NOT_FOUND`        |
| `403` | `ERR_WORKER_PROFILE_NOT_DISCOVERABLE` |
| `429` | `ERR_RATE_LIMIT_PROFILE_READ`         |
| `500` | `ERR_INTERNAL`                        |

## 6. Booking routes

### 6.1 Create booking

**Endpoint:** `POST /api/v1/bookings`

**Auth:** Bearer JWT, role `CUSTOMER`

**Headers:** `Idempotency-Key: 8–128 opaque characters`

**Request**

```json
{
  "workerId": "665000000000000000000001",
  "requestedSkill": {
    "kind": "CUSTOM",
    "customSkillName": "Barber",
    "normalizedSkill": "barber",
    "categoryId": null
  },
  "issueDescription": "Haircut and beard trim at home.",
  "problemImageAssetIds": [],
  "serviceLocation": {
    "longitude": 68.414,
    "latitude": 26.251,
    "addressLabel": "Nawabshah, Sindh",
    "accessInstructions": "Call when outside."
  },
  "preferredTime": {
    "kind": "SCHEDULED",
    "at": "2026-12-06T12:00:00.000Z"
  }
}
```

`requestedSkill.kind` must match the selected worker's skill DTO. Use `OFFICIAL` with `categoryId` for an official skill, `CUSTOM` with no category ID for an unpromoted custom skill, and `PROMOTED_CUSTOM` with the promoted `categoryId` plus the original custom name/key for a promoted custom skill. The server resolves and validates the authoritative profile skill; it does not trust the client snapshot.

**201 success**

```json
{
  "success": true,
  "message": "Booking request created.",
  "data": {
    "id": "665000000000000000000301",
    "customerId": "665000000000000000000011",
    "workerId": "665000000000000000000001",
    "status": "PENDING",
    "statusVersion": 0,
    "requestedSkill": {
      "kind": "CUSTOM",
      "categoryNameSnapshot": "Barber",
      "customSkillNameSnapshot": "Barber",
      "normalizedSkillSnapshot": "barber"
    },
    "issueDescription": "Haircut and beard trim at home.",
    "serviceLocation": {
      "areaLabel": "Nawabshah, Sindh"
    },
    "preferredTime": {
      "kind": "SCHEDULED",
      "at": "2026-12-06T12:00:00.000Z"
    },
    "expiresAt": null,
    "createdAt": "2026-12-05T08:00:00.000Z"
  }
}
```

| Status  | Codes                                                                                                                                                        |
| ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `400` | `ERR_REQUEST_INVALID_JSON`, `ERR_REQUEST_HEADER_MISSING`, `ERR_REQUEST_FIELD_MISSING`                                                                  |
| `401` | `ERR_AUTH_ACCESS_TOKEN_INVALID`, `ERR_AUTH_ACCESS_TOKEN_EXPIRED`                                                                                         |
| `403` | `ERR_AUTH_CUSTOMER_ROLE_REQUIRED`, `ERR_WORKER_PROFILE_NOT_DISCOVERABLE`, `ERR_BOOKING_ACCOUNT_FORBIDDEN`                                              |
| `404` | `ERR_WORKER_PROFILE_NOT_FOUND`, `ERR_CATEGORY_NOT_FOUND`, `ERR_UPLOAD_ASSET_NOT_FOUND`                                                                 |
| `409` | `ERR_BOOKING_IDEMPOTENCY_CONFLICT`, `ERR_BOOKING_WORKER_UNAVAILABLE`, `ERR_BOOKING_DUPLICATE_REQUEST`                                                  |
| `422` | `ERR_BOOKING_ISSUE_INVALID`, `ERR_BOOKING_LOCATION_INVALID`, `ERR_BOOKING_TIME_INVALID`, `ERR_BOOKING_SKILL_MISMATCH`, `ERR_REQUEST_FIELD_INVALID` |
| `429` | `ERR_RATE_LIMIT_BOOKING_CREATE`                                                                                                                            |
| `500` | `ERR_INTERNAL`                                                                                                                                             |
| `503` | `ERR_BOOKING_DATABASE_UNAVAILABLE`                                                                                                                         |

### 6.2 List bookings

**Endpoint:** `GET /api/v1/bookings`

**Auth:** Bearer JWT, `CUSTOMER` or `WORKER`

**Query:** `status` optional (any `BookingStatus`, including system-created `EXPIRED`); `page`, `pageSize`, `cursor`.

**200 success:** paginated booking summary list, scoped by the immutable role in the authenticated token: customers see only bookings they own; workers see only bookings assigned to them. Role switching and `roleView` are not supported in the MVP.

| Status  | Codes                             |
| ------- | --------------------------------- |
| `400` | `ERR_REQUEST_QUERY_INVALID`     |
| `401` | `ERR_AUTH_ACCESS_TOKEN_INVALID` |
| `403` | `ERR_BOOKING_VIEW_FORBIDDEN`    |
| `422` | `ERR_REQUEST_FIELD_INVALID`     |
| `429` | `ERR_RATE_LIMIT_BOOKING_READ`   |
| `500` | `ERR_INTERNAL`                  |

### 6.3 Get booking detail

**Endpoint:** `GET /api/v1/bookings/:bookingId`

**Auth:** Bearer JWT, customer or assigned worker

**200 success:** full permitted detail, including status history and private location only for the assigned worker/customer.

The status DTO returns every lifecycle value, including system-created `EXPIRED`. Private issue-photo metadata is returned without provider URLs; fetch each photo through the dedicated authorized URL endpoint below.
There is no separate `GET /bookings/:bookingId/status` route; this detail endpoint is the canonical booking-status read.

| Status  | Codes                                |
| ------- | ------------------------------------ |
| `400` | `ERR_REQUEST_PATH_INVALID`         |
| `401` | `ERR_AUTH_ACCESS_TOKEN_INVALID`    |
| `403` | `ERR_BOOKING_PARTICIPANT_REQUIRED` |
| `404` | `ERR_BOOKING_NOT_FOUND`            |
| `429` | `ERR_RATE_LIMIT_BOOKING_READ`      |
| `500` | `ERR_INTERNAL`                     |

### 6.4 Update booking status

**Endpoint:** `PATCH /api/v1/bookings/:bookingId/status`

**Auth:** Bearer JWT

**Request**

```json
{
  "status": "ACCEPTED",
  "expectedStatus": "PENDING",
  "statusVersion": 0,
  "reasonCode": null,
  "reasonText": null
}
```

**200 success**

```json
{
  "success": true,
  "message": "Booking status updated.",
  "data": {
    "id": "665000000000000000000301",
    "status": "ACCEPTED",
    "statusVersion": 1,
    "statusHistory": [
      {
        "from": "PENDING",
        "to": "ACCEPTED",
        "actorType": "WORKER",
        "at": "2026-12-05T08:15:00.000Z"
      }
    ],
    "acceptedAt": "2026-12-05T08:15:00.000Z"
  }
}
```

`PATCH /status` is for ordinary worker transitions (`ACCEPTED`, `ON_THE_WAY`, `IN_PROGRESS`, `COMPLETED`). `REJECTED` and `CANCELLED` use their dedicated endpoints; `EXPIRED` is system-only and cannot be requested by a client. Reads and status filters still include `EXPIRED`.

| Status  | Codes                                                                                                                   |
| ------- | ----------------------------------------------------------------------------------------------------------------------- |
| `400` | `ERR_REQUEST_INVALID_JSON`, `ERR_REQUEST_FIELD_MISSING`                                                             |
| `401` | `ERR_AUTH_ACCESS_TOKEN_INVALID`                                                                                       |
| `403` | `ERR_AUTH_BOOKING_ACTOR_FORBIDDEN`, `ERR_WORKER_PROFILE_SUSPENDED`                                                  |
| `404` | `ERR_BOOKING_NOT_FOUND`                                                                                               |
| `409` | `ERR_BOOKING_VERSION_CONFLICT`, `ERR_BOOKING_ALREADY_CHANGED`, `ERR_BOOKING_STATUS_CONFLICT`                      |
| `422` | `ERR_BOOKING_002`, `ERR_BOOKING_INVALID_TRANSITION`, `ERR_BOOKING_REASON_REQUIRED`, `ERR_REQUEST_FIELD_INVALID` |
| `429` | `ERR_RATE_LIMIT_BOOKING_UPDATE`                                                                                       |
| `500` | `ERR_INTERNAL`                                                                                                        |

### 6.5 Cancel booking

**Endpoint:** `POST /api/v1/bookings/:bookingId/cancel`

**Auth:** Bearer JWT, customer or assigned worker

**Request**

```json
{
  "reasonCode": "CUSTOMER_CHANGED_PLAN",
  "reasonText": "No longer needs the service.",
  "expectedStatus": "PENDING",
  "statusVersion": 0
}
```

`expectedStatus` must be the booking's current active state: `PENDING`, `ACCEPTED`, `ON_THE_WAY`, or `IN_PROGRESS`. The server validates that state and `statusVersion` atomically and applies the configured cancellation policy.

**200 success:** terminal `CANCELLED` booking DTO with cancellation metadata.

| Status  | Codes                                                                                                     |
| ------- | --------------------------------------------------------------------------------------------------------- |
| `400` | `ERR_REQUEST_INVALID_JSON`, `ERR_REQUEST_FIELD_MISSING`                                               |
| `401` | `ERR_AUTH_ACCESS_TOKEN_INVALID`                                                                         |
| `403` | `ERR_BOOKING_PARTICIPANT_REQUIRED`, `ERR_BOOKING_CANCEL_FORBIDDEN`                                    |
| `404` | `ERR_BOOKING_NOT_FOUND`                                                                                 |
| `409` | `ERR_BOOKING_ALREADY_CANCELLED`, `ERR_BOOKING_VERSION_CONFLICT`                                       |
| `422` | `ERR_BOOKING_COMPLETED_NOT_CANCELLABLE`, `ERR_BOOKING_REASON_REQUIRED`, `ERR_REQUEST_FIELD_INVALID` |
| `429` | `ERR_RATE_LIMIT_BOOKING_UPDATE`                                                                         |
| `500` | `ERR_INTERNAL`                                                                                          |

### 6.6 Reject booking

**Endpoint:** `POST /api/v1/bookings/:bookingId/reject`

**Auth:** Bearer JWT, assigned worker

**Request**

```json
{
  "reasonCode": "NOT_AVAILABLE",
  "reasonText": "Unavailable at the preferred time.",
  "expectedStatus": "PENDING",
  "statusVersion": 0
}
```

Reject is valid only from `PENDING`; `expectedStatus` is required and must be `PENDING`. The server validates it with `statusVersion` atomically.

**200 success:** terminal `REJECTED` booking DTO.

| Status  | Codes                                                             |
| ------- | ----------------------------------------------------------------- |
| `400` | `ERR_REQUEST_INVALID_JSON`, `ERR_REQUEST_FIELD_MISSING`       |
| `401` | `ERR_AUTH_ACCESS_TOKEN_INVALID`                                 |
| `403` | `ERR_AUTH_ASSIGNED_WORKER_REQUIRED`                             |
| `404` | `ERR_BOOKING_NOT_FOUND`                                         |
| `409` | `ERR_BOOKING_ALREADY_CHANGED`, `ERR_BOOKING_VERSION_CONFLICT` |
| `422` | `ERR_BOOKING_INVALID_TRANSITION`, `ERR_REQUEST_FIELD_INVALID` |
| `429` | `ERR_RATE_LIMIT_BOOKING_UPDATE`                                 |
| `500` | `ERR_INTERNAL`                                                  |

### 6.7 Get private issue-photo URL

**Endpoint:** `GET /api/v1/bookings/:bookingId/issue-photos/url?assetId=<encoded-asset-id>`

**Auth:** Bearer JWT, booking customer or assigned worker

**200 success**

```json
{
  "success": true,
  "message": "Private issue photo URL issued.",
  "data": {
    "assetId": "service-finder/booking/asset-123",
    "url": "https://private-provider.example/signed/...",
    "expiresAt": "2026-12-05T08:10:00.000Z"
  }
}
```

The API verifies booking participation and that the encoded asset ID is attached to that booking before issuing a short-lived (at most 5 minutes) provider-signed URL. Never return a permanent/public provider URL or allow arbitrary asset IDs. Admin access, if needed for moderation, uses a separately audited admin route.

| Status  | Codes                                                            |
| ------- | ---------------------------------------------------------------- |
| `400` | `ERR_REQUEST_PATH_INVALID`, `ERR_REQUEST_QUERY_INVALID`      |
| `401` | `ERR_AUTH_ACCESS_TOKEN_INVALID`                                |
| `403` | `ERR_BOOKING_PARTICIPANT_REQUIRED`                             |
| `404` | `ERR_BOOKING_NOT_FOUND`, `ERR_BOOKING_ISSUE_MEDIA_NOT_FOUND` |
| `502` | `ERR_UPLOAD_PROVIDER_FAILED`                                   |
| `500` | `ERR_INTERNAL`                                                 |

## 7. Review routes

### 7.1 Create review

**Endpoint:** `POST /api/v1/bookings/:bookingId/reviews`

**Auth:** Bearer JWT, role `CUSTOMER`

**Request**

```json
{
  "rating": 5,
  "comment": "Arrived on time and did a neat job."
}
```

**201 success**

```json
{
  "success": true,
  "message": "Review submitted.",
  "data": {
    "id": "665000000000000000000401",
    "bookingId": "665000000000000000000302",
    "rating": 5,
    "comment": "Arrived on time and did a neat job.",
    "moderationStatus": "PUBLISHED",
    "createdAt": "2026-12-06T14:00:00.000Z",
    "workerRating": {
      "averageRating": 5,
      "totalReviews": 1
    }
  }
}
```

| Status  | Codes                                                                                        |
| ------- | -------------------------------------------------------------------------------------------- |
| `400` | `ERR_REQUEST_INVALID_JSON`, `ERR_REQUEST_FIELD_MISSING`                                  |
| `401` | `ERR_AUTH_ACCESS_TOKEN_INVALID`                                                            |
| `403` | `ERR_AUTH_CUSTOMER_ROLE_REQUIRED`, `ERR_REVIEW_CUSTOMER_REQUIRED`                        |
| `404` | `ERR_BOOKING_NOT_FOUND`                                                                    |
| `409` | `ERR_REVIEW_ALREADY_EXISTS`                                                                |
| `422` | `ERR_REVIEW_NOT_COMPLETED`, `ERR_REVIEW_RATING_INVALID`, `ERR_REVIEW_COMMENT_TOO_LONG` |
| `429` | `ERR_RATE_LIMIT_REVIEW_CREATE`                                                             |
| `500` | `ERR_INTERNAL`                                                                             |

### 7.2 Worker/public reviews

**Endpoint:** `GET /api/v1/workers/:workerId/reviews`

**Auth:** Optional JWT

**Query:** `page`, `pageSize`, `cursor`

**200 success:** paginated published reviews. Customer display name is privacy-safe and may be abbreviated by product policy.

| Status  | Codes                             |
| ------- | --------------------------------- |
| `400` | `ERR_REQUEST_QUERY_INVALID`     |
| `401` | `ERR_AUTH_ACCESS_TOKEN_INVALID` |
| `404` | `ERR_WORKER_PROFILE_NOT_FOUND`  |
| `422` | `ERR_REQUEST_FIELD_INVALID`     |
| `429` | `ERR_RATE_LIMIT_PROFILE_READ`   |
| `500` | `ERR_INTERNAL`                  |

## 8. Notification routes

### 8.1 List notifications

**Endpoint:** `GET /api/v1/notifications`

**Auth:** Bearer JWT

**Query:** `read=false|true|all`, `pageSize`, `cursor`

**200 success**

```json
{
  "success": true,
  "message": "Notifications loaded.",
  "data": [
    {
      "id": "665000000000000000000501",
      "type": "BOOKING_NEW_REQUEST",
      "bookingId": "665000000000000000000301",
      "title": "New service request",
      "body": "A customer requested a service.",
      "readAt": null,
      "createdAt": "2026-12-05T08:00:00.000Z"
    }
  ],
  "meta": {
    "requestId": "req_example",
    "pageSize": 20,
    "nextCursor": null
  }
}
```

| Status  | Codes                                |
| ------- | ------------------------------------ |
| `400` | `ERR_REQUEST_QUERY_INVALID`        |
| `401` | `ERR_AUTH_ACCESS_TOKEN_INVALID`    |
| `403` | `ERR_AUTH_ACCOUNT_FORBIDDEN`       |
| `404` | `-`                                |
| `409` | `-`                                |
| `422` | `ERR_REQUEST_FIELD_INVALID`        |
| `429` | `ERR_RATE_LIMIT_NOTIFICATION_READ` |
| `500` | `ERR_INTERNAL`                     |

### 8.2 Mark notification read

**Endpoint:** `POST /api/v1/notifications/:notificationId/read`

**Auth:** Bearer JWT

**Request**

```json
{
  "readAt": "2026-12-05T08:25:00.000Z"
}
```

**200 success**

```json
{
  "success": true,
  "message": "Notification marked read.",
  "data": {
    "notificationId": "665000000000000000000501",
    "readAt": "2026-12-05T08:25:00.000Z"
  }
}
```

| Status  | Codes                                  |
| ------- | -------------------------------------- |
| `400` | `ERR_REQUEST_INVALID_JSON`           |
| `401` | `ERR_AUTH_ACCESS_TOKEN_INVALID`      |
| `403` | `ERR_NOTIFICATION_FORBIDDEN`         |
| `404` | `ERR_NOTIFICATION_NOT_FOUND`         |
| `409` | `ERR_NOTIFICATION_ALREADY_READ`      |
| `422` | `ERR_REQUEST_FIELD_INVALID`          |
| `429` | `ERR_RATE_LIMIT_NOTIFICATION_UPDATE` |
| `500` | `ERR_INTERNAL`                       |

### 8.3 Mark all notifications read

**Endpoint:** `POST /api/v1/notifications/read-all`

**Auth:** Bearer JWT

**Request**

```json
{
  "readAt": "2026-12-05T08:25:00.000Z"
}
```

**200 success**

```json
{
  "success": true,
  "message": "Notifications marked read.",
  "data": {
    "updatedCount": 4,
    "readAt": "2026-12-05T08:25:00.000Z"
  }
}
```

| Status  | Codes                                  |
| ------- | -------------------------------------- |
| `400` | `ERR_REQUEST_INVALID_JSON`           |
| `401` | `ERR_AUTH_ACCESS_TOKEN_INVALID`      |
| `403` | `ERR_AUTH_ACCOUNT_FORBIDDEN`         |
| `404` | `-`                                  |
| `409` | `-`                                  |
| `422` | `ERR_REQUEST_FIELD_INVALID`          |
| `429` | `ERR_RATE_LIMIT_NOTIFICATION_UPDATE` |
| `500` | `ERR_INTERNAL`                       |

## 9. Report routes

Both report endpoints require an authenticated customer or worker and create an append-only moderation case. A report is never proof and never silently suspends or hides a profile/review.

### 9.1 Report worker profile

**Endpoint:** `POST /api/v1/workers/:workerId/reports`

**Auth:** Bearer JWT

**Request**

```json
{
  "reasonCode": "FALSE_SKILL",
  "reasonText": "The profile skill description does not match the supplied work samples.",
  "bookingId": "665000000000000000000301"
}
```

`reasonText` is optional; max 1000 characters. `bookingId` is optional and must belong to the reporter/worker if supplied.

**201 success**

```json
{
  "success": true,
  "message": "Report submitted.",
  "data": {
    "caseId": "report-case-456",
    "status": "OPEN",
    "targetType": "WORKER_PROFILE",
    "createdAt": "2026-12-05T09:00:00.000Z"
  }
}
```

| Status  | Codes                                                                                        |
| ------- | -------------------------------------------------------------------------------------------- |
| `400` | `ERR_REQUEST_INVALID_JSON`                                                                 |
| `401` | `ERR_AUTH_ACCESS_TOKEN_INVALID`                                                            |
| `403` | `ERR_AUTH_ACCOUNT_FORBIDDEN`, `ERR_REPORT_SELF_TARGET_FORBIDDEN`                         |
| `404` | `ERR_WORKER_PROFILE_NOT_FOUND`, `ERR_BOOKING_NOT_FOUND`                                  |
| `409` | `ERR_REPORT_DUPLICATE_OPEN_CASE`                                                           |
| `422` | `ERR_REPORT_REASON_REQUIRED`, `ERR_REPORT_REASON_INVALID`, `ERR_REQUEST_FIELD_INVALID` |
| `429` | `ERR_RATE_LIMIT_REPORT_CREATE`                                                             |
| `500` | `ERR_INTERNAL`                                                                             |

### 9.2 Report review

**Endpoint:** `POST /api/v1/reviews/:reviewId/reports`

**Auth:** Bearer JWT

**Request**

```json
{
  "reasonCode": "FAKE_OR_OFF_TOPIC",
  "reasonText": "The review appears unrelated to the reported booking.",
  "bookingId": "665000000000000000000302"
}
```

**201 success**

```json
{
  "success": true,
  "message": "Report submitted.",
  "data": {
    "caseId": "report-case-789",
    "status": "OPEN",
    "targetType": "REVIEW",
    "createdAt": "2026-12-05T09:05:00.000Z"
  }
}
```

| Status  | Codes                                                                                        |
| ------- | -------------------------------------------------------------------------------------------- |
| `400` | `ERR_REQUEST_INVALID_JSON`                                                                 |
| `401` | `ERR_AUTH_ACCESS_TOKEN_INVALID`                                                            |
| `403` | `ERR_AUTH_ACCOUNT_FORBIDDEN`, `ERR_REPORT_SELF_TARGET_FORBIDDEN`                         |
| `404` | `ERR_REVIEW_NOT_FOUND`, `ERR_BOOKING_NOT_FOUND`                                          |
| `409` | `ERR_REPORT_DUPLICATE_OPEN_CASE`                                                           |
| `422` | `ERR_REPORT_REASON_REQUIRED`, `ERR_REPORT_REASON_INVALID`, `ERR_REQUEST_FIELD_INVALID` |
| `429` | `ERR_RATE_LIMIT_REPORT_CREATE`                                                             |
| `500` | `ERR_INTERNAL`                                                                             |

## 10. Upload routes

### 10.1 Request signed upload

**Endpoint:** `POST /api/v1/uploads/sign`

**Auth:** Bearer JWT

**Request**

```json
{
  "purpose": "WORKER_PORTFOLIO",
  "fileName": "work.jpg",
  "mimeType": "image/jpeg",
  "sizeBytes": 1450000
}
```

Allowed purposes: `WORKER_PORTFOLIO`, `BOOKING_ISSUE_PHOTO`.

**201 success**

```json
{
  "success": true,
  "message": "Upload authorization created.",
  "data": {
    "uploadId": "upl_123456",
    "assetId": null,
    "provider": "CLOUDINARY",
    "uploadUrl": "https://upload-provider.example/upload",
    "fields": {
      "signature": "provider_signed_value",
      "timestamp": "1764921600",
      "publicId": "service-finder/temporary/upl_123456"
    },
    "expiresAt": "2026-12-05T08:10:00.000Z",
    "maxSizeBytes": 5242880,
    "allowedMimeTypes": ["image/jpeg", "image/png", "image/webp"]
  }
}
```

The client returns an asset ID after provider upload; the server confirms/attaches it through a separate confirm endpoint.

| Status  | Codes                                                                                       |
| ------- | ------------------------------------------------------------------------------------------- |
| `400` | `ERR_REQUEST_INVALID_JSON`                                                                |
| `401` | `ERR_AUTH_ACCESS_TOKEN_INVALID`                                                           |
| `403` | `ERR_UPLOAD_PURPOSE_FORBIDDEN`                                                            |
| `404` | `ERR_UPLOAD_CONTEXT_NOT_FOUND`                                                            |
| `422` | `ERR_UPLOAD_MIME_NOT_ALLOWED`, `ERR_UPLOAD_SIZE_TOO_LARGE`, `ERR_UPLOAD_NAME_INVALID` |
| `429` | `ERR_RATE_LIMIT_UPLOAD`                                                                   |
| `502` | `ERR_UPLOAD_PROVIDER_FAILED`                                                              |
| `500` | `ERR_INTERNAL`                                                                            |

### 10.2 Confirm upload

**Endpoint:** `POST /api/v1/uploads/confirm`

**Auth:** Bearer JWT

**Request**

```json
{
  "uploadId": "upl_123456",
  "assetId": "service-finder/worker/asset-123",
  "purpose": "WORKER_PORTFOLIO"
}
```

**200 success**

```json
{
  "success": true,
  "message": "Upload confirmed.",
  "data": {
    "uploadId": "upl_123456",
    "assetId": "service-finder/worker/asset-123",
    "status": "READY"
  }
}
```

| Status  | Codes                                                         |
| ------- | ------------------------------------------------------------- |
| `400` | `ERR_REQUEST_INVALID_JSON`                                  |
| `401` | `ERR_AUTH_ACCESS_TOKEN_INVALID`                             |
| `403` | `ERR_UPLOAD_CONFIRMATION_FORBIDDEN`                         |
| `404` | `ERR_UPLOAD_NOT_FOUND`, `ERR_UPLOAD_ASSET_NOT_FOUND`      |
| `409` | `ERR_UPLOAD_ALREADY_CONFIRMED`                              |
| `422` | `ERR_UPLOAD_ASSET_INVALID`, `ERR_UPLOAD_CONTENT_REJECTED` |
| `502` | `ERR_UPLOAD_PROVIDER_FAILED`                                |
| `500` | `ERR_INTERNAL`                                              |

### 10.3 Delete upload

**Endpoint:** `DELETE /api/v1/uploads/:assetId`

**Auth:** Bearer JWT

**200 success**

```json
{
  "success": true,
  "message": "Upload deleted.",
  "data": {
    "assetId": "service-finder/worker/asset-123",
    "status": "DELETED"
  }
}
```

| Status  | Codes                             |
| ------- | --------------------------------- |
| `400` | `ERR_REQUEST_PATH_INVALID`      |
| `401` | `ERR_AUTH_ACCESS_TOKEN_INVALID` |
| `403` | `ERR_UPLOAD_DELETE_FORBIDDEN`   |
| `404` | `ERR_UPLOAD_ASSET_NOT_FOUND`    |
| `409` | `ERR_UPLOAD_IN_USE`             |
| `502` | `ERR_UPLOAD_PROVIDER_FAILED`    |
| `500` | `ERR_INTERNAL`                  |

## 11. Admin routes

All admin endpoints require bearer JWT, server-side `ADMIN` role, account status `ACTIVE`, and privileged session/MFA policy.

### 11.1 List custom skills

**Endpoint:** `GET /api/v1/admin/custom-skills`

**Query:** `status=PENDING|ALL|PROMOTED|REJECTED`, `search`, `page`, `pageSize`

**200 success:** aggregated custom-skill rows containing normalized name, display variants, suggestion submission count, profile count, search/request counts, first/last seen, and moderation state. Suggestion records and worker profiles remain separate sources; publishing a custom profile skill does not require a suggestion record.

An aggregated row is eligible for promotion when it exists in either worker-profile demand or suggestion records. Rejection changes the taxonomy suggestion status only; it does not hide a worker's independently published custom skill. Promotion remains available for a profile-derived skill even when nobody submitted a separate taxonomy suggestion.

| Status  | Codes                                                             |
| ------- | ----------------------------------------------------------------- |
| `400` | `ERR_REQUEST_QUERY_INVALID`                                     |
| `401` | `ERR_AUTH_ACCESS_TOKEN_INVALID`                                 |
| `403` | `ERR_AUTH_ADMIN_ROLE_REQUIRED`, `ERR_AUTH_ADMIN_MFA_REQUIRED` |
| `422` | `ERR_REQUEST_FIELD_INVALID`                                     |
| `429` | `ERR_RATE_LIMIT_ADMIN`                                          |
| `500` | `ERR_INTERNAL`                                                  |

### 11.2 Promote custom skill

**Endpoint:** `POST /api/v1/admin/categories/promote-custom-skill`

**Request**

```json
{
  "customSkillNormalized": "barber",
  "category": {
    "name": "Barber",
    "slug": "barber",
    "normalizedAliases": ["barber", "men barber", "barbershop"]
  },
  "reasonCode": "REPEATED_CUSTOM_SKILL",
  "reasonText": "Repeated matching worker demand and customer searches.",
  "idempotencyKey": "promote-barber-2026-12"
}
```

**200 success**

```json
{
  "success": true,
  "message": "Custom skill promoted.",
  "data": {
    "categoryId": "665000000000000000000202",
    "normalizedName": "barber",
    "slug": "barber",
    "mappedProfileCount": 14,
    "status": "PROMOTED"
  }
}
```

The normalized skill key may be sourced from either a pending suggestion or matching worker profiles; a prior call to `POST /categories/custom-skills` is not a prerequisite. On promotion, update matching suggestion records if any exist, map matching profiles, and write the audit event atomically.

| Status  | Codes                                                                                                    |
| ------- | -------------------------------------------------------------------------------------------------------- |
| `400` | `ERR_REQUEST_INVALID_JSON`, `ERR_REQUEST_FIELD_MISSING`                                              |
| `401` | `ERR_AUTH_ACCESS_TOKEN_INVALID`                                                                        |
| `403` | `ERR_AUTH_ADMIN_ROLE_REQUIRED`, `ERR_AUTH_ADMIN_MFA_REQUIRED`                                        |
| `404` | `ERR_CUSTOM_SKILL_NOT_FOUND`                                                                           |
| `409` | `ERR_CATEGORY_ALREADY_EXISTS`, `ERR_CATEGORY_SLUG_CONFLICT`, `ERR_ADMIN_PROMOTION_ALREADY_APPLIED` |
| `422` | `ERR_CATEGORY_NAME_INVALID`, `ERR_CATEGORY_ALIAS_CONFLICT`, `ERR_ADMIN_REASON_REQUIRED`            |
| `429` | `ERR_RATE_LIMIT_ADMIN`                                                                                 |
| `500` | `ERR_INTERNAL`                                                                                         |

### 11.3 Merge custom skill

**Endpoint:** `POST /api/v1/admin/categories/merge-custom-skill`

**Request**

```json
{
  "sourceNormalized": "men barber",
  "targetCategoryId": "665000000000000000000202",
  "reasonCode": "DUPLICATE_CATEGORY",
  "reasonText": "Merged spelling variant into the Barber category.",
  "idempotencyKey": "merge-men-barber-2026-12"
}
```

**200 success:** merge result and affected profile count.

| Status  | Codes                                                                |
| ------- | -------------------------------------------------------------------- |
| `400` | `ERR_REQUEST_INVALID_JSON`, `ERR_REQUEST_FIELD_MISSING`          |
| `401` | `ERR_AUTH_ACCESS_TOKEN_INVALID`                                    |
| `403` | `ERR_AUTH_ADMIN_ROLE_REQUIRED`, `ERR_AUTH_ADMIN_MFA_REQUIRED`    |
| `404` | `ERR_CATEGORY_NOT_FOUND`, `ERR_CUSTOM_SKILL_NOT_FOUND`           |
| `409` | `ERR_CATEGORY_MERGE_CONFLICT`, `ERR_ADMIN_MERGE_ALREADY_APPLIED` |
| `422` | `ERR_CATEGORY_ALIAS_CONFLICT`, `ERR_ADMIN_REASON_REQUIRED`       |
| `429` | `ERR_RATE_LIMIT_ADMIN`                                             |
| `500` | `ERR_INTERNAL`                                                     |

### 11.4 Update official category

**Endpoint:** `PATCH /api/v1/admin/categories/:categoryId`

**Request**

```json
{
  "name": "Barber",
  "slug": "barber",
  "normalizedAliases": ["barber", "men barber"],
  "iconKey": "barber",
  "isActive": true,
  "sortOrder": 9,
  "reasonCode": "CATEGORY_MAINTENANCE",
  "reasonText": "Updated category display metadata."
}
```

**200 success:** updated category and audit record reference.

| Status  | Codes                                                                                       |
| ------- | ------------------------------------------------------------------------------------------- |
| `400` | `ERR_REQUEST_INVALID_JSON`, `ERR_REQUEST_FIELD_MISSING`                                 |
| `401` | `ERR_AUTH_ACCESS_TOKEN_INVALID`                                                           |
| `403` | `ERR_AUTH_ADMIN_ROLE_REQUIRED`, `ERR_AUTH_ADMIN_MFA_REQUIRED`                           |
| `404` | `ERR_CATEGORY_NOT_FOUND`                                                                  |
| `409` | `ERR_CATEGORY_SLUG_CONFLICT`, `ERR_CATEGORY_ALIAS_CONFLICT`                             |
| `422` | `ERR_CATEGORY_NAME_INVALID`, `ERR_ADMIN_REASON_REQUIRED`, `ERR_REQUEST_FIELD_INVALID` |
| `429` | `ERR_RATE_LIMIT_ADMIN`                                                                    |
| `500` | `ERR_INTERNAL`                                                                            |

### 11.5 Worker verification decision

**Endpoint:** `POST /api/v1/admin/workers/:workerProfileId/verification`

**Request**

```json
{
  "status": "VERIFIED",
  "reasonCode": "IDENTITY_PROFILE_APPROVED",
  "reasonText": "Submitted evidence reviewed.",
  "caseId": "verification-case-123"
}
```

Allowed status: `VERIFIED`, `REJECTED`, `SUSPENDED`, `UNVERIFIED`, `PENDING_REVIEW`.

**200 success**

```json
{
  "success": true,
  "message": "Worker verification updated.",
  "data": {
    "workerProfileId": "665000000000000000000101",
    "verificationStatus": "VERIFIED",
    "verificationReviewedAt": "2026-12-05T09:30:00.000Z"
  }
}
```

| Status  | Codes                                                                     |
| ------- | ------------------------------------------------------------------------- |
| `400` | `ERR_REQUEST_INVALID_JSON`, `ERR_REQUEST_FIELD_MISSING`               |
| `401` | `ERR_AUTH_ACCESS_TOKEN_INVALID`                                         |
| `403` | `ERR_AUTH_ADMIN_ROLE_REQUIRED`, `ERR_AUTH_ADMIN_MFA_REQUIRED`         |
| `404` | `ERR_WORKER_PROFILE_NOT_FOUND`                                          |
| `409` | `ERR_WORKER_VERIFICATION_ALREADY_APPLIED`                               |
| `422` | `ERR_WORKER_VERIFICATION_STATUS_INVALID`, `ERR_ADMIN_REASON_REQUIRED` |
| `429` | `ERR_RATE_LIMIT_ADMIN`                                                  |
| `500` | `ERR_INTERNAL`                                                          |

### 11.6 Suspend worker/profile

**Endpoint:** `POST /api/v1/admin/workers/:workerProfileId/suspend`

**Request**

```json
{
  "reasonCode": "SAFETY_REPORT",
  "reasonText": "Temporarily suspended pending investigation.",
  "caseId": "report-case-456",
  "preventNewBookings": true
}
```

**200 success:** suspended profile and account/public discovery status.

| Status  | Codes                                                             |
| ------- | ----------------------------------------------------------------- |
| `400` | `ERR_REQUEST_INVALID_JSON`, `ERR_REQUEST_FIELD_MISSING`       |
| `401` | `ERR_AUTH_ACCESS_TOKEN_INVALID`                                 |
| `403` | `ERR_AUTH_ADMIN_ROLE_REQUIRED`, `ERR_AUTH_ADMIN_MFA_REQUIRED` |
| `404` | `ERR_WORKER_PROFILE_NOT_FOUND`                                  |
| `409` | `ERR_WORKER_PROFILE_ALREADY_SUSPENDED`                          |
| `422` | `ERR_ADMIN_REASON_REQUIRED`, `ERR_REQUEST_FIELD_INVALID`      |
| `429` | `ERR_RATE_LIMIT_ADMIN`                                          |
| `500` | `ERR_INTERNAL`                                                  |

### 11.7 Report/complaint queue

**Endpoint:** `GET /api/v1/admin/reports`

**Query:** `targetType=WORKER_PROFILE|REVIEW|USER`, `status=OPEN|IN_REVIEW|RESOLVED`, `page`, `pageSize`

**200 success:** page of report cases with target summary, reporter identity only as required, reason codes, status, and timestamps.

| Status  | Codes                                                             |
| ------- | ----------------------------------------------------------------- |
| `400` | `ERR_REQUEST_QUERY_INVALID`                                     |
| `401` | `ERR_AUTH_ACCESS_TOKEN_INVALID`                                 |
| `403` | `ERR_AUTH_ADMIN_ROLE_REQUIRED`, `ERR_AUTH_ADMIN_MFA_REQUIRED` |
| `422` | `ERR_REQUEST_FIELD_INVALID`                                     |
| `429` | `ERR_RATE_LIMIT_ADMIN`                                          |
| `500` | `ERR_INTERNAL`                                                  |

### 11.8 Resolve report

**Endpoint:** `POST /api/v1/admin/reports/:caseId/resolve`

**Request**

```json
{
  "outcome": "NO_ACTION",
  "reasonCode": "INSUFFICIENT_EVIDENCE",
  "reasonText": "Resolved after review.",
  "hideTarget": false
}
```

**200 success:** case state and redacted target summary.

| Status  | Codes                                                               |
| ------- | ------------------------------------------------------------------- |
| `400` | `ERR_REQUEST_INVALID_JSON`, `ERR_REQUEST_FIELD_MISSING`         |
| `401` | `ERR_AUTH_ACCESS_TOKEN_INVALID`                                   |
| `403` | `ERR_AUTH_ADMIN_ROLE_REQUIRED`, `ERR_AUTH_ADMIN_MFA_REQUIRED`   |
| `404` | `ERR_ADMIN_REPORT_NOT_FOUND`                                      |
| `409` | `ERR_ADMIN_REPORT_ALREADY_RESOLVED`                               |
| `422` | `ERR_ADMIN_REPORT_OUTCOME_INVALID`, `ERR_ADMIN_REASON_REQUIRED` |
| `429` | `ERR_RATE_LIMIT_ADMIN`                                            |
| `500` | `ERR_INTERNAL`                                                    |

### 11.9 Hide or restore review

**Endpoints:** `POST /api/v1/admin/reviews/:reviewId/hide`, `POST /api/v1/admin/reviews/:reviewId/restore`

**Request**

```json
{
  "reasonCode": "MODERATED_CONTENT",
  "reasonText": "The submitted comment violated publication rules.",
  "caseId": "review-report-789"
}
```

**200 success:** new moderation status and recalculated worker rating summary.

| Status  | Codes                                                             |
| ------- | ----------------------------------------------------------------- |
| `400` | `ERR_REQUEST_INVALID_JSON`, `ERR_REQUEST_FIELD_MISSING`       |
| `401` | `ERR_AUTH_ACCESS_TOKEN_INVALID`                                 |
| `403` | `ERR_AUTH_ADMIN_ROLE_REQUIRED`, `ERR_AUTH_ADMIN_MFA_REQUIRED` |
| `404` | `ERR_REVIEW_NOT_FOUND`                                          |
| `409` | `ERR_REVIEW_ALREADY_HIDDEN`, `ERR_REVIEW_ALREADY_RESTORED`    |
| `422` | `ERR_ADMIN_REASON_REQUIRED`                                     |
| `429` | `ERR_RATE_LIMIT_ADMIN`                                          |
| `500` | `ERR_INTERNAL`                                                  |

### 11.10 Basic metrics

**Endpoint:** `GET /api/v1/admin/metrics`

**Query:** `from`, `to`, `groupBy=day|week`

**200 success:** aggregate counts only for onboarding, discovery, booking, completion/cancellation, rating, custom skills, and moderation queue age. No raw customer location or issue text.

| Status  | Codes                                                             |
| ------- | ----------------------------------------------------------------- |
| `400` | `ERR_REQUEST_QUERY_INVALID`                                     |
| `401` | `ERR_AUTH_ACCESS_TOKEN_INVALID`                                 |
| `403` | `ERR_AUTH_ADMIN_ROLE_REQUIRED`, `ERR_AUTH_ADMIN_MFA_REQUIRED` |
| `422` | `ERR_METRIC_RANGE_INVALID`                                      |
| `429` | `ERR_RATE_LIMIT_ADMIN`                                          |
| `500` | `ERR_INTERNAL`                                                  |

## 12. Health and operational routes

### 12.1 Health

**Endpoint:** `GET /health`

**Auth:** None

**200 success**

```json
{
  "success": true,
  "message": "Service is healthy.",
  "data": {
    "status": "HEALTHY",
    "timestamp": "2026-12-05T09:00:00.000Z"
  }
}
```

| Status  | Codes                     |
| ------- | ------------------------- |
| `503` | `ERR_SERVICE_NOT_READY` |
| `500` | `ERR_INTERNAL`          |

### 12.2 Readiness

**Endpoint:** `GET /health/ready`

**Auth:** Internal network or platform health policy

**200 success:** data includes MongoDB, Redis, queue, and provider-configuration readiness booleans without secrets.

| Status  | Codes                                                              |
| ------- | ------------------------------------------------------------------ |
| `401` | `ERR_AUTH_HEALTH_CHECK_FORBIDDEN` when authentication is enabled |
| `503` | `ERR_SERVICE_NOT_READY`                                          |
| `500` | `ERR_INTERNAL`                                                   |
