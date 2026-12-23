# Sequence Diagram — Customer Makes a Reservation

This sequence describes the critical path implemented by `POST /api/reservations`
(`backend/app/api/routes/reservations.py` → `services/reservation_service.create_reservation`).
The same flow is shared by `POST /api/reservations/quote` up to the quote calculation.

```mermaid
sequenceDiagram
    autonumber
    actor C as Customer
    participant UI as React SPA (Vercel)
    participant API as FastAPI route
    participant Auth as Auth dependency
    participant RS as reservation_service
    participant PR as pricing_service
    participant HC as holiday_service
    participant DB as PostgreSQL (Neon)

    C->>UI: Select room, date and time, click "Confirm reservation"
    UI->>UI: Client validation (end > start, future slot)
    UI->>API: POST /api/reservations (Bearer JWT)
    API->>Auth: Decode JWT, load user, check is_active, token_version and CUSTOMER role
    Auth-->>API: Authenticated customer

    alt Invalid token or wrong role
        Auth-->>API: 401 UNAUTHORIZED or 403 FORBIDDEN
        API-->>UI: 401 / 403 error envelope
    else Authenticated customer
        API->>RS: create_reservation(db, user, payload)
        RS->>RS: validate_time_window + ensure_future_slot (Africa/Algiers)

        alt End time not after start or start not in the future
            RS-->>API: ValidationAppError (INVALID_TIME_RANGE / PAST_SLOT)
            API-->>UI: 422 validation error envelope
        else Valid slot
            RS->>DB: UPDATE reservations SET status = 'COMPLETED' WHERE CONFIRMED and ended
            RS->>DB: SELECT users WHERE id = :id FOR UPDATE
            DB-->>RS: Locked user row

            alt Account disabled
                RS-->>API: ForbiddenError ACCOUNT_DISABLED (403)
                API-->>UI: 403 error envelope
            else Account active
                RS->>DB: COUNT CONFIRMED reservations for user
                DB-->>RS: active_count

                alt active_count >= 2
                    RS-->>API: ConflictError ACTIVE_RESERVATION_LIMIT (409)
                    API-->>UI: 409 error envelope
                else Quota available
                    RS->>DB: SELECT rooms WHERE id = :room_id FOR UPDATE
                    DB-->>RS: Locked room row

                    alt Room missing or inactive
                        RS-->>API: NotFoundError ROOM_NOT_FOUND or ConflictError ROOM_UNAVAILABLE
                        API-->>UI: 404 or 409 error envelope
                    else Room active
                        RS->>HC: assert_room_open(db, room, date)
                        HC->>DB: Lookup RoomClosure + active Holiday for the date
                        HC-->>RS: Open, or ConflictError ROOM_CLOSED (closure, weekend, holiday)

                        alt Room closed on that date
                            RS-->>API: ConflictError ROOM_CLOSED (409)
                            API-->>UI: 409 error envelope
                        else Room open
                            RS->>DB: SELECT 1 FROM reservations WHERE room = :id AND date = :d AND CONFIRMED AND overlap
                            DB-->>RS: existing reservation or none

                            alt Overlapping CONFIRMED reservation found
                                RS-->>API: ConflictError ROOM_ALREADY_BOOKED (409)
                                API-->>UI: 409 error envelope
                            else Slot free
                                RS->>PR: calculate_quote(hourly_price, start, end, university_eligible)
                                PR-->>RS: PriceQuote (30% if off-peak 08:00-11:00 or verified university email, never stacked)
                                RS->>DB: INSERT reservation (CONFIRMED) + COMMIT

                                alt Concurrent insert wins the race (exclusion constraint)
                                    DB-->>RS: IntegrityError no_overlapping_confirmed_reservations
                                    RS->>DB: ROLLBACK
                                    RS-->>API: ConflictError ROOM_ALREADY_BOOKED (409)
                                    API-->>UI: 409 error envelope
                                else Insert committed
                                    DB-->>RS: Reservation row (201)
                                    RS-->>API: Reservation
                                    API-->>UI: 201 ReservationRead
                                    UI->>UI: Invalidate SWR caches, show confirmation, open dashboard
                                end
                            end
                        end
                    end
                end
            end
        end
    end
```

## Concurrency and integrity notes

- Locking order is always **user row → room row**, so two concurrent bookings for the same
  customer and room cannot interleave in a way that breaks the quota.
- `SELECT … FOR UPDATE` on the room serialises competing bookings for the same room; the
  overlap pre-check therefore observes committed reservations.
- The PostgreSQL exclusion constraint `no_overlapping_confirmed_reservations` is the final
  guard: if two transactions still reach the insert together, the loser receives an
  `IntegrityError` mapped to `409 ROOM_ALREADY_BOOKED`.
- Cancellation (`PATCH /api/reservations/{id}/cancel`) locks only the reservation row, checks
  ownership (non-owners receive `404 RESERVATION_NOT_FOUND` to avoid leaking existence), and
  enforces `ALREADY_CANCELLED`, `ALREADY_COMPLETED` and `CANNOT_CANCEL_STARTED` conflicts.
- Prices are computed with `Decimal` and rounded half-up to two decimal places; the client
  preview is advisory and the server always recalculates on insert.
