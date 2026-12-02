"""Unit tests for AIAgentService._parse_input_documents."""
# pylint: disable=protected-access

from io import BytesIO
from unittest.mock import MagicMock, patch

from django.core.files.storage import default_storage

import pytest
from asgiref.sync import sync_to_async
from celery.exceptions import TimeoutError as CeleryTimeoutError
from pydantic_ai.messages import DocumentUrl

from core.file_upload.enums import AttachmentStatus

from chat.clients.pydantic_ai import DOCUMENT_URL_PREFIX, AIAgentService
from chat.enums import CollectionIndexState
from chat.factories import ChatConversationAttachmentFactory, ChatConversationFactory

pytestmark = pytest.mark.django_db(transaction=True)


@pytest.fixture(autouse=True, name="base_settings")
def base_settings_fixture(settings):
    """Minimum settings to instantiate AIAgentService."""
    settings.AI_BASE_URL = "https://api.llm.com/v1/"
    settings.AI_API_KEY = "test-key"
    settings.AI_MODEL = "model-123"
    settings.AI_AGENT_INSTRUCTIONS = "You are a helpful assistant"
    settings.AI_AGENT_TOOLS = []


def _mock_backend_class():
    """Backend class mock whose instance reports an already-created collection.

    The parse + store no longer runs through this backend (it moved to the Celery
    task); the web coroutine only uses it to decide whether to create a collection.
    """

    store = MagicMock()
    store.collection_id = "col-existing"
    return MagicMock(return_value=store)


def _mock_parse_task(rag_document_id, companion_key=None):
    """Mock the parse task so `.delay(...).get()` returns a fixed parse result."""
    task = MagicMock()
    async_result = MagicMock()
    async_result.get.return_value = (companion_key, rag_document_id)
    task.delay.return_value = async_result
    return task


def _mock_failing_parse_task(exception):
    """Mock the parse task so `.delay(...).get()` raises."""
    task = MagicMock()
    async_result = MagicMock()
    async_result.get.side_effect = exception
    task.delay.return_value = async_result
    return task


async def _stored_document(conversation, state=AttachmentStatus.READY):
    attachment = await sync_to_async(ChatConversationAttachmentFactory)(
        conversation=conversation,
        uploaded_by=conversation.owner,
        file_name="fixture.txt",
        content_type="text/plain",
        upload_state=state,
    )
    return DocumentUrl(url=f"{DOCUMENT_URL_PREFIX}{attachment.key}", media_type="text/plain")


@pytest.mark.asyncio
@pytest.mark.parametrize("state", [AttachmentStatus.PENDING, AttachmentStatus.ANALYZING])
async def test_parse_waits_for_a_ready_attachment_before_queueing(state):
    conversation = await sync_to_async(ChatConversationFactory)(collection_id="col-1")
    service = AIAgentService(conversation, user=conversation.owner)
    document = await _stored_document(conversation, state)
    with (
        patch("chat.clients.pydantic_ai.document_store_backend", _mock_backend_class()),
        patch(
            "chat.clients.pydantic_ai.index_conversation_document_task",
            _mock_parse_task("doc-42"),
        ) as task,
        pytest.raises(ValueError, match="not ready"),
    ):
        await service._parse_input_documents([document])
    task.delay.assert_not_called()


@pytest.mark.asyncio
async def test_index_state_set_to_indexed_when_rag_document_id_returned():
    """index_state is saved as INDEXED when at least one document is successfully indexed."""
    conversation = await sync_to_async(ChatConversationFactory)(collection_id="col-1")
    service = AIAgentService(conversation, user=conversation.owner)

    document = await _stored_document(conversation)
    with (
        patch("chat.clients.pydantic_ai.document_store_backend", _mock_backend_class()),
        patch(
            "chat.clients.pydantic_ai.index_conversation_document_task",
            _mock_parse_task("doc-42"),
        ),
    ):
        await service._parse_input_documents([document])

    await conversation.arefresh_from_db()
    assert conversation.index_state == CollectionIndexState.INDEXED


@pytest.mark.asyncio
async def test_index_state_not_saved_when_rag_document_id_is_none():
    """index_state must not change when the parse task returns no rag_document_id."""
    conversation = await sync_to_async(ChatConversationFactory)(
        collection_id="col-1",
        index_state=CollectionIndexState.DEINDEXED,
    )
    service = AIAgentService(conversation, user=conversation.owner)

    document = await _stored_document(conversation)
    with (
        patch("chat.clients.pydantic_ai.document_store_backend", _mock_backend_class()),
        patch(
            "chat.clients.pydantic_ai.index_conversation_document_task",
            _mock_parse_task(None),
        ),
    ):
        await service._parse_input_documents([document])

    await conversation.arefresh_from_db()
    assert conversation.index_state == CollectionIndexState.DEINDEXED


