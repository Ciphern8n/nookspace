from __future__ import annotations

import pytest

from app.core.config import settings
from app.integrations import resend_client
from app.integrations.resend_client import EmailDeliveryError
from app.services import email_service
from app.services.verification_service import (
    generate_verification_token,
    hash_verification_token,
)


def test_verification_tokens_are_random_and_only_hashes_are_comparable() -> None:
    first = generate_verification_token()
    second = generate_verification_token()

    assert first != second
    assert len(first) >= 40
    assert hash_verification_token(first) != first
    assert len(hash_verification_token(first)) == 64
    assert hash_verification_token(first) == hash_verification_token(first)
    assert hash_verification_token(first) != hash_verification_token(second)


def test_verification_email_uses_configured_sender_and_escapes_content(monkeypatch) -> None:
    captured: dict = {}

    def fake_send_email(*, to_address: str, subject: str, html: str, text: str) -> str:
        captured.update({"to_address": to_address, "subject": subject, "html": html, "text": text})
        return "email_123"

    monkeypatch.setattr(resend_client, "send_email", fake_send_email)
    monkeypatch.setattr(settings, "frontend_base_url", "https://app.nookspace.dz/")

    token = "token<with>&characters"
    email_service.send_university_verification_email(
        to_email="student@univ.dz",
        full_name="Amina <Test>",
        raw_token=token,
        expires_minutes=30,
    )

    assert captured["to_address"] == "student@univ.dz"
    assert captured["subject"] == "Verify your NookSpace university email"
    assert "https://app.nookspace.dz/profile?university_token=" in captured["text"]
    assert "token%3Cwith%3E%26characters" in captured["text"]
    assert "Amina <Test>" not in captured["html"]
    assert "Amina &lt;Test&gt;" in captured["html"]
    assert "expires in 30 minutes" in captured["text"]


def test_resend_without_credentials_fails_closed(monkeypatch) -> None:
    monkeypatch.setattr(settings, "resend_api_key", "")
    monkeypatch.setattr(settings, "email_from", "")

    def should_not_be_called(*args, **kwargs):
        raise AssertionError("Resend must not be called without configuration")

    monkeypatch.setattr(resend_client.httpx, "post", should_not_be_called)

    with pytest.raises(EmailDeliveryError):
        resend_client.send_email(
            to_address="student@univ.dz",
            subject="Subject",
            html="<p>Body</p>",
            text="Body",
        )


def test_resend_posts_configured_payload_and_reads_message_id(monkeypatch) -> None:
    monkeypatch.setattr(settings, "resend_api_key", "re_test_key")
    monkeypatch.setattr(settings, "email_from", "NookSpace <verify@nookspace.dz>")
    captured: dict = {}

    class FakeResponse:
        status_code = 200

        @staticmethod
        def json() -> dict[str, str]:
            return {"id": "email_123"}

    def fake_post(url: str, *, headers: dict, json: dict, timeout: float) -> FakeResponse:
        captured.update({"url": url, "headers": headers, "json": json, "timeout": timeout})
        return FakeResponse()

    monkeypatch.setattr(resend_client.httpx, "post", fake_post)

    message_id = resend_client.send_email(
        to_address="student@univ.dz",
        subject="Verify",
        html="<p>Verify</p>",
        text="Verify",
    )

    assert message_id == "email_123"
    assert captured["url"] == "https://api.resend.com/emails"
    assert captured["headers"]["Authorization"] == "Bearer re_test_key"
    assert captured["json"] == {
        "from": "NookSpace <verify@nookspace.dz>",
        "to": ["student@univ.dz"],
        "subject": "Verify",
        "html": "<p>Verify</p>",
        "text": "Verify",
    }
    assert captured["timeout"] == 5.0


def test_resend_rejection_raises_delivery_error(monkeypatch) -> None:
    monkeypatch.setattr(settings, "resend_api_key", "re_test_key")
    monkeypatch.setattr(settings, "email_from", "NookSpace <verify@nookspace.dz>")

    class FakeResponse:
        status_code = 500

        @staticmethod
        def json() -> dict[str, str]:
            return {}

    monkeypatch.setattr(resend_client.httpx, "post", lambda *args, **kwargs: FakeResponse())

    with pytest.raises(EmailDeliveryError):
        resend_client.send_email(
            to_address="student@univ.dz",
            subject="Subject",
            html="<p>Body</p>",
            text="Body",
        )
