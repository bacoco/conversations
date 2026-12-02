# DINUM v0.0.31 audit reproductions

These harnesses use synthetic data. They were run against the official Git revision `3fb6a8d5b89434a7a126c2d38edf2ecf21bc0e66` in disposable local environments. An assertion failing on this version reproduces the reported behavior.

Copy each standalone test to `src/backend` and run the relevant file with `python -m pytest -p no:cacheprovider --tb=short -r A -s FILE` using the normal test settings. The pair of deletion tests also need an available local S3-compatible service with a fresh bucket; the test fixture creates it.

| Issue | Harness |
| --- | --- |
| [#1051](https://github.com/suitenumerique/conversations/issues/1051) | `test_project_delete_rollback.py` |
| [#1052](https://github.com/suitenumerique/conversations/issues/1052) | `test_forced_maintenance.py`; the singleton lookups simulate a database error. |
| [#1053](https://github.com/suitenumerique/conversations/issues/1053) | Put `test_concurrent_title.py` in `chat/tests/views/chat/conversations/` to use the normal streaming fixtures. |
| [#1055](https://github.com/suitenumerique/conversations/issues/1055) | `test_conversation_delete_rollback.py` |
| [#1056](https://github.com/suitenumerique/conversations/issues/1056) | Append `langfuse_optional_email.inc` to `chat/tests/clients/pydantic_ai/test_langfuse_tracing.py`; run that file with `-k empty_identity_email`. |
| [#1057](https://github.com/suitenumerique/conversations/issues/1057) | Run `test_attachment_regressions.py` with `-k reindex`. |
| [#1059](https://github.com/suitenumerique/conversations/issues/1059) | Run `test_attachment_regressions.py` with `-k same_csv_is_tabular_in_both_upload_modes`. |
| [#1064](https://github.com/suitenumerique/conversations/issues/1064) | `test_project_resurrection.py` orders two real requests; `test_stale_patch.py` injects the ordering at the update boundary for projects and conversations. |

For the report on cache key collisions, the regression is part of [PR #1077](https://github.com/suitenumerique/conversations/pull/1077). The streaming harness and terminal captures are also [available](../sse-keepalive/).

For #1052, `check_maintenance_closed_port.py` is a standalone Django check for an application container. Mount that revision's backend source at `/audit`, set the standard test environment including `DJANGO_CONFIGURATION=Test`, `DJANGO_SETTINGS_MODULE=conversations.settings`, `DB_HOST=127.0.0.1`, and `DB_PORT=1`, and run the script with the container network disabled. It first verifies that it cannot connect to PostgreSQL, then runs the actual configuration and chat API requests.
