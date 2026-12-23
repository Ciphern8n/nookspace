# Activity Diagram — Reserve a Room

The activity diagram expands `reservation_service.create_reservation` into decision nodes,
showing the validation order, database locks and every terminal error path.

```mermaid
flowchart TD
    Start([Customer submits reservation]) --> ClientCheck["Client validates end > start<br/>and future start"]
    ClientCheck -->|invalid| ClientError["Show inline validation message"]
    ClientCheck -->|valid| Request["POST /api/reservations with Bearer JWT"]
    Request --> Auth{"JWT valid, user active,<br/>token_version current,<br/>role CUSTOMER?"}
    Auth -->|no| E401["401 UNAUTHORIZED / 403 FORBIDDEN"]
    Auth -->|yes| Window{"end_time > start_time<br/>and start in the future?<br/>(Africa/Algiers)"}
    Window -->|no| E422["422 INVALID_TIME_RANGE / PAST_SLOT"]
    Window -->|yes| Sweep["UPDATE expired CONFIRMED reservations<br/>to COMPLETED"]
    Sweep --> LockUser["SELECT user FOR UPDATE"]
    LockUser --> Active{"Account active?"}
    Active -->|no| E403["403 ACCOUNT_DISABLED"]
    Active -->|yes| Count["COUNT CONFIRMED reservations<br/>for this customer"]
    Count --> Quota{"count < 2?"}
    Quota -->|no| E409Q["409 ACTIVE_RESERVATION_LIMIT"]
    Quota -->|yes| LockRoom["SELECT room FOR UPDATE"]
    LockRoom --> RoomExists{"Room exists?"}
    RoomExists -->|no| E404["404 ROOM_NOT_FOUND"]
    RoomExists -->|yes| RoomActive{"Room is_active?"}
    RoomActive -->|no| E409U["409 ROOM_UNAVAILABLE"]
    RoomActive -->|yes| Closed{"Closure, weekend policy<br/>or active holiday?"}
    Closed -->|yes| E409C["409 ROOM_CLOSED"]
    Closed -->|no| Overlap{"Overlapping CONFIRMED<br/>reservation exists?"}
    Overlap -->|yes| E409B["409 ROOM_ALREADY_BOOKED"]
    Overlap -->|no| Quote["calculate_quote:<br/>base = hourly_price * minutes / 60<br/>30% if off-peak or verified university email"]
    Quote --> Insert["INSERT reservation (CONFIRMED)<br/>and COMMIT"]
    Insert --> Race{"Exclusion constraint<br/>violated?"}
    Race -->|yes| Rollback["ROLLBACK transaction"]
    Rollback --> E409B
    Race -->|no| Success["201 ReservationRead"]
    Success --> Refresh["Invalidate SWR caches,<br/>show confirmation, open dashboard"]
    Refresh --> End([Reservation visible in dashboard])

    E401 --> EndError([Error envelope shown to customer])
    E422 --> EndError
    E403 --> EndError
    E404 --> EndError
    E409Q --> EndError
    E409U --> EndError
    E409C --> EndError
    E409B --> EndError
```

## Guard summary

1. **Authentication** runs in the FastAPI dependency before the service is called; the role
   check restricts booking to `CUSTOMER` accounts.
2. **Time validation** uses the `Africa/Algiers` timezone. Times are whole minutes, single day,
   and `end_time` must be strictly later than `start_time`.
3. **Completion sweep** runs first inside the transaction so an ended reservation cannot keep
   consuming the customer's two-reservation quota.
4. **User lock** serialises a customer's concurrent requests before the quota count.
5. **Room lock** serialises bookings for the same room before policy and overlap checks.
6. **Calendar policy** checks per-room closures first, then weekend closure (Friday/Saturday),
   then active public holidays for Algeria.
7. **Pricing** is recalculated on the server; browser input never sets the discount or the
   `university_email_verified` flag.
8. **Race guard** maps an exclusion-constraint `IntegrityError` to the same
   `409 ROOM_ALREADY_BOOKED` response as the pre-check.
