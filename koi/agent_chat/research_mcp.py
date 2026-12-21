"""Per-agent stdio MCP bridge to the existing host launcher (stdlib only)."""
from __future__ import annotations

import json
import os
import secrets
import socketserver
import threading
import sys
import tempfile
from contextlib import contextmanager
from pathlib import Path

from koi.adapters import agent_chat_activity
from koi.agent_chat import research, research_runtime


def command(context):
    run_id, parent_id = context
    if getattr(sys, 'frozen', False):
        return [sys.executable, '--research-mcp', run_id, parent_id, str(research.PATH)]
    engine = str(Path(__file__).resolve().parents[2])
    code = f'import sys; sys.path.insert(0, {engine!r}); from koi.agent_chat.research_mcp import main; main()'
    return [sys.executable, '-c', code, run_id, parent_id, str(research.PATH)]


# Runs with the container's Python. One connection carries one JSON-RPC line,
# including notifications (which have no response).
_DOCKER_CLIENT = r"""
import socket, sys
port, token = sys.argv[1:]
for line in sys.stdin.buffer:
    with socket.create_connection(('host.docker.internal', int(port))) as sock:
        sock.sendall(token.encode() + b'\n' + line.rstrip(b'\n') + b'\n')
        with sock.makefile('rb') as stream:
            sys.stdout.buffer.write(stream.readline())
            sys.stdout.buffer.flush()
"""


@contextmanager
def codex_command(context):
    if os.environ.get('KOI_CODEX_DOCKER_MCP') != '1':
        yield command(context)
        return
    with local_bridge(context) as (port, secret):
        yield ['python3', '-c', _DOCKER_CLIENT, port, secret]


@contextmanager
def local_bridge(context):
    token = secrets.token_hex(32).encode()
    closed = threading.Event()

    class Handler(socketserver.StreamRequestHandler):
        def handle(self):
            self.connection.settimeout(10)
            if not secrets.compare_digest(self.rfile.readline(66), token + b'\n'):
                return
            # Reject oversized or incomplete messages before parsing them.
            line = self.rfile.readline(16 * 1024 * 1024)
            if line.endswith(b'\n') and not closed.is_set():
                response = rpc_response(*context, line)
                if response is not None:
                    self.wfile.write(json.dumps(response).encode() + b'\n')

    with socketserver.ThreadingTCPServer(('127.0.0.1', 0), Handler) as server:
        server.daemon_threads = True
        thread = threading.Thread(target=server.serve_forever, args=(0.05,), daemon=True)
        thread.start()
        try:
            yield str(server.server_address[1]), token.decode()
        finally:
            closed.set()
            server.shutdown()
            thread.join()


@contextmanager
def configuration(backend, context):
    """Launch-scoped configuration; never edit the user's agent settings."""
    if context is None:
        yield [], {}
        return
    if backend == 'codex':
        with codex_command(context) as cmd:
            args = []
            for key, value in {'command': cmd[0], 'args': cmd[1:], 'tool_timeout_sec': 1800,
                               'default_tools_approval_mode': 'approve'}.items():
                args += ['-c', f'mcp_servers.researcheros.{key}={json.dumps(value, ensure_ascii=False)}']
            yield args, {}
        return
    cmd = command(context)
    server = {'command': cmd[0], 'args': cmd[1:]}
    config = {'mcpServers': {'researcheros': {'type': 'stdio', **server}}}
    if backend == 'claude':
        yield ['--mcp-config', json.dumps(config)], {'MCP_TOOL_TIMEOUT': '1800000'}
    elif backend == 'cursor':
        with tempfile.TemporaryDirectory(prefix='researcheros-mcp-') as directory:
            root = Path(directory)
            (root / 'plugin.json').write_text(json.dumps({
                '$schema': 'https://agent-plugins.org/schemas/1.0.0/plugin.schema.json',
                'name': 'researcheros', 'version': '1.0.0',
                'description': 'Visible subagents for the current ResearcherOS chat'}))
            (root / 'mcp.json').write_text(json.dumps(config))
            yield ['--plugin-dir', directory, '--approve-mcps'], {}
    elif backend == 'opencode':
        config = json.loads(os.environ.get('OPENCODE_CONFIG_CONTENT', '{}'))
        mcp = config.setdefault('mcp', {}).setdefault('servers', {})
        from contextlib import ExitStack
        from koi.agent_chat.filesystem_scope import windows_scoped
        with ExitStack() as stack:
            if windows_scoped():
                port, secret = stack.enter_context(local_bridge(context))
                cmd[-3:] = ['loopback', port, secret]
            mcp['researcheros'] = {'type': 'local', 'command': cmd, 'codemode': False}
            config.setdefault('permissions', []).append({'action': 'researcheros_*', 'resource': '*', 'effect': 'allow'})
            yield [], {'OPENCODE_CONFIG_CONTENT': json.dumps(config)}
    else:
        yield [], {}


