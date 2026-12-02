"""Regression tests for turns prepared from concurrent conversation snapshots."""

from unittest.mock import AsyncMock, patch

from django.utils import timezone

import pytest
from asgiref.sync import sync_to_async
from pydantic_ai.messages import ModelRequest, ModelResponse, TextPart, UserPromptPart

from chat.clients.pydantic_ai import AIAgentService
from chat.clients.schema import ImagePostRunActions
from chat.factories import ChatConversationFactory
from chat.models import ChatConversation
from chat.turn.usage import AgentUsage

pytestmark = [pytest.mark.asyncio, pytest.mark.django_db(transaction=True)]


async def _finish(service, request_id):
    service._incoming_message_id = request_id
    service._model_response_message_id = f"answer-{request_id}"
    messages = [
        ModelRequest(parts=[UserPromptPart(content=[f"question {request_id}"])]),
        ModelResponse(parts=[TextPart(content=f"answer {request_id}")]),
    ]
    with (
        patch.object(service, "_agent_stop_streaming", new=AsyncMock()),
        patch("chat.turn.usage.record_and_compute_cooldown", return_value=0),
    ):
        return [
            event
            async for event in service._finalize_conversation(
                messages,
                "sample answer",
                AgentUsage(prompt_tokens=2, completion_tokens=1),
                [],
                ImagePostRunActions(),
            )
        ]


async def test_finalizing_stale_turn_keeps_both_turns_and_their_usage(settings):
    settings.AUTO_TITLE_AFTER_USER_MESSAGES = 99
    conversation = await sync_to_async(ChatConversationFactory)()
    stale = await ChatConversation.objects.aget(pk=conversation.pk)
    user = conversation.owner
    await _finish(AIAgentService(conversation, user=user), "one")
    await _finish(AIAgentService(stale, user=user), "two")
    await conversation.arefresh_from_db()

    assert [message.id for message in conversation.messages] == [
        "one",
        "answer-one",
        "two",
        "answer-two",
    ]
    assert len(conversation.pydantic_messages) == 4
    assert conversation.agent_usage["promptTokens"] == 4


async def test_title_and_summary_updated_during_generation_are_preserved(settings):
    settings.AUTO_TITLE_AFTER_USER_MESSAGES = 1
    conversation = await sync_to_async(ChatConversationFactory)()
    service = AIAgentService(conversation, user=conversation.owner)

    async def generate_title(_conversation, _language):
        await ChatConversation.objects.filter(pk=conversation.pk).aupdate(
            title="Chosen title",
            title_set_by_user_at=timezone.now(),
            history_summary="Latest summary",
            history_summary_checkpoint=2,
        )
        return "Suggested title"

    with patch("chat.turn.persistence.generate_title", side_effect=generate_title):
        await _finish(service, "one")
    await conversation.arefresh_from_db()

    assert conversation.title == "Chosen title"
    assert conversation.history_summary == "Latest summary"
    assert conversation.history_summary_checkpoint == 2
