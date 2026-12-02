from unittest.mock import patch

import pytest
from django.core.files.base import ContentFile
from django.core.files.storage import default_storage

from chat.factories import ChatConversationAttachmentFactory, ChatProjectFactory
from chat.models import ChatConversation, ChatProject

pytestmark = pytest.mark.django_db


@pytest.fixture(scope="module", autouse=True)
def object_storage():
    default_storage.connection.meta.client.create_bucket(Bucket=default_storage.bucket_name)


@pytest.mark.parametrize("fail_at_final_delete", [False, True])
def test_project_delete_preserves_data_if_it_fails(api_client, fail_at_final_delete):
    project = ChatProjectFactory(number_of_conversations=1)
    conversation = project.conversations.get()
    attachment = ChatConversationAttachmentFactory(
        conversation=conversation, uploaded_by=project.owner
    )
    contents = b"synthetic file for deletion regression"
    assert default_storage.save(attachment.key, ContentFile(contents)) == attachment.key
    with default_storage.open(attachment.key, "rb") as stream:
        assert stream.read() == contents
    api_client.force_login(project.owner)
    api_client.raise_request_exception = False
    url = f"/api/v1.0/projects/{project.pk}/"
    if fail_at_final_delete:
        with patch.object(ChatProject, "delete", side_effect=RuntimeError("controlled failure")):
            response = api_client.delete(url)
    else:
        response = api_client.delete(url)

    state = (
        response.status_code,
        ChatProject.objects.filter(pk=project.pk).exists(),
        ChatConversation.objects.filter(pk=conversation.pk, project=project).exists(),
        conversation.attachments.filter(pk=attachment.pk).exists(),
        default_storage.exists(attachment.key),
    )
    print("project (status, project remains, conversation remains, attachment remains, object remains):", state)
    if fail_at_final_delete:
        assert state == (500, True, True, True, True)
    else:
        assert state == (204, False, False, False, False)
