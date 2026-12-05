import uuid

from fastapi import APIRouter, Depends, HTTPException, Request, status
from pydantic import BaseModel, Field
from sqlalchemy import delete, func, select
from sqlalchemy.ext.asyncio import AsyncSession
from datetime import datetime, timedelta, timezone

from app.core.auth.dependencies import get_current_user, _extract_token
from app.core.auth.schemas import LoginRequest, LoginResponse, MeResponse, UserResponse
from app.core.auth.service import (
    authenticate_user,
    create_session,
    delete_session,
    is_multi_user_enabled,
    write_audit,
    hash_password,
    verify_password,
    _hash_session_token,
)
from app.core.auth.mfa import (
    decrypt_secret,
    encrypt_secret,
    generate_secret,
    hash_recovery_code,
    matching_totp_counter,
    new_recovery_codes,
    provisioning_uri,
)
from app.core.models import LoginAttempt, RecoveryCode, Session, User
from app.database import get_db

router = APIRouter(prefix="/auth", tags=["auth"])


class AccountUpdate(BaseModel):
    display_name: str | None = Field(default=None, max_length=255)
    email: str | None = Field(default=None, max_length=255)
    current_password: str | None = None
    new_password: str | None = Field(default=None, min_length=12, max_length=128)


class PasswordConfirm(BaseModel):
    current_password: str


class TotpCode(BaseModel):
    code: str = Field(min_length=6, max_length=64)


class MfaDisable(BaseModel):
    current_password: str
    code: str = Field(min_length=6, max_length=64)


@router.post("/login", response_model=LoginResponse)
async def login(
    body: LoginRequest,
    request: Request,
    db: AsyncSession = Depends(get_db),
) -> LoginResponse:
    """
    Login con username e password.

    Controlli nell'ordine:
    1. Credenziali valide
    2. Account attivo (is_active)
    3. Se multi_user_enabled=False, solo admin può accedere
    """
    ip = request.client.host if request.client else "unknown"
    attempt_key = _hash_session_token(f"login:{ip}:{body.username.casefold()}")
    window_start = datetime.now(timezone.utc) - timedelta(minutes=15)
    failures = await db.scalar(select(func.count(LoginAttempt.id)).where(
        LoginAttempt.attempt_key == attempt_key,
        LoginAttempt.attempted_at >= window_start,
    ))
    if int(failures or 0) >= 8:
        raise HTTPException(429, "Too many sign-in attempts. Try again in 15 minutes.", headers={"Retry-After": "900"})

    user = await authenticate_user(db, body.username, body.password)
    if not user:
        await _record_login_failure(db, attempt_key)
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid username or password",
        )

    if not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Account is disabled",
        )

    if user.mfa_enabled:
        if not body.otp_code:
            raise HTTPException(401, "MFA_REQUIRED")
        if not await _verify_mfa_code(db, user, body.otp_code):
            await _record_login_failure(db, attempt_key)
            raise HTTPException(401, "Invalid one-time code")

    multi_user = await is_multi_user_enabled(db)
    if not multi_user and not user.is_system_admin:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Multi-user access is disabled on this instance",
        )

    await db.execute(delete(LoginAttempt).where(LoginAttempt.attempt_key == attempt_key))
    ip = request.client.host if request.client else None
    user_agent = request.headers.get("user-agent")

    session = await create_session(db, user, ip_address=ip, user_agent=user_agent)

    await write_audit(
        db,
        action="auth.login",
        user_id=user.id,
        ip_address=ip,
        details={"username": user.username},
    )

    return LoginResponse(
        token=session.issued_token,
        user=UserResponse.model_validate(user),
    )


