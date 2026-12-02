"""A delayed rename must not recreate a successfully deleted project."""

from concurrent.futures import ThreadPoolExecutor
from threading import Event
from unittest.mock import patch

import pytest
from rest_framework.test import APIClient

from chat.factories import ChatProjectFactory
from chat.models import ChatProject

pytestmark = pytest.mark.django_db(transaction=True)


@pytest.mark.parametrize("concurrent_deletion", [False, True])
def test_rename_cannot_restore_deleted_project(api_client, concurrent_deletion):
    project = ChatProjectFactory(title="Original test project")
    api_client.force_login(project.owner)
    rename_client = APIClient()
    rename_client.force_login(project.owner)
    url = f"/api/v1.0/projects/{project.pk}/"
    new_title = "Renamed test project"
    pending_save = Event()
    deletion_finished = Event()
    original_save = ChatProject.save
    observations = {}

    def suspend_update(instance, *args, **kwargs):
        if concurrent_deletion and instance.pk == project.pk and instance.title == new_title:
            pending_save.set()
            assert deletion_finished.wait(timeout=10)
        return original_save(instance, *args, **kwargs)

    def update():
        return rename_client.patch(url, {"title": new_title}, format="json")

    with patch.object(ChatProject, "save", autospec=True, side_effect=suspend_update):
        with ThreadPoolExecutor(max_workers=1) as pool:
            result = pool.submit(update)
            if concurrent_deletion:
                try:
                    assert pending_save.wait(timeout=10)
                    observations["delete"] = api_client.delete(url).status_code
                    observations["before_resume"] = api_client.get(url).status_code
                    assert observations == {"delete": 204, "before_resume": 404}
                finally:
                    deletion_finished.set()
            rename = result.result(timeout=10)

    final = api_client.get(url)
    observations["rename"] = rename.status_code
    observations["final_get"] = final.status_code
    observations["title"] = final.json().get("title")
    print(f"concurrent_deletion={concurrent_deletion}, observations={observations}")
    if concurrent_deletion:
        assert final.status_code == 404
    else:
        assert (rename.status_code, final.status_code, final.json()["title"]) == (200, 200, new_title)