ATTACH_CYCLE = {
    'name': 'attach_card_cycle',
    'description': 'Attach a proposed cycle to this card reply. Returns draft_id and description. Never starts work. Use short Russian titles, ordered work, submit, monitor, report. Pair submit with monitor. Only report ready after receiving draft_id.',
    'inputSchema': {'type': 'object', 'additionalProperties': False, 'required': ['goal','processes'],
        'properties': {
            'goal': {'type':'string','minLength':1,'maxLength':80},
            'minutes': {'type':'integer','minimum':1,'maximum':1440},
            'processes': {'type':'array','minItems':1,'maxItems':5,'items':{
                'type':'object','required':['kind','title','until'],'additionalProperties':False,
                'properties':{'kind':{'type':'string','enum':['work','submit','monitor','report']},
                              'title':{'type':'string'},'until':{'type':'string'}}}},
        }},
}


def _can_attach(run_id, parent_id):
    with research._db() as db:
        return bool(db.execute("""SELECT 1 FROM participants WHERE run_id=? AND id=?
            AND parent_id IS NULL AND role='Координатор' AND allow_edits=1""", (run_id,parent_id)).fetchone())


CREATE_CARD = {
    'name': 'create_card',
    'description': 'Create one backlog card through the ResearcherOS host. Use the board_id from the current project. Returns the saved card ID. Never edit project.md directly.',
    'inputSchema': {
        'type': 'object', 'additionalProperties': False, 'required': ['board_id', 'title'],
        'properties': {
            'board_id': {'type': 'string', 'minLength': 1},
            'title': {'type': 'string', 'minLength': 1, 'description': 'At most eight words'},
            'description': {'type': 'string'},
            'tags': {'type': 'array', 'items': {'type': 'string'}},
            'depends_on': {'type': 'array', 'items': {'type': 'string'}},
        },
    },
}


def _can_create(run_id, parent_id, board_id=None):
    with research._db() as db:
        participant = db.execute(
            'SELECT allow_edits,board_id,card_id FROM participants WHERE run_id=? AND id=?',
            (run_id, parent_id),
        ).fetchone()
    return bool(participant and participant['allow_edits'] and not participant['card_id']
                and (not board_id or not participant['board_id'] or participant['board_id'] == board_id))


TOOLS = [
    {'name': 'get_approval', 'description': 'Read a known permission in this conversation. No permission ID means no approval to query.',
     'inputSchema': {'type': 'object', 'properties': {'permission_id': {'type': 'string', 'minLength': 1}},
                     'required': ['permission_id'], 'additionalProperties': False}},
    {'name': 'request_approval', 'description': 'Ask for explicit user consent in the chat permission UI. Default blocking. training_change requires explicit consent. error_fix only for a specific training failure, auto-approved 30 minutes after delivery, never for stopping jobs. Use whenever a skill requires confirmation; do not ask only in prose. Continue the proposed action only if approved is true.',
     'inputSchema': {'type': 'object', 'properties': {
         'title': {'type': 'string', 'minLength': 1}, 'details': {'type': 'string'},
         'mode': {'type': 'string', 'enum': ['blocking','training_change','error_fix']}},
         'required': ['title'], 'additionalProperties': False}},
    {'name': 'spawn_agents', 'description': 'Run independent subagents in this chat, including nested reviewers. Returns statuses and actual results. Readonly parents cannot grant write access.',
     'inputSchema': {'type': 'object', 'properties': {
         'tasks': {'type': 'array', 'minItems': 1, 'maxItems': 4, 'items': {
             'type': 'object', 'properties': {
                 'task': {'type': 'string'}, 'role': {'type': 'string'},
                 'backend': {'type': 'string', 'enum': ['codex', 'claude', 'cursor', 'opencode']},
                 'cwd': {'type': 'string'}, 'readonly': {'type': 'boolean'},
                 'board_id': {'type': 'string'}, 'card_id': {'type': 'string'}},
             'required': ['task', 'backend', 'cwd'], 'additionalProperties': False}},
         'timeout': {'type': 'number', 'minimum': 1, 'maximum': 1800}},
         'required': ['tasks'], 'additionalProperties': False}},
    {'name': 'list_agents', 'description': 'Show participants, parent links, statuses and results for this run.',
     'inputSchema': {'type': 'object', 'properties': {}, 'additionalProperties': False}},
]


