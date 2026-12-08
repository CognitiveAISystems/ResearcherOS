"""Verify background dispatch isolates failures and skips disabled packages."""
from types import SimpleNamespace
from pathlib import Path
from unittest.mock import Mock, patch
from koi.widgets.base import background


def test_widget_callbacks(tmp_path):
    (tmp_path / 'backend').mkdir()
    (tmp_path / 'backend/fetch.py').touch()
    manifest = SimpleNamespace(root=tmp_path)
    records = [SimpleNamespace(enabled=False, key='off', manifest=manifest),
               SimpleNamespace(enabled=True, key='bad', manifest=manifest),
               SimpleNamespace(enabled=True, key='good', manifest=manifest)]
    tick = Mock()
    with patch.object(background, '_last_poll', 0), \
         patch.object(background, 'list_widgets', return_value=records), \
         patch.object(background.time, 'monotonic', return_value=100), \
         patch.object(background, '_load_widget_backend', side_effect=[ValueError('broken'), SimpleNamespace(tick=tick)]) as load:
        background.poll_widgets()
        background.poll_widgets()
    assert load.call_count == 2
    tick.assert_called_once_with()
