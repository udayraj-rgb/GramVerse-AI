"""Server-issued sessions for locally provisioned accounts."""
import argparse
import asyncio
import hashlib
import secrets
import time
from getpass import getpass

from fastapi import Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.orm import raiseload
from app.core.config import settings
from app.core.demo import bearer_scheme
from app.database.session import AsyncSessionLocal
from app.core.demo import portal_db
from app.models import User, Village
from app.models.portal import Account, Session


def password_hash(password, salt=None):
    salt = salt or secrets.token_hex(16)
    key = hashlib.scrypt(password.encode(), salt=bytes.fromhex(salt), n=32768, r=8, p=1, maxmem=67108864)
    return salt + "." + key.hex()


def digest(token):
    return hashlib.sha256(token.encode()).hexdigest()


async def current_account(creds=Depends(bearer_scheme), db=Depends(portal_db)):
    session = await db.get(Session, digest(creds.credentials)) if creds else None
    if not session or session.expires <= time.time():
        raise HTTPException(401, "Please sign in again.")
    user = await db.get(User, session.user_id, options=[raiseload("*")])
    if not user or not user.is_active or not user.village_id:
        raise HTTPException(401, "Account unavailable.")
    if settings.ENV == "hosted":
        if not creds.credentials.startswith("demo.") or len(user.firebase_uid) != 96:
            raise HTTPException(401)
        db.info["owner"] = user.firebase_uid[:64]
    return user


async def villages_for(db, user):
    home = await db.get(Village, user.village_id)
    if not home:
        raise HTTPException(403, "Missing village assignment.")
    if user.role != "admin":
        return {home.id: home}
    rows = await db.scalars(select(Village).where(
        Village.district == home.district, Village.state == home.state).order_by(Village.id))
    return {v.id: v for v in rows}


async def provision(email, name, role, village_id, password):
    if len(password) < 12:
        raise ValueError("Use at least 12 characters.")
    async with AsyncSessionLocal.begin() as db:
        if not await db.get(Village, village_id):
            raise ValueError("Unknown village")
        user = User(email=email.strip().lower(), name=name, role=role, village_id=village_id,
                    firebase_uid="local_" + secrets.token_hex(16))
        db.add(user)
        await db.flush()
        db.add(Account(user_id=user.id, password_hash=password_hash(password)))


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("email")
    parser.add_argument("name")
    parser.add_argument("role", choices=["admin", "panchayat", "citizen", "survey"])
    parser.add_argument("village_id", type=int)
    asyncio.run(provision(**vars(parser.parse_args()), password=getpass("New password: ")))
