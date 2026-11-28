from datetime import timedelta

import pytest

from app.core.security import (
    UserRole,
    create_access_token,
    decode_access_token,
    hash_password,
    verify_password,
)


def test_argon2_password_hashing_and_verification() -> None:
    hashed = hash_password("CorrectHorseBatteryStaple!")
    assert hashed != "CorrectHorseBatteryStaple!"
    assert hashed.startswith("$argon2")
    assert verify_password("CorrectHorseBatteryStaple!", hashed) is True
    assert verify_password("WrongPassword!", hashed) is False


def test_jwt_roundtrip_and_expiry(temp_env) -> None:
    token = create_access_token(subject="user-123", role=UserRole.ENGINEER.value)
    payload = decode_access_token(token)
    assert payload["sub"] == "user-123"
    assert payload["role"] == "engineer"
    assert payload["type"] == "access"

    expired = create_access_token(
        subject="user-123",
        role=UserRole.ENGINEER.value,
        expires_delta=timedelta(seconds=-5),
    )
    with pytest.raises(ValueError):
        decode_access_token(expired)
