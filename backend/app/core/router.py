import uuid

from fastapi import APIRouter, Depends, HTTPException, Query, Request
from pydantic import BaseModel, Field, StringConstraints, field_validator
from typing import Annotated
from sqlalchemy import func, select, text
from sqlalchemy.exc import DBAPIError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.auth.dependencies import get_current_user, require_admin
from app.core.auth.router import router as auth_router
from app.core.models import AuditLog, Module, Role, RolePermission, Setting, User
from app.core.auth.service import hash_password, is_multi_user_enabled, write_audit
from app.database import get_db

router = APIRouter(prefix="/core")
router.include_router(auth_router)


class UserCreate(BaseModel):
    username: Annotated[str, StringConstraints(min_length=2, max_length=100, pattern=r"^[A-Za-z0-9_.-]+$")]
    password: Annotated[str, StringConstraints(min_length=12, max_length=128)]
    email: str | None = None
    display_name: str | None = None
    role_id: int | None = None


class UserUpdate(BaseModel):
    email: str | None = None
    display_name: str | None = None
    role_id: int | None = None
    is_active: bool | None = None
    password: str | None = Field(default=None, min_length=12, max_length=128)


class PermissionIn(BaseModel):
    resource: str = Field(min_length=1, max_length=100)
    action: str = Field(min_length=1, max_length=50)


class RoleCreate(BaseModel):
    name: str
    description: str | None = None
    permissions: list[PermissionIn] = Field(default_factory=list)


class RoleUpdate(BaseModel):
    name: str | None = None
    description: str | None = None
    permissions: list[PermissionIn] | None = None


class DatabaseSchemaCreate(BaseModel):
    name: Annotated[str, StringConstraints(min_length=1, max_length=63, pattern=r"^[a-z][a-z0-9_]*$")]


class BackupScheduleUpdate(BaseModel):
    interval_hours: int = Field(ge=1, le=720)
    retention_days: int = Field(ge=1, le=365)
    attachment_types: list[str] = Field(default_factory=lambda: ["images", "pdf", "videos", "documents", "audio", "archives", "other"])
    max_attachment_size_mb: int = Field(default=0, ge=0, le=10240)

    @field_validator("attachment_types")
    @classmethod
    def valid_attachment_types(cls, value: list[str]) -> list[str]:
        allowed = {"images", "pdf", "videos", "documents", "audio", "archives", "other"}
        if len(value) != len(set(value)) or not set(value).issubset(allowed):
            raise ValueError("Unsupported or repeated attachment backup category")
        return value


@router.get("/database/schemas")
async def list_database_schemas(db: AsyncSession = Depends(get_db), _: User = Depends(require_admin)):
    result = await db.execute(text("SELECT schema_name FROM information_schema.schemata ORDER BY schema_name"))
    return [row[0] for row in result.all() if row[0] != "information_schema" and not row[0].startswith("pg_")]


@router.post("/database/schemas", status_code=201)
async def create_database_schema(body: DatabaseSchemaCreate, request: Request, db: AsyncSession = Depends(get_db), admin: User = Depends(require_admin)):
    reserved = {"public", "core", "meta", "shared", "people", "places", "events", "knowledge", "buildings"}
    if body.name in reserved or body.name.startswith("pg_"):
        raise HTTPException(422, "This schema name is reserved by LifeHub or PostgreSQL")
    exists = await db.scalar(text("SELECT schema_name FROM information_schema.schemata WHERE schema_name = :name"), {"name": body.name})
    if exists:
        raise HTTPException(409, "A database schema with this name already exists")
    try:
        # The identifier is interpolated only after strict lowercase slug validation.
        await db.execute(text(f'CREATE SCHEMA "{body.name}"'))
    except DBAPIError as error:
        await db.rollback()
        raise HTTPException(403, "The database account cannot create schemas") from error
    await write_audit(db, "database.schema.create", user_id=admin.id, resource_type="database_schema",
                      details={"name": body.name}, ip_address=request.client.host if request.client else None)
    return {"name": body.name, "created": True}


@router.get("/admin/users")
async def list_users(db: AsyncSession = Depends(get_db), _: User = Depends(require_admin)):
    users = (await db.execute(select(User).order_by(User.username))).scalars()
    return [{"id": str(user.id), "username": user.username, "email": user.email,
             "display_name": user.display_name, "is_active": user.is_active,
             "is_system_admin": user.is_system_admin, "role_id": user.role_id} for user in users]


