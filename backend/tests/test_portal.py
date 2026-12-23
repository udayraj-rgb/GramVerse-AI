import asyncio
import base64
import io
import secrets
import pytest
from PIL import Image
from fastapi.testclient import TestClient
from app.core.portal_auth import provision
from app.database.session import AsyncSessionLocal
from app.main import app
from app.models import Village

client = TestClient(app)
root = "/api/v1/portal"


@pytest.fixture(scope="module")
def accounts():
    password = secrets.token_urlsafe(20)

    async def setup():
        async with AsyncSessionLocal.begin() as db:
            vs = [Village(name=name, block="North", district=d) for name, d in
                  [("A", "East"), ("B", "East"), ("C", "West")]]
            db.add_all(vs)
            await db.flush()
            ids = [v.id for v in vs]
        for name, role, index in [("citizen", "citizen", 0), ("other", "citizen", 0),
                                  ("panchayat", "panchayat", 0), ("admin", "admin", 0),
                                  ("survey", "survey", 0), ("outside", "panchayat", 1)]:
            await provision(name+"@test.invalid", name, role, ids[index], password)
        return ids

    ids = asyncio.run(setup())
    headers = {}
    for name in ("citizen", "other", "panchayat", "admin", "survey", "outside"):
        role = {"other": "citizen", "outside": "panchayat"}.get(name, name)
        res = client.post(root+"/login", json=dict(email=name+"@test.invalid", password=password, role=role))
        assert res.status_code == 200, res.text
        headers[name] = {"Authorization": "Bearer " + res.json()["token"]}
    return ids, headers


def snapshot(headers):
    res = client.get(root + "/snapshot", headers=headers)
    assert res.status_code == 200, res.text
    return res.json()


def test_photo_tracking_and_isolation(accounts):
    (a, b, c), h = accounts
    buf = io.BytesIO()
    Image.new("RGB", (5, 5)).save(buf, "PNG")
    payload = dict(villageId=a, location=dict(lat=23, lng=77), title="Bridge", description="Road damage",
                   severity=4, affectedPopulation=20, estimatedCostLakhs=2, category="Road",
                   imageUrl="data:image/png;base64," + base64.b64encode(buf.getvalue()).decode())
    url = root + "/complaints"
    assert client.post(url, json=dict(payload, villageId=b), headers=h["citizen"]).status_code == 403
    assert client.post(url, json=dict(payload, imageUrl="fake"), headers=h["citizen"]).status_code == 422
    key = client.post(url, json=payload, headers=h["citizen"]).json()["id"]
    url += "/" + key
    assert not snapshot(h["other"])["complaints"]
    assert not snapshot(h["outside"])["complaints"]
    assert client.get(url+"/photo", headers=h["other"]).status_code == 403
    assert client.get(url+"/photo", headers=h["panchayat"]).headers["content-type"] == "image/jpeg"
    for name in ("outside", "citizen", "survey"):
        assert client.patch(url, headers=h[name], json={"status": "Resolved"}).status_code == 403
    for status in ("In Review", "Work Order", "Resolved"):
        assert client.patch(url, headers=h["panchayat"], json={"status": status, "remarks": "OK"}).is_success
        assert snapshot(h["citizen"])["complaints"][0]["status"] == status
    admin = snapshot(h["admin"])
    assert {v["id"] for v in admin["villages"]} == {str(a), str(b)}
    assert admin["villages"][0]["resolvedComplaints"] == 1
    assert client.delete(url, headers=h["panchayat"]).is_success
    assert not snapshot(h["citizen"])["complaints"]


def test_idempotent_surveys_registry_and_notices(accounts):
    (a, b, _), h = accounts
    data = dict(villageId=a, location=dict(lat=23, lng=77), headName="Test", familySize=5,
                annualIncome=120000, landHoldingAcres=2, casteCategory="General", hasElectricity=True,
                hasSanitationToilet=True, drinkingWaterSource="Tap Connection")
    url = root + "/surveys/queue-0001"
    assert client.put(url, headers=h["survey"], json=dict(data, villageId=b)).status_code == 403
    for _ in range(2):
        assert client.put(url, headers=h["survey"], json=data).json()["ack"] == "queue-0001"
    assert client.put(url, headers=h["survey"], json=dict(data, familySize=2)).status_code == 409
    asset = dict(villageId=a, location=data["location"], name="School", type="School",
                 condition="Good", installYear=2020, beneficiariesCount=100)
    assert client.put(url+"2", headers=h["survey"], json=asset).is_success
    view = snapshot(h["panchayat"])
    assert view["villages"][0]["population"] == 5
    assert view["villages"][0]["waterCoveragePct"] == 100
    assert len(view["households"]) == len(view["infrastructure"]) == 1
    assert not snapshot(h["citizen"])["households"]
    url = root + "/households/" + view["households"][0]["id"]
    assert client.put(url, headers=h["panchayat"], json=dict(data, familySize=3)).is_success
    assert snapshot(h["admin"])["villages"][0]["population"] == 3
    assert client.delete(url, headers=h["panchayat"]).is_success
    assert not snapshot(h["panchayat"])["households"]
    announcement = dict(villageId=a, title="Meeting", content="Today", category="General", priority="High")
    assert client.post(root+"/notices", json=announcement, headers=h["panchayat"]).is_success
    assert snapshot(h["citizen"])["notices"][0]["title"] == "Meeting"
    assert not snapshot(h["outside"])["notices"]


