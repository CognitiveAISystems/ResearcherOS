import importlib.util
import json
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

    def test_busy_ambiguous_post_and_terminal(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory)/'alarm.json'
            state = dict(api_url='http://localhost/api',project_id='p',board_id='b',card_id='c',
                conversation_id='chat',job_id='job',cli_agent='codex',skill_path='/skill',schedule_origin=0,next_check_at=600)
            messages = [{'id':'human','status':'running','question':'busy'}]
            posts = []
            def api(base,route,payload=None):
                if payload is not None:
                    posts.append(payload)
                    messages.append(dict(id='wake',question=payload['question'],status='running'))
                    raise TimeoutError('Accepted but response lost')
                return dict(conversation=state,items=messages)
            a.tick(path,state,600,api)
            self.assertEqual(posts,[])
            messages.clear()
            with self.assertRaises(TimeoutError): a.tick(path,state,600,api)
            state=json.loads(path.read_text())
            accepted = messages.pop()
            with self.assertRaises(RuntimeError): a.tick(path,state,610,api)
            self.assertEqual(len(posts),1)
            messages.append(accepted)
            a.tick(path,state,615,api)
            self.assertEqual(len(posts),1)
            messages[0]['status']='answered'
            a.tick(path,state,630,api)
            self.assertEqual(state['next_check_at'],690)
            path.with_suffix('.result.json').write_text(json.dumps(dict(job_id='job',status='completed')))
            with self.assertRaises(TimeoutError): a.tick(path,state,640,api)
            self.assertFalse(state.get('stopped', False))
            self.assertEqual(state['last_job_result']['status'], 'completed')
            path.with_suffix('.research.json').write_text(json.dumps(dict(
                project_id='p', board_id='b', card_id='c', phase='completed', checked_at='2026-11-11T00:00:00Z',
                completion_evidence='All criteria verified; report and artifacts saved')))
            a.tick(path,state,650,api)
            self.assertTrue(state['stopped'])

    def test_job_transition_and_approval_cadence(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory)/'alarm.json'
            state = dict(api_url='url',project_id='p',board_id='b',card_id='c',
                         conversation_id='chat',job_id='old',cli_agent='codex',skill_path='/skill',
                         schedule_origin=0,next_check_at=9999)
            control = dict(project_id='p',board_id='b',card_id='c',phase='awaiting_approval',
                           active_job=dict(job_id='new',submitted_at='1970-01-01T00:10:00Z'),
                           pending_approvals=[{'permission_id':'approval'}])
            path.with_suffix('.research.json').write_text(json.dumps(control))
            messages = []
            def api(base, route, payload=None):
                if payload:
                    messages.append(dict(id='wake',question=payload['question'],status='answered'))
                    return {'item': {'id':'wake'}}
                return dict(conversation=state,items=messages)
            a.tick(path,state,600,api)
            self.assertEqual(state['job_id'],'new')
            self.assertEqual(state['schedule_origin'],600)
            a.tick(path,state,610,api)
            self.assertEqual(state['next_check_at'],670)

    def test_completion_requires_evidence_and_matching_scope(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory)/'alarm.json'
            state = dict(project_id='p',board_id='b',card_id='c',next_check_at=9999)
            control = dict(project_id='p',board_id='b',card_id='c',phase='completed')
            path.with_suffix('.research.json').write_text(json.dumps(control))
            with self.assertRaises(ValueError): a.tick(path,state,0)
            control.update(card_id='other',checked_at='now',completion_evidence='evidence')
            path.with_suffix('.research.json').write_text(json.dumps(control))
            with self.assertRaises(ValueError): a.tick(path,state,0)

    def test_scope_guard(self):
        with tempfile.TemporaryDirectory() as directory:
            state=dict(api_url='url',conversation_id='chat',project_id='p',board_id='b',card_id='c',job_id='job',next_check_at=0)
            with self.assertRaises(ValueError):
                a.tick(Path(directory)/'state.json',state,1,lambda *args:dict(conversation={},items=[]))


if __name__=='__main__': unittest.main()
