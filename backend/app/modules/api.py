from typing import Annotated
from pydantic import AfterValidator
import re
import uuid
from collections import deque
from datetime import date, timezone
from pathlib import Path
from datetime import datetime
from typing import Annotated

from fastapi import APIRouter, Depends, File as UploadFileField, HTTPException, Query, Request, UploadFile
from fastapi.responses import FileResponse
from pydantic import BaseModel, Field, StringConstraints, model_validator
from sqlalchemy import func, select, text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.auth.dependencies import get_current_user
from app.core.models import Entity, RolePermission, User
from app.database import get_db
from app.domain.models import Building, Contact, EntityFile, File as StoredFile, EntityTag, Event, EventChecklistItem, EventExpense, EventReminder, FamilyTree, FamilyTreeMember, KnowledgeItem, Link, LinkType, Person, Place, PropertyDefinition, EntityType, Relationship, Tag, Visit, Participant
from app.config import settings

async def enforce_module_permission(request: Request, user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)):
    # Schema authoring has its own role permissions rather than sharing the
    # permission to create ordinary Knowledge records.
    type_path = request.url.path == "/api/knowledge/types"
    field_path = request.url.path.startswith("/api/knowledge/types/") and "/fields" in request.url.path
    domain_field_path = request.url.path.startswith("/api/domain-schemas/") and "/fields" in request.url.path
    if domain_field_path and request.method in {"GET", "POST", "PATCH"}:
        return
    if request.method in {"POST", "PATCH"} and (type_path or field_path):
        return
    if request.method == "GET" and type_path and user.is_system_admin:
        return
    if request.method == "GET" and type_path and user.role_id:
        can_manage = await db.scalar(select(RolePermission.id).where(
            RolePermission.role_id == user.role_id,
            RolePermission.resource.in_(["knowledge_schema", "knowledge_field"]),
            RolePermission.action.in_(["create", "*"]),
        ))
        if can_manage is not None:
            return
    parts = request.url.path.strip("/").split("/")
    resource = parts[1] if len(parts) > 1 and parts[0] == "api" else "shared"
    if resource in {"entities", "tags", "links", "link-types", "files"}: resource = "shared"
    if resource == "family-trees": resource = "people"
    if resource not in {"people", "places", "events", "knowledge", "buildings", "shared"} or user.is_system_admin:
        return
    action = {"GET": "read", "POST": "create", "PUT": "update", "PATCH": "update", "DELETE": "delete"}.get(request.method, "read")
    permission = await db.scalar(select(RolePermission.id).where(
        RolePermission.role_id == user.role_id,
        RolePermission.resource.in_([resource, "*"]),
        RolePermission.action.in_([action, "*"]),
    )) if user.role_id else None
    if permission is None:
        raise HTTPException(403, f"Missing permission: {resource}.{action}")


router = APIRouter(tags=["modules"], dependencies=[Depends(enforce_module_permission)])


async def require_schema_permission(db: AsyncSession, user: User, resource: str):
    if user.is_system_admin:
        return
    allowed = await db.scalar(select(RolePermission.id).where(
        RolePermission.role_id == user.role_id,
        RolePermission.resource.in_([resource, "*"]),
        RolePermission.action.in_(["create", "*"]),
    )) if user.role_id else None
    if allowed is None:
        raise HTTPException(403, f"Missing permission: {resource}.create")


UtcDatetime = Annotated[datetime, AfterValidator(lambda v: v if v.tzinfo else v.replace(tzinfo=timezone.utc))]


async def live(db: AsyncSession, model, entity_id: uuid.UUID):
    """Return a domain record only if it exists and is not soft-deleted."""
    entity = await db.get(Entity, entity_id)
    if not entity or entity.deleted_at is not None:
        return None
    return await db.get(model, entity_id)


class PersonIn(BaseModel):
    display_name: str = Field(min_length=1, max_length=255)
    first_name: str | None = None
    last_name: str | None = None
    birthday: UtcDatetime | None = None
    notes: str | None = None
    home_place_id: uuid.UUID | None = None
    work_place_id: uuid.UUID | None = None
    properties: dict = Field(default_factory=dict)


class FamilyTreeIn(BaseModel):
    name: str = Field(min_length=1, max_length=255)
    description: str | None = None
    mode: str = "tree"  # 'tree' | 'relationships' | 'both'


class FamilyTreeMemberIn(BaseModel):
    person_id: uuid.UUID
    role: str | None = None
    generation: int = 0
    parent_person_id: uuid.UUID | None = None


class ContactIn(BaseModel):
    kind: str
    value: str
    label: str | None = None
    is_primary: bool = False


class RelationshipIn(BaseModel):
    related_person_id: uuid.UUID
    relationship_type: str
    notes: str | None = None


class PlaceIn(BaseModel):
    name: str
    description: str | None = None
    address: str | None = None
    latitude: float | None = Field(default=None, ge=-90, le=90)
    longitude: float | None = Field(default=None, ge=-180, le=180)
    group_name: str | None = None
    properties: dict = Field(default_factory=dict)

    @model_validator(mode="after")
    def coordinates_are_a_pair(self):
        if (self.latitude is None) != (self.longitude is None):
            raise ValueError("latitude and longitude must be supplied together")
        return self


class EventIn(BaseModel):
    title: str
    description: str | None = None
    starts_at: UtcDatetime
    ends_at: UtcDatetime | None = None
    place_id: uuid.UUID | None = None
    location_text: str | None = None
    countdown_enabled: bool = False
    alarm_at: UtcDatetime | None = None
    properties: dict = Field(default_factory=dict)


class KnowledgeIn(BaseModel):
    entity_type: str
    title: str
    description: str | None = None
    notes: str | None = None
    properties: dict = Field(default_factory=dict)


class KnowledgeTypeIn(BaseModel):
    name: Annotated[str, StringConstraints(min_length=1, max_length=50, pattern=r"^[a-z][a-z0-9_]*$")]
    label: Annotated[str, StringConstraints(min_length=1, max_length=100)]


class KnowledgePropertyIn(BaseModel):
    name: Annotated[str, StringConstraints(min_length=1, max_length=50, pattern=r"^[a-z][a-z0-9_]*$")]
    label: Annotated[str, StringConstraints(min_length=1, max_length=100)]
    data_type: str = "string"
    required: bool = False
    description: str | None = None
    enum_values: list[str] | None = None
    validation_regex: str | None = None

    @model_validator(mode="after")
    def valid_type_options(self):
        if self.data_type not in {"string", "text", "file_path", "integer", "number", "boolean", "date", "enum"}:
            raise ValueError("Unsupported field data type")
        if self.data_type == "enum" and not self.enum_values:
            raise ValueError("Enum fields require at least one option")
        if self.data_type != "enum" and self.enum_values:
            raise ValueError("Options are only valid for enum fields")
        if self.validation_regex:
            try:
                re.compile(self.validation_regex)
            except re.error as exc:
                raise ValueError(f"Invalid regex: {exc}")
        return self


class PropertyUpdateIn(BaseModel):
    label: str | None = None
    data_type: str | None = None
    required: bool | None = None
    description: str | None = None
    enum_values: list[str] | None = None
    validation_regex: str | None = None
    dry_run: bool = False
    force: bool = False

    @model_validator(mode="after")
    def valid_update_options(self):
        if self.data_type is not None and self.data_type not in {"string", "text", "file_path", "integer", "number", "boolean", "date", "enum"}:
            raise ValueError("Unsupported field data type")
        if self.validation_regex:
            try:
                re.compile(self.validation_regex)
            except re.error as exc:
                raise ValueError(f"Invalid regex: {exc}")
        return self


class KnowledgePropertyCreateIn(KnowledgePropertyIn):
    pass


class KnowledgeTypeCreateIn(KnowledgeTypeIn):
    properties: list[KnowledgePropertyCreateIn] = Field(default_factory=list)

    @model_validator(mode="after")
    def unique_field_names(self):
        names = [item.name for item in self.properties]
        if len(names) != len(set(names)):
            raise ValueError("Field names must be unique within a type")
        return self


class TagIn(BaseModel):
    name: str
    color: str | None = None


class LinkIn(BaseModel):
    source_id: uuid.UUID
    target_id: uuid.UUID
    type: str = "related"
    notes: str | None = None


class BuildingIn(BaseModel):
    name: str
    address: str | None = None
    properties: dict = Field(default_factory=dict)


async def enabled(request: Request, name: str, extension: str | None = None):
    registry = request.app.state.module_registry
    module = registry.modules.get(name)
    if not module or not module.enabled:
        raise HTTPException(404, "Module is disabled")
    if extension and not request.app.state.extension_manager.is_available(extension):
        raise HTTPException(503, f"Required capability '{extension}' is unavailable")


async def add_entity(db, user, kind):
    entity = Entity(id=uuid.uuid4(), entity_type=kind, created_by=user.id)
    db.add(entity)
    await db.flush()
    return entity.id


