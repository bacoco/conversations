"""Run inside the application container with a closed TCP database port."""
import sys
from unittest.mock import patch

sys.path.insert(0, "/audit")
from django.db import DatabaseError, connections
from configurations import importer

importer.install()
import django
# Production settings also derive an ALLOWED_HOSTS value at import time.
with patch("socket.gethostname", return_value="127.0.0.1"):
    django.setup()
from django.test import override_settings
from rest_framework.test import APIClient

try:
    connections["default"].ensure_connection()
except DatabaseError:
    print("database connection: genuinely unavailable at configured closed TCP port")
else:
    raise SystemExit("fixture unexpectedly reached a database")

with override_settings(
    MAINTENANCE_MODE=True,
    ALLOWED_HOSTS=["testserver"],
    CACHES={"default": {"BACKEND": "django.core.cache.backends.locmem.LocMemCache"}},
):
    client = APIClient(raise_request_exception=False)
    config = client.get("/api/v1.0/config/")
    chat = client.get("/api/v1.0/chats/")
    print(f"config={config.status_code}, chats={chat.status_code}")
    if config.status_code == 200:
        print("maintenance enabled:", config.json()["maintenance"]["enabled"])
    assert chat.status_code == 503
    assert config.status_code == 200