def test_signout(accounts):
    _, h = accounts
    assert client.get(root+"/snapshot").status_code == 401
    assert client.get(root+"/snapshot", headers={"Authorization": "Bearer dev-admin-token"}).status_code == 401
    assert client.post(root+"/logout", headers=h["other"]).is_success
    assert client.get(root+"/snapshot", headers=h["other"]).status_code == 401


def test_role_guards_and_public_works(accounts, monkeypatch):
    from app.core.config import settings
    monkeypatch.setattr(settings, "ENV", "development")
    (village, _, _), h = accounts
    for path in ("households", "surveys", "complaints", "gis/complaints", "dashboard/analytics"):
        assert client.get("/api/v1/" + path).status_code == 401
    assert client.get("/api/v1/auth/me", headers={"Authorization": "Bearer dev-admin-token"}).status_code == 401
    payload = dict(villageId=village, location=dict(lat=23, lng=77), title="New project",
                   description="Water tank", severity=4, affectedPopulation=100,
                   estimatedCostLakhs=2, category="Water")
    res = client.post(root+"/complaints", headers=h["panchayat"], json=payload)
    assert res.is_success
    works = snapshot(h["citizen"])["complaints"]
    assert len(works) == 1 and works[0]["citizenId"].startswith("panch_")
    assert client.patch(root+"/complaints/"+res.json()["id"], headers=h["panchayat"],
                        json={"category": "Health", "reason": "Review"}).is_success
    assert snapshot(h["admin"])["complaints"][0]["aiOutput"]["overrideReason"] == "Review"
    assert client.delete(root+"/complaints/"+res.json()["id"], headers=h["admin"]).is_success


def test_chat_scope_and_followups(accounts):
    (a, b, _), h = accounts
    url = root + "/chat"
    request = dict(villageId=a, message="Which households lack toilets?")
    assert client.post(url, headers=h["outside"], json=request).status_code == 403
    assert client.post(url, headers=h["survey"], json=request).status_code == 403
    assert "restricted" in client.post(url, headers=h["citizen"], json=request).json()["answer"]
    assert client.post(url, headers=h["panchayat"], json=dict(request, villageId=b)).status_code == 403
    result = client.post(url, headers=h["citizen"], json=dict(villageId=a, message="And the documents?",
                         history=["What is PM-KISAN?"])).json()
    assert "PM-KISAN" in result["answer"] and result["citations"][0]["id"] == "Scheme-PM-KISAN"


def test_voice_permissions(accounts):
    (a, _, _), h = accounts
    data = dict(villageId=a, location=dict(lat=23, lng=77), title="Power", description="No electricity",
                severity=3, affectedPopulation=22, estimatedCostLakhs=1, category="Electricity")
    url = root + "/complaints"
    assert client.post(url, json=dict(data, voiceUrl="data:audio/webm;base64,YWJj"), headers=h["citizen"]).status_code == 422
    audio = bytes.fromhex("1a45dfa3") + b"test"
    key = client.post(url, json=dict(data, voiceUrl="data:audio/webm;base64," +
                      base64.b64encode(audio).decode()), headers=h["citizen"]).json()["id"]
    path = url + "/" + key + "/voice"
    assert client.get(path, headers=h["panchayat"]).content == audio
    assert client.get(path, headers=h["outside"]).status_code == 403
    assert client.get(path, headers=h["survey"]).status_code == 403
    assert client.delete(url + "/" + key, headers=h["panchayat"]).is_success


def test_demo_is_separate(accounts):
    _, h = accounts
    res = client.post(root+"/demo", json=dict(role="admin", village="Kothri Kalan", name="Preview"))
    demo = {"Authorization": "Bearer " + res.json()["token"]}
    assert snapshot(demo)["villages"][0]["district"] == "Sehore"
    assert snapshot(h["admin"])["villages"][0]["district"] == "East"


def test_streaming_conversation(accounts, monkeypatch):
    import json
    from app.services import conversation
    (a, b, _), h = accounts
    calls = []

    async def fake(data):
        calls.append(data)
        yield "Test "
        yield "answer"

    monkeypatch.setattr(conversation.settings, "GEMINI_API_KEY", "test-only")
    monkeypatch.setattr(conversation, "generate", fake)
    body = dict(villageId=a, stream=True, message="Hello", turns=[
        dict(sender="user", text="Call me Sam"), dict(sender="assistant", text="Hi Sam")])
    res = client.post(root+"/chat", headers=h["citizen"], json=body)
    chunks = [json.loads(line) for line in res.iter_lines()]
    assert [part["delta"] for part in chunks[:-1]] == ["Test ", "answer"]
    assert chunks[-1]["answer"] == "Test answer" and chunks[-1]["engine"] == "Gemini"
    assert [c["role"] for c in calls[0]["contents"]] == ["user", "model", "user"]
    assert client.post(root+"/chat", headers=h["citizen"], json=dict(body, villageId=b)).status_code == 403
    body.update(message="Which households lack toilets?")
    private = client.post(root+"/chat", headers=h["citizen"], json=body)
    assert json.loads(private.text)["private"] is True
    assert len(calls) == 1


def test_gemini_failure_preserves_local_answer(accounts, monkeypatch):
    import httpx
    from app.services import conversation
    (a, _, _), h = accounts

    async def broken(data):
        yield "incomplete message"
        raise httpx.ReadTimeout("test")

    monkeypatch.setattr(conversation.settings, "GEMINI_API_KEY", "test-only")
    monkeypatch.setattr(conversation, "generate", broken)
    res = client.post(root+"/chat", headers=h["admin"], json=dict(villageId=a, message="Show population"))
    result = res.json()
    assert result["engine"] == "Local records" and result["notice"]
    assert "incomplete" not in result["answer"] and result["citations"]