async def _collect_relatives(db: AsyncSession, root_person_id: uuid.UUID) -> set[uuid.UUID]:
    visited: set[uuid.UUID] = {root_person_id}
    queue: deque[uuid.UUID] = deque([root_person_id])
    all_rels = (await db.execute(select(Relationship))).scalars().all()
    adj: dict[uuid.UUID, set[uuid.UUID]] = {}
    for rel in all_rels:
        adj.setdefault(rel.person_id, set()).add(rel.related_person_id)
        adj.setdefault(rel.related_person_id, set()).add(rel.person_id)
    while queue:
        curr = queue.popleft()
        for nxt in adj.get(curr, ()):
            if nxt not in visited:
                visited.add(nxt)
                queue.append(nxt)
    # Also include members sharing any family tree with root_person_id
    tree_ids = (await db.execute(select(FamilyTreeMember.tree_id).where(FamilyTreeMember.person_id == root_person_id))).scalars().all()
    if tree_ids:
        tree_mates = (await db.execute(select(FamilyTreeMember.person_id).where(FamilyTreeMember.tree_id.in_(tree_ids)))).scalars().all()
        visited.update(tree_mates)
    visited.discard(root_person_id)
    return visited


@router.get("/people")
async def list_people(
    request: Request,
    q: str | None = None,
    relatives_of: uuid.UUID | None = None,
    db: AsyncSession = Depends(get_db),
    _: User = Depends(get_current_user),
):
    await enabled(request, "people")
    query = select(Person).join(Entity, Entity.id == Person.id).where(Entity.deleted_at.is_(None)).order_by(Person.display_name)
    if q:
        query = query.where(Person.display_name.ilike(f"%{q}%"))
    if relatives_of:
        rel_ids = await _collect_relatives(db, relatives_of)
        if not rel_ids:
            return []
        query = query.where(Person.id.in_(rel_ids))
    people = (await db.execute(query)).scalars().all()
    place_ids = {pid for p in people for pid in (p.home_place_id, p.work_place_id) if pid is not None}
    places_map: dict[uuid.UUID, Place] = {}
    if place_ids:
        places_map = {pl.id: pl for pl in (await db.execute(select(Place).where(Place.id.in_(place_ids)))).scalars().all()}
    return [person_data(p, places_map) for p in people]


def _place_brief(place: Place | None):
    if not place:
        return None
    return {"id": str(place.id), "name": place.name, "address": place.address}


def person_data(p, places_map: dict[uuid.UUID, Place] | None = None):
    pm = places_map or {}
    return {
        "id": str(p.id),
        "display_name": p.display_name,
        "first_name": p.first_name,
        "last_name": p.last_name,
        "birthday": p.birthday,
        "notes": p.notes,
        "home_place_id": str(p.home_place_id) if p.home_place_id else None,
        "work_place_id": str(p.work_place_id) if p.work_place_id else None,
        "home_place": _place_brief(pm.get(p.home_place_id)) if p.home_place_id else None,
        "work_place": _place_brief(pm.get(p.work_place_id)) if p.work_place_id else None,
        "properties": p.properties or {},
    }


@router.post("/people", status_code=201)
async def create_person(body: PersonIn, request: Request, db: AsyncSession = Depends(get_db), user: User = Depends(get_current_user)):
    await enabled(request, "people")
    await validate_domain_properties(db, "people", body.properties)
    entity_id = await add_entity(db, user, "person")
    person = Person(id=entity_id, **body.model_dump())
    db.add(person); await db.flush()
    return person_data(person)


@router.get("/people/{person_id}")
async def get_person(person_id: uuid.UUID, request: Request, db: AsyncSession = Depends(get_db), _: User = Depends(get_current_user)):
    await enabled(request, "people")
    entity = await db.get(Entity, person_id)
    person = await db.get(Person, person_id)
    if not person or not entity or entity.deleted_at is not None: raise HTTPException(404, "Person not found")
    contacts = (await db.execute(select(Contact).where(Contact.person_id == person_id))).scalars().all()
    rels = (await db.execute(select(Relationship).where((Relationship.person_id == person_id) | (Relationship.related_person_id == person_id)))).scalars().all()
    places_map: dict[uuid.UUID, Place] = {}
    for pid in (person.home_place_id, person.work_place_id):
        if pid:
            pl = await db.get(Place, pid)
            if pl:
                places_map[pid] = pl
    trees = (await db.execute(
        select(FamilyTree, FamilyTreeMember)
        .join(FamilyTreeMember, FamilyTreeMember.tree_id == FamilyTree.id)
        .where(FamilyTreeMember.person_id == person_id)
    )).all()
    return {
        **person_data(person, places_map),
        "contacts": [contact_data(c) for c in contacts],
        "relationships": [relationship_data(r) for r in rels],
        "family_trees": [{"tree_id": str(t.id), "name": t.name, "mode": t.mode, "role": m.role, "generation": m.generation} for t, m in trees],
        **(await shared_for(db, person_id)),
    }


@router.put("/people/{person_id}")
async def update_person(person_id: uuid.UUID, body: PersonIn, request: Request, db: AsyncSession = Depends(get_db), _: User = Depends(get_current_user)):
    await enabled(request, "people")
    person = await live(db, Person, person_id)
    if not person: raise HTTPException(404, "Person not found")
    await validate_domain_properties(db, "people", body.properties)
    for key, value in body.model_dump(exclude_unset=True).items(): setattr(person, key, value)
    await db.flush()
    return person_data(person)


@router.delete("/people/{person_id}", status_code=204)
async def delete_person(person_id: uuid.UUID, request: Request, db: AsyncSession = Depends(get_db), _: User = Depends(get_current_user)):
    await enabled(request, "people")
    entity = await db.get(Entity, person_id)
    if not entity: raise HTTPException(404, "Person not found")
    entity.deleted_at = datetime.now().astimezone()


def contact_data(c): return {"id": str(c.id), "kind": c.kind, "value": c.value, "label": c.label, "is_primary": c.is_primary}
def relationship_data(r): return {"id": str(r.id), "person_id": str(r.person_id), "related_person_id": str(r.related_person_id), "relationship_type": r.relationship_type, "notes": r.notes}


@router.post("/people/{person_id}/contacts", status_code=201)
async def add_contact(person_id: uuid.UUID, body: ContactIn, request: Request, db: AsyncSession = Depends(get_db), _: User = Depends(get_current_user)):
    await enabled(request, "people")
    if not await db.get(Person, person_id): raise HTTPException(404, "Person not found")
    item = Contact(person_id=person_id, **body.model_dump()); db.add(item); await db.flush(); return contact_data(item)


@router.get("/people/{person_id}/relationships")
async def list_relationships(person_id: uuid.UUID, request: Request, db: AsyncSession = Depends(get_db), _: User = Depends(get_current_user)):
    await enabled(request, "people")
    rels = (await db.execute(select(Relationship).where((Relationship.person_id == person_id) | (Relationship.related_person_id == person_id)))).scalars().all()
    return [relationship_data(r) for r in rels]


@router.post("/people/{person_id}/relationships", status_code=201)
async def add_relationship(person_id: uuid.UUID, body: RelationshipIn, request: Request, db: AsyncSession = Depends(get_db), _: User = Depends(get_current_user)):
    await enabled(request, "people")
    if person_id == body.related_person_id: raise HTTPException(422, "A person cannot be related to themself")
    if not await db.get(Person, person_id) or not await db.get(Person, body.related_person_id): raise HTTPException(404, "Person not found")
    item = Relationship(person_id=person_id, **body.model_dump()); db.add(item); await db.flush(); return relationship_data(item)


@router.delete("/people/{person_id}/relationships/{rel_id}", status_code=204)
async def delete_relationship(person_id: uuid.UUID, rel_id: uuid.UUID, request: Request, db: AsyncSession = Depends(get_db), _: User = Depends(get_current_user)):
    await enabled(request, "people")
    rel = await db.get(Relationship, rel_id)
    if not rel or (rel.person_id != person_id and rel.related_person_id != person_id):
        raise HTTPException(404, "Relationship not found")
    await db.delete(rel)


@router.get("/family-trees")
async def list_family_trees(request: Request, db: AsyncSession = Depends(get_db), _: User = Depends(get_current_user)):
    await enabled(request, "people")
    trees = (await db.execute(select(FamilyTree).order_by(FamilyTree.name))).scalars().all()
    members = (await db.execute(select(FamilyTreeMember, Person).join(Person, Person.id == FamilyTreeMember.person_id))).all()
    by_tree: dict[uuid.UUID, list[dict]] = {}
    for member, person in members:
        by_tree.setdefault(member.tree_id, []).append({
            "person_id": str(person.id),
            "display_name": person.display_name,
            "role": member.role,
            "generation": member.generation,
            "parent_person_id": str(member.parent_person_id) if member.parent_person_id else None,
        })
    return [
        {"id": str(t.id), "name": t.name, "description": t.description, "mode": t.mode, "members": by_tree.get(t.id, [])}
        for t in trees
    ]


