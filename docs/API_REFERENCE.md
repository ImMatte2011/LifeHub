# Riferimento API

Tutte le route applicative sono sotto `/api`. Le route autenticate ricevono `Authorization: Bearer <token>`. Errori sono JSON FastAPI con codici HTTP standard. Schema interattivo: `/api/docs`.

## Core

- `POST /core/auth/login`, `POST /core/auth/logout`, `GET /core/auth/me`
- `PATCH /core/auth/account` per aggiornare il profilo e, con password attuale, la password.
- `GET /core/modules/active`, `GET /core/extensions`, `GET /core/settings`
- `GET /core/admin/audit?action_prefix=&resource_type=&limit=&offset=` (solo amministratore; paginato)
- `GET /search?q=...&module=...&tag_id=...&link_type=...&entity_type=...&limit=...`
- `GET /events?start=...&end=...&q=...&limit=...&offset=...` (filtri usati anche dalla timeline)
- Amministrazione: `GET/POST /core/admin/users`, `PATCH /core/admin/users/{id}`, `GET/POST /core/admin/roles`
- `PUT /core/settings/{key}` (solo amministratore)
- `GET/POST /core/database/schemas` (solo amministratore; crea namespace PostgreSQL vuoti)

## Domini

- People: `GET/POST /people`, `GET/PUT/DELETE /people/{id}`, `POST /people/{id}/contacts`, `POST /people/{id}/relationships`.
- Places: `GET/POST /places`, `GET /places/{id}`, `PUT/DELETE /places/{id}`, `POST /places/{id}/visits`. Ricerca spaziale: `lat`, `lon`, `radius_m` o `bbox=west,south,east,north`.
- Events: `GET/POST /events`, `PUT/DELETE /events/{id}`, `POST /events/{id}/participants`. Filtri: `start`, `end`, `person_id`, `place_id`.
- Knowledge: `GET/POST /knowledge/types`, `POST /knowledge/types/{name}/fields`, `GET/POST /knowledge`, `PUT/DELETE /knowledge/{id}`. Types and their fields are stored in Meta and become available to Knowledge immediately; they are not PostgreSQL schemas.
- Buildings: `GET/POST /buildings` (richiede Maps).

## Servizi condivisi

- `POST /tags`, `POST /entities/{id}/tags/{tag_id}`, `POST /links`
- `POST/GET /entities/{id}/files`, `GET /files/{id}`. Upload multipart fino a 25 MB.

## Formato della ricerca

I risultati includono `id`, `module`, `title`, `summary` e `rank`; vengono ordinati per ranking FTS. Con `pg_trgm` abilitato sono inclusi anche risultati fuzzy.

## Endpoint aggiunti (tutti sotto `/api`, con token Bearer)

| Metodo e percorso | Cosa fa |
| --- | --- |
| `PUT`, `DELETE /people|places|events|knowledge/{id}` | Modifica (solo i campi inviati) ed elimina |
| `GET /graph` | Nodi e collegamenti per la Costellazione, filtrati per permessi |
| `GET`, `POST /events/{id}/reminders|checklists|expenses` | Promemoria, checklist e spese di un evento |
| `PATCH`, `DELETE /events/{id}/reminders|checklists|expenses/{item}` | Aggiorna o elimina una voce |
| `GET /events/countdowns`, `/events/feed.ics`, `/events/{id}/ics` | Countdown e calendario |
| `POST /ai/field-help`, `/ai/article-extract` | Aiuto AI (solo URL pubblici http/https) |

Le date senza fuso orario sono interpretate come UTC.

## Test

Con un database di prova vuoto e le variabili di `.env` esportate, da `backend/`:
`pip install -e . pytest httpx && alembic upgrade head && python -m pytest`.
