import importlib.util
import subprocess
import sys
from pathlib import Path
import tempfile
import unittest

spec = importlib.util.spec_from_file_location('alarm', Path(__file__).with_name('alarm.py'))
a = importlib.util.module_from_spec(spec)
spec.loader.exec_module(a)


class AlarmTest(unittest.TestCase):
    def test_schedule(self):
        for elapsed, due in [(0,10),(59,60),(60,90),(179,180),(180,240),(240,300),(1000,1020)]:
            self.assertEqual(a.next_due(0,elapsed*60),due*60)

    def test_retired_commands_cannot_create_background_work(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / 'alarm.json'
            for command in ('init', 'run', 'start'):
                result = subprocess.run([sys.executable, a.__file__, command, '--state', str(path)],
                                        capture_output=True, text=True, timeout=5)
                self.assertNotEqual(result.returncode, 0)
                self.assertIn('workflow graph', result.stderr)
                self.assertFalse(path.exists())


if __name__ == '__main__':
    unittest.main()