@router.post("/family-trees", status_code=201)
async def create_family_tree(body: FamilyTreeIn, request: Request, db: AsyncSession = Depends(get_db), _: User = Depends(get_current_user)):
    await enabled(request, "people")
    if body.mode not in {"tree", "relationships", "both"}:
        raise HTTPException(422, "mode must be 'tree', 'relationships', or 'both'")
    tree = FamilyTree(**body.model_dump())
    db.add(tree); await db.flush()
    return {"id": str(tree.id), "name": tree.name, "description": tree.description, "mode": tree.mode, "members": []}


@router.delete("/family-trees/{tree_id}", status_code=204)
async def delete_family_tree(tree_id: uuid.UUID, request: Request, db: AsyncSession = Depends(get_db), _: User = Depends(get_current_user)):
    await enabled(request, "people")
    tree = await db.get(FamilyTree, tree_id)
    if not tree: raise HTTPException(404, "Family tree not found")
    await db.delete(tree)


@router.post("/family-trees/{tree_id}/members", status_code=201)
async def add_family_tree_member(tree_id: uuid.UUID, body: FamilyTreeMemberIn, request: Request, db: AsyncSession = Depends(get_db), _: User = Depends(get_current_user)):
    await enabled(request, "people")
    if not await db.get(FamilyTree, tree_id) or not await db.get(Person, body.person_id):
        raise HTTPException(404, "Tree or person not found")
    existing = await db.get(FamilyTreeMember, (tree_id, body.person_id))
    if existing:
        existing.role = body.role
        existing.generation = body.generation
        existing.parent_person_id = body.parent_person_id
    else:
        db.add(FamilyTreeMember(tree_id=tree_id, **body.model_dump()))
    await db.flush()
    return {"tree_id": str(tree_id), "person_id": str(body.person_id), "role": body.role, "generation": body.generation, "parent_person_id": str(body.parent_person_id) if body.parent_person_id else None}


@router.delete("/family-trees/{tree_id}/members/{person_id}", status_code=204)
async def remove_family_tree_member(tree_id: uuid.UUID, person_id: uuid.UUID, request: Request, db: AsyncSession = Depends(get_db), _: User = Depends(get_current_user)):
    await enabled(request, "people")
    member = await db.get(FamilyTreeMember, (tree_id, person_id))
    if not member: raise HTTPException(404, "Member not found")
    await db.delete(member)


@router.get("/places")
async def list_places(request: Request, q: str | None = None, group_name: str | None = None, lat: float | None = None, lon: float | None = None, radius_m: float | None = Query(default=None, gt=0), bbox: str | None = None, db: AsyncSession = Depends(get_db), _: User = Depends(get_current_user)):
    await enabled(request, "places")
    ext = request.app.state.extension_manager
    if any(x is not None for x in (lat, lon, radius_m, bbox)) and not ext.is_available("maps"):
        raise HTTPException(503, "Map capability is unavailable")
    if radius_m and (lat is None or lon is None): raise HTTPException(422, "lat and lon are required with radius_m")
    query = select(Place).join(Entity, Entity.id == Place.id).where(Entity.deleted_at.is_(None))
    if q: query = query.where(Place.name.ilike(f"%{q}%"))
    if group_name: query = query.where(Place.group_name == group_name)
    if bbox:
        try: west, south, east, north = map(float, bbox.split(","))
        except ValueError: raise HTTPException(422, "bbox must be west,south,east,north")
        if not (-180 <= west <= 180 and -180 <= east <= 180 and -90 <= south <= 90 and -90 <= north <= 90) or south > north:
            raise HTTPException(422, "bbox coordinates are out of range")
        if request.app.state.extension_manager.is_available("maps"):
            spatial_filter = text("places.places.geom && ST_SetSRID(ST_MakeEnvelope(:west, :south, :east, :north), 4326)::geography").bindparams(west=west, south=south, east=east, north=north)
            query = query.where(spatial_filter)
        else:
            query = query.where(Place.longitude.between(west, east), Place.latitude.between(south, north))
    places = list((await db.execute(query.order_by(Place.name))).scalars())
    output = [place_data(p) for p in places]
    if radius_m:
        result = await db.execute(text("""SELECT p.id::text AS id, p.name, p.description, p.address, p.latitude, p.longitude,
            ST_Distance(p.geom, ST_SetSRID(ST_MakePoint(:lon, :lat), 4326)::geography) AS distance_m
            FROM places.places p JOIN core.entities e ON e.id = p.id
            WHERE e.deleted_at IS NULL AND p.geom IS NOT NULL
              AND ST_DWithin(p.geom, ST_SetSRID(ST_MakePoint(:lon, :lat), 4326)::geography, :radius)
            ORDER BY distance_m"""), {"lat": lat, "lon": lon, "radius": radius_m})
        return [dict(row) for row in result.mappings().all()]
    return output


def place_data(p): return {"id": str(p.id), "name": p.name, "description": p.description, "address": p.address, "latitude": p.latitude, "longitude": p.longitude, "group_name": p.group_name, "properties": p.properties or {}}


@router.post("/places", status_code=201)
async def create_place(body: PlaceIn, request: Request, db: AsyncSession = Depends(get_db), user: User = Depends(get_current_user)):
    await enabled(request, "places")
    await validate_domain_properties(db, "places", body.properties)
    if body.latitude is not None and body.longitude is not None: await enabled(request, "places", "maps")
    dup_stmt = select(Place.id).join(Entity, Entity.id == Place.id).where(
        Entity.deleted_at.is_(None),
        func.lower(Place.name) == body.name.strip().lower(),
    )
    if body.address:
        dup_stmt = dup_stmt.where(func.lower(Place.address) == body.address.strip().lower())
    else:
        dup_stmt = dup_stmt.where(Place.address.is_(None))
    if await db.scalar(dup_stmt) is not None:
        raise HTTPException(409, "Un luogo identico è già presente nel database")
    entity_id = await add_entity(db, user, "place")
    place = Place(id=entity_id, **body.model_dump()); db.add(place); await db.flush()
    if body.latitude is not None and body.longitude is not None and request.app.state.extension_manager.is_available("maps"):
        await db.execute(text("UPDATE places.places SET geom = ST_SetSRID(ST_MakePoint(:lon, :lat), 4326)::geography WHERE id = :id"), {"lon": body.longitude, "lat": body.latitude, "id": entity_id})
    return place_data(place)


@router.put("/places/{place_id}")
async def update_place(place_id: uuid.UUID, body: PlaceIn, request: Request, db: AsyncSession = Depends(get_db), _: User = Depends(get_current_user)):
    await enabled(request, "places")
    place = await live(db, Place, place_id)
    if not place: raise HTTPException(404, "Place not found")
    await validate_domain_properties(db, "places", body.properties)
    if body.latitude is not None and body.longitude is not None: await enabled(request, "places", "maps")
    for key, value in body.model_dump(exclude_unset=True).items(): setattr(place, key, value)
    await db.flush()
    if request.app.state.extension_manager.is_available("maps"):
        await db.execute(text("UPDATE places.places SET geom = CASE WHEN CAST(:lat AS double precision) IS NULL OR CAST(:lon AS double precision) IS NULL THEN NULL ELSE ST_SetSRID(ST_MakePoint(CAST(:lon AS double precision), CAST(:lat AS double precision)), 4326)::geography END WHERE id = :id"), {"lat": place.latitude, "lon": place.longitude, "id": place_id})
    return place_data(place)


@router.delete("/places/{place_id}", status_code=204)
async def delete_place(place_id: uuid.UUID, request: Request, db: AsyncSession = Depends(get_db), _: User = Depends(get_current_user)):
    await enabled(request, "places")
    entity = await db.get(Entity, place_id)
    if not entity: raise HTTPException(404, "Place not found")
    entity.deleted_at = datetime.now().astimezone()


@router.get("/places/{place_id}")
async def get_place(place_id: uuid.UUID, request: Request, db: AsyncSession = Depends(get_db), _: User = Depends(get_current_user)):
    await enabled(request, "places")
    entity = await db.get(Entity, place_id)
    place = await db.get(Place, place_id)
    if not place or not entity or entity.deleted_at is not None: raise HTTPException(404, "Place not found")
    visits = (await db.execute(select(Visit).where(Visit.place_id == place_id).order_by(Visit.visited_at.desc()))).scalars()
    return {**place_data(place), "visits": [{"id": str(v.id), "visited_at": v.visited_at, "notes": v.notes} for v in visits], **(await shared_for(db, place_id))}


@router.post("/places/{place_id}/visits", status_code=201)
async def add_visit(place_id: uuid.UUID, notes: str | None = None, request: Request = None, db: AsyncSession = Depends(get_db), _: User = Depends(get_current_user)):
    await enabled(request, "places")
    if not await db.get(Place, place_id): raise HTTPException(404, "Place not found")
    visit = Visit(place_id=place_id, notes=notes); db.add(visit); await db.flush(); return {"id": str(visit.id), "place_id": str(place_id), "visited_at": visit.visited_at, "notes": notes}


