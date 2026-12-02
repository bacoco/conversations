from unittest.mock import patch

import magic
import pytest
from django.core.files.base import ContentFile
from django.core.files.storage import default_storage
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import override_settings
from kombu.exceptions import OperationalError

from chat import factories, models
from chat.enums import AttachmentIndexState
from chat.malware_detection import conversation_safe_attachment_callback
from chat.tasks import _tabular_output
from core.file_upload.enums import AttachmentStatus

pytestmark = pytest.mark.django_db

CSV = b"category;value\nNorth;33\nSouth;23\n"


@override_settings(STORAGES={
    "default": {"BACKEND": "django.core.files.storage.InMemoryStorage"},
    "staticfiles": {"BACKEND": "django.contrib.staticfiles.storage.StaticFilesStorage"},
})
@pytest.mark.parametrize("backend_upload", [False, True])
def test_same_csv_is_tabular_in_both_upload_modes(api_client, backend_upload):
    assert magic.Magic(mime=True).from_buffer(CSV) == "text/plain", "fixture needs MIME inference"
    conversation = factories.ChatConversationFactory()
    api_client.force_login(conversation.owner)
    url = f"/api/v1.0/chats/{conversation.pk}/attachments/"
    with patch("chat.views.attachments.malware_detection.analyse_file"):
        if backend_upload:
            upload = SimpleUploadedFile("sales.csv", CSV, content_type="text/csv")
            response = api_client.post(url + "backend-upload/", {"file": upload}, format="multipart")
            assert response.status_code == 201
            attachment = models.ChatConversationAttachment.objects.get(pk=response.json()["id"])
        else:
            attachment = factories.ChatConversationAttachmentFactory(
                conversation=conversation, file_name="sales.csv", upload_state=AttachmentStatus.PENDING,
            )
            assert default_storage.save(attachment.key, ContentFile(CSV)) == attachment.key
            response = api_client.post(f"{url}{attachment.pk}/upload-ended/")
            assert response.status_code == 200
    conversation_safe_attachment_callback(attachment.key, conversation_id=conversation.pk)
    attachment.refresh_from_db()
    try:
        table_output = _tabular_output(str(conversation.pk), None)
    except Exception as exc:
        table_output = (type(exc).__name__, str(exc))
    print("backend_upload=", backend_upload, "http=", response.status_code,
          "type=", attachment.content_type, "rows=", table_output)
    assert attachment.content_type == "text/csv"
    assert isinstance(table_output[0], bool) and table_output[0]
    assert "sales" in table_output[1]


def test_reindex_remains_retryable_after_broker_error(api_client):
    attachment = factories.ChatProjectAttachmentFactory(
        content_type="application/pdf", upload_state=AttachmentStatus.READY,
        index_state=AttachmentIndexState.FAILED, processing_error="previous indexing error",
    )
    api_client.force_login(attachment.project.owner)
    api_client.raise_request_exception = False
    url = f"/api/v1.0/projects/{attachment.project.pk}/attachments/{attachment.pk}/reindex/"
    with patch("chat.views.attachments.index_project_attachment_task.delay",
               side_effect=[OperationalError("synthetic broker interruption"), None]) as dispatch:
        first = api_client.post(url)
        attachment.refresh_from_db()
        state_after_error = attachment.index_state
        second = api_client.post(url)
        attachment.refresh_from_db()
        final_state = attachment.index_state
    print("reindex", first.status_code, state_after_error, second.status_code, final_state, "enqueue_calls", dispatch.call_count)
    assert first.status_code >= 500
    assert (state_after_error, second.status_code, final_state, dispatch.call_count) == (
        AttachmentIndexState.FAILED, 200, AttachmentIndexState.INDEXING, 2,
    )


def test_reindex_normal_success(api_client):
    attachment = factories.ChatProjectAttachmentFactory(
        content_type="application/pdf", upload_state=AttachmentStatus.READY,
        index_state=AttachmentIndexState.FAILED,
    )
    api_client.force_login(attachment.project.owner)
    url = f"/api/v1.0/projects/{attachment.project.pk}/attachments/{attachment.pk}/reindex/"
    with patch("chat.views.attachments.index_project_attachment_task.delay") as dispatch:
        response = api_client.post(url)
    attachment.refresh_from_db()
    print("reindex ordinary", response.status_code, attachment.index_state, "enqueue_calls", dispatch.call_count)
    assert (response.status_code, attachment.index_state, dispatch.call_count) == (
        200, AttachmentIndexState.INDEXING, 1,
    )
