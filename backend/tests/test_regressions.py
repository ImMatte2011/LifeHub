import uuid

import pytest

from app.modules.ai import _validate_public_url

EVENT = {"title": "Cena", "starts_at": "2027-03-01T10:00:00Z"}


@pytest.mark.parametrize("url", ["file:///etc/passwd", "http://127.0.0.1/", "http://192.168.1.1/", "http://100.100.100.100/"])
def test_private_urls_are_blocked(url):
    with pytest.raises(ValueError):
        _validate_public_url(url)


def test_partial_update_keeps_other_fields(client, auth):
    person = client.post("/api/people", headers=auth, json={"display_name": "Ada", "birthday": "1990-05-02T00:00:00Z"}).json()
    client.put(f"/api/people/{person['id']}", headers=auth, json={"display_name": "Ada L."})
    saved = client.get(f"/api/people/{person['id']}", headers=auth).json()
    assert saved["display_name"] == "Ada L." and saved["birthday"].startswith("1990-05-02")


def test_deleted_event_rejects_changes(client, auth):
    event = client.post("/api/events", headers=auth, json=EVENT).json()
    client.delete(f"/api/events/{event['id']}", headers=auth)
    assert client.put(f"/api/events/{event['id']}", headers=auth, json=EVENT).status_code == 404
    assert client.post(f"/api/events/{event['id']}/checklists", headers=auth, json={"title": "x"}).status_code == 404


def test_bad_input_is_not_a_500(client, auth):
    mixed = {**EVENT, "ends_at": "2027-03-01T11:00:00"}
    assert client.post("/api/events", headers=auth, json=mixed).status_code == 201
    assert client.post("/api/places", headers=auth, json={"name": "a" * 300}).status_code == 422
    assert client.post("/api/core/admin/roles", headers=auth, json={"name": "x", "permissions": [{}]}).status_code == 422
    event = client.post("/api/events", headers=auth, json=EVENT).json()
    body = {"title": "x", "assigned_person_id": str(uuid.uuid4())}
    assert client.post(f"/api/events/{event['id']}/checklists", headers=auth, json=body).status_code == 422


def test_account_update(client, auth):
    assert client.patch("/api/core/auth/account", headers=auth, json={"display_name": "Admin"}).status_code == 200


def test_edit_place_with_coordinates(client, auth):
    place = client.post("/api/places", headers=auth, json={"name": "Molo", "latitude": 45.0, "longitude": 12.0}).json()
    assert client.put(f"/api/places/{place['id']}", headers=auth, json={"name": "Molo nord"}).status_code == 200
    near = client.get("/api/places?lat=45&lon=12&radius_m=100", headers=auth).json()
    assert place["id"] in [p["id"] for p in near]
