"""ViewSet for managing chat projects."""

from django.conf import settings
from django.db import transaction
from django.db.models import Prefetch
from django.shortcuts import get_object_or_404
from django.utils.module_loading import import_string

import structlog
from rest_framework import filters, permissions, viewsets

from core.analytics import capture_event
from core.api.viewsets import Pagination

from chat import models, serializers
from chat.rate_limiting import ProjectCreateDailyThrottle, ProjectCreateHourlyThrottle
from chat.views.filters import TitleSearchFilter
from chat.views.helpers import _bulk_delete_s3_blobs

logger = structlog.get_logger(__name__)


class ChatProjectViewSet(viewsets.ModelViewSet):  # pylint: disable=too-many-ancestors
    """ViewSet for managing projects."""

    pagination_class = Pagination
    permission_classes = [permissions.IsAuthenticated]
    ordering = ["title"]
    ordering_fields = ["title", "created_at", "updated_at"]
    queryset = models.ChatProject.objects
    serializer_class = serializers.ChatProjectSerializer
    filter_backends = [filters.OrderingFilter, TitleSearchFilter]

    def get_queryset(self):
        """Return the queryset for the projects."""

        conversations_prefetch = Prefetch(  # Prefetch conversations ordered by most recent first
            "conversations",
            queryset=models.ChatConversation.objects.order_by("-created_at"),
        )
        return (
            self.queryset.filter(owner=self.request.user).prefetch_related(conversations_prefetch)
            if self.request.user.is_authenticated
            else self.queryset.none()
        )

    def get_throttles(self):
        """Bound project creation with an hourly and a daily rate, per user."""
        if self.action == "create":
            return [ProjectCreateHourlyThrottle(), ProjectCreateDailyThrottle()]
        return super().get_throttles()

    @staticmethod
    def _event_properties(project):
        """Describe a project for analytics, without leaking its title."""
        return {
            "id": str(project.pk),
            "icon": project.icon,
            "color": project.color,
            "has_instructions": bool(project.llm_instructions),
        }

    def _capture(self, event, project):
        """Report a project lifecycle event, without leaking the project title."""
        capture_event(event, self.request.user.pk, properties=self._event_properties(project))

    def perform_create(self, serializer):
        """Create the project, then report it."""
        project = serializer.save()
        self._capture("project_created", project)

    def perform_update(self, serializer):
        """Update the project, then report it."""
        with transaction.atomic():
            serializer.instance = self._get_project_for_update(serializer.instance.pk)
            project = serializer.save()
        self._capture("project_updated", project)

    def _get_project_for_update(self, pk):
        return get_object_or_404(
            models.ChatProject.objects.select_for_update(),
            pk=pk,
            owner=self.request.user,
        )

    @transaction.atomic
    def perform_destroy(self, instance):
        """Lock the project against new conversations and clear its data on commit."""
        instance = self._get_project_for_update(instance.pk)
        conversations = instance.conversations.all()
        collection_ids = [
            instance.collection_id,
            *conversations.select_for_update().values_list("collection_id", flat=True),
        ]
        attachment_keys = set(instance.attachments.values_list("key", flat=True)) | set(
            models.ChatConversationAttachment.objects.filter(
                conversation__project=instance
            ).values_list("key", flat=True)
        )

        properties = self._event_properties(instance)
        # The FK uses SET_NULL in other contexts. This action explicitly deletes the chats.
        conversations.delete()
        instance.delete()
        transaction.on_commit(
            lambda: self._after_project_delete(collection_ids, attachment_keys, properties)
        )

    def _after_project_delete(self, collection_ids, attachment_keys, properties):
        for collection_id in filter(None, collection_ids):
            try:
                backend_class = import_string(settings.RAG_DOCUMENT_SEARCH_BACKEND)
                backend_class(collection_id=collection_id).delete_collection(
                    session=self.request.session,
                )
            except Exception:  # pylint: disable=broad-except
                logger.exception(
                    "rag_collection_delete_failed",
                    collection_id=collection_id,
                    project_id=properties["id"],
                )
        _bulk_delete_s3_blobs(attachment_keys)
        capture_event("project_deleted", self.request.user.pk, properties=properties)
