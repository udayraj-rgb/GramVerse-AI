"""Disposable browser-test server. No connection to the developer's database."""
import os
import tempfile
import uvicorn


if __name__ == "__main__":
    with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as tmp:
        if os.environ.get("GRAMBOT_LIVE_TEST") != "1":
            os.environ["GEMINI_API_KEY"] = ""
        os.environ.update(DATABASE_URL="sqlite+aiosqlite:///" + tmp.replace(chr(92), "/") + "/browser.db",
                          UPLOAD_DIR=tmp, ENV="browser", ALLOWED_ORIGINS='["http://127.0.0.1:3197"]')
        uvicorn.run("app.main:app", host="127.0.0.1", port=8197)
