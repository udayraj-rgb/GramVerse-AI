# Shared portal data

The **Live account** tab uses the FastAPI database. **Local demo** retains the original forms, samples, and role previews. Existing local demo records stay in the browser. The app does not upload them automatically.

## Start locally

Start the backend and frontend using the project launcher. The development backend creates missing tables and seeds an empty database. Development seed data is fictional. For a database managed by Alembic, back it up and run `python -m alembic upgrade head` from `backend` before deploying. The new revision follows `616c9ff8ac7a`. Do not apply the initial migration over an existing unversioned schema.

Use the backend environment that serves your application. List village IDs at `http://localhost:8000/api/v1/villages`. Create an account for each authorized user with a unique email. For example, from the repository root in PowerShell, run

```powershell
Set-Location backend
.\venv\Scripts\python.exe -m app.core.portal_auth example@example.org "Example User" citizen 2
```

Replace the example values. Enter a password of at least 12 characters at the hidden prompt. No live passwords ship with this repository. Select the matching role and enter the account email and password in the app. The role must be one of the following.

| Role | Access |
| --- | --- |
| citizen | Personal grievances and photos, published village works and notices |
| survey | Assigned village survey submission and offline retry |
| panchayat | Assigned village registry, complaints, proposals, notices, map and reports |
| admin | Villages sharing the assigned village's district and state |

A live session lasts 12 hours and survives a page refresh in the same tab. Logout clears the browser token and requests server revocation. If offline, the server session can remain valid until expiry. Disable an account by setting its user record inactive. Production deployments need HTTPS, restricted CORS, database backups and shared rate limiting across workers. The built-in login limit is per process.

Set `VITE_API_BASE_URL` to the FastAPI base including `/api/v1` for a separate backend. Otherwise the client uses port 8000 on localhost and the same origin elsewhere. Permit the frontend origin in the backend's `ALLOWED_ORIGINS`.

## What syncs

The portal refreshes on writes, focus, reconnect and every 15 seconds while visible. A survey is queued locally under the signed-in user ID before upload. The server saves the survey and its linked record in a single transaction. The stable submission ID makes retries safe. Only a matching acknowledgement removes the queued item. Use the same browser and account to resume pending work. Local storage contains the pending survey fields, so use trusted devices and avoid clearing site data until uploads finish. Starting a new live session requires connectivity.

Population is the sum of enrolled household sizes. Coverage uses enrolled households as the denominator. Literacy is the village's stored baseline. The development score averages water, sanitation and electricity coverage plus the share of operational roads when roads exist. Budget allocations are unavailable in the live schema. Survey coordinates use the village center when device location is unavailable. Complaint photos are re-encoded as JPEG and stored in the database with authenticated retrieval. AI previews remain simulations.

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
