import subprocess
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch
from koi.adapters.desktop_onboarding import inspect_git_project

class GitInspection(unittest.TestCase):
    def test_existing_committed_repo(self):
        with tempfile.TemporaryDirectory() as temp:
            repo = Path(temp) / 'Проект'
            repo.mkdir()
            def git(*args):
                subprocess.run(['git', '-C', str(repo), *args], check=True, capture_output=True)
            git('init')
            git('config', 'user.name', 'test')
            git('config', 'user.email', 'test@example.com')
            (repo/'file.txt').write_text('test', encoding='utf8')
            git('add', 'file.txt')
            git('commit', '-m', 'initial')
            self.assertEqual(inspect_git_project(str(repo), fetch_remote=False)['repo_path'], str(repo.resolve()))
    def test_git_refusal_exposes_cause(self):
        with tempfile.TemporaryDirectory() as temp, patch('koi.adapters.desktop_onboarding._git', return_value=subprocess.CompletedProcess([], 128, '', 'fatal: detected dubious ownership')):
            with self.assertRaisesRegex(ValueError, 'detected dubious ownership'):
                inspect_git_project(temp)
    def test_missing_git_is_explained(self):
        with tempfile.TemporaryDirectory() as temp, patch('koi.adapters.desktop_onboarding._git', side_effect=FileNotFoundError()):
            with self.assertRaisesRegex(ValueError, 'Git не найден'):
                inspect_git_project(temp)

if __name__ == '__main__': unittest.main()
