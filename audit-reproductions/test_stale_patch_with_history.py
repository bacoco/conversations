from unittest.mock import patch

import pytest

from chat.ai_sdk_types import TextUIPart, UIMessage
from chat.factories import ChatConversationFactory, ChatProjectFactory
from chat.models import ChatConversation, ChatProject
from chat.serializers import ChatConversationSerializer
from chat.views.projects import ChatProjectViewSet

pytestmark = pytest.mark.django_db

@pytest.mark.parametrize("kind", ["conversation", "project"])
@pytest.mark.parametrize("delete_during_update", [False, True])
def test_patch_does_not_restore_deleted_object(api_client, kind, delete_during_update):
    if kind == "conversation":
        model, factory, url_part = ChatConversation, ChatConversationFactory, "chats"
        handler, hook = ChatConversationSerializer, "update"

        def interrupt(serializer, instance, attrs):
            model.objects.filter(pk=item.pk).delete()
            return original(serializer, instance, attrs)
    else:
        model, factory, url_part = ChatProject, ChatProjectFactory, "projects"
        handler, hook = ChatProjectViewSet, "perform_update"

        def interrupt(view, serializer):
            model.objects.filter(pk=item.pk).delete()
            return original(view, serializer)

    if kind == "conversation":
        history = UIMessage(
            id="history-message",
            role="user",
            content="Synthetic previous conversation text",
            parts=[TextUIPart(type="text", text="Synthetic previous conversation text")],
        )
        item = factory(messages=[history])
    else:
        item = factory()
    original = getattr(handler, hook)
    api_client.force_login(item.owner)
    url = f"/api/v1.0/{url_part}/{item.pk}/"
    data = {"title": "New title"}
    if delete_during_update:
        with patch.object(handler, hook, interrupt):
            response = api_client.patch(url, data, format="json")
    else:
        response = api_client.patch(url, data, format="json")
    item_title = model.objects.filter(pk=item.pk).values_list("title", flat=True).first()
    print(kind, "delete_during_patch", delete_during_update, "http", response.status_code, "db_title", repr(item_title))
    if kind == "conversation":
        restored = model.objects.filter(pk=item.pk).first()
        print("previous message restored:", bool(restored and restored.messages and restored.messages[0].id == "history-message"))
    assert (response.status_code, item_title) == (
        (404, None) if delete_during_update else (200, "New title")
    )
