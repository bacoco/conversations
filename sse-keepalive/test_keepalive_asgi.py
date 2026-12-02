"""A controlled scheduling witness for the official asynchronous chat route."""

import asyncio
import json
from unittest.mock import patch

import pytest

from chat.factories import ChatConversationFactory
from chat.vercel_ai_sdk.encoder.encoder import DONE_FRAME


def _sse(frame_type, **payload):
    return f'data: {json.dumps({"type": frame_type, **payload}, separators=(",", ":"))}\n\n'


@pytest.mark.django_db
@pytest.mark.parametrize("release_and_timeout_in_same_pass", [False, True])
def test_keepalive_preserves_asgi_stream_end(
    api_client, monkeypatch, settings, release_and_timeout_in_same_pass
):
    """Use the authenticated HTTP view and its actual async StreamingHttpResponse."""
    monkeypatch.setenv("PYTHON_SERVER_MODE", "async")
    settings.KEEPALIVE_INTERVAL = 1.0
    chat = ChatConversationFactory(model_hrid="default-model")
    api_client.force_login(chat.owner)

    rendered = [
        _sse("start", messageId="m"),
        _sse("text-start", id="t"),
        _sse("text-delta", id="t", delta="final application text"),
        _sse("text-end", id="t"),
        _sse("finish", finishReason="stop", messageMetadata={"co2_impact": 0.1}),
        DONE_FRAME,
    ]
    release = asyncio.Event()
    started = asyncio.Event()
    provider_produced = []
    consumer_received = []

    async def source(*args, **kwargs):
        for frame in rendered[:2]:
            provider_produced.append(frame)
            yield frame
        await release.wait()
        for frame in rendered[2:]:
            provider_produced.append(frame)
            yield frame

    async def consume(response):
        async for frame in response.streaming_content:
            consumer_received.append(frame.decode())
            if len(consumer_received) == 2:
                started.set()

    async def exercise(response):
        loop = asyncio.get_running_loop()
        real_clock = loop.time
        clock = real_clock()
        loop.time = lambda: clock
        try:
            reading = asyncio.create_task(consume(response))
            await started.wait()
            loop.call_later(0.9, release.set)
            clock += 1.05 if release_and_timeout_in_same_pass else 0.95
            await reading
        finally:
            loop.time = real_clock

    with patch("chat.views.conversations.AIAgentService.stream_data_async", source):
        response = api_client.post(
            f"/api/v1.0/chats/{chat.pk}/conversation/",
            {"messages": [{
                "id": "test", "role": "user", "content": "Hello",
                "parts": [{"text": "Hello", "type": "text"}],
            }]},
            format="json",
        )
        assert response.status_code == 200 and response.is_async
        assert response.headers["Content-Type"] == "text/event-stream"
        assert response.headers["x-vercel-ai-ui-message-stream"] == "v1"
        asyncio.run(exercise(response))

    print("SAME_EVENT_LOOP_PASS", release_and_timeout_in_same_pass)
    print("SOURCE", [frame.strip() for frame in provider_produced])
    print("HTTP_STREAM", [frame.strip() for frame in consumer_received])
    assert provider_produced == rendered
    assert consumer_received == rendered