@router.get("/events")
async def list_events(request: Request, start: UtcDatetime | None = None, end: UtcDatetime | None = None, person_id: uuid.UUID | None = None, place_id: uuid.UUID | None = None, q: str | None = Query(default=None, max_length=200), limit: int = Query(default=200, ge=1, le=500), offset: int = Query(default=0, ge=0), db: AsyncSession = Depends(get_db), _: User = Depends(get_current_user)):
    await enabled(request, "events")
    query = select(Event).join(Entity, Entity.id == Event.id).where(Entity.deleted_at.is_(None))
    if start: query = query.where(Event.starts_at >= start)
    if end: query = query.where(Event.starts_at < end)
    if place_id: query = query.where(Event.place_id == place_id)
    if person_id: query = query.join(Participant, Participant.event_id == Event.id).where(Participant.person_id == person_id)
    if q: query = query.where(Event.title.ilike(f"%{q.strip()}%"))
    query = query.order_by(Event.starts_at).limit(limit).offset(offset)
    events = (await db.execute(query)).scalars().unique().all()
    if not events:
        return []
    event_ids = [e.id for e in events]
    place_ids = {e.place_id for e in events if e.place_id is not None}
    places_map: dict[uuid.UUID, Place] = {}
    if place_ids:
        places_map = {pl.id: pl for pl in (await db.execute(select(Place).where(Place.id.in_(place_ids)))).scalars().all()}
    part_rows = (await db.execute(select(Participant, Person).join(Person, Person.id == Participant.person_id).where(Participant.event_id.in_(event_ids)))).all()
    part_map: dict[uuid.UUID, list[dict]] = {}
    for pt, person in part_rows:
        part_map.setdefault(pt.event_id, []).append({
            "person_id": str(pt.person_id),
            "display_name": person.display_name,
            "role": pt.role,
            "response": pt.response,
        })
    return [event_data(e, places_map.get(e.place_id) if e.place_id else None, part_map.get(e.id, [])) for e in events]


def event_data(e, place: Place | None = None, participants: list[dict] | None = None):
    return {
        "id": str(e.id),
        "title": e.title,
        "description": e.description,
        "starts_at": e.starts_at,
        "ends_at": e.ends_at,
        "place_id": str(e.place_id) if e.place_id else None,
        "place_name": place.name if place else None,
        "place_address": place.address if place else None,
        "location_text": e.location_text,
        "countdown_enabled": e.countdown_enabled,
        "alarm_at": e.alarm_at,
        "participants": participants or [],
        "properties": e.properties or {},
    }


@router.post("/events", status_code=201)
async def create_event(body: EventIn, request: Request, db: AsyncSession = Depends(get_db), user: User = Depends(get_current_user)):
    await enabled(request, "events")
    await validate_domain_properties(db, "events", body.properties)
    if body.ends_at and body.ends_at <= body.starts_at: raise HTTPException(422, "ends_at must be later than starts_at")
    entity_id = await add_entity(db, user, "event")
    event = Event(id=entity_id, **body.model_dump()); db.add(event); await db.flush(); return event_data(event)


@router.put("/events/{event_id}")
async def update_event(event_id: uuid.UUID, body: EventIn, request: Request, db: AsyncSession = Depends(get_db), _: User = Depends(get_current_user)):
    await enabled(request, "events")
    if body.ends_at and body.ends_at <= body.starts_at: raise HTTPException(422, "ends_at must be later than starts_at")
    event = await live(db, Event, event_id)
    if not event: raise HTTPException(404, "Event not found")
    await validate_domain_properties(db, "events", body.properties)
    for key, value in body.model_dump(exclude_unset=True).items(): setattr(event, key, value)
    await db.flush()
    return event_data(event)


@router.delete("/events/{event_id}", status_code=204)
async def delete_event(event_id: uuid.UUID, request: Request, db: AsyncSession = Depends(get_db), _: User = Depends(get_current_user)):
    await enabled(request, "events")
    entity = await db.get(Entity, event_id)
    if not entity: raise HTTPException(404, "Event not found")
    entity.deleted_at = datetime.now().astimezone()


@router.get("/events/{event_id}/participants")
async def list_participants(event_id: uuid.UUID, request: Request, db: AsyncSession = Depends(get_db), _: User = Depends(get_current_user)):
    await enabled(request, "events")
    rows = (await db.execute(select(Participant, Person).join(Person, Person.id == Participant.person_id).where(Participant.event_id == event_id))).all()
    return [{"event_id": str(pt.event_id), "person_id": str(pt.person_id), "display_name": p.display_name, "role": pt.role, "response": pt.response} for pt, p in rows]


@router.post("/events/{event_id}/participants", status_code=201)
async def add_participant(event_id: uuid.UUID, person_id: uuid.UUID, role: str | None = None, request: Request = None, db: AsyncSession = Depends(get_db), _: User = Depends(get_current_user)):
    await enabled(request, "events")
    if not await db.get(Event, event_id) or not await db.get(Person, person_id): raise HTTPException(404, "Event or person not found")
    existing = await db.get(Participant, (event_id, person_id))
    if existing:
        existing.role = role
    else:
        db.add(Participant(event_id=event_id, person_id=person_id, role=role))
    await db.flush()
    return {"event_id": str(event_id), "person_id": str(person_id), "role": role}


@router.delete("/events/{event_id}/participants/{person_id}", status_code=204)
async def remove_participant(event_id: uuid.UUID, person_id: uuid.UUID, request: Request, db: AsyncSession = Depends(get_db), _: User = Depends(get_current_user)):
    await enabled(request, "events")
    pt = await db.get(Participant, (event_id, person_id))
    if not pt: raise HTTPException(404, "Participant not found")
    await db.delete(pt)


class EventReminderIn(BaseModel):
    remind_at: UtcDatetime
    channel: str = "browser"
    message: str | None = None


class EventChecklistIn(BaseModel):
    title: str = Field(min_length=1, max_length=255)
    assigned_person_id: uuid.UUID | None = None


class EventChecklistPatchIn(BaseModel):
    done: bool | None = None
    assigned_person_id: uuid.UUID | None = None


class EventExpenseIn(BaseModel):
    description: str = Field(min_length=1, max_length=255)
    amount: float = Field(gt=0)
    currency: str = "EUR"
    paid_by_person_id: uuid.UUID | None = None
    split_with: list[str] = Field(default_factory=list)


@router.get("/events/{event_id}/reminders")
async def list_event_reminders(event_id: uuid.UUID, request: Request, db: AsyncSession = Depends(get_db), _: User = Depends(get_current_user)):
    await enabled(request, "events")
    if not await live(db, Event, event_id): raise HTTPException(404, "Event not found")
    rows = (await db.execute(select(EventReminder).where(EventReminder.event_id == event_id).order_by(EventReminder.remind_at))).scalars().all()
    return [{"id": str(r.id), "event_id": str(r.event_id), "remind_at": r.remind_at, "channel": r.channel, "message": r.message, "sent": r.sent} for r in rows]


@router.post("/events/{event_id}/reminders", status_code=201)
async def create_event_reminder(event_id: uuid.UUID, body: EventReminderIn, request: Request, db: AsyncSession = Depends(get_db), _: User = Depends(get_current_user)):
    await enabled(request, "events")
    if not await live(db, Event, event_id): raise HTTPException(404, "Event not found")
    r = EventReminder(event_id=event_id, **body.model_dump())
    db.add(r); await db.flush()
    return {"id": str(r.id), "event_id": str(r.event_id), "remind_at": r.remind_at, "channel": r.channel, "message": r.message, "sent": r.sent}


@router.patch("/events/{event_id}/reminders/{rem_id}")
async def mark_reminder_sent(event_id: uuid.UUID, rem_id: uuid.UUID, request: Request, sent: bool = True, db: AsyncSession = Depends(get_db), _: User = Depends(get_current_user)):
    await enabled(request, "events")
    if not await live(db, Event, event_id): raise HTTPException(404, "Event not found")
    r = await db.get(EventReminder, rem_id)
    if not r or r.event_id != event_id: raise HTTPException(404, "Reminder not found")
    r.sent = sent
    return {"id": str(r.id), "sent": r.sent}


@router.delete("/events/{event_id}/reminders/{rem_id}", status_code=204)
async def delete_event_reminder(event_id: uuid.UUID, rem_id: uuid.UUID, request: Request, db: AsyncSession = Depends(get_db), _: User = Depends(get_current_user)):
    await enabled(request, "events")
    if not await live(db, Event, event_id): raise HTTPException(404, "Event not found")
    r = await db.get(EventReminder, rem_id)
    if not r or r.event_id != event_id: raise HTTPException(404, "Reminder not found")
    await db.delete(r)


