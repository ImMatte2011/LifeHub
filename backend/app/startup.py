"""
Task di avvio eseguiti una volta dopo le migrazioni.

- Crea ruolo admin se non esiste
- Crea utente admin se non esiste
- Sincronizza settings base dal config
- Sincronizza stato moduli da instance.yaml → core.modules
"""
import logging

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import settings
from app.core.auth.service import hash_password
from app.core.models import Module, Role, RolePermission, Setting, User
from app.domain.models import EntityType, LinkType, PropertyDefinition
from app.instance.loader import InstanceConfig

logger = logging.getLogger(__name__)

async def _ensure_admin_role(db: AsyncSession) -> Role:
    result = await db.execute(select(Role).where(Role.name == "admin"))
    role = result.scalar_one_or_none()
    if not role:
        role = Role(name="admin", description="System administrator", is_system=True)
        db.add(role)
        await db.flush()
        logger.info("Created role: admin")

    # Seed standard customizable default roles if missing
    default_roles = {
        "viewer": ("Solo lettura su tutti i moduli", [("people", "read"), ("places", "read"), ("events", "read"), ("knowledge", "read"), ("shared", "read")]),
        "contributor": ("Lettura e aggiunta record (no modifica/elimina)", [
            ("people", "read"), ("people", "create"),
            ("places", "read"), ("places", "create"),
            ("events", "read"), ("events", "create"),
            ("knowledge", "read"), ("knowledge", "create"),
            ("shared", "read"), ("shared", "create"),
        ]),
        "editor": ("Accesso completo ai dati (senza amministrazione account)", [
            ("people", "*"), ("places", "*"), ("events", "*"), ("knowledge", "*"), ("shared", "*"),
        ]),
    }
    for rname, (rdesc, perms) in default_roles.items():
        existing = (await db.execute(select(Role).where(Role.name == rname))).scalar_one_or_none()
        if not existing:
            new_role = Role(name=rname, description=rdesc, is_system=False)
            db.add(new_role)
            await db.flush()
            for res, act in perms:
                db.add(RolePermission(role_id=new_role.id, resource=res, action=act))
    await db.flush()
    return role


async def _ensure_admin_user(db: AsyncSession, role: Role) -> None:
    result = await db.execute(
        select(User).where(User.username == settings.admin_username)
    )
    if result.scalar_one_or_none():
        return

    user = User(
        username=settings.admin_username,
        password_hash=hash_password(settings.admin_password),
        display_name="Administrator",
        role_id=role.id,
        is_active=True,
        is_system_admin=True,
    )
    db.add(user)
    await db.flush()
    logger.info(f"Created admin user: {settings.admin_username}")


async def _sync_settings(db: AsyncSession, config: InstanceConfig) -> None:
    """
    Inserisce i settings di default se non esistenti.
    Non sovrascrive valori già presenti (modifiche manuali preservate).
    """
    defaults: list[tuple[str, dict, str]] = [
        ("instance_name", {"value": config.name}, "Instance display name"),
        ("instance_description", {"value": config.description}, "Instance description"),
        (
            "multi_user_enabled",
            {"enabled": False},
            "Whether multiple users can log in. Set to true to enable multi-user mode.",
        ),
    ]
    for key, value, description in defaults:
        result = await db.execute(select(Setting).where(Setting.key == key))
        if not result.scalar_one_or_none():
            db.add(Setting(key=key, value=value, description=description))
    await db.flush()


async def _sync_modules(db: AsyncSession, registry, extension_manager) -> None:
    """
    Sincronizza core.modules con la configurazione dell'istanza.
    Crea il record se mancante, aggiorna is_enabled se già presente.
    """
    for module_spec in registry.modules.values():
        name = module_spec.name
        result = await db.execute(select(Module).where(Module.name == name))
        module = result.scalar_one_or_none()
        is_enabled = module_spec.enabled and all(extension_manager.is_available(ext) for ext in module_spec.requires)

        if not module:
            db.add(
                Module(
                    name=name,
                    display_name=module_spec.display_name,
                    description=module_spec.description,
                    is_enabled=is_enabled,
                    is_core=False,
                    version="0.1.0",
                )
            )
        else:
            module.is_enabled = is_enabled
            module.display_name = module_spec.display_name
            module.description = module_spec.description


