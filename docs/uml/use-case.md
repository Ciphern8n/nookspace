# Use-Case Diagram

The diagram models the actors and functional scope implemented in `backend/app/api/routes`,
`backend/app/services` and `frontend/src/pages`. Visitors can browse without an account;
Customers own reservations and profile data; Managers operate the catalogue and the calendar.
Resend and Nager.Date are secondary (system) actors that support two use cases.

```mermaid
flowchart LR
    Guest(["Visitor"])
    Customer(["Customer"])
    Manager(["Manager"])
    Resend[["Resend (email delivery)"]]
    Nager[["Nager.Date (holiday data)"]]

    subgraph System["NookSpace platform"]
        direction TB
        UC01(Register customer account)
        UC02(Sign in and out)
        UC03(Manage own profile)
        UC04(Verify university email)
        UC05(Browse rooms)
        UC06(Search available rooms)
        UC07(View room details and equipment)
        UC08(Preview reservation price)
        UC09(Reserve a room)
        UC10(View own reservations)
        UC11(Cancel a reservation)
        UC12(View customer dashboard)
        UC13(View administration dashboard)
        UC14(Manage rooms and equipment)
        UC15(Manage public holidays)
        UC16(Manage room closures)
        UC17(Search all reservations)
        UC18(View account list)
    end

    Guest --> UC01
    Guest --> UC02
    Guest --> UC05
    Guest --> UC06
    Guest --> UC07

    Customer --> UC03
    Customer --> UC04
    Customer --> UC09
    Customer --> UC10
    Customer --> UC11
    Customer --> UC12

    Manager --> UC13
    Manager --> UC14
    Manager --> UC15
    Manager --> UC16
    Manager --> UC17
    Manager --> UC18

    UC04 -.->|«include» sends one-time link| Resend
    UC15 -.->|«include» fetch with fallback| Nager

    UC09 -.->|«include» availability check| UC06
    UC09 -.->|«include» price quote| UC08
    UC09 -.->|«include» authenticate| UC02
    UC10 -.->|«include» authenticate| UC02
    UC11 -.->|«include» authenticate| UC02

    UC11 -.->|«extend» frees the slot| UC06
    UC11 -.->|«extend» manager cancels any reservation| UC10

```

## Actor responsibilities

| Actor | Description | Entry points |
| --- | --- | --- |
| Visitor | Unauthenticated browser session | Landing page, room catalogue, availability search, price preview, sign-in/registration |
| Customer | Authenticated account with role `CUSTOMER` | Customer dashboard, booking widget, own reservations, profile, university email verification |
| Manager | Authenticated account with role `MANAGER` | `/admin/*` workspace: overview, reservations, rooms, holidays and closures |
| Resend | Transactional email provider used for university verification links | Called by `request_university_verification`; failure returns `503` instead of a false success |
| Nager.Date | Algerian public holiday API with a bundled fallback dataset | Used by `HolidayProvider` when seeding/refreshing holidays for a year |

## Use-case to implementation map

| Use case | Backend | Frontend |
| --- | --- | --- |
| UC01 Register | `POST /api/auth/register` (`auth.py`) | `RegisterPage.tsx` |
| UC02 Sign in and out | `POST /api/auth/login`, `POST /api/auth/logout`, `GET /api/auth/me` | `LoginPage.tsx`, `RouteGuards.tsx`, auth store |
| UC03 Manage profile | `GET /api/users/me`, `PATCH /api/users/me` (email changes revoke tokens) | `ProfilePage.tsx` |
| UC04 Verify university email | `POST /api/auth/request-university-verification`, `POST /api/auth/verify-university-email` | `ProfilePage.tsx`, `UniversityEmailVerification.tsx` |
| UC05 Browse rooms | `GET /api/rooms`, `GET /api/rooms/equipment` | `HomePage.tsx`, `RoomsPage.tsx`, `RoomCard.tsx` |
| UC06 Search available rooms | `GET /api/rooms/availability` (`availability_service.search_available_rooms`) | `RoomsPage.tsx` filters, `BookingWidget.tsx` |
| UC07 View room details | `GET /api/rooms/{id}` | `RoomDetailPage.tsx` |
| UC08 Preview price | `POST /api/reservations/quote` (`reservation_service.quote_for_room`) | `BookingWidget.tsx` |
| UC09 Reserve a room | `POST /api/reservations` (`reservation_service.create_reservation`) | `BookingWidget.tsx`, `RoomDetailPage.tsx` |
| UC10 View own reservations | `GET /api/reservations/me`, `GET /api/reservations/{id}` | `DashboardPage.tsx`, `ReservationsPage.tsx` |
| UC11 Cancel a reservation | `PATCH /api/reservations/{id}/cancel`, `PATCH /api/admin/reservations/{id}/cancel` | `ReservationsPage.tsx`, `AdminReservationsPage.tsx` |
| UC12 Customer dashboard | `GET /api/reservations/me` aggregated client-side with SWR | `DashboardPage.tsx` |
| UC13 Administration dashboard | `GET /api/admin/dashboard` (`admin_service.get_dashboard`) | `AdminDashboardPage.tsx` |
| UC14 Manage rooms | `POST/PATCH/DELETE /api/rooms` (`room_service`) | `AdminRoomsPage.tsx` |
| UC15 Manage holidays | `GET/POST/PATCH /api/admin/holidays` (`calendar_service`) | `AdminHolidaysPage.tsx` |
| UC16 Manage closures | `GET/POST/PATCH/DELETE /api/admin/closures` (`calendar_service`) | `AdminClosuresPage.tsx` |
| UC17 Search all reservations | `GET /api/admin/reservations`, `GET /api/admin/reservations/{id}` | `AdminReservationsPage.tsx` |
| UC18 View account list | `GET /api/admin/users` | `AdminDashboardPage.tsx` (recent accounts) |

Authorization is enforced on the server: `/api/admin/*` and room mutations require the
`MANAGER` role (`401` anonymous, `403` customer), and reservation creation and listing are
restricted to `CUSTOMER` accounts.
