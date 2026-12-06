import subprocess
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch
from koi.adapters.desktop_onboarding import trust_git_project

class TrustGit(unittest.TestCase):
 def test_explicit_folder_and_recheck(self):
  with tempfile.TemporaryDirectory() as tmp:
   repo=Path(tmp); (repo/'.git').mkdir()
   results=[subprocess.CompletedProcess([],128,'','fatal: detected dubious ownership; safe.directory'),subprocess.CompletedProcess([],0,'',''),subprocess.CompletedProcess([],0,str(repo),'')]
   with patch('koi.adapters.desktop_onboarding._git',side_effect=results) as run:
    self.assertFalse(trust_git_project(str(repo))['already_trusted'])
    self.assertEqual(run.call_args_list[1].args[1:],('config','--global','--add','safe.directory',repo.resolve().as_posix()))
 def test_other_git_error_cannot_grant_trust(self):
  with tempfile.TemporaryDirectory() as tmp:
   repo=Path(tmp); (repo/'.git').mkdir()
   with patch('koi.adapters.desktop_onboarding._git',return_value=subprocess.CompletedProcess([],128,'','fatal: permission denied')) as run:
    with self.assertRaises(ValueError): trust_git_project(str(repo))
    self.assertEqual(run.call_count,1)

if __name__=='__main__': unittest.main()