@router.post("/admin/users", status_code=201)
async def create_user(body: UserCreate, request: Request, db: AsyncSession = Depends(get_db), admin: User = Depends(require_admin)):
    if not await is_multi_user_enabled(db):
        raise HTTPException(409, "Enable multi-user mode before creating additional accounts")
    if await db.scalar(select(User.id).where(User.username == body.username)):
        raise HTTPException(409, "Username already exists")
    if body.email and await db.scalar(select(User.id).where(User.email == body.email)):
        raise HTTPException(409, "Email already exists")
    if body.role_id is not None and not await db.get(Role, body.role_id):
        raise HTTPException(422, "Role not found")
    user = User(username=body.username, email=body.email, display_name=body.display_name,
                password_hash=hash_password(body.password), role_id=body.role_id, is_active=True)
    db.add(user); await db.flush()
    await write_audit(db, "admin.user.create", user_id=admin.id, resource_type="user", resource_id=user.id,
                      ip_address=request.client.host if request.client else None)
    return {"id": str(user.id), "username": user.username, "is_active": user.is_active, "role_id": user.role_id}


@router.patch("/admin/users/{user_id}")
async def update_user(user_id: uuid.UUID, body: UserUpdate, request: Request, db: AsyncSession = Depends(get_db), admin: User = Depends(require_admin)):
    user = await db.get(User, user_id)
    if not user: raise HTTPException(404, "User not found")
    if body.is_active is False and user.is_system_admin and user.id == admin.id:
        raise HTTPException(409, "You cannot disable your own administrator account")
    changes = body.model_dump(exclude_unset=True)
    password = changes.pop("password", None)
    for key, value in changes.items(): setattr(user, key, value)
    if password:
        user.password_hash = hash_password(password)
    if not user.is_active:
        from app.core.models import Session
        sessions = (await db.execute(select(Session).where(Session.user_id == user.id))).scalars().all()
        for session in sessions: await db.delete(session)
    await write_audit(db, "admin.user.update", user_id=admin.id, resource_type="user", resource_id=user.id,
                      details={"is_active": user.is_active, "role_id": user.role_id},
                      ip_address=request.client.host if request.client else None)
    return {"id": str(user.id), "username": user.username, "is_active": user.is_active, "role_id": user.role_id}


@router.get("/admin/roles")
async def list_roles(db: AsyncSession = Depends(get_db), _: User = Depends(require_admin)):
    roles = (await db.execute(select(Role).order_by(Role.name))).scalars().all()
    permissions = (await db.execute(select(RolePermission))).scalars().all()
    by_role: dict[int, list[dict[str, str]]] = {}
    for permission in permissions:
        by_role.setdefault(permission.role_id, []).append({"resource": permission.resource, "action": permission.action})
    return [{"id": role.id, "name": role.name, "description": role.description,
             "permissions": by_role.get(role.id, [])}
            for role in roles]