@router.get("/events/{event_id}/checklists")
async def list_event_checklists(event_id: uuid.UUID, request: Request, db: AsyncSession = Depends(get_db), _: User = Depends(get_current_user)):
    await enabled(request, "events")
    if not await live(db, Event, event_id): raise HTTPException(404, "Event not found")
    rows = (await db.execute(select(EventChecklistItem).where(EventChecklistItem.event_id == event_id).order_by(EventChecklistItem.title))).scalars().all()
    return [{"id": str(c.id), "event_id": str(c.event_id), "title": c.title, "done": c.done, "assigned_person_id": str(c.assigned_person_id) if c.assigned_person_id else None} for c in rows]


@router.post("/events/{event_id}/checklists", status_code=201)
async def create_event_checklist(event_id: uuid.UUID, body: EventChecklistIn, request: Request, db: AsyncSession = Depends(get_db), _: User = Depends(get_current_user)):
    await enabled(request, "events")
    if not await live(db, Event, event_id): raise HTTPException(404, "Event not found")
    if body.assigned_person_id and not await live(db, Person, body.assigned_person_id): raise HTTPException(422, "Persona non trovata")
    c = EventChecklistItem(event_id=event_id, **body.model_dump())
    db.add(c); await db.flush()
    return {"id": str(c.id), "event_id": str(c.event_id), "title": c.title, "done": c.done, "assigned_person_id": str(c.assigned_person_id) if c.assigned_person_id else None}


@router.patch("/events/{event_id}/checklists/{item_id}")
async def update_event_checklist(event_id: uuid.UUID, item_id: uuid.UUID, body: EventChecklistPatchIn, request: Request, db: AsyncSession = Depends(get_db), _: User = Depends(get_current_user)):
    await enabled(request, "events")
    if not await live(db, Event, event_id): raise HTTPException(404, "Event not found")
    c = await db.get(EventChecklistItem, item_id)
    if not c or c.event_id != event_id: raise HTTPException(404, "Checklist item not found")
    if body.done is not None: c.done = body.done
    if body.assigned_person_id is not None and not await live(db, Person, body.assigned_person_id): raise HTTPException(422, "Persona non trovata")
    if body.assigned_person_id is not None: c.assigned_person_id = body.assigned_person_id
    return {"id": str(c.id), "done": c.done, "assigned_person_id": str(c.assigned_person_id) if c.assigned_person_id else None}


@router.delete("/events/{event_id}/checklists/{item_id}", status_code=204)
async def delete_event_checklist(event_id: uuid.UUID, item_id: uuid.UUID, request: Request, db: AsyncSession = Depends(get_db), _: User = Depends(get_current_user)):
    await enabled(request, "events")
    if not await live(db, Event, event_id): raise HTTPException(404, "Event not found")
    c = await db.get(EventChecklistItem, item_id)
    if not c or c.event_id != event_id: raise HTTPException(404, "Checklist item not found")
    await db.delete(c)


@router.get("/events/{event_id}/expenses")
async def list_event_expenses(event_id: uuid.UUID, request: Request, db: AsyncSession = Depends(get_db), _: User = Depends(get_current_user)):
    await enabled(request, "events")
    if not await live(db, Event, event_id): raise HTTPException(404, "Event not found")
    rows = (await db.execute(select(EventExpense).where(EventExpense.event_id == event_id))).scalars().all()
    total = round(sum(e.amount for e in rows), 2)
    balances: dict[str, float] = {}
    for e in rows:
        if e.settled:
            continue
        payers_id = str(e.paid_by_person_id) if e.paid_by_person_id else "unassigned"
        participants = e.split_with or ([payers_id] if payers_id != "unassigned" else [])
        if participants:
            share = e.amount / len(participants)
            balances[payers_id] = balances.get(payers_id, 0.0) + e.amount
            for pid in participants:
                balances[pid] = balances.get(pid, 0.0) - share
    return {
        "items": [{"id": str(e.id), "description": e.description, "amount": e.amount, "currency": e.currency, "paid_by_person_id": str(e.paid_by_person_id) if e.paid_by_person_id else None, "split_with": e.split_with, "settled": e.settled} for e in rows],
        "total": total,
        "balances": {k: round(v, 2) for k, v in balances.items()},
    }


@router.post("/events/{event_id}/expenses", status_code=201)
async def create_event_expense(event_id: uuid.UUID, body: EventExpenseIn, request: Request, db: AsyncSession = Depends(get_db), _: User = Depends(get_current_user)):
    await enabled(request, "events")
    if not await live(db, Event, event_id): raise HTTPException(404, "Event not found")
    if body.paid_by_person_id and not await live(db, Person, body.paid_by_person_id): raise HTTPException(422, "Persona non trovata")
    e = EventExpense(event_id=event_id, **body.model_dump())
    db.add(e); await db.flush()
    return {"id": str(e.id), "description": e.description, "amount": e.amount, "currency": e.currency, "paid_by_person_id": str(e.paid_by_person_id) if e.paid_by_person_id else None, "split_with": e.split_with, "settled": e.settled}


@router.patch("/events/{event_id}/expenses/{exp_id}")
async def settle_event_expense(event_id: uuid.UUID, exp_id: uuid.UUID, request: Request, settled: bool = True, db: AsyncSession = Depends(get_db), _: User = Depends(get_current_user)):
    await enabled(request, "events")
    if not await live(db, Event, event_id): raise HTTPException(404, "Event not found")
    e = await db.get(EventExpense, exp_id)
    if not e or e.event_id != event_id: raise HTTPException(404, "Expense not found")
    e.settled = settled
    return {"id": str(e.id), "settled": e.settled}


@router.delete("/events/{event_id}/expenses/{exp_id}", status_code=204)
async def delete_event_expense(event_id: uuid.UUID, exp_id: uuid.UUID, request: Request, db: AsyncSession = Depends(get_db), _: User = Depends(get_current_user)):
    await enabled(request, "events")
    if not await live(db, Event, event_id): raise HTTPException(404, "Event not found")
    e = await db.get(EventExpense, exp_id)
    if not e or e.event_id != event_id: raise HTTPException(404, "Expense not found")
    await db.delete(e)


def _validate_single_value(data_type: str, enum_values: list | None, validation_regex: str | None, value) -> str | None:
    if value is None:
        return None
    valid = {
        "string": isinstance(value, str),
        "text": isinstance(value, str),
        "file_path": isinstance(value, str),
        "integer": isinstance(value, int) and not isinstance(value, bool),
        "number": isinstance(value, (int, float)) and not isinstance(value, bool),
        "boolean": isinstance(value, bool),
        "date": isinstance(value, str) and _valid_date(value),
        "enum": value in (enum_values or []),
    }.get(data_type, True)
    if not valid:
        return f"must be {data_type}"
    if validation_regex and value is not None:
        if not re.search(validation_regex, str(value)):
            return f"does not match regex {validation_regex}"
    return None


def _validate_properties(definitions, values):
    known = {d.name: d for d in definitions}
    unknown = set(values) - set(known)
    if unknown: raise HTTPException(422, f"Unknown properties: {', '.join(sorted(unknown))}")
    errors = []
    for name, definition in known.items():
        value = values.get(name)
        if definition.required and value is None: errors.append(f"{name} is required"); continue
        err = _validate_single_value(definition.data_type, definition.enum_values, getattr(definition, "validation_regex", None), value)
        if err:
            errors.append(f"{name} {err}")
    if errors: raise HTTPException(422, {"properties": errors})


def _valid_date(value: str) -> bool:
    try:
        date.fromisoformat(value)
        return True
    except ValueError:
        return False


DOMAIN_ENTITY_TYPES = {"people": "person", "places": "place", "events": "event", "buildings": "building"}


async def validate_domain_properties(db: AsyncSession, module: str, values: dict) -> None:
    entity_type = await db.scalar(select(EntityType).where(EntityType.module == module, EntityType.name == DOMAIN_ENTITY_TYPES[module]))
    if entity_type is None:
        if values:
            raise HTTPException(503, f"Metadata for module '{module}' is not initialized")
        return
    definitions = (await db.execute(select(PropertyDefinition).where(PropertyDefinition.entity_type_id == entity_type.id))).scalars().all()
    _validate_properties(definitions, values)


@router.get("/domain-schemas/{module}/fields")
async def list_domain_fields(module: str, request: Request, db: AsyncSession = Depends(get_db), user: User = Depends(get_current_user)):
    if module not in DOMAIN_ENTITY_TYPES:
        raise HTTPException(404, "Module schema not found")
    await enabled(request, module)
    # Field definitions are readable to anyone who can read the module.
    allowed = user.is_system_admin or (await db.scalar(select(RolePermission.id).where(
        RolePermission.role_id == user.role_id,
        RolePermission.resource.in_([module, "*"]),
        RolePermission.action.in_(["read", "*"]),
    )) is not None if user.role_id else False)
    if not allowed:
        raise HTTPException(403, f"Missing permission: {module}.read")
    entity_type = await db.scalar(select(EntityType).where(EntityType.module == module, EntityType.name == DOMAIN_ENTITY_TYPES[module]))
    if entity_type is None:
        return []
    return await property_data(db, entity_type.id)


