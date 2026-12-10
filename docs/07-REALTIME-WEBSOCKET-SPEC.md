# Real-Time WebSocket Specification

## 1. Transport, library, and purpose

Service Finder uses Socket.IO over a secure WebSocket/long-polling fallback with TLS. REST remains the durable source of truth. Socket.IO is used for low-latency in-app delivery of account, booking, and public aggregate changes.

Socket.IO is introduced with the booking workflow. It must not be used to continuously transmit worker GPS or as the only copy of a booking/status update.

## 2. Connection handshake

```text
socket = io(API_ORIGIN, {
  path: "/socket.io",
  transports: ["websocket", "polling"],
  auth: {
    accessToken: "<short-lived JWT>"
  },
  reconnection: true,
  reconnectionAttempts: 10,
  reconnectionDelay: 1000,
  reconnectionDelayMax: 30000
})
```

The access token is sent only in the handshake auth payload or a secure upgrade mechanism; it is not embedded in a shareable room name or URL.

### 2.1 Handshake validation

1. Verify JWT signature, issuer, audience, expiry, and session/account version.
2. Load the active account and role.
3. Reject suspended/deactivated/revoked accounts.
4. Assign one canonical socket ID for the connection.
5. Automatically join `user:<id>` after authorization.
6. Join `worker:<id>` only for an account with `WORKER` role and a profile owned by that user.
7. Permit `booking:<id>` joins only after checking customer ownership or assigned worker relationship.
8. Admin room names are separate and require server-side admin privilege and MFA/session policy.

Rejected handshake callback:

```json
{
  "ok": false,
  "code": "ERR_SOCKET_AUTH_FAILED",
  "message": "Socket connection is not authorized."
}
```

## 3. Room naming and authorization

| Room | Format | Participants |
|---|---|---|
| User private | `user:<userId>` | The same user only |
| Worker private | `worker:<workerId>` | Worker account only |
| Booking | `booking:<bookingId>` | Booking customer and assigned worker only |
| Admin case/verification | `admin:<adminRoomId>` | Authorized admin sessions only |

Room membership is never accepted from an arbitrary client event. The server joins and leaves it after REST/JWT authorization and booking participation checks.

### 3.1 Room lifecycle

- Socket connect joins `user:<id>` and `worker:<id>` only when applicable.
- When booking details are opened, call `booking:subscribe` or have the REST API return an authorized room key. The server always revalidates ownership.
- On booking cancellation/completion/rejection/expiry, leave authorization is revalidated. The customer/worker may remain in the room if they are participants, but terminal state payload is delivered once or via REST reconciliation.
- Disconnect removes all memberships.

## 4. Common acknowledgement envelope

Client-to-server events that mutate state or subscribe should return an acknowledgement:

```json
{
  "ok": true,
  "requestId": "req_socket_example",
  "data": {}
}
```

Error:

```json
{
  "ok": false,
  "code": "ERR_SOCKET_RATE_LIMITED",
  "message": "Please wait before retrying.",
  "data": null
}
```

Acknowledgements confirm server receipt/processing only where the event mutates state. Acknowledgement is not the durable transaction result when REST is available.

## 5. Client-to-server events

### 5.1 `booking:subscribe`

Join the authorized booking room and receive the latest persisted status summary.

**Payload**

```json
{
  "bookingId": "665000000000000000000301",
  "clientVersion": "mobile-1"
}
```

**Acknowledgement success**

```json
{
  "ok": true,
  "data": {
    "bookingId": "665000000000000000000301",
    "room": "booking:<bookingId>",
    "status": "PENDING",
    "statusVersion": 0
  }
}
```

**Errors:** `ERR_SOCKET_AUTH_REQUIRED`, `ERR_SOCKET_BOOKING_FORBIDDEN`, `ERR_BOOKING_NOT_FOUND`, `ERR_SOCKET_RATE_LIMITED`, `ERR_INTERNAL`.

### 5.2 `booking:unsubscribe`

Leave a booking room.

**Payload**

```json
{
  "bookingId": "665000000000000000000301"
}
```

**Ack:** `{ "ok": true, "data": { "bookingId": "...", "subscribed": false } }`

**Errors:** `ERR_SOCKET_AUTH_REQUIRED`, `ERR_REQUEST_INVALID`, `ERR_INTERNAL`.

### 5.3 `booking:ping`

Lightweight liveness only. It must not transmit coordinates.

**Payload**

```json
{
  "bookingId": "665000000000000000000301",
  "sentAt": "2026-12-05T08:20:00.000Z"
}
```

**Ack**

```json
{
  "ok": true,
  "data": {
    "serverTime": "2026-12-05T08:20:00.100Z"
  }
}
```

**Errors:** `ERR_SOCKET_AUTH_REQUIRED`, `ERR_SOCKET_BOOKING_FORBIDDEN`, `ERR_SOCKET_RATE_LIMITED`, `ERR_INTERNAL`.

