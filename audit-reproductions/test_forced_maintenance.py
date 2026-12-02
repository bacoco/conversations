"""Witness for the configuration response when its database lookups fail."""
import pytest
from django.db import DatabaseError
from django.test import override_settings

from core import models

pytestmark = pytest.mark.django_db

@override_settings(MAINTENANCE_MODE=True, CORS_ALLOW_ALL_ORIGINS=True)
@pytest.mark.parametrize("database_unavailable", [False, True])
def test_forced_maintenance_config_reports_status(api_client, monkeypatch, database_unavailable):
    def offline(*args, **kwargs):
        raise DatabaseError("controlled database failure")

    api_client.raise_request_exception = False
    if database_unavailable:
        monkeypatch.setattr(models.SiteConfiguration, "get_solo", offline)
        monkeypatch.setattr(models.MaintenanceMode, "get_solo", offline)

    config_response = api_client.get("/api/v1.0/config/")
    chat_response = api_client.get("/api/v1.0/chats/")
    print("maintenance (config status, chat status):", config_response.status_code, chat_response.status_code)
    assert chat_response.status_code == 503
    assert config_response.status_code == 200
    assert config_response.json()["maintenance"]["enabled"] is True
