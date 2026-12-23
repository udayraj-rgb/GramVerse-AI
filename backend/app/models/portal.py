from sqlalchemy import ForeignKey, JSON, String, LargeBinary
from sqlalchemy.orm import Mapped, mapped_column
from app.database.base import Base, TimestampMixin


class Account(Base):
    __tablename__ = "portal_accounts"
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), primary_key=True)
    password_hash: Mapped[str] = mapped_column(String(256))


class Session(Base):
    __tablename__ = "portal_sessions"
    digest: Mapped[str] = mapped_column(String(64), primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"))
    expires: Mapped[int]


class Notice(Base, TimestampMixin):
    __tablename__ = "portal_notices"
    id: Mapped[int] = mapped_column(primary_key=True)
    village_id: Mapped[int] = mapped_column(ForeignKey("villages.id"), index=True)
    data: Mapped[dict] = mapped_column(JSON)


class ComplaintDetails(Base):
    __tablename__ = "complaint_details"
    complaint_id: Mapped[int] = mapped_column(ForeignKey("complaints.id", ondelete="CASCADE"), primary_key=True)
    data: Mapped[dict] = mapped_column(JSON)
    photo: Mapped[bytes | None] = mapped_column(LargeBinary, deferred=True)


class HouseholdDetails(Base):
    __tablename__ = "household_details"
    household_id: Mapped[int] = mapped_column(ForeignKey("households.id", ondelete="CASCADE"), primary_key=True)
    data: Mapped[dict] = mapped_column(JSON)


class VoiceNote(Base):
    __tablename__ = "complaint_voice_notes"
    complaint_id: Mapped[int] = mapped_column(ForeignKey("complaints.id", ondelete="CASCADE"), primary_key=True)
    media_type: Mapped[str] = mapped_column(String(32))
    audio: Mapped[bytes] = mapped_column(LargeBinary)
