# Reservation State Machine

A reservation has exactly three states (`ReservationStatus`). Creation always begins in
`CONFIRMED`; the only two outgoing transitions are cancellation before the session starts and
automatic completion after the session ends.

```mermaid
stateDiagram-v2
    direction LR

    [*] --> CONFIRMED : create_reservation() succeeds (201)

    CONFIRMED --> CANCELLED : cancel_reservation() [owner or MANAGER, now < start_time]
    CONFIRMED --> CANCELLED : sets cancelled_at = now_utc()
    CONFIRMED --> COMPLETED : complete_past_reservations() [now >= date + end_time]

    CANCELLED --> [*]
    COMPLETED --> [*]

    note right of CONFIRMED
        Holds one of the customer's two active slots.
        Participates in overlap checks and the exclusion constraint.
    end note

    note right of CANCELLED
        Terminal. Frees the room slot and the customer's quota.
        cancelled_at is populated; repeated cancel returns 409 ALREADY_CANCELLED.
    end note

    note right of COMPLETED
        Terminal. Set lazily by the sweep that runs before
        quota checks and list/read/cancel operations.
        Cannot be cancelled: 409 ALREADY_COMPLETED.
    end note
```

## Transition table

| From | Event | Guard | Result | Errors / notes |
| --- | --- | --- | --- | --- |
| — (none) | `POST /api/reservations` | Future start in `Africa/Algiers`, valid window, room active and open, no overlap, quota < 2 | `CONFIRMED` | `422`, `404`, `409 ROOM_CLOSED`, `409 ROOM_ALREADY_BOOKED`, `409 ACTIVE_RESERVATION_LIMIT` |
| `CONFIRMED` | `PATCH /api/reservations/{id}/cancel` | Actor is the owner or a `MANAGER`; `now < reservation_date + start_time` | `CANCELLED` with `cancelled_at` | `409 CANNOT_CANCEL_STARTED` once the start time is reached |
| `CONFIRMED` | Time passes `reservation_date + end_time` | Sweep triggered by `create_reservation`, `list_user_reservations`, `get_reservation`, `cancel_reservation` | `COMPLETED` | Updates `status` and `updated_at`; no HTTP call required |
| `CANCELLED` | Cancel again | — | — | `409 ALREADY_CANCELLED` |
| `COMPLETED` | Cancel | — | — | `409 ALREADY_COMPLETED`; a session that has already started is also rejected with `409 CANNOT_CANCEL_STARTED` |
| `CANCELLED` / `COMPLETED` | Any reactivation | — | — | Not implemented |

## Persistence rules

- `reservations.status` is constrained to `CONFIRMED`, `CANCELLED`, `COMPLETED`
  (`CheckConstraint status_valid`).
- The exclusion constraint `no_overlapping_confirmed_reservations` applies only to rows with
  `status = 'CONFIRMED'`, so cancelling immediately frees the slot for rebooking.
- `cancelled_at` is nullable and set only on the `CONFIRMED → CANCELLED` transition.
- The "no cancel after start" guard also protects the in-progress state (`CONFIRMED` between
  start and end), because completion only happens after the end time.
- Automatic completion is a single set-based `UPDATE`, so it is idempotent and safe under
  concurrent requests.
