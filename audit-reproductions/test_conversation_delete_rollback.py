from unittest.mock import patch

import pytest
from django.core.files.base import ContentFile
from django.core.files.storage import default_storage

from chat.factories import ChatConversationAttachmentFactory, ChatConversationFactory
from chat.models import ChatConversation

pytestmark = pytest.mark.django_db


@pytest.fixture(scope="module", autouse=True)
def object_storage():
    default_storage.connection.meta.client.create_bucket(Bucket=default_storage.bucket_name)


@pytest.mark.parametrize("fail_at_final_delete", [False, True])
def test_conversation_delete_preserves_data_if_it_fails(api_client, fail_at_final_delete):
    conversation = ChatConversationFactory()
    attachment = ChatConversationAttachmentFactory(
        conversation=conversation, uploaded_by=conversation.owner
    )
    contents = b"synthetic file for deletion regression"
    assert default_storage.save(attachment.key, ContentFile(contents)) == attachment.key
    with default_storage.open(attachment.key, "rb") as stream:
        assert stream.read() == contents
    api_client.force_login(conversation.owner)
    api_client.raise_request_exception = False
    url = f"/api/v1.0/chats/{conversation.pk}/"
    if fail_at_final_delete:
        with patch.object(ChatConversation, "delete", side_effect=RuntimeError("controlled failure")):
            response = api_client.delete(url)
    else:
        response = api_client.delete(url)

    state = (
        response.status_code,
        ChatConversation.objects.filter(pk=conversation.pk).exists(),
        conversation.attachments.filter(pk=attachment.pk).exists(),
        default_storage.exists(attachment.key),
    )
    print("chat (status, conversation remains, attachment remains, object remains):", state)
    if fail_at_final_delete:
        assert state == (500, True, True, True)
    else:
        assert state == (204, False, False, False)
