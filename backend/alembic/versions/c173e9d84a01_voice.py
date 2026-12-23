"""Authenticated voice attachments."""
from alembic import op
from app.models.portal import VoiceNote

revision = "c173e9d84a01"
down_revision = "924ebf608ea4"


def upgrade():
    VoiceNote.__table__.create(op.get_bind(), checkfirst=True)


def downgrade():
    VoiceNote.__table__.drop(op.get_bind())
