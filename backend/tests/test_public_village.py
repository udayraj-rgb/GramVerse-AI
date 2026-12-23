from fastapi import FastAPI
from fastapi.testclient import TestClient
from app.routes.public_village import router


def test_public_village_answers():
    app = FastAPI()
    app.include_router(router, prefix="/api/village")
    with TestClient(app) as client:
        def ask(message, village="Kothri Kalan", **extra):
            return client.post("/api/village", json=dict(message=message, village=village, **extra))

        assert client.get("/api/village").json()["villages"] == 5
        assert ask("hello").status_code == 204
        assert ask("population", "unknown").status_code == 404
        assert ask("list households", role="admin").status_code == 422
        assert "restricted" in ask("Which households lack tap water?").json()["answer"]
        result = ask("How many households have tap water?").json()
        assert "2 of 5" in result["answer"]
        assert "GramVerse demo" in result["citations"][0]["sourceDoc"]
        assert "3 lack" in ask("And how many lack it?", history=["How many households have tap water?"]).json()["answer"]
        assert "2,980" in ask("population", "Amlaha").json()["answer"]
        assert "3,650" in ask("population").json()["answer"]
        assert "3 unresolved" in ask("How many complaints are pending?").json()["answer"]
        assert ask("Show complaint #1").status_code == 204
        assert "Needs Maintenance" in ask("Which road is in the worst condition?").json()["answer"]
