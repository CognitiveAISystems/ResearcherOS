import os,tempfile,unittest
from unittest.mock import patch
from koi.adapters.desktop_workspace import hidden_tree_ids,save_hidden_tree_ids

class HiddenTrees(unittest.TestCase):
 def test_round_trip_unicode_and_empty(self):
  with tempfile.TemporaryDirectory() as d, patch.dict(os.environ, {'KOI_DESKTOP_CONFIG_DIR':d}):
   self.assertIsNone(hidden_tree_ids())
   self.assertEqual(save_hidden_tree_ids(['дерево','a','a']),['a','дерево'])
   self.assertEqual(hidden_tree_ids(),['a','дерево'])
   save_hidden_tree_ids([])
   self.assertEqual(hidden_tree_ids(),[])

if __name__=='__main__': unittest.main()