### 5.4 `notification:read`

Mark an in-app notification read.

**Payload**

```json
{
  "notificationId": "665000000000000000000501",
  "readAt": "2026-12-05T08:25:00.000Z"
}
```

**Ack**

```json
{
  "ok": true,
  "data": {
    "notificationId": "665000000000000000000501",
    "readAt": "2026-12-05T08:25:00.000Z"
  }
}
```

**Errors:** `ERR_SOCKET_AUTH_REQUIRED`, `ERR_NOTIFICATION_NOT_FOUND`, `ERR_NOTIFICATION_FORBIDDEN`, `ERR_SOCKET_RATE_LIMITED`, `ERR_INTERNAL`.

### 5.5 `worker:availability_changed`

Worker sends availability intent only after REST successfully persisted it. Socket delivery is optional; the REST availability endpoint is authoritative.

**Payload**

```json
{
  "isAvailable": true,
  "updatedAt": "2026-12-05T09:00:00.000Z"
}
```

The server ignores client-supplied status unless it matches the persisted worker profile. It may return the persisted state.

**Ack**

```json
{
  "ok": true,
  "data": {
    "isAvailable": true,
    "updatedAt": "2026-12-05T09:00:00.000Z"
  }
}
```

**Errors:** `ERR_SOCKET_AUTH_REQUIRED`, `ERR_AUTH_WORKER_ROLE_REQUIRED`, `ERR_WORKER_PROFILE_NOT_FOUND`, `ERR_WORKER_AVAILABILITY_CONFLICT`, `ERR_SOCKET_RATE_LIMITED`, `ERR_INTERNAL`.

### 5.6 Prohibited client events

Clients must not emit:

- arbitrary room join/event names;
- `booking:status_updated` or `booking:new_request` as a mutation;
- `worker:location_ping`;
- customer/worker identity claims;
- direct rating aggregate updates;
- custom category creation or worker verification data.

Any unknown or privileged event is rejected or ignored and should be logged with a sanitized request/socket identifier.

## 6. Server-to-client events

### 6.1 `booking:new_request`

Recipient: `worker:<workerId>`.

**Payload**

```json
{
  "eventId": "evt_01",
  "bookingId": "665000000000000000000301",
  "status": "PENDING",
  "statusVersion": 0,
  "requestedSkill": {
    "kind": "CUSTOM",
    "name": "Barber"
  },
  "issueSummary": "Haircut and beard trim at home.",
  "preferredTime": {
    "kind": "SCHEDULED",
    "at": "2026-12-06T12:00:00.000Z"
  },
  "requestedAt": "2026-12-05T08:00:00.000Z",
  "expiresAt": null
}
```

Issue text is bounded and push payload never includes exact private address/photo. Worker fetches full detail through REST after seeing the event.

### 6.2 `booking:status_updated`

Recipients: `booking:<bookingId>`, `user:<customerId>`, `user:<workerId>`, and authorized booking room.

**Payload**

```json
{
  "eventId": "evt_02",
  "bookingId": "665000000000000000000301",
  "fromStatus": "PENDING",
  "status": "ACCEPTED",
  "statusVersion": 1,
  "actorType": "WORKER",
  "reasonCode": null,
  "updatedAt": "2026-12-05T08:15:00.000Z"
}
```

Terminal statuses use `REJECTED`, `EXPIRED`, `COMPLETED`, or `CANCELLED`. The payload contains no private issue/address/photo data.

### 6.3 `booking:cancelled`

Recipient: both participants.

**Payload**

```json
{
  "eventId": "evt_03",
  "bookingId": "665000000000000000000301",
  "status": "CANCELLED",
  "statusVersion": 2,
  "cancelledBy": "CUSTOMER",
  "reasonCode": "CUSTOMER_CHANGED_PLAN",
  "cancelledAt": "2026-12-05T09:00:00.000Z"
}
```

Reason text is omitted unless a product privacy decision permits it.

### 6.4 `booking:expired`

Recipient: both participants.

**Payload**

```json
{
  "eventId": "evt_04",
  "bookingId": "665000000000000000000301",
  "status": "EXPIRED",
  "statusVersion": 1,
  "expiredAt": "2026-12-05T09:30:00.000Z"
}
```

### 6.5 `worker:availability_changed`

Recipient: open discovery clients are not notified by default. The server may update `user:<userId>` for the owning worker.

**Payload**

```json
{
  "eventId": "evt_05",
  "workerId": "665000000000000000000001",
  "isAvailable": true,
  "updatedAt": "2026-12-05T09:00:00.000Z"
}
```

Public discovery clients should refresh discovery only when a later product decision defines a valid broadcast; the MVP avoids exposing exact availability changes to arbitrary users.

### 6.6 `worker:rating_updated`

