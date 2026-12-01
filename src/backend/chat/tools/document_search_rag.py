"""Tool to perform a document search using Albert RAG API."""

from django.conf import settings
from django.db.models import Q
from django.utils.module_loading import import_string

from pydantic_ai import Agent, RunContext, RunUsage
from pydantic_ai.exceptions import ModelRetry
from pydantic_ai.messages import ToolReturn

from core.file_upload.enums import AttachmentStatus

from chat.constants import TEXT_MIME_PREFIX
from chat.tools.descriptions import (
    DOCUMENT_SEARCH_RAG_SYSTEM_PROMPT,
    DOCUMENT_SEARCH_RAG_TOOL_DESCRIPTION,
)
from chat.tools.utils import resolve_attachment_by_id


def add_document_rag_search_tool(agent: Agent) -> None:
    """Add the document RAG tool to an existing agent."""

    @agent.tool(description=DOCUMENT_SEARCH_RAG_TOOL_DESCRIPTION)
    async def document_search_rag(
        ctx: RunContext,
        query: str,
        document_id: str | None = None,
    ) -> ToolReturn:
        # pylint: disable=line-too-long
        """
        Search indexed documents using the configured RAG backend.

        Searches the conversation's own collection and, when the conversation
        belongs to a project, the project's collection (read-only) so files
        shared at the project level are visible to every conversation in it.

        When ``document_id`` is provided, the search is scoped to a single
        attachment - resolved against this conversation's text attachments
        and, when applicable, the parent project's text attachments.

        Args:
            ctx (RunContext): The run context containing the conversation.
            query (str): The query to search the documents for.
            document_id (str | None): Optional document filter, attachment UUID from context.

        Examples:
        user : "Based on the report, what is the deadline?"
        query : "what is the deadline?"
        document_id : id_from_context
        """
        # pylint: enable=line-too-long
        document_store_backend = import_string(settings.RAG_DOCUMENT_SEARCH_BACKEND)

        conversation = ctx.deps.conversation
        project = getattr(conversation, "project", None)
        collection_id = conversation.collection_id
        read_only_collection_id = (
            [project.collection_id] if project and project.collection_id else None
        )
        document_name = None
        rag_document_id = None
        if document_id is not None:
            scopes = (conversation, project) if project is not None else (conversation,)
            attachments = [
                attachment
                for scope in scopes
                async for attachment in scope.attachments.filter(
                    content_type__startswith=TEXT_MIME_PREFIX,
                    upload_state=AttachmentStatus.READY,
                )
            ]
            selected = resolve_attachment_by_id(attachments, document_id)
            scope = project if selected.project_id else conversation
            collection_id = scope.collection_id
            read_only_collection_id = None
            if not collection_id:
                raise ModelRetry("The requested document is not indexed.")

            ready_attachments = scope.attachments.filter(upload_state=AttachmentStatus.READY)
            document_name = selected.file_name
            rag_document_id = selected.rag_document_id
            if selected.conversion_from:
                document_name = document_name.removesuffix(".md")
                if not rag_document_id:
                    original = ready_attachments.filter(
                        Q(conversion_from__isnull=True) | Q(conversion_from=""),
                        key=selected.conversion_from,
                        rag_document_id__isnull=False,
                    ).exclude(rag_document_id="")
                    rag_document_id = await original.values_list(
                        "rag_document_id", flat=True
                    ).afirst()

            if not rag_document_id:
                # Older indexes only have names. Keep this fallback within the
                # selected collection and only when its name identifies one file.
                same_name = Q(file_name=document_name) | (
                    Q(file_name=f"{document_name}.md", conversion_from__isnull=False)
                    & ~Q(conversion_from="")
                )
                if (
                    await ready_attachments.filter(same_name)
                    .exclude(Q(pk=selected.pk) | Q(key=selected.conversion_from))
                    .aexists()
                ):
                    raise ModelRetry("The requested document cannot be distinguished by name.")

        document_store = document_store_backend(
            collection_id,
            read_only_collection_id=read_only_collection_id,
        )

        rag_results = await document_store.asearch(
            query,
            session=ctx.deps.session,
            document_name=document_name,
            document_id=rag_document_id,
        )

        ctx.usage += RunUsage(
            input_tokens=rag_results.usage.prompt_tokens,
            output_tokens=rag_results.usage.completion_tokens,
        )

        if document_id is not None and not rag_results.data:
            raise ModelRetry(
                f"No results found in document filtered by document_id={document_id!r}. "
                "If the user's question was not specific to this document, retry "
                "document_search_rag with the same query but WITHOUT document_id to "
                "search across the full collection. In that case, your final answer "
                "to the user MUST explicitly state that the targeted document did "
                "not contain the requested information and that you broadened the "
                "search to the full collection. "
                "If the question was specific to this document, do not retry - "
                "inform the user that this document does not contain the requested "
                "information."
            )

        return ToolReturn(
            return_value=rag_results.data,
            content="",
            metadata={"sources": {result.url for result in rag_results.data}},
        )

    @agent.instructions
    def document_rag_instructions() -> str:
        """Dynamic system prompt function to add RAG instructions if any."""
        return DOCUMENT_SEARCH_RAG_SYSTEM_PROMPT
