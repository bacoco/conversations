"""Delete project attachment rows and clean up their storage."""

import logging

from django.conf import settings
from django.db import transaction
from django.utils.module_loading import import_string

from chat.models import ChatConversationAttachment

logger = logging.getLogger(__name__)


def delete_project_attachment(attachment, *, defer_storage=False):
    """Remove an attachment and its companions, retaining storage until commit if requested."""
    from chat.views.helpers import _bulk_delete_s3_blobs  # noqa: PLC0415

    collection_id = attachment.project.collection_id
    rag_document_id = attachment.rag_document_id
    companions = ChatConversationAttachment.objects.filter(
        project_id=attachment.project_id, conversion_from=attachment.key
    )
    keys = {attachment.key} | set(companions.values_list("key", flat=True))

    def clean_storage():
        if rag_document_id and collection_id:
            try:
                backend = import_string(settings.RAG_DOCUMENT_SEARCH_BACKEND)(
                    collection_id=collection_id
                )
                backend.delete_document(rag_document_id)
            except Exception:  # pylint: disable=broad-except
                logger.exception("Failed to delete RAG document %s", rag_document_id)
        _bulk_delete_s3_blobs(keys)

    if defer_storage:
        transaction.on_commit(clean_storage, robust=True)
    else:
        clean_storage()
    companions.delete()
    attachment.delete()
