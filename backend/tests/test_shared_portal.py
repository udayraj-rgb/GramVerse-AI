"""Independent visitor sessions against an isolated test database."""
import asyncio
from fastapi.testclient import TestClient
from app.main import app
from app.core.config import settings
from app.database.session import AsyncSessionLocal
from app.models import Village


def test_shared_records_and_browser_ownership(monkeypatch):
    async def village():
        async with AsyncSessionLocal.begin() as db:
            row = Village(name="Amlaha", block="Ichhawar", district="Test", latitude=23, longitude=77)
            db.add(row)
            await db.flush()
            return row.id

    vid = asyncio.run(village())
    monkeypatch.setattr(settings, "ENV", "hosted")
    a, b = [TestClient(app, base_url="https://testserver") for _ in range(2)]
    root = "/api/v1/portal"

    def enter(client, role):
        res = client.post(root + "/demo", json=dict(name="Demo", village="Amlaha", role=role))
        client.headers["Authorization"] = "Bearer " + res.json()["token"]

    enter(a, "citizen")
    enter(b, "panchayat")
    point = dict(lat=23.12345, lng=77, landmark="Secret place")
    complaint = dict(villageId=vid, location=point, title="Private title", description="Private note",
                     severity=4, affectedPopulation=20, estimatedCostLakhs=2, category="Road")
    key = str(a.post(root + "/complaints", json=complaint).json()["id"])
    enter(a, "survey")
    data = dict(villageId=vid, location=point, headName="Private resident", familySize=5,
                annualIncome=120000, landHoldingAcres=2, casteCategory="General", hasElectricity=True,
                hasSanitationToilet=True, drinkingWaterSource="Tap Connection")
    assert a.put(root + "/surveys/queue-3456", json=data).is_success
    res = b.get(root + "/snapshot")
    assert res.is_success
    assert all(s not in res.text for s in ["Private title", "Private note", "Private resident",
                                           "Secret place", "23.12345", "_owner"])
    view = res.json()
    assert view["villages"][0]["sampleSize"] == 1
    assert view["complaints"][0]["category"] == "Road"
    prediction = view["complaints"][0]["aiOutput"]
    assert prediction["predictedCategory"]
    assert isinstance(prediction["confidence"], (int, float))
    assert prediction["cvDetections"] == []
    assert "overrideReason" not in prediction and "cvAnalysisSummary" not in prediction
    assert b.delete(root + "/complaints/" + key).status_code == 403
    assert b.get(root + "/complaints/" + key + "/photo").status_code == 403
    assert b.delete(root + "/households/" + view["households"][0]["id"]).status_code == 403
    for message, expected in [("How many complaints?", "1 matching"),
                              ("How many surveyed households have tap water?", "1 of 1")]:
        result = b.post(root + "/chat", json=dict(villageId=vid, message=message))
        assert expected in result.json()["answer"]
    enter(a, "panchayat")
    own = a.get(root + "/snapshot")
    assert "Private title" in own.text and "Private resident" in own.text
    assert a.patch(root + "/complaints/" + key, json={"status": "Resolved"}).is_success
    assert b.get(root + "/snapshot").json()["complaints"][0]["status"] == "Resolved"