@router.post("/domain-schemas/{module}/fields", status_code=201)
async def add_domain_field(module: str, body: KnowledgePropertyCreateIn, request: Request, db: AsyncSession = Depends(get_db), user: User = Depends(get_current_user)):
    if module not in DOMAIN_ENTITY_TYPES:
        raise HTTPException(404, "Module schema not found")
    await require_schema_permission(db, user, f"{module}_field")
    await enabled(request, module)
    entity_type = await db.scalar(select(EntityType).where(EntityType.module == module, EntityType.name == DOMAIN_ENTITY_TYPES[module]))
    if entity_type is None:
        raise HTTPException(503, f"Metadata for module '{module}' is not initialized")
    existing = await db.scalar(select(PropertyDefinition.id).where(PropertyDefinition.entity_type_id == entity_type.id, PropertyDefinition.name == body.name))
    if existing is not None:
        raise HTTPException(409, "A field with this key already exists")
    order = await db.scalar(select(func.coalesce(func.max(PropertyDefinition.sort_order), -1) + 1).where(PropertyDefinition.entity_type_id == entity_type.id))
    field = PropertyDefinition(entity_type_id=entity_type.id, name=body.name, label=body.label, data_type=body.data_type, description=body.description, required=body.required, sort_order=order, enum_values=body.enum_values, validation_regex=body.validation_regex)
    db.add(field)
    await db.flush()
    return {"name": field.name, "label": field.label, "data_type": field.data_type, "required": field.required, "description": field.description, "order": field.sort_order, "enum_values": field.enum_values, "validation_regex": field.validation_regex, "group_id": None}


async def _check_and_update_field(db: AsyncSession, entity_type: EntityType, field: PropertyDefinition, body: PropertyUpdateIn) -> dict:
    new_type = body.data_type if body.data_type is not None else field.data_type
    new_enum = body.enum_values if body.enum_values is not None else field.enum_values
    new_regex = body.validation_regex if body.validation_regex is not None else field.validation_regex
    new_required = body.required if body.required is not None else field.required

    if new_type == "enum" and not new_enum:
        raise HTTPException(422, "Enum fields require at least one option")

    model_map = {"people": (Person, "display_name"), "places": (Place, "name"), "events": (Event, "title"), "buildings": (Building, "name")}
    invalid_records: list[dict] = []
    checked_count = 0

    if entity_type.module == "knowledge":
        rows = (await db.execute(select(KnowledgeItem).join(Entity, Entity.id == KnowledgeItem.id).where(Entity.deleted_at.is_(None), KnowledgeItem.entity_type_id == entity_type.id))).scalars().all()
        for row in rows:
            checked_count += 1
            val = (row.properties or {}).get(field.name)
            if new_required and val is None:
                invalid_records.append({"id": str(row.id), "title": row.title, "value": None, "error": "is required"})
            else:
                err = _validate_single_value(new_type, new_enum, new_regex, val)
                if err:
                    invalid_records.append({"id": str(row.id), "title": row.title, "value": val, "error": err})
    elif entity_type.module in model_map:
        model_cls, title_attr = model_map[entity_type.module]
        rows = (await db.execute(select(model_cls).join(Entity, Entity.id == model_cls.id).where(Entity.deleted_at.is_(None)))).scalars().all()
        for row in rows:
            checked_count += 1
            val = (row.properties or {}).get(field.name)
            if new_required and val is None:
                invalid_records.append({"id": str(row.id), "title": getattr(row, title_attr), "value": None, "error": "is required"})
            else:
                err = _validate_single_value(new_type, new_enum, new_regex, val)
                if err:
                    invalid_records.append({"id": str(row.id), "title": getattr(row, title_attr), "value": val, "error": err})

    if body.dry_run or (invalid_records and not body.force):
        return {"valid": len(invalid_records) == 0, "checked_count": checked_count, "invalid_records": invalid_records, "updated": False}

    if body.label is not None: field.label = body.label
    if body.data_type is not None: field.data_type = body.data_type
    if body.required is not None: field.required = body.required
    if body.description is not None: field.description = body.description
    if body.enum_values is not None: field.enum_values = body.enum_values
    if body.validation_regex is not None: field.validation_regex = body.validation_regex or None
    await db.flush()
    return {"valid": len(invalid_records) == 0, "checked_count": checked_count, "invalid_records": invalid_records, "updated": True}


@router.patch("/domain-schemas/{module}/fields/{field_name}")
async def update_domain_field(module: str, field_name: str, body: PropertyUpdateIn, request: Request, db: AsyncSession = Depends(get_db), user: User = Depends(get_current_user)):
    if module not in DOMAIN_ENTITY_TYPES:
        raise HTTPException(404, "Module schema not found")
    await require_schema_permission(db, user, f"{module}_field")
    await enabled(request, module)
    entity_type = await db.scalar(select(EntityType).where(EntityType.module == module, EntityType.name == DOMAIN_ENTITY_TYPES[module]))
    if entity_type is None:
        raise HTTPException(503, f"Metadata for module '{module}' is not initialized")
    field = await db.scalar(select(PropertyDefinition).where(PropertyDefinition.entity_type_id == entity_type.id, PropertyDefinition.name == field_name))
    if field is None:
        raise HTTPException(404, "Field not found")
    return await _check_and_update_field(db, entity_type, field, body)


@router.get("/knowledge/types")
async def knowledge_types(request: Request, db: AsyncSession = Depends(get_db), _: User = Depends(get_current_user)):
    await enabled(request, "knowledge")
    types = (await db.execute(select(EntityType).where(EntityType.module == "knowledge").order_by(EntityType.name))).scalars()
    return [{"name": t.name, "label": t.label, "properties": await property_data(db, t.id)} for t in types]


@router.post("/knowledge/types", status_code=201)
async def create_knowledge_type(body: KnowledgeTypeCreateIn, request: Request, db: AsyncSession = Depends(get_db), user: User = Depends(get_current_user)):
    await require_schema_permission(db, user, "knowledge_schema")
    await enabled(request, "knowledge")
    existing = await db.scalar(select(EntityType.id).where(EntityType.name == body.name))
    if existing is not None:
        raise HTTPException(409, "A type with this key already exists")
    entity_type = EntityType(name=body.name, module="knowledge", label=body.label)
    db.add(entity_type)
    await db.flush()
    for order, prop in enumerate(body.properties):
        db.add(PropertyDefinition(entity_type_id=entity_type.id, name=prop.name, label=prop.label, data_type=prop.data_type, description=prop.description, required=prop.required, sort_order=order, enum_values=prop.enum_values, validation_regex=prop.validation_regex))
    await db.flush()
    return {"name": entity_type.name, "label": entity_type.label, "properties": [dict(p.model_dump(), order=order, group_id=None) for order, p in enumerate(body.properties)]}


@router.post("/knowledge/types/{type_name}/fields", status_code=201)
async def add_knowledge_type_field(type_name: str, body: KnowledgePropertyCreateIn, request: Request, db: AsyncSession = Depends(get_db), user: User = Depends(get_current_user)):
    await require_schema_permission(db, user, "knowledge_field")
    await enabled(request, "knowledge")
    entity_type = await db.scalar(select(EntityType).where(EntityType.name == type_name, EntityType.module == "knowledge"))
    if entity_type is None:
        raise HTTPException(404, "Knowledge type not found")
    existing = await db.scalar(select(PropertyDefinition.id).where(PropertyDefinition.entity_type_id == entity_type.id, PropertyDefinition.name == body.name))
    if existing is not None:
        raise HTTPException(409, "A field with this key already exists")
    order = await db.scalar(select(func.coalesce(func.max(PropertyDefinition.sort_order), -1) + 1).where(PropertyDefinition.entity_type_id == entity_type.id))
    field = PropertyDefinition(entity_type_id=entity_type.id, name=body.name, label=body.label, data_type=body.data_type, description=body.description, required=body.required, sort_order=order, enum_values=body.enum_values, validation_regex=body.validation_regex)
    db.add(field)
    await db.flush()
    return {"name": field.name, "label": field.label, "data_type": field.data_type, "required": field.required, "description": field.description, "order": field.sort_order, "enum_values": field.enum_values, "validation_regex": field.validation_regex, "group_id": None}


@router.patch("/knowledge/types/{type_name}/fields/{field_name}")
async def update_knowledge_field(type_name: str, field_name: str, body: PropertyUpdateIn, request: Request, db: AsyncSession = Depends(get_db), user: User = Depends(get_current_user)):
    await require_schema_permission(db, user, "knowledge_field")
    await enabled(request, "knowledge")
    entity_type = await db.scalar(select(EntityType).where(EntityType.name == type_name, EntityType.module == "knowledge"))
    if entity_type is None:
        raise HTTPException(404, "Knowledge type not found")
    field = await db.scalar(select(PropertyDefinition).where(PropertyDefinition.entity_type_id == entity_type.id, PropertyDefinition.name == field_name))
    if field is None:
        raise HTTPException(404, "Field not found")
    return await _check_and_update_field(db, entity_type, field, body)