async def _seed_metadata(db: AsyncSession) -> None:
    definitions = {
        "book": ("Book", [("author", "Author", "string", True, None, None), ("isbn", "ISBN", "string", False, None, None), ("status", "Reading status", "enum", False, ["to_read", "reading", "read"], None)]),
        "ammo": ("Ammunition", [("caliber", "Caliber", "string", True, None, None), ("quantity", "Quantity", "integer", True, None, None), ("manufacturer", "Manufacturer", "string", False, None, None)]),
        "software": ("Software", [("version", "Version", "string", False, None, None), ("vendor", "Vendor", "string", False, None, None), ("license", "License", "string", False, None, None)]),
        "recipe": ("Recipe", [("servings", "Servings", "integer", False, None, None), ("prep_minutes", "Preparation minutes", "integer", False, None, None), ("ingredients", "Ingredients", "text", False, None, None)]),
        "article": ("Articoli", [
            ("subject", "Materia / Disciplina", "string", False, None, None),
            ("topic", "Argomento", "string", False, None, None),
            ("url", "Link / URL", "string", False, None, r"^https?://.+"),
            ("authors", "Autori", "string", False, None, None),
            ("length_minutes", "Tempo di lettura (min)", "integer", False, None, None),
            ("word_count", "Numero parole", "integer", False, None, None),
            ("published_date", "Data pubblicazione", "date", False, None, None),
            ("summary", "Riassunto (AI / Manuale)", "text", False, None, None),
        ]),
        "project": ("Progetti", [
            ("path", "Path locale", "file_path", False, None, None),
            ("repo_url", "Repository URL", "string", False, None, None),
            ("status", "Stato", "enum", False, ["idea", "active", "paused", "archived"], None),
            ("tech_stack", "Tech stack", "string", False, None, None),
            ("last_worked", "Ultimo aggiornamento", "date", False, None, None),
        ]),
        "vehicle": ("Veicoli", [
            ("plate", "Targa", "string", True, None, r"^[A-Z0-9]{4,10}$"),
            ("make", "Marca", "string", True, None, None),
            ("model", "Modello", "string", True, None, None),
            ("year", "Anno", "integer", False, None, None),
            ("fuel_type", "Alimentazione", "enum", False, ["benzina", "diesel", "ibrida", "elettrica", "gpl", "metano"], None),
            ("insurance_expiry", "Scadenza assicurazione", "date", False, None, None),
            ("inspection_expiry", "Scadenza revisione", "date", False, None, None),
            ("road_tax_expiry", "Scadenza bollo", "date", False, None, None),
        ]),
    }
    for name, (label, properties) in definitions.items():
        entity_type = (await db.execute(select(EntityType).where(EntityType.name == name))).scalar_one_or_none()
        if entity_type is None:
            entity_type = EntityType(name=name, module="knowledge", label=label)
            db.add(entity_type); await db.flush()
        for order, (prop_name, prop_label, data_type, required, choices, regex) in enumerate(properties):
            exists = (await db.execute(select(PropertyDefinition).where(PropertyDefinition.entity_type_id == entity_type.id, PropertyDefinition.name == prop_name))).scalar_one_or_none()
            if exists is None:
                db.add(PropertyDefinition(entity_type_id=entity_type.id, name=prop_name, label=prop_label, data_type=data_type, required=required, sort_order=order, enum_values=choices, validation_regex=regex))
    # Each non-Knowledge module has one stable Meta type that owns its custom fields.
    for name, module, label in [
        ("person", "people", "Person"),
        ("place", "places", "Place"),
        ("event", "events", "Event"),
        ("building", "buildings", "Building"),
    ]:
        entity_type = await db.scalar(select(EntityType).where(EntityType.name == name))
        if entity_type is None:
            entity_type = EntityType(name=name, module=module, label=label)
            db.add(entity_type); await db.flush()
        else:
            entity_type.module = module
            entity_type.label = label
        if name == "person":
            people_defaults = [
                ("phone", "Numero di telefono", "string", False, None, r"^[+\d\s().-]{5,25}$"),
                ("address_text", "Indirizzo di abitazione", "string", False, None, None),
                ("education", "Titolo di studio", "string", False, None, None),
                ("websites_social", "Siti web / Social", "text", False, None, None),
                ("job_title", "Lavoro / Professione", "string", False, None, None),
                ("work_address_text", "Indirizzo di lavoro", "string", False, None, None),
                ("sports", "Sport", "string", False, None, None),
                ("hobbies", "Hobby", "string", False, None, None),
            ]
            for order, (prop_name, prop_label, data_type, required, choices, regex) in enumerate(people_defaults):
                exists = await db.scalar(select(PropertyDefinition).where(PropertyDefinition.entity_type_id == entity_type.id, PropertyDefinition.name == prop_name))
                if exists is None:
                    db.add(PropertyDefinition(entity_type_id=entity_type.id, name=prop_name, label=prop_label, data_type=data_type, required=required, sort_order=order, enum_values=choices, validation_regex=regex))
    for name, label, inverse in [
        ("related", "Related to", "Related from"),
        ("parent", "Parent of", "Child of"),
        ("works_with", "Works with", "Works with"),
        ("owns", "Owns", "Owned by"),
        ("lives_at", "Lives at", "Residence of"),
        ("works_at", "Works at", "Workplace of"),
        ("sibling", "Sibling of", "Sibling of"),
        ("spouse", "Spouse of", "Spouse of"),
    ]:
        if not (await db.execute(select(LinkType).where(LinkType.name == name))).scalar_one_or_none():
            db.add(LinkType(name=name, label=label, inverse_label=inverse))

    await db.flush()


async def run_startup(db: AsyncSession, config: InstanceConfig, registry, extension_manager) -> None:
    logger.info("Running startup tasks...")
    role = await _ensure_admin_role(db)
    await _ensure_admin_user(db, role)
    await _sync_settings(db, config)
    await _sync_modules(db, registry, extension_manager)
    await _seed_metadata(db)
    await db.commit()
    logger.info("Startup complete")
