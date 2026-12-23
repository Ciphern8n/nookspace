from __future__ import annotations

import httpx

from app.core.config import settings

RESEND_API_URL = "https://api.resend.com/emails"
RESEND_TIMEOUT_SECONDS = 5.0


class EmailDeliveryError(RuntimeError):
    """Raised when Resend is not configured or rejects a delivery request."""


def _credentials() -> tuple[str, str]:
    api_key = settings.resend_api_key.strip()
    sender = settings.email_from.strip()
    if not api_key or not sender:
        raise EmailDeliveryError("Resend is not configured.")
    if "\r" in sender or "\n" in sender:
        raise EmailDeliveryError("EMAIL_FROM contains invalid characters.")
    return api_key, sender


def send_email(*, to_address: str, subject: str, html: str, text: str) -> str:
    api_key, sender = _credentials()
    payload = {
        "from": sender,
        "to": [to_address],
        "subject": subject,
        "html": html,
        "text": text,
    }
    try:
        response = httpx.post(
            RESEND_API_URL,
            headers={
                "Authorization": f"Bearer {api_key}",
                "Content-Type": "application/json",
            },
            json=payload,
            timeout=RESEND_TIMEOUT_SECONDS,
        )
    except httpx.HTTPError as exc:
        raise EmailDeliveryError("The email provider could not be reached.") from exc

    if not 200 <= response.status_code < 300:
        raise EmailDeliveryError(
            f"The email provider rejected the message with status {response.status_code}."
        )

    try:
        body = response.json()
    except ValueError:
        return ""
    if isinstance(body, dict):
        return str(body.get("id") or "")
    return ""