async def property_data(db, type_id):
    defs = (await db.execute(select(PropertyDefinition).where(PropertyDefinition.entity_type_id == type_id).order_by(PropertyDefinition.sort_order))).scalars()
    return [{"name": d.name, "label": d.label, "data_type": d.data_type, "required": d.required, "description": d.description, "order": d.sort_order, "enum_values": d.enum_values, "validation_regex": d.validation_regex, "group_id": d.group_id} for d in defs]


@router.get("/knowledge")
async def list_knowledge(request: Request, entity_type: str | None = None, q: str | None = None, db: AsyncSession = Depends(get_db), _: User = Depends(get_current_user)):
    await enabled(request, "knowledge")
    query = select(KnowledgeItem, EntityType.name).join(Entity, Entity.id == KnowledgeItem.id).join(EntityType, EntityType.id == KnowledgeItem.entity_type_id).where(Entity.deleted_at.is_(None))
    if entity_type: query = query.where(EntityType.name == entity_type)
    if q: query = query.where(KnowledgeItem.title.ilike(f"%{q}%"))
    return [{**knowledge_data(item), "entity_type": type_name} for item, type_name in (await db.execute(query.order_by(KnowledgeItem.title))).all()]


def knowledge_data(k): return {"id": str(k.id), "entity_type_id": k.entity_type_id, "title": k.title, "description": k.description, "notes": k.notes, "properties": k.properties}


@router.post("/knowledge", status_code=201)
async def create_knowledge(body: KnowledgeIn, request: Request, db: AsyncSession = Depends(get_db), user: User = Depends(get_current_user)):
    await enabled(request, "knowledge")
    entity_type = (await db.execute(select(EntityType).where(EntityType.name == body.entity_type, EntityType.module == "knowledge"))).scalar_one_or_none()
    if not entity_type: raise HTTPException(422, "Unknown knowledge type")
    definitions = (await db.execute(select(PropertyDefinition).where(PropertyDefinition.entity_type_id == entity_type.id))).scalars().all()
    _validate_properties(definitions, body.properties)
    entity_id = await add_entity(db, user, f"knowledge:{entity_type.name}")
    item = KnowledgeItem(id=entity_id, entity_type_id=entity_type.id, title=body.title, description=body.description, notes=body.notes, properties=body.properties)
    db.add(item); await db.flush(); return {**knowledge_data(item), "entity_type": entity_type.name}


@router.put("/knowledge/{item_id}")
async def update_knowledge(item_id: uuid.UUID, body: KnowledgeIn, request: Request, db: AsyncSession = Depends(get_db), _: User = Depends(get_current_user)):
    await enabled(request, "knowledge")
    item = await live(db, KnowledgeItem, item_id)
    if not item: raise HTTPException(404, "Knowledge item not found")
    entity_type = (await db.execute(select(EntityType).where(EntityType.name == body.entity_type, EntityType.module == "knowledge"))).scalar_one_or_none()
    if not entity_type: raise HTTPException(422, "Unknown knowledge type")
    definitions = (await db.execute(select(PropertyDefinition).where(PropertyDefinition.entity_type_id == entity_type.id))).scalars().all(); _validate_properties(definitions, body.properties if "properties" in body.model_fields_set else item.properties)
    item.entity_type_id = entity_type.id; item.title = body.title
    for key in ("description", "notes", "properties"):
        if key in body.model_fields_set: setattr(item, key, getattr(body, key))
    await db.flush()
    return {**knowledge_data(item), "entity_type": entity_type.name}


@router.delete("/knowledge/{item_id}", status_code=204)
async def delete_knowledge(item_id: uuid.UUID, request: Request, db: AsyncSession = Depends(get_db), _: User = Depends(get_current_user)):
    await enabled(request, "knowledge")
    entity = await db.get(Entity, item_id)
    if not entity: raise HTTPException(404, "Knowledge item not found")
    entity.deleted_at = datetime.now().astimezone()


@router.post("/tags", status_code=201)
async def create_tag(body: TagIn, request: Request, db: AsyncSession = Depends(get_db), _: User = Depends(get_current_user)):
    tag = (await db.execute(select(Tag).where(Tag.name == body.name))).scalar_one_or_none()
    if tag: return {"id": str(tag.id), "name": tag.name, "color": tag.color}
    tag = Tag(**body.model_dump()); db.add(tag); await db.flush(); return {"id": str(tag.id), "name": tag.name, "color": tag.color}


async def _resolve_entity_labels(db: AsyncSession, ids: set[uuid.UUID]) -> dict[uuid.UUID, str]:
    if not ids:
        return {}
    labels: dict[uuid.UUID, str] = {}
    for p in (await db.execute(select(Person).where(Person.id.in_(ids)))).scalars():
        labels[p.id] = p.display_name
    for pl in (await db.execute(select(Place).where(Place.id.in_(ids)))).scalars():
        labels[pl.id] = pl.name
    for ev in (await db.execute(select(Event).where(Event.id.in_(ids)))).scalars():
        labels[ev.id] = ev.title
    for ki in (await db.execute(select(KnowledgeItem).where(KnowledgeItem.id.in_(ids)))).scalars():
        labels[ki.id] = ki.title
    return labels


async def shared_for(db, entity_id):
    tags = (await db.execute(select(Tag).join(EntityTag, EntityTag.tag_id == Tag.id).where(EntityTag.entity_id == entity_id))).scalars()
    links = (await db.execute(select(Link, LinkType).join(LinkType, LinkType.id == Link.link_type_id).where((Link.source_id == entity_id) | (Link.target_id == entity_id)))).all()
    other_ids = {l.target_id if l.source_id == entity_id else l.source_id for l, _ in links}
    labels = await _resolve_entity_labels(db, other_ids)
    return {"tags": [{"id": str(t.id), "name": t.name, "color": t.color} for t in tags],
            "links": [{"id": str(l.id), "source_id": str(l.source_id), "target_id": str(l.target_id), "type": t.name, "label": t.label, "other_label": labels.get(l.target_id if l.source_id == entity_id else l.source_id, "Record"), "notes": l.notes} for l,t in links]}


@router.post("/entities/{entity_id}/tags/{tag_id}", status_code=204)
async def attach_tag(entity_id: uuid.UUID, tag_id: uuid.UUID, db: AsyncSession = Depends(get_db), _: User = Depends(get_current_user)):
    if not await db.get(Entity, entity_id) or not await db.get(Tag, tag_id): raise HTTPException(404, "Entity or tag not found")
    if not await db.get(EntityTag, (entity_id, tag_id)): db.add(EntityTag(entity_id=entity_id, tag_id=tag_id))


@router.get("/link-types")
async def list_link_types(db: AsyncSession = Depends(get_db), _: User = Depends(get_current_user)):
    rows = (await db.execute(select(LinkType).order_by(LinkType.label))).scalars().all()
    return [{"name": lt.name, "label": lt.label, "inverse_label": lt.inverse_label} for lt in rows]


async def _can_read_module(db: AsyncSession, user: User, resource: str) -> bool:
    if user.is_system_admin:
        return True
    if not user.role_id:
        return False
    return (await db.scalar(select(RolePermission.id).where(
        RolePermission.role_id == user.role_id,
        RolePermission.resource.in_([resource, "*"]),
        RolePermission.action.in_(["read", "*"]),
    ))) is not None


@router.get("/entities/search")
async def search_entities(q: str = Query(default="", max_length=200), db: AsyncSession = Depends(get_db), user: User = Depends(get_current_user)):
    needle = f"%{q.strip()}%"
    results: list[dict] = []
    if await _can_read_module(db, user, "people"):
        for p in (await db.execute(select(Person).join(Entity, Entity.id == Person.id).where(Entity.deleted_at.is_(None), Person.display_name.ilike(needle)).limit(10))).scalars():
            results.append({"id": str(p.id), "entity_type": "person", "label": p.display_name, "subtitle": "Person"})
    if await _can_read_module(db, user, "places"):
        for pl in (await db.execute(select(Place).join(Entity, Entity.id == Place.id).where(Entity.deleted_at.is_(None), Place.name.ilike(needle)).limit(10))).scalars():
            results.append({"id": str(pl.id), "entity_type": "place", "label": pl.name, "subtitle": pl.address or "Place"})
    if await _can_read_module(db, user, "events"):
        for ev in (await db.execute(select(Event).join(Entity, Entity.id == Event.id).where(Entity.deleted_at.is_(None), Event.title.ilike(needle)).limit(10))).scalars():
            results.append({"id": str(ev.id), "entity_type": "event", "label": ev.title, "subtitle": "Event"})
    if await _can_read_module(db, user, "knowledge"):
        for ki, et in (await db.execute(select(KnowledgeItem, EntityType).join(Entity, Entity.id == KnowledgeItem.id).join(EntityType, EntityType.id == KnowledgeItem.entity_type_id).where(Entity.deleted_at.is_(None), KnowledgeItem.title.ilike(needle)).limit(15))).all():
            results.append({"id": str(ki.id), "entity_type": f"knowledge:{et.name}", "label": ki.title, "subtitle": et.label})
    return results


