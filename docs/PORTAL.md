# Portal demo and model setup

See [village sources and scoring](VILLAGE_DATA.md) for the Census 2011 baseline, locality matches and synthetic assumptions.

Select a role on the original login screen and use **1-Click Demo Fill**.
The account selector has been removed. Use sample details and fictional evidence only.
Demo forms do not verify identity. Anyone who can reach the development API can
choose a demo role. Keep the demo server on a trusted local network.

In development, the API uses a separate `backend/portal_demo.db` SQLite file.
A citizen demo identity is scoped by name and village. The server never receives
the demo password or Aadhaar from the login form. The legacy authenticated portal
API remains separate. Existing private accounts and browser demo data are not imported.
The demo token lasts 12 hours. Signing out clears it and requests revocation.
The shared demo endpoint is disabled outside development and automated tests.
When the backend is unavailable at sign-in, the browser demo uses local storage
and limited record lookup. Local-only complaints do not sync to the shared demo.

## Install the AI runtime

From the project directory, with the existing backend virtual environment, run

```powershell
Set-Location backend
.\venv\Scripts\python.exe -m pip install -r requirements.txt
.\venv\Scripts\python.exe -m app.download_models
Set-Location ..
.\start.ps1
```

The installer fetches pinned ONNX models from Hugging Face into the ignored
`backend/model_cache` directory and verifies the weight checksums. The files
total about 180 MB. Model sources are [MiniLM](https://huggingface.co/Xenova/all-MiniLM-L6-v2)
and [CLIP](https://huggingface.co/Xenova/clip-vit-base-patch32). Without them, text
search uses lexical matches and photos require manual review. Set `VITE_API_BASE_URL`
to the backend base including `/api/v1` if the frontend runs on another host.
For a private database managed by Alembic, apply `python -m alembic upgrade head`
from the backend environment before using the private portal API.

## Module 5

Open **GramBot AI** as a citizen, Panchayat official or district administrator.
Admins can change the village in the header. Try “Which road is in the worst
condition?”, “How many households have tap water?” and “And how many lack it?”
The assistant computes counts from the selected village, searches accessible
records with MiniLM embeddings and FAISS, and returns source IDs and excerpts.
Household lists are restricted to officials. Citizens can check their own
complaints and public works. The mic uses browser speech recognition in Hindi
or English when available. The browser provider may process speech remotely.

### Conversational mode

Set `GEMINI_API_KEY` only in `backend/.env` and restart the backend. The default
model is `gemini-3.5-flash-lite`. Override it with `GEMINI_MODEL` if needed.
The key stays on the server. With a key, Gemini streams general answers and
explains village facts in the language of the question. The backend sends the
current question, up to 16 recent non-private messages, the selected village,
role and relevant aggregate, infrastructure or scheme excerpts. Provider usage
can count against your quota. Keep the development API on a trusted network.
Avoid personal details in chat. Individual grievance and household register
results stay local and are excluded from subsequent model turns and saved history.
When generation fails, GramBot shows a notice and the available local results.

Use **New chat** to start fresh, **Chat history** to reopen or delete threads and
the speaker button to read a response aloud. Up to 30 chats are kept in this
browser per portal identity and village. Anyone using the same demo identity in
the same browser can reopen them. GramBot answers Hindi in Devanagari, Hinglish
in Roman letters and English in English. Language is detected per message.
**Use in grievance** still copies an individual message into the form.

The standard test suites disable external generation. To run the optional live
two-message test with your configured key, use the same Python environment as
the browser tests, set `GRAMBOT_LIVE_TEST=1` and run
`npm.cmd run test:e2e -- -g "live Gemini"`. Unset the flag afterward.

### Vercel demo

Set the server-side environment variable `GEMINI_API_KEY` for Production and
redeploy. Never use a VITE prefix for secrets. Without a separate FastAPI
deployment, the hosted site uses the read-only FastAPI function at
`/api/village`. Each cold start builds a disposable SQLite database from the
five Census 2011 profiles and synthetic sample surveys. It never opens
the developer database. It returns village statistics and public assets with
source labels. Household names and complaint details are unavailable through this
route. Personal complaint lookups and edits stay in the browser. For streamed
chat, FastAPI sends the question, up to 16 recent messages, the selected demo
profile, public infrastructure and survey totals to Gemini. The designated
seed profile supplies the demo sarpanch. Notice authors and users signing in
as Panchayat do not establish who holds office. The public `/api/grambot`
function is a fallback for general chat. Browser register answers stay local.
The per-instance request limit is best effort. Set provider quotas before
sharing the demo widely. Test with `node --test tests/grambot.test.mjs`.

### Guided complaints

In Citizen Seva, choose **File a complaint** in GramBot or type “I want to file
a complaint”. Choose **Show steps** for instructions or **Fill it for me** for
a guided draft. Describe the issue and landmark. Check the suggested category,
edit the details or cancel. Typing “submit my grievance” prompts for any missing
details. Press **Submit grievance** in the chat to save the reviewed draft and
get its tracking ID. Chat uses the village center as an approximate location
alongside the supplied landmark. **Review form** transfers the title, description,
category and landmark into Lodge Grievance. Verify the location and optionally
attach a photo or voice note before pressing **Submit Grievance**.

The guide runs locally, including in browser demo mode. Draft messages are
excluded from saved chat history and Gemini requests. Leaving the chat clears
the guide. Browser speech recognition may still use a remote speech provider.
Submissions on the hosted demo stay in the current browser.

## Module 6

Submit a grievance with a description, landmark, optional JPEG/PNG/WebP photo,
device location and a voice note of up to 60 seconds. Browser dictation and
recorded evidence are separate controls. Microphone and GPS need browser
permission and HTTPS or localhost. If GPS is unavailable, the form labels the
village center as approximate. Choose the same village in the Panchayat portal
to review evidence, override the category and update status.

The classifier fits TF-IDF and logistic regression on a small authored set of
English, Hindi and transliterated examples. CLIP compares the actual photo
against candidate descriptions. Scores are relative matches, not calibrated
probabilities. The model does not locate defects or measure severity. Neither
model has been validated on field survey data.

## What syncs

The portal refreshes on writes, focus, reconnect and every 15 seconds while visible. A survey is queued locally under the signed-in user ID before upload. The server saves the survey and its linked record in a single transaction. The stable submission ID makes retries safe. Only a matching acknowledgement removes the queued item. Use the same browser and account to resume pending work. Local storage contains the pending survey fields, so use trusted devices and avoid clearing site data until uploads finish. Starting a shared session requires connectivity.

Population is the sum of enrolled household sizes. Coverage uses enrolled households as the denominator. Literacy is the village's stored baseline. The development score averages water, sanitation and electricity coverage plus the share of operational roads when roads exist. Budget allocations are unavailable in the database schema. Survey coordinates use the village center when device location is unavailable. Complaint photos are re-encoded as JPEG and stored in the database with authenticated retrieval. Voice notes are stored in a separate database table with the same access checks.

## Verify from the repository root

Use the backend virtual environment and an installed Chrome browser. The browser tests start isolated local servers on ports 3197 and 8197.

```powershell
npm.cmd ci
$env:Path = "$PWD\backend\venv\Scripts;$env:Path"
npm.cmd run typecheck
npm.cmd run build
npm.cmd run test:e2e
Set-Location backend
python -m pytest -q
```

Both suites use temporary SQLite databases. Verify PostGIS and production integrations separately.
