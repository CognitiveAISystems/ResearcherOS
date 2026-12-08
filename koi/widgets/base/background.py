"""Dispatch optional widget callbacks in the existing agent worker."""
import logging
import time
from koi.widgets.base.registry import list_widgets
from koi.widgets.base.runner import _load_widget_backend

_last_poll = 0.0


def poll_widgets():
    global _last_poll
    if time.monotonic() - _last_poll < 60:
        return
    _last_poll = time.monotonic()
    for record in list_widgets():
        if not record.enabled or not (record.manifest.root / 'backend/fetch.py').is_file():
            continue
        try:
            tick = getattr(_load_widget_backend(record.key), 'tick', None)
            if callable(tick):
                tick()
        except Exception:
            logging.exception('Widget callback failed: %s', record.key)
