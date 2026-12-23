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
        for question in ("who is our sarpanch?", "हमारे सरपंच कौन हैं?", "hamare sarpanch kaun hai"):
            record = ask(question).json()
            assert "Mahendra Patel" in record["answer"] and record["citations"]
            assert "Mahendra" not in ask(question, "Amlaha").text
        assert ask("hello", stream=True).status_code == 403
        assert ask("population", "unknown").status_code == 404
        assert ask("list households", role="admin").status_code == 422
        assert "restricted" in ask("Which households lack tap water?").json()["answer"]
        result = ask("How many households have tap water?").json()
        assert "2 of 5" in result["answer"]
        assert "GramVerse demo" in result["citations"][0]["sourceDoc"]
        assert "3 lack" in ask("And how many lack it?", history=["How many households have tap water?"]).json()["answer"]
        for name, code, people in [("Kothri Kalan","802316","10,526"), ("Metwada","483095","7,800"),
                                   ("Amlaha","483161","3,715"), ("Bhaunra","483011","5,038"),
                                   ("Lasudiya Khas","482989","1,642")]:
            census = ask("What is the population?", name).json()
            assert people in census["answer"] and "2011" in census["answer"]
            assert code in census["citations"][0]["sourceDoc"]
        assert "3,715" in ask("population", "Amlaha").json()["answer"]
        assert "10,526" in ask("population").json()["answer"]
        assert "3 unresolved" in ask("How many complaints are pending?").json()["answer"]
        assert ask("Show complaint #1").status_code == 204
        assert "Needs Maintenance" in ask("Which road is in the worst condition?").json()["answer"]


def test_hosted_conversation_uses_selected_village(monkeypatch):
    from app.services import conversation
    import json
    calls = []

    async def generate(payload):
        calls.append(payload)
        yield "A natural reply"

    monkeypatch.setattr(conversation.settings, "GEMINI_API_KEY", "test-only")
    monkeypatch.setattr(conversation, "generate", generate)
    app = FastAPI()
    app.include_router(router, prefix="/api/village")
    with TestClient(app) as client:
        for village in ("Kothri Kalan", "Amlaha"):
            response = client.post("/api/village", headers={"Origin":"https://testserver"},
                                   json=dict(village=village, message="Who is our sarpanch?", stream=True))
            final = json.loads(response.text.splitlines()[-1])
            assert final["answer"] == "A natural reply"
            assert village in final["citations"][0]["sourceDoc"]
        prompts = [data["systemInstruction"]["parts"][0]["text"] for data in calls]
        assert "Mahendra Patel" in prompts[0] and "Mahendra Patel" not in prompts[1]
        assert "surveyedHouseholds" in prompts[0]
        assert "Rameshwar" not in prompts[0] and "@panchayat" not in prompts[0]


def test_reply_language_switches_without_losing_context():
    from app.services.conversation import payload, Turn
    from app.routes.public_village import Question
    from app.services.reply_language import reply_language

    body = Question(village="Kothri Kalan", message="hello")
    view = dict(villages=[dict(name=body.village)], session={"role":"citizen"})
    for message, expected in [
        ("हमारे सरपंच कौन हैं?", "hi"), ("What are his duties?", "en"),
        ("hamare gaon me kitne ghar hain", "hinglish"), ("Why?", "en"),
        ("Explain that in Hindi", "hi"), ("अंग्रेजी में बताओ", "en"),
        ("Who is our sarpanch?", "en"), ("और पानी?", "hi"),
    ]:
        body.message = message
        assert reply_language(message) == expected
        data = payload(body, view, [])
        instruction = data["systemInstruction"]["parts"][0]["text"]
        assert {"hi":"Hindi using Devanagari", "hinglish":"Hindi written with English letters", "en":"English only"}[expected] in instruction
        assert len(data["contents"]) == len(body.turns) + 1
        body.turns.extend([Turn(sender="user", text=message), Turn(sender="assistant", text="OK")])
