"""Read-only projections of live chat turns for workspace editors."""
import json
import re
from functools import lru_cache

from koi.adapters import agent_chat_queue, paths
from koi.agent_chat import conversations, research
from koi.agent_chat.interrupt import turn_alive


def review_draft(item_id, project_id):
    """Project only display fields from a read-only review, never the task text."""
    if not research.PATH.exists():
        return None
    with research._db() as db:
        rows = db.execute("""SELECT p.task FROM participants p JOIN runs r ON r.id=p.run_id
            WHERE r.item_id=? AND r.project_id=? AND p.allow_edits=0 AND p.parent_id IS NOT NULL
            ORDER BY p.rowid DESC""", (item_id, project_id)).fetchall()
    for row in rows:
        task = row["task"]
        for match in re.finditer(r"(?m)^\{", task):
            try:
                data, _ = json.JSONDecoder().raw_decode(task, match.start())
            except (ValueError, RecursionError):
                continue
            # Older style reviewers received the same pair under n and c.
            node = data.get("new_node") or data.get("n")
            card = data.get("new_card") or data.get("c")
            if not isinstance(node, dict) or node.get("node_type") not in ("method", "program", "problem", "cause", "direction"):
                continue
            if not all(isinstance(node.get(k), str) and node[k].strip() for k in ("title", "parent_id")):
                continue
            draft = {k: node[k] for k in ("parent_id", "node_type", "title")}
            if isinstance(card, dict) and isinstance(card.get("title"), str):
                draft["card_title"] = card["title"]
            return draft


@lru_cache(maxsize=1)
def _processing_turns(path, inode, modified_ns):
    # Queue writes use atomic replacement. Cache candidates, never process liveness.
    return tuple(t for t in agent_chat_queue._load()
                 if t["status"] == "processing" and t.get("project_id"))


def active_edits():
    path = agent_chat_queue.QUEUE_PATH
    try:
        stamp = path.stat()
    except FileNotFoundError:
        return []
    turns = [t for t in _processing_turns(path, stamp.st_ino, stamp.st_mtime_ns) if turn_alive(t)]
    if not turns:
        return []
    chats = {row["id"]: row for row in conversations._load()}
    edits = []
    for turn in turns:
        chat = chats.get(turn.get("conversation_id"), {})
        kind = chat.get("kind")
        if kind == "git_sync" or turn.get("purpose") == "git_chat":
            continue
        if kind == "literature_chat":
            kind = "literature"
        area = kind if kind in ("knowledge", "paper", "canvas", "literature") else "tree"
        edits.append(dict(draft=review_draft(turn["id"], turn["project_id"]) if area == "tree" else None,
                          project_id=turn["project_id"], area=area,
                          board_id=turn.get("board_id") or chat.get("board_id"),
                          card_id=turn.get("card_id") or chat.get("card_id"),
                          knowledge_paths=chat.get("knowledge_paths") or [],
                          paper_slug=turn.get("paper_slug") or chat.get("paper_slug")))
    return edits


def edit_snapshot():
    edits = active_edits()
    revisions = {}
    for project_id in {e["project_id"] for e in edits if e["area"] == "tree"}:
        try:
            revisions[project_id] = str(paths.project_md(project_id).stat().st_mtime_ns)
        except (KeyError, OSError):
            continue
    return {"edits": edits, "revisions": revisions}
