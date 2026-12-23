"""Add portal accounts, sessions, notices and record details."""
from alembic import op
from app.models.portal import Account, Session, Notice, ComplaintDetails, HouseholdDetails

revision = "924ebf608ea4"
down_revision = "616c9ff8ac7a"
tables = (Account, Session, Notice, ComplaintDetails, HouseholdDetails)


def upgrade():
    for model in tables:
        model.__table__.create(op.get_bind(), checkfirst=True)


def downgrade():
    for model in reversed(tables):
        model.__table__.drop(op.get_bind())
