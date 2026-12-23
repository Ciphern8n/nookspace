from __future__ import annotations

from html import escape
from urllib.parse import urlencode

from app.core.config import settings
from app.integrations import resend_client


def build_university_verification_url(raw_token: str) -> str:
    base_url = settings.frontend_base_url.strip().rstrip("/")
    query = urlencode({"university_token": raw_token})
    return f"{base_url}/profile?{query}"


def send_university_verification_email(
    *,
    to_email: str,
    full_name: str,
    raw_token: str,
    expires_minutes: int,
) -> None:
    verification_url = build_university_verification_url(raw_token)
    safe_name = escape(full_name)
    safe_email = escape(to_email)
    safe_url = escape(verification_url, quote=True)
    subject = "Verify your NookSpace university email"
    text = (
        f"Hi {full_name},\n\n"
        f"Confirm {to_email} for your NookSpace account to unlock the 30% student discount "
        "on eligible bookings.\n\n"
        f"Verify your email: {verification_url}\n\n"
        f"This single-use link expires in {expires_minutes} minutes. Sign in to the "
        "NookSpace account that owns this university email to confirm it.\n\n"
        "If you did not request this email, you can safely ignore it."
    )
    html = (
        "<p>Hi "
        f"{safe_name},</p>"
        f"<p>Confirm <strong>{safe_email}</strong> for your NookSpace account to unlock the "
        "30% student discount on eligible bookings.</p>"
        f'<p><a href="{safe_url}">Verify your university email</a></p>'
        f"<p>This single-use link expires in {expires_minutes} minutes. Sign in to the "
        "NookSpace account that owns this university email to confirm it.</p>"
        "<p>If you did not request this email, you can safely ignore it.</p>"
    )
    resend_client.send_email(
        to_address=to_email,
        subject=subject,
        html=html,
        text=text,
    )
