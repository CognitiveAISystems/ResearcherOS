import os
import sys
import tempfile
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch
from koi.adapters import project_install

class ResearchLink(unittest.TestCase):
    def test_windows_uses_absolute_junction_without_relpath(self):
        with tempfile.TemporaryDirectory() as temp:
            repo, tree = Path(temp)/'repo', Path(temp)/'tree'
            repo.mkdir(); tree.mkdir()
            calls=[]
            winapi=SimpleNamespace(CreateJunction=lambda target, link: calls.append((target,link)))
            fake_os=SimpleNamespace(name='nt',path=os.path)
            with patch.object(project_install,'os',fake_os), patch.dict(sys.modules, {'_winapi':winapi}), patch.object(project_install,'_ensure_gitignore'), patch.object(project_install,'_run_git',return_value=SimpleNamespace(returncode=0)):
                project_install._ensure_research_link(repo,tree,'koi-project')
            self.assertEqual(calls,[(str(tree.resolve()),str(repo/'koi-research'))])
    def test_posix_link_is_relative_and_idempotent(self):
        with tempfile.TemporaryDirectory() as temp:
            repo, tree = Path(temp)/'repo', Path(temp)/'tree'
            repo.mkdir(); tree.mkdir()
            with patch.object(project_install,'_ensure_gitignore'), patch.object(project_install,'_run_git',return_value=SimpleNamespace(returncode=0)):
                project_install._ensure_research_link(repo,tree,'koi-project')
                project_install._ensure_research_link(repo,tree,'koi-project')
            self.assertEqual((repo/'koi-research').resolve(),tree.resolve())
            self.assertFalse(os.path.isabs(os.readlink(repo/'koi-research')))

if __name__ == '__main__': unittest.main()
