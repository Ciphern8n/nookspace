# Class Diagram

The domain model mirrors the SQLAlchemy models in `backend/app/models`. Service classes are
stateless modules (`services/*.py`) that coordinate the models through a SQLAlchemy `Session`.
Types are Python types; `Decimal` columns are stored as PostgreSQL `NUMERIC`.

```mermaid
classDiagram
    direction TB

    class User {
        +int id
        +str full_name
        +str email
        +str password_hash
        +UserRole role
        +str university_email
        +bool university_email_verified
        +bool is_active
        +int token_version
        +datetime created_at
        +datetime updated_at
    }

    class Room {
        +int id
        +str name
        +str description
        +int capacity
        +str location
        +Decimal base_hourly_price
        +bool is_active
        +bool closed_on_weekends
        +bool closed_on_holidays
        +datetime created_at
        +datetime updated_at
    }

    class Equipment {
        +int id
        +str name
        +datetime created_at
    }

    class Reservation {
        +int id
        +int user_id
        +int room_id
        +date reservation_date
        +time start_time
        +time end_time
        +Decimal base_price
        +Decimal discount_percentage
        +Decimal discount_amount
        +Decimal final_price
        +ReservationStatus status
        +datetime created_at
        +datetime updated_at
        +datetime cancelled_at
    }

    class Holiday {
        +int id
        +date date
        +str name
        +str country
        +bool is_active
        +str source
        +datetime created_at
        +datetime updated_at
    }

    class RoomClosure {
        +int id
        +int room_id
        +date date
        +str reason
        +datetime created_at
    }

    class UniversityEmailToken {
        +int id
        +int user_id
        +str email
        +str token_hash
        +datetime expires_at
        +datetime used_at
        +datetime created_at
    }

    class UserRole {
        <<enumeration>>
        CUSTOMER
        MANAGER
    }

    class ReservationStatus {
        <<enumeration>>
        CONFIRMED
        CANCELLED
        COMPLETED
    }

    class PricingService {
        +validate_time_window(start, end)
        +duration_minutes(start, end) int
        +is_off_peak(start, end) bool
        +calculate_quote(hourly_price, start, end, university_eligible) PriceQuote
        +quote_to_breakdown(quote) PriceBreakdown
    }

    class ReservationService {
        +complete_past_reservations(db) int
        +quote_for_room(db, payload, university_eligible) PriceQuote
        +create_reservation(db, user, payload) Reservation
        +list_user_reservations(db, user) list~Reservation~
        +get_reservation(db, user, reservation_id) Reservation
        +cancel_reservation(db, user, reservation_id) Reservation
    }

    class AvailabilityService {
        +parse_equipment_filter(raw) list~str~
        +search_available_rooms(db, filters) list~RoomAvailability~
    }

    class HolidayCalendarService {
        +is_weekend(date) bool
        +active_holiday_map(db, dates) dict
        +calendar_closed_reason(room, date, holiday_name) str
        +assert_room_open(db, room, reservation_date)
        +HolidayProvider.fetch_year(year) list
    }

    class AuthService {
        +register_user(db, payload) tuple
        +login_user(db, payload) tuple
        +logout_user(db, user)
        +update_profile(db, user, payload) User
        +request_university_verification(db, user) VerificationRequestResult
        +confirm_university_email(db, user, raw_token) User
    }

    class RoomService {
        +list_rooms(db, include_inactive, filters) list~Room~
        +get_room(db, room_id, include_inactive) Room
        +create_room(db, payload) Room
        +update_room(db, room_id, payload) Room
        +delete_room(db, room_id) str
    }

    class AdminService {
        +get_dashboard(db) AdminDashboardStats
        +list_reservations(db, filters) AdminReservationPage
        +get_reservation(db, reservation_id) AdminReservationRead
        +cancel_reservation(db, manager, reservation_id) AdminReservationRead
        +list_users(db, filters) AdminUserPage
    }

    class CalendarAdminService {
        +list_holidays(db, year, include_inactive) list~Holiday~
        +create_holiday(db, payload) Holiday
        +update_holiday(db, holiday_id, payload) Holiday
        +list_closures(db, filters) list
        +create_closure(db, payload) AdminRoomClosureRead
        +update_closure(db, closure_id, payload) AdminRoomClosureRead
        +delete_closure(db, closure_id)
    }

    User "1" --> "*" Reservation : owns
    Room "1" --> "*" Reservation : booked in
    Reservation "*" --> "1" Room : references
    Reservation "*" --> "1" User : belongs to
    Room "*" -- "*" Equipment : has (room_equipment)
    Room "1" --> "*" RoomClosure : closed on
    User "1" --> "*" UniversityEmailToken : verifies
    User ..> UserRole
    Reservation ..> ReservationStatus

    ReservationService ..> Reservation : creates / cancels
    ReservationService ..> PricingService : calculates quote
    ReservationService ..> HolidayCalendarService : checks calendar
    AvailabilityService ..> PricingService : previews price
    AvailabilityService ..> HolidayCalendarService : excludes closed days
    AdminService ..> ReservationService : delegates cancellation
    AdminService ..> CalendarAdminService : reads closures and holidays
    RoomService ..> Equipment : resolves names
```

## Domain invariants (enforced in the database and services)

| Rule | Where |
| --- | --- |
| `end_time > start_time`; `0 <= discount_percentage <= 30`; `status IN ('CONFIRMED','CANCELLED','COMPLETED')` | `CheckConstraint`s on `reservations` |
| `capacity > 0`, `base_hourly_price >= 0` | `CheckConstraint`s on `rooms` |
| Room names, equipment names and user emails are unique | Unique constraints / indexes |
| Holidays are unique per `(date, country)`; closures per `(room_id, date)` | Unique constraints |
| Two `CONFIRMED` reservations cannot overlap in the same room | PostgreSQL exclusion constraint `no_overlapping_confirmed_reservations` using `btree_gist` on `(room_id =, tsrange '[)')` filtered to `status = 'CONFIRMED'` |
| A customer holds at most two `CONFIRMED` reservations | `reservation_service.create_reservation` (`MAX_ACTIVE_RESERVATIONS = 2`), serialised by a `SELECT … FOR UPDATE` on the user row |
| Only one verified account may own a given university email (case-insensitive) | Partial unique index `uq_users_verified_university_email_lower` plus service checks |
| Rooms with reservation history are deactivated instead of deleted | `room_service.delete_room` (`RESTRICT` foreign keys) |
| JWT invalidation on logout, password/email change | `users.token_version` embedded in the token and checked by the auth dependency |
