from types import SimpleNamespace
import pytest
from api.schemas import AgentChatBody
from koi.adapters import agent_backends as backend, agent_chat_activity, agent_chat_queue as queue, project_mount
from koi.agent_chat import trusted, filesystem_scope as scope, conversations, cli


@pytest.fixture
def turn(tmp_path, monkeypatch):
    repo, tree = tmp_path / "repo", tmp_path / "tree"
    repo.mkdir()
    tree.mkdir()
    mine = tree / "mine.md"
    mine.write_text("before")
    mount = SimpleNamespace(koi_root=tree, code_root=repo, project_id="demo")
    monkeypatch.setattr(agent_chat_activity, "ACTIVITY_DIR", tmp_path / "activity")
    monkeypatch.setattr(queue, "QUEUE_PATH", tmp_path / "queue.json")
    monkeypatch.setattr(scope, "sys", SimpleNamespace(platform="win32"))
    monkeypatch.setattr(cli, "code_checkout", lambda _: {"code_branch": "main"})
    monkeypatch.setattr(conversations, "find", lambda _: dict(project_id="demo", kind="card", board_id="b", card_id="c"))
    for module in (scope, project_mount):
        monkeypatch.setattr(module, "list_mounts", lambda: [mount])
        monkeypatch.setattr(module, "get_mount", lambda _: mount)
    monkeypatch.setattr(scope, "_research_targets", lambda *_: [mine])
    monkeypatch.setattr(trusted, "_INTERVAL", .02)
    monkeypatch.setattr(backend, "_opencode_bin", lambda: "opencode.exe")
    monkeypatch.setattr(backend, "_opencode_run_flags", lambda _: frozenset())
    monkeypatch.setattr(backend, "_codex_bin", lambda: pytest.fail("No Codex dependency"))
    item = queue.enqueue_question("demo", "test", cli_agent="opencode", trusted_opencode=True, conversation_id="cid")
    with scope.for_conversation("cid"):
        yield queue.find_item(item["id"]), tree, repo


def test_legacy_trust_flag_cannot_bypass_isolation(turn, monkeypatch):
    item, _, repo = turn
    assert AgentChatBody(question="hello").trusted_opencode is False
    with pytest.raises(ValueError):
        AgentChatBody(question="hi", trusted_opencode="false")
    monkeypatch.setattr(backend, "_codex_bin", lambda: None)
    monkeypatch.setattr(backend, "run_json", lambda *args, **kwargs: pytest.fail("Unscoped OpenCode launch"))
    with trusted.watch(item) as instructions:
        assert "mine.md" in instructions
        with pytest.raises(backend.AgentBackendError):
            backend.run_opencode("hello", cwd=repo, allow_edits=True)
        with pytest.raises(backend.AgentBackendError):
            scope.command(["opencode"])


@pytest.mark.parametrize("operation", ["created", "modified", "deleted"])
def test_review_and_undo(turn, operation):
    item, tree, _ = turn
    other = tree / "other.md"
    if operation != "created":
        other.write_bytes(b"old\r\n")
    with trusted.watch(item):
        if operation == "deleted":
            other.unlink()
        else:
            other.write_text("new")
    row, = trusted.summary(item["id"])
    assert row["kind"] == operation
    with pytest.raises(ValueError):
        trusted.review(item, row["id"], undo=True)
    item["status"] = "answered"
    assert trusted.review(item, row["id"])["diff"]
    trusted.review(item, row["id"], undo=True)
    assert not trusted.summary(item["id"])
    assert (not other.exists()) if operation == "created" else other.read_bytes() == b"old\r\n"


def test_later_edit_and_structural_files_are_preserved(turn):
    item, tree, _ = turn
    other = tree / "another.md"
    with pytest.raises(RuntimeError), trusted.watch(item):
        other.write_text("agent")
        (tree / "project.md").write_text("tree")
        (tree / ".env").write_text("dummy")
        raise RuntimeError("cancel")
    item["status"] = "answered"
    rows = trusted.summary(item["id"])
    assert len(rows) == 2
    other.write_text("user")
    for row in rows:
        with pytest.raises(ValueError):
            trusted.review(item, row["id"], undo=True)
    assert other.read_text() == "user"


def test_link_swap_does_not_restore_outside_tree(turn):
    item, tree, repo = turn
    path = tree / "notes.md"
    path.write_text("initial")
    with trusted.watch(item):
        path.write_text("edited")
    row, = trusted.summary(item["id"])
    dest = repo / "unrelated.md"
    path.rename(dest)
    path.symlink_to(dest)
    with pytest.raises(ValueError):
        trusted.review({**item, "status": "answered"}, row["id"], undo=True)
    assert dest.read_text() == "edited"
