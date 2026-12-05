"""TOTP helpers; shared secrets are encrypted with a key derived from SECRET_KEY."""
import base64
import hashlib
import hmac
import secrets
import struct
import time
from urllib.parse import quote

from cryptography.fernet import Fernet, InvalidToken

from app.config import settings


def _fernet() -> Fernet:
    key = base64.urlsafe_b64encode(hashlib.sha256(settings.secret_key.encode()).digest())
    return Fernet(key)


def generate_secret() -> str:
    return base64.b32encode(secrets.token_bytes(20)).decode("ascii").rstrip("=")


def encrypt_secret(secret: str) -> str:
    return _fernet().encrypt(secret.encode("ascii")).decode("ascii")


def decrypt_secret(ciphertext: str) -> str:
    try:
        return _fernet().decrypt(ciphertext.encode("ascii")).decode("ascii")
    except (InvalidToken, ValueError, UnicodeDecodeError) as error:
        raise ValueError("The MFA secret cannot be decrypted; check SECRET_KEY") from error


def provisioning_uri(secret: str, username: str) -> str:
    issuer = "LifeHub"
    account = quote(f"{issuer}:{username}", safe="")
    return f"otpauth://totp/{account}?secret={secret}&issuer={quote(issuer)}&algorithm=SHA1&digits=6&period=30"


def matching_totp_counter(secret: str, code: str, last_counter: int = -1, now: int | None = None) -> int | None:
    code = "".join(code.split())
    if len(code) != 6 or not code.isdigit():
        return None
    current = (int(time.time()) if now is None else now) // 30
    key = base64.b32decode(secret + "=" * ((8 - len(secret) % 8) % 8), casefold=True)
    for counter in (current - 1, current, current + 1):
        if counter <= last_counter:
            continue
        digest = hmac.new(key, struct.pack(">Q", counter), hashlib.sha1).digest()
        offset = digest[-1] & 0x0F
        value = struct.unpack(">I", digest[offset:offset + 4])[0] & 0x7FFFFFFF
        expected = f"{value % 1_000_000:06d}"
        if hmac.compare_digest(code, expected):
            return counter
    return None


def new_recovery_codes(count: int = 10) -> list[str]:
    return [secrets.token_hex(8).upper() for _ in range(count)]


def hash_recovery_code(code: str) -> str:
    return hashlib.sha256("".join(code.split()).upper().encode("ascii")).hexdigest()
