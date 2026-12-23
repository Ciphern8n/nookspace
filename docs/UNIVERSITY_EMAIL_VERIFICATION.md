# University email verification API

NookSpace verifies a customer's university email before applying the 30% student
discount. Discount eligibility is always computed on the backend from the stored
`university_email_verified` flag; the browser can never set that flag.

## Endpoints

Both endpoints require a valid bearer token (`Authorization: Bearer <jwt>`) and act
only on the signed-in account. Interactive OpenAPI documentation is available at
`/docs` and `/redoc`.

### `POST /api/auth/request-university-verification`

Sends a single-use verification link to the signed-in account's saved
`university_email`. The endpoint has no request body.

**Success — `202 Accepted`**

```json
{
  "message": "Verification email sent. Check your university inbox.",
  "resend_after_seconds": 60,
  "expires_in_minutes": 30
}
```

The raw token is sent only to Resend and is never returned in the HTTP response,
stored in the database, or written to logs.

**Errors**

| Status | Code | When |
| --- | --- | --- |
| `401` | `NOT_AUTHENTICATED` / `INVALID_TOKEN` | Missing, invalid, or revoked bearer token |
| `403` | `ACCOUNT_DISABLED` | The account has been disabled |
| `409` | `UNIVERSITY_EMAIL_REQUIRED` | No university email is saved on the profile |
| `409` | `UNIVERSITY_EMAIL_ALREADY_VERIFIED` | The saved university email is already verified |
| `409` | `UNIVERSITY_EMAIL_IN_USE` | Another account already owns that university email |
| `429` | `VERIFICATION_RATE_LIMITED` | Requested again inside the per-account cooldown; includes a `Retry-After` header in seconds |
| `503` | `EMAIL_DELIVERY_UNAVAILABLE` | Resend is not configured or delivery failed; the request is rolled back and no success is reported |

### `POST /api/auth/verify-university-email`

Confirms the token from the verification link.

**Request**

```json
{ "token": "<raw token from the email link>" }
```

**Success — `200 OK`**

Returns the updated `UserRead` resource. `university_email_verified` is now `true`
and `university_email` is the confirmed address. The response never exposes token
hashes.

**Errors**

| Status | Code | When |
| --- | --- | --- |
| `400` | `INVALID_VERIFICATION_TOKEN` | Token is unknown, belongs to another account, was issued for a previous university email, or the account has no saved university email |
| `400` | `VERIFICATION_TOKEN_EXPIRED` | The token's expiry time has passed |
| `401` | `NOT_AUTHENTICATED` / `INVALID_TOKEN` | Missing, invalid, or revoked bearer token |
| `409` | `VERIFICATION_TOKEN_USED` | The token has already been consumed or superseded by a resend or email change |
| `409` | `UNIVERSITY_EMAIL_IN_USE` | Another account owns that university email (also enforced by the database index under concurrent confirmation) |
| `422` | `VALIDATION_ERROR` | Missing or blank token field |

## Email link format

Resend receives a message with both `html` and `text` alternatives. The link points to:

```text
{FRONTEND_BASE_URL}/profile?university_token={raw_token}
```

Opening the link loads the profile page. The SPA posts the token to
`/api/auth/verify-university-email` only after the user is authenticated. If the user
is signed out, the router sends them to sign in and returns them to the same profile
URL, so the token is confirmed for the correct account and the query parameter is
removed from the address bar afterwards. Because confirmation is a POST, mail
scanners that prefetch links cannot consume the token.

## Token and ownership safeguards

- Tokens contain 256 bits of randomness from `secrets.token_urlsafe(32)`.
- Only the SHA-256 hex digest is stored in `university_email_tokens.token_hash`
  (unique). The raw token exists only while composing the email.
- Default lifetime is 30 minutes (`UNIVERSITY_VERIFICATION_TOKEN_TTL_MINUTES`).
- A resend supersedes older unused tokens; the old link returns
  `VERIFICATION_TOKEN_USED`.
- Confirmation locks the account and token rows, then atomically marks the token used
  and the university email verified.
- Changing or removing `university_email` resets verification to `false` and deletes
  all outstanding tokens for the account.
- A partial functional unique index
  (`uq_users_verified_university_email_lower` on `lower(university_email)` where the
  address is verified) prevents two accounts from completing verification for the
  same address even under a race.
- A per-account cooldown of 60 seconds
  (`UNIVERSITY_VERIFICATION_COOLDOWN_SECONDS`) returns `429` with `Retry-After`.

## Resend configuration

Configure delivery with environment variables only:

| Variable | Required for delivery | Purpose |
| --- | --- | --- |
| `RESEND_API_KEY` | yes | Resend API key, sent as `Authorization: Bearer …` to `https://api.resend.com/emails` |
| `EMAIL_FROM` | yes | Sender identity verified in Resend, e.g. `NookSpace <verify@your-domain.dz>` |
| `FRONTEND_BASE_URL` | yes | Public SPA origin used to build the profile verification link |
| `UNIVERSITY_VERIFICATION_TOKEN_TTL_MINUTES` | no | Token lifetime in minutes, default `30` (allowed range `5–1440`) |
| `UNIVERSITY_VERIFICATION_COOLDOWN_SECONDS` | no | Per-account resend cooldown in seconds, default `60` (allowed range `1–3600`) |

If `RESEND_API_KEY` or `EMAIL_FROM` is blank, or Resend returns a non-2xx response,
the API returns `503 EMAIL_DELIVERY_UNAVAILABLE` and rolls back token creation. The
app never reports a successful verification email without a successful delivery
request. The API key and sender are never committed to source control.

## Discount enforcement

`university_email_verified` is updated only by the confirmation service. Quote,
availability and reservation creation read that server-side flag:

- before confirmation: `university_eligible: false`, no university discount;
- after confirmation: `university_eligible: true`, 30% discount when the off-peak
  rule does not already apply, and the discount is never stacked above 30%;
- changing the university email immediately removes eligibility until the new address
  is confirmed.

## Local testing notes

Tests inject a fake email function and keep `RESEND_API_KEY` and `EMAIL_FROM` blank,
so the suite never contacts Resend. Unit tests cover the Resend payload and fail-closed
configuration with mocked HTTP. A success response from the request endpoint in tests
therefore proves the token lifecycle, not live Resend deliverability.