@router.get("/admin/audit")
async def list_audit_log(
    action_prefix: str | None = Query(default=None, max_length=80),
    resource_type: str | None = Query(default=None, max_length=100),
    limit: int = Query(default=25, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    db: AsyncSession = Depends(get_db),
    _: User = Depends(require_admin),
):
    filters = []
    if action_prefix:
        filters.append(AuditLog.action.startswith(action_prefix))
    if resource_type:
        filters.append(AuditLog.resource_type == resource_type)
    total = await db.scalar(select(func.count(AuditLog.id)).where(*filters))
    rows = (await db.execute(
        select(AuditLog, User.username)
        .outerjoin(User, User.id == AuditLog.user_id)
        .where(*filters)
        .order_by(AuditLog.created_at.desc(), AuditLog.id.desc())
        .limit(limit)
        .offset(offset)
    )).all()
    return {
        "items": [{
            "id": item.id,
            "created_at": item.created_at,
            "actor": username or "System",
            "action": item.action,
            "resource_type": item.resource_type,
            "resource_id": str(item.resource_id) if item.resource_id else None,
            "details": item.details,
            "ip_address": str(item.ip_address) if item.ip_address else None,
        } for item, username in rows],
        "total": int(total or 0),
        "limit": limit,
        "offset": offset,
    }


@router.post("/admin/roles", status_code=201)
async def create_role(body: RoleCreate, request: Request, db: AsyncSession = Depends(get_db), admin: User = Depends(require_admin)):
    if await db.scalar(select(Role.id).where(Role.name == body.name)):
        raise HTTPException(409, "Role already exists")
    role = Role(name=body.name, description=body.description)
    db.add(role); await db.flush()
    for permission in (p.model_dump() for p in body.permissions):
        db.add(RolePermission(role_id=role.id, resource=permission["resource"], action=permission["action"]))
    await write_audit(db, "admin.role.create", user_id=admin.id, resource_type="role",
                      details={"name": role.name}, ip_address=request.client.host if request.client else None)
    return {"id": role.id, "name": role.name}


@router.patch("/admin/roles/{role_id}")
async def update_role(role_id: int, body: RoleUpdate, request: Request, db: AsyncSession = Depends(get_db), admin: User = Depends(require_admin)):
    role = await db.get(Role, role_id)
    if not role: raise HTTPException(404, "Role not found")
    changes = body.model_dump(exclude_unset=True)
    permissions = changes.pop("permissions", None)
    for key, value in changes.items(): setattr(role, key, value)
    if permissions is not None:
        current = (await db.execute(select(RolePermission).where(RolePermission.role_id == role_id))).scalars().all()
        for permission in current: await db.delete(permission)
        for permission in permissions:
            db.add(RolePermission(role_id=role.id, resource=permission["resource"], action=permission["action"]))
    await write_audit(db, "admin.role.update", user_id=admin.id, resource_type="role",
                      details={"name": role.name}, ip_address=request.client.host if request.client else None)
    return {"id": role.id, "name": role.name}


@router.get("/extensions")
async def get_extensions(request: Request) -> list[dict]:
    return request.app.state.extension_manager.status()


@router.get("/settings")
async def list_settings(db: AsyncSession = Depends(get_db), _: User = Depends(get_current_user)):
    return {"items": [{"key": s.key, "value": s.value, "description": s.description} for s in (await db.execute(select(Setting).order_by(Setting.key))).scalars()]}


@router.put("/settings/{key}")
async def update_setting(key: str, body: dict, db: AsyncSession = Depends(get_db), user: User = Depends(get_current_user)):
    if not user.is_system_admin:
        from fastapi import HTTPException
        raise HTTPException(403, "Admin privileges required")
    setting = await db.get(Setting, key)
    if setting is None:
        raise HTTPException(404, "Setting not found")
    setting.value = body
    return {"key": key, "value": setting.value}


@router.get("/operations/backup-settings")
async def get_backup_settings(db: AsyncSession = Depends(get_db), admin: User = Depends(require_admin)):
    schedule = await db.get(Setting, "backup_schedule")
    last_backup = await db.get(Setting, "backup_last_success")
    return {
        "interval_hours": int((schedule.value if schedule else {}).get("interval_hours", 24)),
        "retention_days": int((schedule.value if schedule else {}).get("retention_days", 14)),
        "attachment_types": (schedule.value if schedule else {}).get("attachment_types", ["images", "pdf", "videos", "documents", "audio", "archives", "other"]),
        "max_attachment_size_mb": int((schedule.value if schedule else {}).get("max_attachment_size_mb", 0)),
        "last_success": (last_backup.value if last_backup else {}).get("at"),
        "database_file": (last_backup.value if last_backup else {}).get("database_file"),
        "uploads_file": (last_backup.value if last_backup else {}).get("uploads_file"),
        "attachment_count": (last_backup.value if last_backup else {}).get("attachment_count"),
    }


@router.put("/operations/backup-settings")
async def set_backup_settings(body: BackupScheduleUpdate, db: AsyncSession = Depends(get_db), admin: User = Depends(require_admin)):
    schedule = await db.get(Setting, "backup_schedule")
    value = {"interval_hours": body.interval_hours, "retention_days": body.retention_days, "attachment_types": body.attachment_types, "max_attachment_size_mb": body.max_attachment_size_mb}
    if schedule is None:
        db.add(Setting(key="backup_schedule", value=value, description="Automatic database and uploaded-file backup schedule"))
    else:
        schedule.value = value
    await write_audit(db, "operations.backup_schedule.update", user_id=admin.id, details=value)
    return value


@router.get("/modules/active")
async def get_active_modules(
    request: Request,
    db: AsyncSession = Depends(get_db),
    _: User = Depends(get_current_user),
) -> list[dict]:
    """
    Lista dei moduli attualmente abilitati.
    Usato dal frontend per costruire menu e route dinamicamente.
    """
    result = await db.execute(
        select(Module).where(Module.is_enabled == True).order_by(Module.name)  # noqa: E712
    )
    modules = result.scalars().all()
    statuses = {item["name"]: item for item in request.app.state.module_registry.status(request.app.state.extension_manager)}
    return [
        {
            "name": m.name,
            "display_name": m.display_name,
            "description": m.description,
            "version": m.version,
            "is_core": m.is_core,
        }
        for m in modules
        if statuses.get(m.name, {}).get("available", False)
    ]


@router.get("/health")
async def health() -> dict:
    return {"status": "ok"}
