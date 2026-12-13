"""add_ticket_chat_and_resolution_emails

Revision ID: d4e8b19a3c20
Revises: 033a59ed2279
Create Date: 2026-11-12 10:46:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'd4e8b19a3c20'
down_revision: Union[str, Sequence[str], None] = '033a59ed2279'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    # 1. ticket_messages
    op.create_table(
        'ticket_messages',
        sa.Column('id', sa.String(length=36), nullable=False),
        sa.Column('ticket_id', sa.String(length=36), nullable=False),
        sa.Column('sender_user_id', sa.String(length=100), nullable=False),
        sa.Column('sender_name', sa.String(length=100), nullable=False),
        sa.Column('sender_type', sa.String(length=20), nullable=False),
        sa.Column('sender_department', sa.String(length=100), nullable=True),
        sa.Column('message_content', sa.Text(), nullable=False),
        sa.Column('client_message_id', sa.String(length=64), nullable=True),
        sa.Column('created_at', sa.String(length=50), nullable=True),
        sa.Column('edited_at', sa.String(length=50), nullable=True),
        sa.ForeignKeyConstraint(['ticket_id'], ['tasks.id'], ondelete='CASCADE'),
        sa.PrimaryKeyConstraint('id')
    )
    op.create_index(op.f('ix_ticket_messages_ticket_id'), 'ticket_messages', ['ticket_id'], unique=False)
    op.create_index(op.f('ix_ticket_messages_sender_user_id'), 'ticket_messages', ['sender_user_id'], unique=False)
    op.create_index(op.f('ix_ticket_messages_client_message_id'), 'ticket_messages', ['client_message_id'], unique=True)
    op.create_index(op.f('ix_ticket_messages_created_at'), 'ticket_messages', ['created_at'], unique=False)

    # 2. ticket_message_attachments
    op.create_table(
        'ticket_message_attachments',
        sa.Column('id', sa.String(length=36), nullable=False),
        sa.Column('message_id', sa.String(length=36), nullable=False),
        sa.Column('ticket_id', sa.String(length=36), nullable=False),
        sa.Column('original_filename', sa.String(length=255), nullable=False),
        sa.Column('stored_filename', sa.String(length=255), nullable=False),
        sa.Column('mime_type', sa.String(length=100), nullable=False),
        sa.Column('file_size', sa.Integer(), nullable=False),
        sa.Column('uploaded_at', sa.String(length=50), nullable=True),
        sa.ForeignKeyConstraint(['message_id'], ['ticket_messages.id'], ondelete='CASCADE'),
        sa.ForeignKeyConstraint(['ticket_id'], ['tasks.id'], ondelete='CASCADE'),
        sa.PrimaryKeyConstraint('id')
    )
    op.create_index(op.f('ix_ticket_message_attachments_message_id'), 'ticket_message_attachments', ['message_id'], unique=False)
    op.create_index(op.f('ix_ticket_message_attachments_ticket_id'), 'ticket_message_attachments', ['ticket_id'], unique=False)

    # 3. ticket_message_read_receipts
    op.create_table(
        'ticket_message_read_receipts',
        sa.Column('id', sa.String(length=36), nullable=False),
        sa.Column('ticket_id', sa.String(length=36), nullable=False),
        sa.Column('user_id', sa.String(length=100), nullable=False),
        sa.Column('user_name', sa.String(length=100), nullable=False),
        sa.Column('user_type', sa.String(length=20), nullable=False),
        sa.Column('last_read_message_id', sa.String(length=36), nullable=True),
        sa.Column('last_read_at', sa.String(length=50), nullable=True),
        sa.ForeignKeyConstraint(['ticket_id'], ['tasks.id'], ondelete='CASCADE'),
        sa.PrimaryKeyConstraint('id'),
        sa.UniqueConstraint('ticket_id', 'user_id', name='uq_ticket_user_read')
    )
    op.create_index(op.f('ix_ticket_message_read_receipts_ticket_id'), 'ticket_message_read_receipts', ['ticket_id'], unique=False)
    op.create_index(op.f('ix_ticket_message_read_receipts_user_id'), 'ticket_message_read_receipts', ['user_id'], unique=False)

    # 4. email_configurations
    op.create_table(
        'email_configurations',
        sa.Column('id', sa.String(length=36), nullable=False),
        sa.Column('smtp_host', sa.String(length=255), nullable=False),
        sa.Column('smtp_port', sa.Integer(), nullable=False),
        sa.Column('smtp_security', sa.String(length=20), nullable=False),
        sa.Column('smtp_username', sa.String(length=255), nullable=True),
        sa.Column('smtp_password', sa.String(length=255), nullable=True),
        sa.Column('from_name', sa.String(length=100), nullable=False),
        sa.Column('from_email', sa.String(length=255), nullable=False),
        sa.Column('management_recipient_email', sa.String(length=255), nullable=True),
        sa.Column('is_enabled', sa.Boolean(), nullable=True),
        sa.Column('last_tested_at', sa.String(length=50), nullable=True),
        sa.Column('last_test_status', sa.String(length=255), nullable=True),
        sa.Column('updated_at', sa.String(length=50), nullable=True),
        sa.Column('updated_by', sa.String(length=100), nullable=True),
        sa.PrimaryKeyConstraint('id')
    )

    # 5. email_notifications
    op.create_table(
        'email_notifications',
        sa.Column('id', sa.String(length=36), nullable=False),
        sa.Column('ticket_id', sa.String(length=36), nullable=False),
        sa.Column('resolution_event_id', sa.String(length=100), nullable=False),
        sa.Column('recipient_email', sa.String(length=255), nullable=False),
        sa.Column('event_type', sa.String(length=50), nullable=True),
        sa.Column('subject', sa.String(length=255), nullable=False),
        sa.Column('body_html', sa.Text(), nullable=False),
        sa.Column('body_text', sa.Text(), nullable=False),
        sa.Column('status', sa.String(length=20), nullable=True),
        sa.Column('created_at', sa.String(length=50), nullable=True),
        sa.Column('sent_at', sa.String(length=50), nullable=True),
        sa.Column('retry_count', sa.Integer(), nullable=True),
        sa.Column('max_retries', sa.Integer(), nullable=True),
        sa.Column('last_error', sa.Text(), nullable=True),
        sa.Column('next_retry_at', sa.String(length=50), nullable=True),
        sa.ForeignKeyConstraint(['ticket_id'], ['tasks.id'], ondelete='CASCADE'),
        sa.PrimaryKeyConstraint('id')
    )
    op.create_index(op.f('ix_email_notifications_ticket_id'), 'email_notifications', ['ticket_id'], unique=False)
    op.create_index(op.f('ix_email_notifications_resolution_event_id'), 'email_notifications', ['resolution_event_id'], unique=True)
    op.create_index(op.f('ix_email_notifications_status'), 'email_notifications', ['status'], unique=False)
    op.create_index(op.f('ix_email_notifications_created_at'), 'email_notifications', ['created_at'], unique=False)
    op.create_index(op.f('ix_email_notifications_next_retry_at'), 'email_notifications', ['next_retry_at'], unique=False)


def downgrade() -> None:
    op.drop_table('email_notifications')
    op.drop_table('email_configurations')
    op.drop_table('ticket_message_read_receipts')
    op.drop_table('ticket_message_attachments')
    op.drop_table('ticket_messages')
