"""Offline tree commands. Pass a JSON object as the last argument or via stdin."""
import argparse
import json
import os
import sys
from pathlib import Path

from koi.adapters.card_storage import inspect
from koi.adapters.paths import koi_root
from koi.core.models import NodeType, EdgeType
from koi.projects import commands


def execute(project_id, operation, args, *, expected_root=None):
    root = koi_root(project_id).resolve()
    if expected_root is not None and root != Path(expected_root).expanduser().resolve():
        raise ValueError(f'ID {project_id} указывает на другой каталог: {root}')
    workspace = os.environ.get('KOI_WORKSPACE')
    if workspace and expected_root is None and not root.is_relative_to(Path(workspace).expanduser().resolve()):
        raise ValueError(f'{root} находится вне KOI_WORKSPACE. Уточните --root.')

    if operation in ('check', 'repair'):
        return dict(root=str(root), **inspect(root, apply=operation == 'repair'))
    args = dict(args)
    if operation.endswith('_card'):
        board = args.pop('board_id')
        if operation == 'create_card':
            args.setdefault('column_id', 'backlog')
            result = commands.create_card(project_id, board, commands.CreateCardCommand(**args))
        elif operation == 'delete_card':
            result = commands.delete_card(project_id, board, **args)
        else:
            cid = args.pop('card_id')
            result = commands.update_card(project_id, board, cid, commands.UpdateCardCommand(**args))
    else:
        if 'edge_type' in args:
            args['edge_type'] = EdgeType(args['edge_type'])
        if operation == 'create_node':
            args['node_type'] = NodeType(args['node_type'])
            result = commands.create_node(project_id, commands.CreateNodeCommand(**args))
        elif operation == 'delete_node':
            result = commands.delete_node(project_id, **args)
        elif operation == 'update_node':
            node = args.pop('node_id')
            if 'research_questions' in args or 'root_type' in args:
                raise ValueError('Use the research workflow for questions and root type changes')
            result = commands.update_node(project_id, node, commands.UpdateNodeCommand(**args))
        else:
            raise ValueError(operation)
    return result.model_dump(mode='json')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--root', help='Expected absolute koi-structure directory')
    parser.add_argument('project_id')
    parser.add_argument('operation', choices=['check', 'repair', 'create_card', 'update_card',
                        'move_card', 'delete_card', 'create_node', 'update_node', 'delete_node'])
    parser.add_argument('payload', nargs='?')
    options = parser.parse_args()
    try:
        payload = options.payload or ('{}' if options.operation in ('check', 'repair') else sys.stdin.read())
        print(json.dumps(execute(options.project_id, options.operation, json.loads(payload), expected_root=options.root), ensure_ascii=False))
    except (ValueError, KeyError, TypeError, RuntimeError, OSError) as exc:
        parser.error(str(exc))


if __name__ == '__main__':
    main()
