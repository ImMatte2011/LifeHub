import uuid
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import Response
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.auth.dependencies import get_current_user
from app.core.models import Entity, RolePermission, User
from app.database import get_db
from app.domain.models import Event, Place

router = APIRouter(tags=["calendar-widget"])


async def _require_events_read(db: AsyncSession, user: User) -> None:
    if user.is_system_admin:
        return
    allowed = await db.scalar(
        select(RolePermission.id).where(
            RolePermission.role_id == user.role_id,
            RolePermission.resource.in_(["events", "*"]),
            RolePermission.action.in_(["read", "*"]),
        )
    ) if user.role_id else None
    if allowed is None:
        raise HTTPException(403, "Missing permission: events.read")


def _ics_escape(value: str) -> str:
    return value.replace("\\", "\\\\").replace(";", "\\;").replace(",", "\\,").replace("\n", "\\n")


def _ics_dt(dt: datetime) -> str:
    utc = dt.astimezone(timezone.utc)
    return utc.strftime("%Y%m%dT%H%M%SZ")


def _build_ics(events_with_places: list[tuple[Event, Place | None]]) -> str:
    lines = [
        "BEGIN:VCALENDAR",
        "VERSION:2.0",
        "PRODID:-//LifeHub//Events Calendar//IT",
        "CALSCALE:GREGORIAN",
        "METHOD:PUBLISH",
        "X-WR-CALNAME:LifeHub Events",
    ]
    now_str = _ics_dt(datetime.now(timezone.utc))
    for ev, place in events_with_places:
        lines.append("BEGIN:VEVENT")
        lines.append(f"UID:{ev.id}@lifehub.local")
        lines.append(f"DTSTAMP:{now_str}")
        lines.append(f"DTSTART:{_ics_dt(ev.starts_at)}")
        if ev.ends_at:
            lines.append(f"DTEND:{_ics_dt(ev.ends_at)}")
        lines.append(f"SUMMARY:{_ics_escape(ev.title)}")
        if ev.description:
            lines.append(f"DESCRIPTION:{_ics_escape(ev.description)}")
        loc = ev.location_text or (place.address or place.name if place else None)
        if loc:
            lines.append(f"LOCATION:{_ics_escape(loc)}")
        if ev.alarm_at:
            delta_mins = max(0, int((ev.starts_at - ev.alarm_at).total_seconds() // 60))
            lines.extend([
                "BEGIN:VALARM",
                "ACTION:DISPLAY",
                f"DESCRIPTION:{_ics_escape(ev.title)}",
                f"TRIGGER:-PT{delta_mins}M",
                "END:VALARM",
            ])
        lines.append("END:VEVENT")
    lines.append("END:VCALENDAR")
    return "\r\n".join(lines) + "\r\n"


@router.get("/events/countdowns")
async def event_countdowns(
    include_all: bool = Query(default=False),
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    await _require_events_read(db, user)
    now = datetime.now(timezone.utc)
    stmt = (
        select(Event, Place)
        .join(Entity, Entity.id == Event.id)
        .outerjoin(Place, Place.id == Event.place_id)
        .where(Entity.deleted_at.is_(None), Event.starts_at >= now)
        .order_by(Event.starts_at.asc())
        .limit(50)
    )
    if not include_all:
        stmt = stmt.where(Event.countdown_enabled.is_(True))
    rows = (await db.execute(stmt)).all()
    return [
        {
            "id": str(ev.id),
            "title": ev.title,
            "starts_at": ev.starts_at.isoformat(),
            "ends_at": ev.ends_at.isoformat() if ev.ends_at else None,
            "alarm_at": ev.alarm_at.isoformat() if ev.alarm_at else None,
            "seconds_remaining": max(0, int((ev.starts_at - now).total_seconds())),
            "location": ev.location_text or (place.address or place.name if place else None),
            "place_name": place.name if place else None,
        }
        for ev, place in rows
    ]


@router.get("/events/feed.ics")
async def events_ics_feed(db: AsyncSession = Depends(get_db), user: User = Depends(get_current_user)):
    await _require_events_read(db, user)
    stmt = (
        select(Event, Place)
        .join(Entity, Entity.id == Event.id)
        .outerjoin(Place, Place.id == Event.place_id)
        .where(Entity.deleted_at.is_(None))
        .order_by(Event.starts_at.asc())
        .limit(500)
    )
    rows = (await db.execute(stmt)).all()
    return Response(content=_build_ics(rows), media_type="text/calendar; charset=utf-8")


@router.get("/events/{event_id}/ics")
async def single_event_ics(event_id: uuid.UUID, db: AsyncSession = Depends(get_db), user: User = Depends(get_current_user)):
    await _require_events_read(db, user)
    row = (
        await db.execute(
            select(Event, Place)
            .join(Entity, Entity.id == Event.id)
            .outerjoin(Place, Place.id == Event.place_id)
            .where(Event.id == event_id, Entity.deleted_at.is_(None))
        )
    ).first()
    if not row:
        raise HTTPException(404, "Event not found")
    return Response(
        content=_build_ics([row]),
        media_type="text/calendar; charset=utf-8",
        headers={"Content-Disposition": f'attachment; filename="event-{event_id}.ics"'},
    )
