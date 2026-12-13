import os
import sys
import pytest
from starlette.testclient import TestClient

backend_dir = os.path.dirname(os.path.abspath(__file__))
if backend_dir not in sys.path:
    sys.path.insert(0, backend_dir)

from app.main import app
from app.core.logging_config import (
    sanitize_sensitive_data,
    get_correlation_id,
    set_correlation_id,
    reset_correlation_id,
    setup_logging
)

client = TestClient(app, raise_server_exceptions=False)


def test_correlation_id_generated_and_returned():
    """Verify that requests without X-Correlation-ID receive a generated correlation ID."""
    response = client.get("/api/health")
    assert response.status_code == 200
    cid = response.headers.get("X-Correlation-ID")
    assert cid is not None
    assert len(cid) > 10
    assert "X-Response-Time-Ms" in response.headers
    response_time = float(response.headers.get("X-Response-Time-Ms"))
    assert response_time >= 0.0


def test_correlation_id_preserved_from_request():
    """Verify that incoming X-Correlation-ID is preserved throughout the pipeline."""
    custom_cid = "test-corr-id-987654321"
    headers = {"X-Correlation-ID": custom_cid}
    response = client.get("/api/health", headers=headers)
    assert response.status_code == 200
    assert response.headers.get("X-Correlation-ID") == custom_cid


def test_http_exception_envelope_and_correlation_id():
    """Verify that HTTP exceptions retain correlation ID and standard error details."""
    custom_cid = "test-http-err-cid"
    # Unauthenticated access to /api/backups returns 401
    response = client.get("/api/backups", headers={"X-Correlation-ID": custom_cid})
    assert response.status_code == 401
    assert response.headers.get("X-Correlation-ID") == custom_cid
    data = response.json()
    assert "detail" in data


def test_validation_error_envelope_and_correlation_id():
    """Verify that validation errors return 422 with standard detail and correlation ID."""
    custom_cid = "test-val-err-cid"
    # Invalid JSON body to /api/tasks with missing required fields and invalid types
    response = client.post(
        "/api/tasks", 
        json={"device_type": 123, "problem_title": ["invalid_array"]}, 
        headers={"X-Correlation-ID": custom_cid}
    )
    assert response.status_code == 422
    assert response.headers.get("X-Correlation-ID") == custom_cid
    data = response.json()
    assert "detail" in data
    assert isinstance(data["detail"], list)


def test_sensitive_data_redaction_passwords():
    """Verify that passwords in various formats are scrubbed from log strings."""
    raw = 'User login failed: {"username": "admin", "password": "SuperSecretPassword123!"}'
    scrubbed = sanitize_sensitive_data(raw)
    assert "SuperSecretPassword123!" not in scrubbed
    assert "***REDACTED***" in scrubbed
    assert '"username": "admin"' in scrubbed


def test_sensitive_data_redaction_bearer_tokens():
    """Verify that Bearer authorization tokens are scrubbed from log strings."""
    raw = "Request authorization: Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0"
    scrubbed = sanitize_sensitive_data(raw)
    assert "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9" not in scrubbed
    assert "Bearer ***REDACTED***" in scrubbed


def test_sensitive_data_redaction_db_connection_strings():
    """Verify that PostgreSQL passwords in connection URLs are scrubbed."""
    raw = "Connecting to database postgresql://it_support_user:DummyTestSecret123!@localhost:5432/it_support_db"
    scrubbed = sanitize_sensitive_data(raw)
    assert "DummyTestSecret123!" not in scrubbed
    assert "postgresql://it_support_user:***REDACTED***@localhost:5432/it_support_db" in scrubbed


def test_sensitive_data_redaction_attachment_blobs():
    """Verify that base64 attachment data is scrubbed."""
    base64_blob = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=="
    raw = f'data:image/png;base64,{base64_blob}'
    scrubbed = sanitize_sensitive_data(raw)
    assert base64_blob not in scrubbed
    assert "***ATTACHMENT_DATA_REDACTED***" in scrubbed


def test_contextvars_correlation_id_lifecycle():
    """Verify ContextVar isolation and reset mechanics."""
    assert get_correlation_id() == "-"
    token = set_correlation_id("test-cid-lifecycle-001")
    assert get_correlation_id() == "test-cid-lifecycle-001"
    reset_correlation_id(token)
    assert get_correlation_id() == "-"