@pytest.mark.asyncio
async def test_result_is_forgotten_when_parse_task_fails():
    """The result payload is dropped from the result backend even when the task fails.

    Otherwise the task result would linger in the result backend until
    `result_expires`.
    """
    conversation = await sync_to_async(ChatConversationFactory)(collection_id="col-1")
    service = AIAgentService(conversation, user=conversation.owner)

    document = await _stored_document(conversation)
    task = _mock_failing_parse_task(RuntimeError("parse exploded"))
    with (
        patch("chat.clients.pydantic_ai.document_store_backend", _mock_backend_class()),
        patch("chat.clients.pydantic_ai.index_conversation_document_task", task),
        pytest.raises(RuntimeError, match="parse exploded"),
    ):
        await service._parse_input_documents([document])

    task.delay.return_value.forget.assert_called_once()


@pytest.mark.asyncio
async def test_task_is_revoked_when_result_wait_times_out():
    """A result-wait timeout revokes the task so a still-queued parse never runs.

    Without the revoke, a task stuck in the queue would execute after the user
    already saw the turn fail, storing chunks nothing references.
    """
    conversation = await sync_to_async(ChatConversationFactory)(collection_id="col-1")
    service = AIAgentService(conversation, user=conversation.owner)

    document = await _stored_document(conversation)
    task = _mock_failing_parse_task(CeleryTimeoutError("result wait timed out"))
    with (
        patch("chat.clients.pydantic_ai.document_store_backend", _mock_backend_class()),
        patch("chat.clients.pydantic_ai.index_conversation_document_task", task),
        pytest.raises(CeleryTimeoutError, match="result wait timed out"),
    ):
        await service._parse_input_documents([document])

    task.delay.return_value.revoke.assert_called_once()
    task.delay.return_value.forget.assert_called_once()


@pytest.mark.asyncio
async def test_ready_attachment_is_only_queued_once_when_used_again():
    conversation = await sync_to_async(ChatConversationFactory)(collection_id="col-1")
    service = AIAgentService(conversation, user=conversation.owner)
    document = await _stored_document(conversation)
    with (
        patch("chat.clients.pydantic_ai.document_store_backend", _mock_backend_class()),
        patch(
            "chat.clients.pydantic_ai.index_conversation_document_task",
            _mock_parse_task("doc-42"),
        ) as task,
    ):
        await service._parse_input_documents([document])
        await service._parse_input_documents([document])
    task.delay.assert_called_once()


@pytest.mark.asyncio
async def test_parsing_preserves_the_original_and_stores_a_separate_markdown_companion():
    conversation = await sync_to_async(ChatConversationFactory)(collection_id="col-1")
    service = AIAgentService(conversation, user=conversation.owner)
    attachment = await sync_to_async(ChatConversationAttachmentFactory)(
        conversation=conversation,
        uploaded_by=conversation.owner,
        file_name="fixture.pdf",
        content_type="application/pdf",
        upload_state=AttachmentStatus.READY,
    )
    original = b"%PDF-1.7 synthetic original bytes"
    await sync_to_async(default_storage.save)(attachment.key, BytesIO(original))
    companion_key = await sync_to_async(default_storage.save)(
        f"{attachment.key}.md", BytesIO(b"parsed content")
    )
    document = DocumentUrl(
        url=f"{DOCUMENT_URL_PREFIX}{attachment.key}", media_type="application/pdf"
    )
    with (
        patch("chat.clients.pydantic_ai.document_store_backend", _mock_backend_class()),
        patch(
            "chat.clients.pydantic_ai.index_conversation_document_task",
            _mock_parse_task("doc-42", companion_key=companion_key),
        ),
    ):
        await service._parse_input_documents([document])

    companion = await conversation.attachments.aget(conversion_from=attachment.key)
    assert companion.key != attachment.key

    def read(key):
        with default_storage.open(key, "rb") as stored:
            return stored.read()

    assert await sync_to_async(read)(attachment.key) == original
    assert await sync_to_async(read)(companion.key) == b"parsed content"