@router.post("/logout", status_code=status.HTTP_204_NO_CONTENT)
async def logout(
    request: Request,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> None:
    token = _extract_token(request) or ""

    await write_audit(
        db,
        action="auth.logout",
        user_id=current_user.id,
        ip_address=request.client.host if request.client else None,
    )

    await delete_session(db, token)


@router.get("/me", response_model=MeResponse)
async def me(
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> MeResponse:
    """Restituisce l'utente corrente e lo stato multi_user dell'istanza."""
    multi_user = await is_multi_user_enabled(db)
    return MeResponse(
        user=UserResponse.model_validate(current_user),
        multi_user_enabled=multi_user,
    )


@router.patch("/account", response_model=UserResponse)
async def update_account(
    body: AccountUpdate,
    request: Request,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> UserResponse:
    changes = body.model_dump(exclude_unset=True)
    current_password = changes.pop("current_password", None)
    new_password = changes.pop("new_password", None)
    if new_password:
        if not current_password or not verify_password(current_password, current_user.password_hash):
            raise HTTPException(400, "Current password is incorrect")
        current_user.password_hash = hash_password(new_password)
        current_hash = _hash_session_token(_extract_token(request) or "")
        await db.execute(delete(Session).where(Session.user_id == current_user.id, Session.token != current_hash))
    if "email" in changes:
        email = changes["email"]
        if email == "":
            changes["email"] = None
        elif email and await db.scalar(select(User.id).where(User.email == email, User.id != current_user.id)):
            raise HTTPException(409, "Email is already in use")
    for key, value in changes.items():
        setattr(current_user, key, value)
    await write_audit(db, "auth.account.update", user_id=current_user.id,
                      details={"profile_updated": bool(changes), "password_changed": bool(new_password)},
                      ip_address=request.client.host if request.client else None)
    await db.flush()
    return UserResponse.model_validate(current_user)


async def _record_login_failure(db: AsyncSession, attempt_key: str) -> None:
    cutoff = datetime.now(timezone.utc) - timedelta(days=1)
    await db.execute(delete(LoginAttempt).where(LoginAttempt.attempted_at < cutoff))
    db.add(LoginAttempt(attempt_key=attempt_key))
    await db.commit()


async def _verify_mfa_code(db: AsyncSession, user: User, code: str) -> bool:
    if not user.totp_secret_encrypted:
        return False
    try:
        secret = decrypt_secret(user.totp_secret_encrypted)
    except ValueError as error:
        raise HTTPException(503, "MFA secret unavailable; check the instance SECRET_KEY") from error
    counter = matching_totp_counter(secret, code, user.totp_last_counter)
    if counter is not None:
        user.totp_last_counter = counter
        return True
    recovery_hash = hash_recovery_code(code)
    recovery = await db.scalar(select(RecoveryCode).where(
        RecoveryCode.user_id == user.id,
        RecoveryCode.code_hash == recovery_hash,
        RecoveryCode.used_at.is_(None),
    ))
    if recovery:
        recovery.used_at = datetime.now(timezone.utc)
        return True
    return False


@router.post("/mfa/totp/setup")
async def start_totp_setup(body: PasswordConfirm, db: AsyncSession = Depends(get_db), user: User = Depends(get_current_user)):
    if not verify_password(body.current_password, user.password_hash):
        raise HTTPException(400, "Current password is incorrect")
    if user.mfa_enabled:
        raise HTTPException(409, "Turn off MFA before setting it up again")
    secret = generate_secret()
    user.totp_secret_encrypted = encrypt_secret(secret)
    user.totp_last_counter = -1
    return {"secret": secret, "otpauth_uri": provisioning_uri(secret, user.username)}


@router.post("/mfa/totp/confirm")
async def confirm_totp_setup(body: TotpCode, db: AsyncSession = Depends(get_db), user: User = Depends(get_current_user)):
    if user.mfa_enabled:
        raise HTTPException(409, "MFA is already enabled")
    if not user.totp_secret_encrypted:
        raise HTTPException(409, "Start MFA setup first")
    try:
        secret = decrypt_secret(user.totp_secret_encrypted)
    except ValueError as error:
        raise HTTPException(503, "MFA secret unavailable; check the instance SECRET_KEY") from error
    counter = matching_totp_counter(secret, body.code)
    if counter is None:
        raise HTTPException(422, "The code is invalid or expired")
    codes = new_recovery_codes()
    user.mfa_enabled = True
    user.totp_last_counter = counter
    await db.execute(delete(RecoveryCode).where(RecoveryCode.user_id == user.id))
    db.add_all(RecoveryCode(user_id=user.id, code_hash=hash_recovery_code(code)) for code in codes)
    await write_audit(db, "auth.mfa.enable", user_id=user.id)
    return {"enabled": True, "recovery_codes": codes}


@router.post("/mfa/totp/disable", status_code=204)
async def disable_totp(body: MfaDisable, request: Request, db: AsyncSession = Depends(get_db), user: User = Depends(get_current_user)):
    if not user.mfa_enabled or not user.totp_secret_encrypted:
        raise HTTPException(409, "MFA is not enabled")
    if not verify_password(body.current_password, user.password_hash):
        raise HTTPException(400, "Current password is incorrect")
    if not await _verify_mfa_code(db, user, body.code):
        raise HTTPException(400, "One-time or recovery code is incorrect")
    user.mfa_enabled = False
    user.totp_secret_encrypted = None
    user.totp_last_counter = -1
    await db.execute(delete(RecoveryCode).where(RecoveryCode.user_id == user.id))
    current_hash = _hash_session_token(_extract_token(request) or "")
    await db.execute(delete(Session).where(Session.user_id == user.id, Session.token != current_hash))
    await write_audit(db, "auth.mfa.disable", user_id=user.id)


@router.get("/sessions")
async def list_sessions(request: Request, db: AsyncSession = Depends(get_db), user: User = Depends(get_current_user)):
    current_token = _extract_token(request) or ""
    current_hash = _hash_session_token(current_token)
    sessions = (await db.execute(select(Session).where(Session.user_id == user.id).order_by(Session.created_at.desc()))).scalars()
    return [{"id": str(item.id), "created_at": item.created_at, "last_seen_at": item.last_seen_at,
             "expires_at": item.expires_at, "user_agent": item.user_agent, "ip_address": str(item.ip_address) if item.ip_address else None,
             "current": item.token == current_hash} for item in sessions]


@router.delete("/sessions/{session_id}", status_code=204)
async def revoke_session(session_id: uuid.UUID, db: AsyncSession = Depends(get_db), user: User = Depends(get_current_user)):
    session = await db.scalar(select(Session).where(Session.id == session_id, Session.user_id == user.id))
    if not session:
        raise HTTPException(404, "Session not found")
    await db.delete(session)
