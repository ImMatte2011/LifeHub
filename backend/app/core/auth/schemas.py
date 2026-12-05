from uuid import UUID

from pydantic import BaseModel


class LoginRequest(BaseModel):
    username: str
    password: str
    otp_code: str | None = None


class UserResponse(BaseModel):
    id: UUID
    username: str
    email: str | None
    display_name: str | None
    is_active: bool
    is_system_admin: bool
    role_id: int | None
    mfa_enabled: bool = False

    model_config = {"from_attributes": True}


class LoginResponse(BaseModel):
    token: str
    user: UserResponse


class MeResponse(BaseModel):
    user: UserResponse
    multi_user_enabled: bool
