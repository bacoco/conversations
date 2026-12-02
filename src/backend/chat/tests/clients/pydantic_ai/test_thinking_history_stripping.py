"""Tests for ThinkingPart stripping based on model profile in AIAgentService."""

# pylint: disable=protected-access
import json
from unittest.mock import MagicMock, PropertyMock, patch

import pytest
from asgiref.sync import sync_to_async
from pydantic_ai.messages import (
    ImageUrl,
    ModelMessagesTypeAdapter,
    ModelRequest,
    ModelResponse,
    TextPart,
    ThinkingPart,
    UserPromptPart,
)

from core.file_upload.enums import AttachmentStatus
from chat.ai_sdk_types import TextUIPart, UIMessage
from chat.clients.pydantic_ai import AIAgentService
from chat.factories import ChatConversationFactory
from chat.turn.prompt import strip_thinking_parts

from chat.ai_sdk_types import FileUIPart, TextUIPart, UIMessage
from chat.clients.pydantic_ai import AIAgentService, _strip_thinking_parts
from chat.factories import ChatConversationAttachmentFactory, ChatConversationFactory

# The async ORM uses a separate connection that needs transactional cleanup.
pytestmark = pytest.mark.django_db(transaction=True)


def _response(*parts):
    """Helper to build a ModelResponse with given parts."""
    return ModelResponse(parts=list(parts))


def _request(*parts):
    """Helper to build a ModelRequest with given parts."""
    return ModelRequest(parts=list(parts))


@pytest.mark.parametrize(
    ("parts_in", "expected_parts"),
    [
        # strips ThinkingPart from a mixed response
        (
            [ThinkingPart(content="thinking..."), TextPart(content="answer")],
            [TextPart(content="answer")],
        ),
        # leaves response untouched when no ThinkingPart present
        (
            [TextPart(content="answer")],
            [TextPart(content="answer")],
        ),
        # strips ThinkingPart-only response, leaving empty parts list
        (
            [ThinkingPart(content="thinking...")],
            [],
        ),
    ],
    ids=["mixed_thinking_and_text", "text_only_unchanged", "thinking_only_emptied"],
)
def test_strip_thinking_parts(parts_in, expected_parts):
    """ThinkingPart is removed from ModelResponse; non-thinking parts are preserved."""
    result = strip_thinking_parts([_response(*parts_in)])
    assert list(result[0].parts) == expected_parts


def test_strip_thinking_parts_mixed_history():
    """Only ModelResponse messages with ThinkingPart are modified; others are untouched."""
    request = _request(UserPromptPart(content="hello"))
    response_with_thinking = _response(
        ThinkingPart(content="thinking..."), TextPart(content="answer")
    )
    response_without_thinking = _response(TextPart(content="follow-up"))

    result = strip_thinking_parts([request, response_with_thinking, response_without_thinking])

    assert result[0] is request
    assert list(result[1].parts) == [TextPart(content="answer")]
    assert result[2] is response_without_thinking


def _pydantic_messages_with_thinking():
    """Return pydantic_messages JSON with a ModelResponse containing a ThinkingPart."""
    messages = [
        ModelResponse(parts=[ThinkingPart(content="let me think"), TextPart(content="answer")])
    ]
    return json.loads(ModelMessagesTypeAdapter.dump_json(messages).decode())


def _mock_infer_model_profile(supports_thinking: bool):
    mock_model_profile = MagicMock()
    mock_model_profile.supports_thinking = supports_thinking
    return mock_model_profile


@pytest.mark.asyncio
async def test_thinking_parts_stripped_when_model_does_not_support_thinking():
    """When model profile.supports_thinking is False, ThinkingPart is removed from history."""
    conversation = await sync_to_async(ChatConversationFactory)(
        pydantic_messages=_pydantic_messages_with_thinking()
    )
    service = AIAgentService(conversation, user=conversation.owner)
    ui_message = UIMessage(
        id="msg-1", role="user", content="Hello", parts=[TextUIPart(type="text", text="Hello")]
    )

    with (
        patch(
            "chat.turn.prompt.infer_model_profile",
            return_value=_mock_infer_model_profile(supports_thinking=False),
        ),
        patch("chat.turn.prompt.update_history_local_urls", side_effect=lambda _conv, h: h),
    ):
        history = (await service._prepare_agent_run([ui_message])).history

    assert len(history) == 1
    assert isinstance(history[0], ModelResponse)
    assert not any(isinstance(p, ThinkingPart) for p in history[0].parts)
    assert any(isinstance(p, TextPart) for p in history[0].parts)


@pytest.mark.asyncio
async def test_thinking_parts_kept_when_model_supports_thinking():
    """When model profile.supports_thinking is True, ThinkingPart is preserved in history."""
    conversation = await sync_to_async(ChatConversationFactory)(
        pydantic_messages=_pydantic_messages_with_thinking()
    )
    service = AIAgentService(conversation, user=conversation.owner)
    ui_message = UIMessage(
        id="msg-1", role="user", content="Hello", parts=[TextUIPart(type="text", text="Hello")]
    )

    model_class = type(service.conversation_agent.model)
    with (
        patch.object(
            model_class,
            "profile",
            new_callable=PropertyMock,
            return_value=MagicMock(supports_thinking=True),
        ),
        patch("chat.turn.prompt.update_history_local_urls", side_effect=lambda _conv, h: h),
    ):
        history = (await service._prepare_agent_run([ui_message])).history

    assert len(history) == 1
    assert isinstance(history[0], ModelResponse)
    assert any(isinstance(p, ThinkingPart) for p in history[0].parts)


@pytest.mark.asyncio
async def test_prepared_model_media_only_signs_ready_conversation_images():
    conversation = await sync_to_async(ChatConversationFactory)()
    ready, pending = [
        await sync_to_async(ChatConversationAttachmentFactory)(
            conversation=conversation,
            uploaded_by=conversation.owner,
            file_name="fixture.png",
            content_type="image/png",
            upload_state=state,
        )
        for state in (AttachmentStatus.READY, AttachmentStatus.PENDING)
    ]
    parts = [
        FileUIPart(
            type="file",
            url=f"/media-key/{attachment.key}",
            mediaType="image/png",
            filename=attachment.file_name,
        )
        for attachment in (ready, pending)
    ]
    archive = [
        ModelRequest(parts=[UserPromptPart(content=["Older sample", ImageUrl(url=parts[1].url)])])
    ]
    conversation.pydantic_messages = json.loads(
        ModelMessagesTypeAdapter.dump_json(archive).decode()
    )
    message = UIMessage(
        id="fixture",
        role="user",
        parts=[TextUIPart(type="text", text="Describe this sample"), *parts],
    )
    service = AIAgentService(conversation, user=conversation.owner)

    with patch(
        "chat.agents.local_media_url_processors._get_file_url_for_llm",
        return_value="https://files.example.test/ready",
    ) as authorize:
        _, images, _, _, _, history, _ = await service._prepare_agent_run([message])

    assert [part.url for part in images] == ["https://files.example.test/ready"]
    assert history[0].parts[0].content == ["Older sample"]
    assert authorize.call_count == 1
    assert authorize.call_args.args[0] == ready.key
