@pytest.mark.asyncio
@pytest.mark.parametrize("email", ["person@example.test", None], ids=["email-present", "email-absent"])
@responses.activate
async def test_empty_identity_email_does_not_break_chat(email, agent_model, ui_messages, settings, langfuse_client):
    """The same authorized user action works with and without an optional email."""
    settings.LANGFUSE_ENABLED = True
    responses.add(
        responses.POST,
        "https://langfuse.example.com/api/public/otel/v1/traces",
        json={"success": True},
        status=200,
    )
    user = await sync_to_async(UserFactory)(email=email, allow_conversation_analytics=False)
    conversation = await sync_to_async(ChatConversationFactory)(owner=user)
    service = AIAgentService(conversation, user=user)
    results = []
    with service.conversation_agent.override(model=agent_model):
        async for result in service.stream_data_async(ui_messages):
            results.append(result)
    assert stream_text(results) == "Hello! I'm doing well, thank you for asking."
    print("email absent=", email is None, "answer=", stream_text(results))