def call(run_id, parent_id, name, args):
    if research.participant_cancelled(run_id, parent_id):
        raise RuntimeError('Parent is no longer active')
    if name == 'attach_card_cycle':
        from koi.agent_chat import research_tools
        if not _can_attach(run_id, parent_id):
            raise ValueError('Только координатор чата может прикрепить цикл')
        return research_tools.request(run_id, name, args, require_host=True)
    if name == 'create_card':
        from koi.agent_chat import research_tools
        if not _can_create(run_id, parent_id, args['board_id']):
            raise ValueError('Creating cards is outside this participant’s scope')
        project = research_tools.request(run_id, name, args, require_host=True)
        board = next(b for b in project['boards'] if b['id'] == args['board_id'])
        card = board['cards'][-1]
        return {'board_id': board['id'], 'card_id': card['id'], 'column_id': card['column_id']}
    if name == 'get_approval':
        from koi.agent_chat import approvals
        return approvals.status(run_id, args['permission_id'])
    if name == 'request_approval':
        from koi.agent_chat import approvals
        return approvals.request(run_id, parent_id, args['title'], args.get('details', ''), mode=args.get('mode', 'blocking'))
    if name == 'spawn_agents':
        return research_runtime.dispatch(run_id, args['tasks'], timeout=args.get('timeout', 300), parent_id=parent_id)
    if name == 'list_agents':
        with research._db() as db:
            return [dict(row) for row in db.execute('SELECT * FROM participants WHERE run_id=? ORDER BY rowid', (run_id,))]
    raise ValueError('Unknown tool')


def main(argv=None):
    run_id, parent_id, registry = (sys.argv[1:] if argv is None else argv)
    if run_id == "loopback":
        import socket
        for line in sys.stdin.buffer:
            with socket.create_connection(("127.0.0.1", int(parent_id))) as sock:
                sock.sendall(registry.encode() + b"\n" + line)
                sys.stdout.buffer.write(sock.makefile("rb").readline())
                sys.stdout.buffer.flush()
        return
    research.PATH = Path(registry)
    # The CLI may omit KOI_DATA_DIR. Keep the journal beside the host registry.
    agent_chat_activity.ACTIVITY_DIR = research.PATH.parent / "agent-chat-activity"
    for line in sys.stdin:
        response = rpc_response(run_id, parent_id, line)
        if response is not None:
            print(json.dumps(response), flush=True)


def rpc_response(run_id, parent_id, line):
    request = None
    try:
        request = json.loads(line)
        if not isinstance(request, dict):
            raise ValueError('Expected a JSON-RPC object')
        if 'id' not in request:
            return None
        method, params = request.get('method'), request.get('params', {})
        if method == 'initialize':
            result = {'protocolVersion': params.get('protocolVersion', '2024-11-05'),
                      'capabilities': {'tools': {}}, 'serverInfo': {'name': 'researcheros', 'version': '1.0.0'}}
        elif method == 'ping':
            result = {}
        elif method == 'tools/list':
            tools = list(TOOLS)
            if _can_create(run_id, parent_id):
                tools.append(CREATE_CARD)
            if _can_attach(run_id, parent_id):
                tools.append(ATTACH_CYCLE)
            result = {'tools': tools}
        elif method == 'tools/call':
            try:
                value = call(run_id, parent_id, params['name'], params.get('arguments', {}))
                result = {'content': [{'type': 'text', 'text': json.dumps(value, ensure_ascii=False)}]}
            except Exception as exc:
                result = {'isError': True, 'content': [{'type': 'text', 'text': f'{type(exc).__name__}: {exc}'}]}
        else:
            raise ValueError('Unsupported method')
        response = {'jsonrpc': '2.0', 'id': request['id'], 'result': result}
    except (ValueError, KeyError, TypeError) as exc:
        response = {'jsonrpc': '2.0', 'id': request.get('id') if isinstance(request, dict) else None,
                    'error': {'code': -32600, 'message': str(exc)}}
    return response


if __name__ == '__main__':
    main()
