# DINUM issue #1074 reproduction

Copy the harness into the checkout's `src/backend`. Run against a disposable configured test database and Redis from `src/backend`:

```sh
python -m pytest -p no:cacheprovider --tb=short -r A -s test_keepalive_asgi.py
```

The test drives the normal Django API as the conversation owner. Its source frames are synthetic, and it controls the async event-loop clock so the two schedules are deterministic.

`results.txt` records the failure on DINUM v0.0.31 and the matching results after applying the reviewed code. The amended PR commit adds only the changelog.