@router.post("/links", status_code=201)
async def create_link(body: LinkIn, db: AsyncSession = Depends(get_db), _: User = Depends(get_current_user)):
    if body.source_id == body.target_id:
        raise HTTPException(422, "Cannot link an entity to itself")
    source, target = await db.get(Entity, body.source_id), await db.get(Entity, body.target_id)
    if not source or not target or source.deleted_at is not None or target.deleted_at is not None:
        raise HTTPException(404, "Entity not found")
    link_type = (await db.execute(select(LinkType).where(LinkType.name == body.type))).scalar_one_or_none()
    if not link_type: raise HTTPException(422, "Unknown link type")
    link = Link(source_id=body.source_id, target_id=body.target_id, link_type_id=link_type.id, notes=body.notes); db.add(link); await db.flush()
    return {"id": str(link.id), "source_id": str(link.source_id), "target_id": str(link.target_id), "type": body.type, "label": link_type.label}


@router.delete("/links/{link_id}", status_code=204)
async def delete_link(link_id: uuid.UUID, db: AsyncSession = Depends(get_db), _: User = Depends(get_current_user)):
    link = await db.get(Link, link_id)
    if not link: raise HTTPException(404, "Link not found")
    await db.delete(link)


@router.get("/entities/{entity_id}/links")
async def get_entity_links(entity_id: uuid.UUID, db: AsyncSession = Depends(get_db), _: User = Depends(get_current_user)):
    return (await shared_for(db, entity_id))["links"]


@router.get("/graph")
async def get_constellation_graph(db: AsyncSession = Depends(get_db), user: User = Depends(get_current_user)):
    nodes: list[dict] = []
    node_ids: set[str] = set()
    links: list[dict] = []

    if await _can_read_module(db, user, "people"):
        for p in (await db.execute(select(Person).join(Entity, Entity.id == Person.id).where(Entity.deleted_at.is_(None)).limit(300))).scalars():
            pid = str(p.id)
            node_ids.add(pid)
            nodes.append({"id": pid, "label": p.display_name, "module": "people", "color": "#F59E0B"})
            if p.home_place_id:
                links.append({"source": pid, "target": str(p.home_place_id), "label": "lives_at"})
            if p.work_place_id:
                links.append({"source": pid, "target": str(p.work_place_id), "label": "works_at"})
        for r in (await db.execute(select(Relationship))).scalars():
            links.append({"source": str(r.person_id), "target": str(r.related_person_id), "label": r.relationship_type})

    if await _can_read_module(db, user, "places"):
        for pl in (await db.execute(select(Place).join(Entity, Entity.id == Place.id).where(Entity.deleted_at.is_(None)).limit(300))).scalars():
            plid = str(pl.id)
            node_ids.add(plid)
            nodes.append({"id": plid, "label": pl.name, "module": "places", "color": "#10B981"})

    if await _can_read_module(db, user, "events"):
        for ev in (await db.execute(select(Event).join(Entity, Entity.id == Event.id).where(Entity.deleted_at.is_(None)).limit(300))).scalars():
            evid = str(ev.id)
            node_ids.add(evid)
            nodes.append({"id": evid, "label": ev.title, "module": "events", "color": "#FB7185"})
            if ev.place_id:
                links.append({"source": evid, "target": str(ev.place_id), "label": "at"})
        for pt in (await db.execute(select(Participant))).scalars():
            links.append({"source": str(pt.person_id), "target": str(pt.event_id), "label": pt.role or "participant"})

    if await _can_read_module(db, user, "knowledge"):
        for ki, et in (await db.execute(select(KnowledgeItem, EntityType).join(Entity, Entity.id == KnowledgeItem.id).join(EntityType, EntityType.id == KnowledgeItem.entity_type_id).where(Entity.deleted_at.is_(None)).limit(300))).all():
            kid = str(ki.id)
            node_ids.add(kid)
            nodes.append({"id": kid, "label": ki.title, "module": "knowledge", "entity_type": et.name, "color": "#A78BFA"})

    for l, lt in (await db.execute(select(Link, LinkType).join(LinkType, LinkType.id == Link.link_type_id))).all():
        links.append({"source": str(l.source_id), "target": str(l.target_id), "label": lt.label})

    filtered_links = [lk for lk in links if lk["source"] in node_ids and lk["target"] in node_ids]
    return {"nodes": nodes, "links": filtered_links}


@router.post("/entities/{entity_id}/files", status_code=201)
async def upload_file(entity_id: uuid.UUID, upload: UploadFile = UploadFileField(...), db: AsyncSession = Depends(get_db), _: User = Depends(get_current_user)):
    if not await db.get(Entity, entity_id): raise HTTPException(404, "Entity not found")
    root = Path(settings.file_storage_path).resolve()
    file_id = uuid.uuid4()
    relative = Path(str(file_id)[:2]) / str(file_id)
    destination = root / relative
    destination.parent.mkdir(parents=True, exist_ok=True)
    size = 0
    try:
        with destination.open("wb") as output:
            while chunk := await upload.read(1024 * 1024):
                size += len(chunk)
                if size > 25 * 1024 * 1024: raise HTTPException(413, "File exceeds 25 MB limit")
                output.write(chunk)
    except Exception:
        destination.unlink(missing_ok=True)
        raise
    safe_filename = Path((upload.filename or "upload").replace("\\", "/")).name
    stored = StoredFile(id=file_id, storage_key=relative.as_posix(), filename=safe_filename,
                        mime_type=upload.content_type, size_bytes=size)
    db.add(stored); db.add(EntityFile(entity_id=entity_id, file_id=file_id)); await db.flush()
    return {"id": str(file_id), "filename": stored.filename, "mime_type": stored.mime_type, "size_bytes": size}


@router.get("/entities/{entity_id}/files")
async def list_entity_files(entity_id: uuid.UUID, db: AsyncSession = Depends(get_db), _: User = Depends(get_current_user)):
    if not await db.get(Entity, entity_id): raise HTTPException(404, "Entity not found")
    result = await db.execute(select(StoredFile).join(EntityFile, EntityFile.file_id == StoredFile.id).where(EntityFile.entity_id == entity_id).order_by(StoredFile.created_at.desc()))
    return [{"id": str(item.id), "filename": item.filename, "mime_type": item.mime_type, "size_bytes": item.size_bytes} for item in result.scalars()]


@router.get("/files/{file_id}")
async def download_file(file_id: uuid.UUID, db: AsyncSession = Depends(get_db), _: User = Depends(get_current_user)):
    item = await db.get(StoredFile, file_id)
    if not item: raise HTTPException(404, "File not found")
    root = Path(settings.file_storage_path).resolve()
    path = (root / item.storage_key).resolve()
    if root not in path.parents or not path.is_file(): raise HTTPException(404, "File not found")
    return FileResponse(path, media_type=item.mime_type or "application/octet-stream", filename=item.filename)


@router.delete("/entities/{entity_id}/files/{file_id}", status_code=204)
async def remove_entity_file(entity_id: uuid.UUID, file_id: uuid.UUID, db: AsyncSession = Depends(get_db), _: User = Depends(get_current_user)):
    association = await db.get(EntityFile, (entity_id, file_id))
    if association is None:
        raise HTTPException(404, "Attachment not found")
    stored = await db.get(StoredFile, file_id)
    await db.delete(association)
    await db.flush()
    remaining = await db.scalar(select(func.count()).select_from(EntityFile).where(EntityFile.file_id == file_id))
    if not remaining and stored is not None:
        root = Path(settings.file_storage_path).resolve()
        path = (root / stored.storage_key).resolve()
        if root in path.parents:
            path.unlink(missing_ok=True)
        await db.delete(stored)


@router.get("/buildings")
async def list_buildings(request: Request, db: AsyncSession = Depends(get_db), _: User = Depends(get_current_user)):
    await enabled(request, "buildings")
    result = await db.execute(select(Building).join(Entity, Entity.id == Building.id).where(Entity.deleted_at.is_(None)).order_by(Building.name))
    return [{"id": str(item.id), "name": item.name, "address": item.address, "properties": item.properties or {}} for item in result.scalars()]


@router.post("/buildings", status_code=201)
async def create_building(body: BuildingIn, request: Request, db: AsyncSession = Depends(get_db), user: User = Depends(get_current_user)):
    await enabled(request, "buildings", "maps")
    await validate_domain_properties(db, "buildings", body.properties)
    entity_id = await add_entity(db, user, "building")
    item = Building(id=entity_id, **body.model_dump()); db.add(item); await db.flush()
    return {"id": str(item.id), "name": item.name, "address": item.address, "properties": item.properties or {}}