Recipient: public profile followers are not a feature. This may be emitted to `user:<workerId>` and booking participants.

**Payload**

```json
{
  "eventId": "evt_06",
  "workerId": "665000000000000000000001",
  "averageRating": 4.8,
  "totalReviews": 15,
  "updatedAt": "2026-12-06T14:00:00.000Z"
}
```

No customer or review comment is included.

### 6.7 `account:security_changed`

Recipient: `user:<userId>`.

**Payload**

```json
{
  "eventId": "evt_07",
  "change": "SESSION_REVOKED",
  "at": "2026-12-05T10:00:00.000Z"
}
```

Examples: `SESSION_REVOKED`, `ACCOUNT_SUSPENDED`, `ROLE_CHANGED`. The client must invalidate local protected session state and call REST sign-in/logout reconciliation.

### 6.8 `notification:created`

Recipient: `user:<recipientId>`.

**Payload**

```json
{
  "eventId": "evt_08",
  "notificationId": "665000000000000000000501",
  "type": "BOOKING_NEW_REQUEST",
  "bookingId": "665000000000000000000301",
  "title": "New service request",
  "body": "A customer requested a service.",
  "createdAt": "2026-12-05T08:00:00.000Z"
}
```

No exact address or private issue photo is included.

### 6.9 `worker:location_ping`

**MVP status: prohibited/not implemented.**

The old event name may appear in roadmap discussions, but it must not be accepted from clients or emitted for discovery/active jobs in the MVP.

## 7. Event delivery rules

1. Commit MongoDB state before socket emit.
2. Emit server-generated events only; client mutation events are not broadcast.
3. Event payloads include minimal navigation/state data, never private address/photos/OTP/access tokens.
4. One booking transition emits at most one canonical status event. Duplicate queue/job retries do not emit duplicate notifications unless the original event/notification ID is unknown.
5. Event IDs are unique and idempotent. Clients may use `(eventId, type)` to avoid duplicate UI updates.
6. Socket delivery failure never rolls back MongoDB state.
7. Socket reconnect fetches REST state for open screens and notification inbox.
8. The server rate-limits subscribe, ping, and read events. State mutations happen only through REST.

## 8. Reconnection and fallback

### 8.1 Connection states

- `connecting`
- `connected`
- `reconnecting`
- `offline`
- `server_unavailable`

The UI must show a non-destructive offline banner and preserve draft booking fields and status query state.

### 8.2 Reconnection sequence

1. Preserve the access token and request a refresh if expired.
2. Reconnect Socket.IO with the new access token.
3. Revalidate/renew JWT handshake.
4. Rejoin private room.
5. Re-subscribe to open booking rooms.
6. Fetch each open booking by REST.
7. Merge only newer server status/version. Ignore stale socket payloads with lower `statusVersion`.
8. Refresh notifications/inbox after reconnect.

### 8.3 REST fallback

The app polls or manually refreshes the booking only at explicit screen/reconnect intervals if socket service is unavailable. Automatic polling must be bounded and stop in the background. Push notifications do not replace the REST read.

## 9. Scaling and Redis adapter

For a single API instance, an in-process Socket.IO registry is acceptable for the pilot. Before horizontal scaling:

- Add the Redis Socket.IO adapter.
- Use sticky load-balancing only if the selected transport requires it; an adapter should handle cross-node fan-out.
- Configure Redis separately with authentication/TLS based on hosting.
- Ensure room names and JWT authorization logic run on the server node receiving events.
- Load-test reconnection and fan-out.
- Do not derive room membership from Redis cache without MongoDB authorization verification.

BullMQ notification jobs emit to Socket.IO only after booking state/notification records exist. Socket delivery should be idempotent to repeated queue jobs.

## 10. Security and abuse controls

- Verify JWT on connection and again for room join/subscription-sensitive operations.
- Reject cross-user room joins server-side.
- Bound payload size and event rate.
- Do not accept status mutations over socket.
- Do not echo unvalidated arbitrary objects.
- Strip PII from socket logs.
- Rotate/revoke sessions; account suspension and role changes emit `account:security_changed` and invalidate the connection.
- Use request IDs and event IDs for traceability.
- TLS is mandatory in staging/production.

## 11. Socket test matrix

- Valid customer subscribes to their booking.
- Customer cannot subscribe to another customer's booking.
- Worker can subscribe only to assigned booking.
- Random account/worker/booking room names are rejected.
- Access JWT expires and reconnect refreshes it.
- Socket event lost: REST refresh returns MongoDB status.
- Duplicate event ID: client does not duplicate UI update.
- Duplicate queue job: no duplicate notification or state transition.
- Stale socket statusVersion: client ignores or reconciles to newer REST status.
- Redis unavailable: booking state remains durable; socket fan-out is degraded predictably.
- Socket origin/CORS policy rejects unauthorized browser clients.
