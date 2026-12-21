"""Exercise the human-approved Git chat against real temporary repositories."""
from pathlib import Path
from types import SimpleNamespace
import subprocess
from datetime import datetime, timezone, timedelta

import pytest
from fastapi import BackgroundTasks, HTTPException

from koi.adapters import agent_chat_queue as queue
from koi.adapters import agent_chat_activity as activity
from koi.adapters import project_sync_queue as push_queue
from koi.adapters.project_mount import ProjectMount
from koi.agent_chat import conversations, git_changes as changes


def git(cwd, *args):
    return subprocess.run(["git", *args], cwd=cwd, capture_output=True, text=True, check=True).stdout.strip()


@pytest.fixture
def tree(tmp_path, monkeypatch):
    remote = tmp_path / "remote.git"
    remote.mkdir()
    git(remote, "init", "--bare")
    repo = tmp_path / "tree" / "demo"
    root = repo / "koi-structure"
    root.mkdir(parents=True)
    git(repo, "init", "-b", "koi/research")
    git(repo, "config", "user.email", "test@example.invalid")
    git(repo, "config", "user.name", "Research test")
    (root / "project.md").write_text("Original\n")
    (root / "research.json").write_text('{"questions": []}\n')
    (repo / "outside.txt").write_text("outside\n")
    git(repo, "add", ".")
    git(repo, "commit", "-m", "initial")
    git(repo, "remote", "add", "origin", str(remote))
    git(repo, "push", "-u", "origin", "koi/research")
    mount = ProjectMount("demo", repo, root, repo, (), True, "koi/research")
    monkeypatch.setattr(queue, "QUEUE_PATH", tmp_path / "chat-queue.json")
    monkeypatch.setattr(push_queue, "QUEUE_PATH", tmp_path / "push-queue.json")
    monkeypatch.setattr(conversations, "PATH", tmp_path / "conversations.json")
    monkeypatch.setattr(changes, "SCHEDULE_PATH", tmp_path / "git-checks.json")
    monkeypatch.setattr(activity, "ACTIVITY_DIR", tmp_path / "activity")
    monkeypatch.setattr(changes, "get_mount", lambda pid: mount if pid == "demo" else None)
    monkeypatch.setattr(changes.sync, "sync_mounts", lambda: [mount])
    def reviewer(prompt, *_a):
        import json
        if '{"draft":' in prompt:
            data = json.loads(prompt[prompt.index('{"draft":'):])
            return data['draft'].replace('\n\n' + changes.HELP, '')
        return "Напишите, что сделать: сохранить, отправить или объединить изменения."
    monkeypatch.setattr(changes, "_suggest", reviewer)
    changes._card_mtimes.clear()
    return mount, remote


def notice(mount):
    item = changes.notify(mount, changes.snapshot(mount))
    assert item
    changes.process(item)
    return conversations.find(item["conversation_id"])


def command(chat, text, token=None):
    item = queue.enqueue_question("demo", text, purpose="git_chat", conversation_id=chat["id"],
                                  git_snapshot=token or chat["git_snapshot"])
    changes.process(item)
    return queue.find_item(item["id"])


def test_notice_is_readonly_deduplicated_and_survives_restart(tree):
    mount, _ = tree
    (mount.koi_root / "project.md").write_text(card_document("running"))
    before = git(mount.repo_root, "rev-parse", "HEAD")
    assert changes.scan_once(now=datetime(2026, 10, 27, 17, 59), fetch=False) == []
    items = changes.scan_once(now=datetime(2026, 10, 27, 18), fetch=False)
    assert len(items) == 1
    changes.process(items[0])
    assert git(mount.repo_root, "rev-parse", "HEAD") == before
    assert (mount.koi_root / "project.md").read_text() == card_document("running")
    assert changes.scan_once(now=datetime(2026, 10, 27, 18, 1), fetch=False) == []
    changes._card_mtimes.clear()
    assert changes.scan_once(now=datetime(2026, 10, 27, 19), fetch=False) == []
    assert changes.scan_once(now=datetime(2026, 10, 28, 18), fetch=False) == []
    assert len(conversations.list_conversations("demo")) == 1
    assert len(queue._load()) == 1


def card_document(column):
    cells = ["", "", ""]
    cells[["backlog", "running", "done"].index(column)] = "Проверить сокращение памяти <!-- id:c-memory -->"
    return ("---\nid: demo\ntitle: Demo\ngit_repo: true\ngit_sync_branch: koi/research\n---\n"
            "# problem: p\n\nMemory\n\n#### method: m\n\nMemory check\n\n"
            "<!-- koi:kanban b -->\n| backlog | running | done |\n| --- | --- | --- |\n| " + " | ".join(cells) + " |\n")


def seed_card(mount, column="running"):
    (mount.koi_root / "project.md").write_text(card_document(column))
    git(mount.repo_root, "add", ".")
    git(mount.repo_root, "commit", "-m", "card baseline")
    git(mount.repo_root, "push", "origin", "koi/research")


def test_no_automatic_git_scan_for_ordinary_edits_before_local_18(tree, monkeypatch):
    mount, _ = tree
    (mount.koi_root / "project.md").write_text("Edited setup\n")
    monkeypatch.setattr(changes, "snapshot", lambda *_a: pytest.fail("Git scan before daily time"))
    monkeypatch.setattr(changes.sync, "_fetch_branch", lambda *_a: pytest.fail("Periodic fetch"))
    local = timezone(timedelta(hours=-7))
    assert changes.scan_once(now=datetime(2026, 10, 27, 17, 59, tzinfo=local)) == []
    assert changes.scan_once(now=datetime(2026, 10, 27, 17, 59, 59, tzinfo=local)) == []


def test_local_18_check_catches_up_after_closed_app_and_runs_once(tree, monkeypatch):
    mount, _ = tree
    (mount.koi_root / "project.md").write_text(card_document("running"))
    calls = []
    monkeypatch.setattr(changes.sync, "_fetch_branch", lambda *_a: calls.append(True))
    local = timezone(timedelta(hours=9))
    items = changes.scan_once(now=datetime(2026, 10, 27, 20, tzinfo=local))
    assert len(items) == 1 and calls == [True]
    changes.process(items[0])
    changes._card_mtimes.clear()
    assert changes.scan_once(now=datetime(2026, 10, 27, 22, tzinfo=local)) == []
    assert calls == [True]
    changes.scan_once(now=datetime(2026, 10, 28, 18, tzinfo=local))
    assert calls == [True, True]


def test_missed_evening_check_catches_up_on_next_morning_launch(tree, monkeypatch):
    mount, _ = tree
    changes._save_schedule({"last_daily": "2026-10-25"})
    (mount.koi_root / "project.md").write_text(card_document("running"))
    calls = []
    monkeypatch.setattr(changes.sync, "_fetch_branch", lambda *_a: calls.append(True))
    items = changes.scan_once(now=datetime(2026, 10, 27, 9))
    assert len(items) == 1 and calls == [True]
    changes.process(items[0])
    assert changes._load_schedule()["last_daily"] == "2026-10-26"
    assert changes.scan_once(now=datetime(2026, 10, 27, 10)) == []
    assert calls == [True]
    changes.scan_once(now=datetime(2026, 10, 27, 18))
    assert calls == [True, True]


def test_external_card_done_triggers_check_without_waiting_for_evening(tree):
    mount, _ = tree
    seed_card(mount)
    now = datetime(2026, 10, 27, 10)
    assert changes.scan_once(now=now, fetch=False) == []
    (mount.koi_root / "project.md").write_text(card_document("done"))
    items = changes.scan_once(now=now, fetch=False)
    assert items == []
    chat = changes._chat(mount)
    assert chat["git_panel"]["outgoing"][0]["label"] == "Завершена карточка"
    assert not conversations.messages(chat["id"])
    assert changes.scan_once(now=now, fetch=False) == []


def test_save_hook_triggers_done_check_even_when_research_answer_exists(tree, monkeypatch):
    from koi.adapters import repository, done_research_queue
    from koi.core.md_io import parse_project_md
    from koi.core.models import MethodResearchQuestion
    mount, _ = tree
    seed_card(mount)
    before = parse_project_md(card_document("running"), project_id="demo")
    after = parse_project_md(card_document("done"), project_id="demo")
    after.nodes[-1].research_questions = [MethodResearchQuestion(id="rq-existing", question="Enough memory?", card_id="c-memory", narrative="Already answered")]
    monkeypatch.setattr(repository, "get_mount", lambda _id: mount)
    monkeypatch.setattr(repository, "_project_snapshot", lambda _id: before)
    monkeypatch.setattr(repository, "save_research", lambda _project: None)
    monkeypatch.setattr(done_research_queue, "sync_done_research_on_save", lambda *_a: None)
    monkeypatch.setattr("koi.knowledge.write_project_knowledge", lambda _project: None)
    repository.save_project(after)
    assert changes._load_schedule()["pending"]["demo"]["done"] == {"b/c-memory": "Проверить сокращение памяти"}
    assert changes.scan_once(now=datetime(2026, 10, 27, 10), fetch=False) == []
    assert changes._chat(mount)["git_panel"]["outgoing"]


@pytest.mark.parametrize("changed,offer", [(19, False), (20, False), (21, True)])
def test_paper_threshold_is_strictly_more_than_20_percent(tree, changed, offer):
    mount, _ = tree
    paper = mount.koi_root / "paper" / "study" / "main.tex"
    paper.parent.mkdir(parents=True)
    words = [f"word{i}" for i in range(100)]
    paper.write_text(" ".join(words))
    git(mount.repo_root, "add", ".")
    git(mount.repo_root, "commit", "-m", "paper baseline")
    git(mount.repo_root, "push", "origin", "koi/research")
    paper.write_text(" ".join([f"revised{i}" for i in range(changed)] + words[changed:]))
    state = changes.snapshot(mount)
    assert changes._offer(state) is offer


def test_article_threshold_is_per_paper_and_accumulates_since_last_push(tree):
    mount, _ = tree
    one = mount.koi_root / "paper" / "one" / "main.tex"
    two = mount.koi_root / "paper" / "two" / "main.tex"
    for path, count in [(one, 100), (two, 2000)]:
        path.parent.mkdir(parents=True)
        path.write_text(" ".join(f"word{i}" for i in range(count)))
    git(mount.repo_root, "add", ".")
    git(mount.repo_root, "commit", "-m", "papers baseline")
    git(mount.repo_root, "push", "origin", "koi/research")
    words = one.read_text().split()
    one.write_text(" ".join([f"new{i}" for i in range(15)] + words[15:]))
    git(mount.repo_root, "add", ".")
    git(mount.repo_root, "commit", "-m", "first small edit")
    assert not changes._offer(changes.snapshot(mount))
    one.write_text(" ".join([f"new{i}" for i in range(21)] + words[21:]))
    assert changes._offer(changes.snapshot(mount))
    (one.parent / "main.aux").write_text("many build changes " * 1000)
    assert changes.snapshot(mount)["facts"]["paper_fraction"] == pytest.approx(.21)


def test_ordinary_report_update_does_not_offer_commit_or_push(tree):
    mount, _ = tree
    report = mount.koi_root / "reports" / "report.md"
    report.parent.mkdir()
    report.write_text("A small edit\n")
    chat = notice(mount)
    assert chat["git_proposal"] is None
    text = conversations.messages(chat["id"])[0]["answer"]
    assert "Обновлены отчёты" in text and "Сохранить" not in text


def test_combined_commit_push_requires_human_and_sends_approved_state(tree):
    mount, remote = tree
    seed_card(mount)
    (mount.koi_root / "project.md").write_text(card_document("done"))
    chat = notice(mount)
    before = git(remote, "rev-parse", "koi/research")
    assert chat["git_proposal"] == "commit_push"
    assert git(mount.repo_root, "rev-parse", "HEAD") == before
    reply = command(chat, "Сохранить и отправить")
    assert reply["answer"] == "Изменения сохранены и отправлены."
    assert git(remote, "rev-parse", "koi/research") == git(mount.repo_root, "rev-parse", "HEAD") != before


def test_incoming_notice_names_git_author_and_stays_short(tree):
    mount, remote = tree
    seed_card(mount)
    colleague_commit(mount, remote, card_document("done"))
    chat = notice(mount)
    text = conversations.messages(chat["id"])[0]["answer"]
    assert text.startswith("Новый коммит от Colleague.")
    assert "Проверить сокращение памяти" in text
    assert len(text) < 400 and "koi-structure" not in text
    assert chat["git_proposal"] == "merge"


def test_notice_is_reviewed_by_agent_before_any_offer(tree, monkeypatch):
    mount, _ = tree
    seed_card(mount)
    (mount.koi_root / "project.md").write_text(card_document("done"))
    calls = []
    def review(prompt, backend, item_id):
        calls.append(prompt)
        assert "Проверь предварительную сводку" in prompt
        assert "Проверить сокращение памяти" in prompt and '"diff":' in prompt
        return "Завершена проверка сокращения памяти. Статус карточки обновлён; результат эксперимента нужно смотреть в отчёте."
    monkeypatch.setattr(changes, "_suggest", review)
    chat = notice(mount)
    answer = conversations.messages(chat["id"])[0]["answer"]
    assert calls and answer.startswith("Завершена проверка сокращения памяти.")
    assert chat["git_proposal"] == "commit_push"
    assert chat["git_panel"]["outgoing"][0]["card"] == "b/c-memory"


def test_automatic_notice_uses_available_reviewer_without_changing_human_chat_preference(tree):
    mount, _ = tree
    chat = conversations.create("demo", backend="cursor")
    conversations.update(chat["id"], kind="git_sync")
    (mount.koi_root / "project.md").write_text("Changed setup")
    item = changes.notify(mount, changes.snapshot(mount))
    assert not item.get("cli_agent")
    changes.process(item)
    assert conversations.find(chat["id"])["backend"] == "cursor"


def test_yes_after_single_reviewed_offer_commits_and_pushes(tree):
    mount, remote = tree
    seed_card(mount)
    (mount.koi_root / "project.md").write_text(card_document("done"))
    chat = notice(mount)
    before = git(remote, "rev-parse", "koi/research")
    assert command(chat, "да")["answer"] == "Изменения сохранены и отправлены."
    assert git(remote, "rev-parse", "koi/research") != before


def test_agent_failure_does_not_publish_draft_as_verified_or_allow_yes(tree, monkeypatch):
    mount, _ = tree
    seed_card(mount)
    (mount.koi_root / "project.md").write_text(card_document("done"))
    monkeypatch.setattr(changes, "_suggest", lambda *_a: None)
    chat = notice(mount)
    item = conversations.messages(chat["id"])[0]
    assert item["answer"] == changes.REVIEW_FAILED and item["answer_kind"] == "warning"
    assert chat["git_proposal"] is None
    before = git(mount.repo_root, "rev-parse", "HEAD")
    command(chat, "да")
    assert git(mount.repo_root, "rev-parse", "HEAD") == before


def test_new_edits_reject_yes_to_the_previous_reviewed_offer(tree):
    mount, _ = tree
    seed_card(mount)
    (mount.koi_root / "project.md").write_text(card_document("done"))
    chat = notice(mount)
    (mount.koi_root / "extra.md").write_text("New edit after review")
    before = git(mount.repo_root, "rev-parse", "HEAD")
    assert "Появились новые правки" in command(chat, "да")["answer"]
    assert git(mount.repo_root, "rev-parse", "HEAD") == before
    assert conversations.find(chat["id"])["git_proposal"] is None


def test_commit_and_push_are_separate_and_exclude_unrelated_staging(tree):
    mount, remote = tree
    (mount.repo_root / "outside.txt").write_text("unrelated work\n")
    git(mount.repo_root, "add", "outside.txt")
    (mount.koi_root / "project.md").write_text("New setup\n")
    (mount.koi_root / "new report.md").write_text("Results\n")
    chat = notice(mount)
    remote_before = git(remote, "rev-parse", "koi/research")
    reply = command(chat, "Сохранить коммит")
    assert "Сохранён коммит" in reply["answer"]
    assert git(mount.repo_root, "log", "-1", "--format=%an|%ae|%cn|%ce") == (
        "Research test|test@example.invalid|Research test|test@example.invalid")
    assert git(mount.repo_root, "log", "-1", "--format=%(trailers)") == (
        "Co-authored-by: Koi-Agent <370163333+koi-research-agent@users.noreply.github.com>")
    assert git(mount.repo_root, "show", "--format=", "--name-only", "HEAD").splitlines() == [
        "koi-structure/new report.md", "koi-structure/project.md"]
    assert git(mount.repo_root, "diff", "--cached", "--name-only") == "outside.txt"
    assert git(remote, "rev-parse", "koi/research") == remote_before
    chat = conversations.find(chat["id"])
    assert "отправлены" in command(chat, "Отправить в Git")["answer"]
    assert git(remote, "rev-parse", "koi/research") == git(mount.repo_root, "rev-parse", "HEAD")


def test_same_file_changed_after_proposal_requires_new_instruction(tree):
    mount, _ = tree
    path = mount.koi_root / "project.md"
    path.write_text("A\n")
    chat = notice(mount)
    before = git(mount.repo_root, "rev-parse", "HEAD")
    path.write_text("B\n")
    reply = command(chat, "Сохранить коммит")
    assert "Появились новые правки" in reply["answer"]
    assert git(mount.repo_root, "rev-parse", "HEAD") == before
    assert git(mount.repo_root, "diff", "--cached", "--name-only") == ""
    fresh = conversations.find(chat["id"])
    assert fresh["git_snapshot"] != chat["git_snapshot"]
    assert "Сохранён коммит" in command(fresh, "Сохранить коммит")["answer"]


@pytest.mark.parametrize("message", ["да", "объясни, что значит коммит", "не делай коммит", "Сохранить коммит и отправить"])
def test_unapproved_or_ambiguous_reply_never_executes_git(tree, message):
    mount, remote = tree
    (mount.koi_root / "project.md").write_text("Changed\n")
    chat = notice(mount)
    before = git(mount.repo_root, "rev-parse", "HEAD")
    command(chat, message)
    assert git(mount.repo_root, "rev-parse", "HEAD") == before
    assert git(remote, "rev-parse", "koi/research") == before


def colleague_commit(mount, remote, content, filename="project.md"):
    clone = remote.parent / "colleague"
    git(remote.parent, "clone", "--branch", "koi/research", str(remote), str(clone))
    git(clone, "config", "user.email", "colleague@example.invalid")
    git(clone, "config", "user.name", "Colleague")
    (clone / "koi-structure" / filename).write_text(content)
    git(clone, "add", ".")
    git(clone, "commit", "-m", "colleague change")
    git(clone, "push", "origin", "koi/research")
    git(mount.repo_root, "fetch", "origin", "koi/research")


def test_incoming_commit_waits_for_human_then_merges(tree):
    mount, remote = tree
    before = git(mount.repo_root, "rev-parse", "HEAD")
    colleague_commit(mount, remote, "From colleague\n")
    chat = notice(mount)
    assert git(mount.repo_root, "rev-parse", "HEAD") == before
    assert "объединены" in command(chat, "да")["answer"]
    assert (mount.koi_root / "project.md").read_text() == "From colleague\n"


def test_diverged_branch_merges_after_human_command(tree):
    mount, remote = tree
    colleague_commit(mount, remote, "From colleague\n")
    (mount.koi_root / "research.json").write_text('{"questions": [1]}\n')
    git(mount.repo_root, "add", ".")
    git(mount.repo_root, "commit", "-m", "local results")
    chat = notice(mount)
    assert "объединены" in command(chat, "Объединить изменения")["answer"]
    assert len(git(mount.repo_root, "rev-list", "--parents", "-1", "HEAD").split()) == 3
    assert (mount.koi_root / "research.json").read_text() == '{"questions": [1]}\n'


def test_merge_conflict_is_aborted_without_choosing_content(tree):
    mount, remote = tree
    colleague_commit(mount, remote, "Remote choice\n")
    (mount.koi_root / "project.md").write_text("Local choice\n")
    git(mount.repo_root, "add", ".")
    git(mount.repo_root, "commit", "-m", "local choice")
    chat = notice(mount)
    before = git(mount.repo_root, "rev-parse", "HEAD")
    assert "Слияние отменено" in command(chat, "Объединить изменения")["answer"]
    assert (mount.koi_root / "project.md").read_text() == "Local choice\n"
    assert git(mount.repo_root, "rev-parse", "HEAD") == before
    assert git(mount.repo_root, "status", "--porcelain") == ""
    chat = conversations.find(chat["id"])
    assert chat["git_conflicts"] == chat["git_snapshot"]


@pytest.mark.parametrize("choice,expected", [
    ("Объединить с локальными вариантами", "Local choice\n"),
    ("Объединить с входящими вариантами", "Remote choice\n"),
])
def test_conflict_resolution_uses_only_human_selected_variant(tree, choice, expected):
    mount, remote = tree
    colleague_commit(mount, remote, "Remote choice\n")
    (mount.koi_root / "project.md").write_text("Local choice\n")
    git(mount.repo_root, "add", ".")
    git(mount.repo_root, "commit", "-m", "local choice")
    chat = notice(mount)
    command(chat, "Объединить изменения")
    chat = conversations.find(chat["id"])
    assert "объединены" in command(chat, choice)["answer"]
    assert (mount.koi_root / "project.md").read_text() == expected
    assert conversations.find(chat["id"])["git_conflicts"] is None


def test_notice_does_not_disclose_or_commit_secret_files(tree):
    mount, _ = tree
    (mount.koi_root / ".env").write_text("PRIVATE_TEST_VALUE=never-in-prompt\n")
    (mount.koi_root / "project.md").write_text("New setup\n")
    state = changes.snapshot(mount)
    assert state["files"] == ["koi-structure/project.md"]
    assert "PRIVATE_TEST_VALUE" not in changes._diff(mount, state)
    chat = notice(mount)
    assert "Сохранён коммит" in command(chat, "Сохранить коммит")["answer"]
    assert git(mount.repo_root, "ls-files", "koi-structure/.env") == ""
    chat = conversations.find(chat["id"])
    assert "не показанные в сводке" in command(chat, "Отправить в Git")["answer"]


def test_route_preserves_snapshot_and_does_not_trust_client_purpose(tree, monkeypatch):
    from api.routers import agents
    from api.schemas import AgentChatBody, ConversationScopeBody
    mount, _ = tree
    (mount.koi_root / "project.md").write_text("Changed\n")
    chat = notice(mount)
    monkeypatch.setattr(agents, "load_project", lambda *_a, **_kw: SimpleNamespace(boards=[]))
    monkeypatch.setattr(agents, "get_agent_chat_mode", lambda: "cursor_inbox")
    tasks = BackgroundTasks()
    reply = agents.post_agent_chat(AgentChatBody(project_id="demo", conversation_id=chat["id"],
        question="Сохранить коммит", purpose="question", git_snapshot=chat["git_snapshot"]), tasks)
    assert reply["item"]["purpose"] == "git_chat"
    assert reply["item"]["git_snapshot"] == chat["git_snapshot"]
    assert len(tasks.tasks) == 1
    with pytest.raises(HTTPException):
        agents.move_conversation(chat["id"], ConversationScopeBody(project_id="other"))


def test_corrupted_push_queue_does_not_break_status_and_is_backed_up(tmp_path, monkeypatch):
    path = tmp_path / "push.json"
    monkeypatch.setattr(push_queue, "QUEUE_PATH", path)
    path.write_bytes(b'[{"broken": "\x86"}]')
    assert push_queue.list_pending_push() == []
    assert path.read_bytes() == b'[{"broken": "\x86"}]'
    push_queue.enqueue_push("demo", "research_updated", "New results")
    assert len(push_queue.list_pending_push()) == 1
    assert list(tmp_path.glob("push.json.invalid-*"))[0].read_bytes() == b'[{"broken": "\x86"}]'


def test_runner_routes_git_messages_before_edit_capable_agent(tree, monkeypatch):
    from koi.agent_chat import runner
    mount, _ = tree
    (mount.koi_root / "project.md").write_text("New setup\n")
    item = changes.notify(mount, changes.snapshot(mount))
    monkeypatch.setattr(runner, "_run_local_agent", lambda *_a, **_kw: pytest.fail("generic write-capable agent"))
    assert runner.process_item(item["id"])
    assert queue.find_item(item["id"])["status"] == "answered"


def test_analysis_agent_gets_readonly_mode_and_has_no_edit_capable_fallback(monkeypatch):
    from koi.adapters import agent_backends
    from koi.agent_chat import runner
    monkeypatch.setattr(agent_backends, "cli_agents", lambda: [{"id": "codex", "available": True}])
    calls = []
    monkeypatch.setattr(agent_backends, "run_codex_exec", lambda prompt, **kw: calls.append(kw) or "Summary")
    assert changes._suggest("diff", "codex") == "Summary"
    assert calls == [{"timeout": 180, "allow_edits": False}]
    assert changes._suggest("diff", "claude") is None
    monkeypatch.setattr(agent_backends, "cli_agents", lambda: [{"id": "cursor", "available": True}])
    monkeypatch.setattr(runner, "_run_local_agent", lambda prompt, item_id, **kw: calls.append(kw) or ("Summary", "cursor"))
    assert changes._suggest("diff", "cursor") == "Summary"
    assert calls[-1]["mode"] == "ask" and calls[-1]["force"] is False


def test_default_reviewer_tries_another_readonly_cli_when_first_cannot_answer(monkeypatch):
    from koi.adapters import agent_backends
    from koi.agent_chat import runner
    monkeypatch.setattr(agent_backends, "cli_agents", lambda: [
        {"id": "cursor", "available": True}, {"id": "codex", "available": True}])
    monkeypatch.setattr(runner, "_run_local_agent", lambda *_a, **_kw: (None, None))
    calls = []
    monkeypatch.setattr(agent_backends, "run_codex_exec", lambda _prompt, **kw: calls.append(kw) or "Reviewed")
    assert changes._suggest("diff") == "Reviewed"
    assert calls == [{"timeout": 180, "allow_edits": False}]
    assert changes._suggest("diff", "cursor") is None


@pytest.mark.parametrize("mode,hook_input", [("stop", {"status": "completed"}), ("session", {"composer_mode": "ask"})])
def test_sync_hooks_do_not_pull_or_request_autonomous_git(mode, hook_input, monkeypatch, capsys):
    import io
    import json
    import runpy
    import sys
    path = Path(__file__).resolve().parents[1] / "agents/skills/koi-project-sync/hooks/koi-project-sync-hook.py"
    namespace = runpy.run_path(str(path), run_name="test_hook")
    main = namespace["main"]
    monkeypatch.setitem(main.__globals__, "MODE", mode)
    monkeypatch.setitem(main.__globals__, "git_summary", lambda **kw: pytest.fail("No Git needed for stop/ask"))
    monkeypatch.setattr(sys, "stdin", io.StringIO(json.dumps(hook_input)))
    main()
    assert json.loads(capsys.readouterr().out) == {}


def test_session_hook_does_not_add_a_git_check(monkeypatch, capsys):
    import io
    import json
    import runpy
    import sys
    path = Path(__file__).resolve().parents[1] / "agents/skills/koi-project-sync/hooks/koi-project-sync-hook.py"
    main = runpy.run_path(str(path), run_name="test_hook")["main"]
    calls = []
    monkeypatch.setitem(main.__globals__, "MODE", "session")
    monkeypatch.setitem(main.__globals__, "git_summary", lambda **kw: calls.append(kw) or
                        {"behind": 1, "dirty_project_paths": ["demo/koi-structure/project.md"]})
    monkeypatch.setattr(sys, "stdin", io.StringIO('{}'))
    main()
    reply = json.loads(capsys.readouterr().out)
    assert calls == []
    assert reply == {}


def test_selected_question_in_shared_file(tree):
    import json
    mount, remote = tree
    seed_card(mount)
    path = mount.koi_root / "project.md"
    path.write_text(path.read_text() + "| Another <!-- id:c-other --> | | |\n")
    git(mount.repo_root, "add", ".")
    git(mount.repo_root, "commit", "-m", "second card")
    git(mount.repo_root, "push")
    path = mount.koi_root / "research.json"
    data = {"questions": [{"id": "q1", "card_id": "c-memory", "answer": "one"},
                          {"id": "q2", "card_id": "c-other", "answer": "two"}]}
    path.write_text(json.dumps(data))
    chat = notice(mount)
    rows = chat["git_panel"]["outgoing"]
    assert {row["card"] for row in rows} == {"b/c-memory", "b/c-other"}
    item = queue.enqueue_question("demo", "Отправить выбранное", purpose="git_chat",
                                  conversation_id=chat["id"], git_snapshot=chat["git_snapshot"],
                                  git_selection=["b/c-memory"])
    changes.process(item)
    assert "Отправлено в Git" in queue.find_item(item["id"])["answer"]
    sent = json.loads(git(remote, "show", "koi/research:koi-structure/research.json"))
    assert sent["questions"] == data["questions"][:1]
    assert json.loads(path.read_text()) == data
    assert [r["card"] for r in conversations.find(chat["id"])["git_panel"]["outgoing"]] == ["b/c-other"]


def test_chat_sends_only_selected_card_content(tree):
    import json
    mount, remote = tree
    seed_card(mount)
    root = mount.koi_root
    project = root / "project.md"
    project.write_text(card_document("done").replace("Memory check", "Unselected method edit") +
                       "| Another <!-- id:c-other --> | | |\n")
    (root / "reports").mkdir(exist_ok=True)
    (root / "reports/diagnostics.json").write_text('{"status": 42}')
    (root / "research.json").write_text(json.dumps({"local_only": "private", "questions": [
        {"id": "q", "card_id": "c-memory", "narrative": "Результат проверки памяти."}]}))
    chat = notice(mount)
    rows = chat["git_panel"]["outgoing"]
    assert {r["id"] for r in rows} == {"b/c-other", "b/c-memory"}
    assert next(r for r in rows if r["id"] == "b/c-memory")["detail"] == "Результат проверки памяти."
    item = queue.enqueue_question("demo", "Отправить выбранное", purpose="git_chat",
                                  conversation_id=chat["id"], git_snapshot=chat["git_snapshot"],
                                  git_selection=["b/c-memory"])
    changes.process(item)
    assert "Отправлено в Git" in queue.find_item(item["id"])["answer"]
    ref = "koi/research:koi-structure/"
    assert "diagnostics" not in git(remote, "ls-tree", "-r", "koi/research")
    sent = git(remote, "show", ref + "project.md")
    assert "c-other" not in sent and "Unselected" not in sent
    assert "Memory check" in sent and changes._cards(sent,"demo")["b/c-memory"]["column"] == "done"
    assert "local_only" not in json.loads(git(remote, "show", ref + "research.json"))


def test_selected_card_round_trips_utf8_under_cp1251(tree, monkeypatch):
    import io
    import json

    mount, remote = tree
    seed_card(mount)
    project = mount.koi_root / 'project.md'
    method_title = 'Сравнение моделей — α'
    project.write_text(card_document('running').replace('Memory check', method_title), encoding='utf-8')
    git(mount.repo_root, 'commit', '-am', 'Unicode method baseline')
    git(mount.repo_root, 'push', 'origin', 'koi/research')
    title = 'Исследование α → β'
    project.write_text(card_document('done').replace('Memory check', method_title)
                       .replace('Проверить сокращение памяти', title), encoding='utf-8')
    questions = {'questions': [{'id': 'q-utf8', 'card_id': 'c-memory', 'narrative': 'Результаты — проверены'}]}
    (mount.koi_root / 'research.json').write_text(json.dumps(questions, ensure_ascii=False), encoding='utf-8')
    monkeypatch.setattr(io, 'text_encoding', lambda encoding, stacklevel=2: encoding or 'cp1251')
    monkeypatch.setattr(subprocess, '_text_encoding', lambda: 'cp1251')

    chat = notice(mount)
    row = next(r for r in chat['git_panel']['outgoing'] if r['id'] == 'b/c-memory')
    assert row['title'] == title
    assert row['detail'] == questions['questions'][0]['narrative']
    item = queue.enqueue_question('demo', 'Отправить выбранное', purpose='git_chat',
                                  conversation_id=chat['id'], git_snapshot=chat['git_snapshot'],
                                  git_selection=['b/c-memory'])
    changes.process(item)
    assert 'Отправлено в Git' in queue.find_item(item['id'])['answer']
    sent = subprocess.check_output(['git', 'show', 'koi/research:koi-structure/project.md'], cwd=remote).decode('utf-8')
    assert title in sent and method_title in sent
    sent_questions = subprocess.check_output(['git', 'show', 'koi/research:koi-structure/research.json'], cwd=remote).decode('utf-8')
    assert json.loads(sent_questions) == questions
    message = subprocess.check_output(['git', 'log', '-1', '--format=%s', 'koi/research'], cwd=remote).decode('utf-8')
    assert title in message


def test_incoming_rename_notifies_once(tree):
    mount, remote = tree
    seed_card(mount)
    peer = remote.parent / "peer"
    git(remote.parent, "clone", "-b", "koi/research", str(remote), str(peer))
    git(peer, "config", "user.email", "peer@example.invalid")
    git(peer, "config", "user.name", "Peer")
    (peer / "koi-structure/project.md").write_text(card_document("done").replace("Memory check", "New method"))
    git(peer, "commit", "-am", "finish card")
    git(peer, "push")
    now = datetime(2026, 10, 27, 10, 0)
    items = changes.scan_once(now=now, check_incoming=True)
    assert len(items) == 1
    assert conversations.find(items[0]["conversation_id"])["git_panel"]["behind"] == 1
    changes.process(items[0])
    assert changes.scan_once(now=now + timedelta(minutes=15), check_incoming=True) == []
    assert changes.scan_once(now=now + timedelta(hours=1), check_incoming=True) == []


def test_pull_with_local_edits_keeps_backup_and_asks_about_conflict(tree):
    mount, remote = tree
    colleague_commit(mount, remote, "Remote choice\n")
    (mount.koi_root / "project.md").write_text("Local choice\n")
    (mount.koi_root / "untracked.txt").write_text("Keep this\n")
    chat = notice(mount)
    assert "Какие версии сохранить" in command(chat, "Объединить изменения")["answer"]
    chat = conversations.find(chat["id"])
    assert chat["git_conflicts"] == chat["git_snapshot"]
    assert "объединены" in command(chat, "Объединить с локальными вариантами")["answer"]
    assert (mount.koi_root / "project.md").read_text() == "Local choice\n"
    assert (mount.koi_root / "untracked.txt").read_text() == "Keep this\n"
    assert git(mount.repo_root, "rev-parse", "HEAD") == git(remote, "rev-parse", "koi/research")
    assert git(mount.repo_root, "ls-files", "-u") == ""


def test_sync_external_research_commit_and_new_report(tree):
    mount, remote = tree
    repo = mount.repo_root
    (mount.koi_root / "project.md").write_text("Local card\n")
    git(repo, "commit", "-am", "external research")
    (mount.koi_root / "report.md").write_text("Results\n")
    (repo / "outside.txt").write_text("staged code\n")
    git(repo, "add", "outside.txt")
    chat = notice(mount)
    reply = command(chat, "можно разрешить конфликты и сделать синхронизацию?")
    assert "отправлены" in reply["answer"]
    assert git(remote, "show", "koi/research:koi-structure/report.md") == "Results"
    assert git(remote, "show", "koi/research:outside.txt") == "outside"
    assert git(repo, "diff", "--cached", "--name-only") == "outside.txt"


def test_mixed_commit_even_if_reverted_blocks_push(tree):
    mount, remote = tree
    repo = mount.repo_root
    before = git(remote, "rev-parse", "koi/research")
    (repo / "outside.txt").write_text("code\n")
    (mount.koi_root / "project.md").write_text("card\n")
    git(repo, "commit", "-am", "mixed")
    git(repo, "revert", "--no-edit", "HEAD")
    assert "outside.txt" in command(notice(mount), "git push")["answer"]
    assert git(remote, "rev-parse", "koi/research") == before


def test_pull_blocks_incoming_code(tree):
    mount, remote = tree
    before = git(mount.repo_root, "rev-parse", "HEAD")
    colleague_commit(mount, remote, "foreign code", "../outside.txt")
    assert "outside.txt" in command(notice(mount), "pull")["answer"]
    assert git(mount.repo_root, "rev-parse", "HEAD") == before


def test_sync_merges_independent_updates_and_excludes_widget_code(tree):
    mount, remote = tree
    colleague_commit(mount, remote, "Incoming change\n")
    (mount.koi_root / "results.md").write_text("Local results\n")
    (mount.koi_root / "widget.js").write_text("private code\n")
    assert "отправлены" in command(notice(mount), "Синхронизируй дерево")["answer"]
    assert git(remote, "show", "koi/research:koi-structure/project.md") == "Incoming change"
    assert git(remote, "show", "koi/research:koi-structure/results.md") == "Local results"
    assert "widget.js" not in git(remote, "ls-tree", "-r", "koi/research")


@pytest.mark.parametrize("via_chat", [True, False])
def test_merge_publishes_colleague_finding_only_after_acceptance(tree, monkeypatch, via_chat):
    from koi.projects.sync import _discover_ref_changes
    from koi.adapters import project_mount, rq_discoveries_feed as feed

    mount, remote = tree
    monkeypatch.setattr(feed, "FEED_PATH", remote.parent / "feed.json")
    other = ProjectMount("other", mount.repo_root, remote.parent / "other" / "koi-structure",
                         mount.repo_root, (), True, "koi/other")
    monkeypatch.setattr(project_mount, "list_mounts", lambda: [other, mount])
    clone = remote.parent / "colleague"
    git(remote.parent, "clone", "--branch", "koi/research", str(remote), str(clone))
    root = clone / "koi-structure"
    (root / "project.md").write_text("""# direction: root

Forecast

## method: weights

Weights

<!-- koi:kanban board-weights -->
| backlog | running | done |
| --- | --- | --- |
|  |  | Compare trees <!-- id:c-12345678 --> |
""")
    (root / "research.json").write_text(
        '{"questions":[{"id":"rq-1","method_id":"weights","card_id":"c-12345678",'
        '"question":"Did weights help?","narrative":"The error fell."}]}'
    )
    git(clone, "-c", "user.name=Colleague", "-c", "user.email=c@example.invalid",
        "commit", "-am", "Finish experiment")
    git(clone, "push", "origin", "koi/research")
    git(mount.repo_root, "fetch", "origin", "koi/research")
    chat = notice(mount)
    assert not feed.list_feed()
    if via_chat:
        assert "объединены" in command(chat, "да")["answer"]
    else:
        result = changes.sync.pull_mount(mount, discover_ref_changes=_discover_ref_changes)
        assert result["ok"] and len(result["rq_discoveries"]) == 1
    [item] = feed.list_feed()
    assert (item["project_id"], item["question_id"], item["answer"], item["author"]) == (
        "demo", "rq-1", "The error fell.", "Colleague")
    if via_chat:
        command(conversations.find(chat["id"]), "Объединить изменения")
    else:
        assert not changes.sync.pull_mount(mount, discover_ref_changes=_discover_ref_changes)["rq_discoveries"]
    assert feed.list_feed() == [item]


def test_merge_preserves_both_cards_added_to_same_cell(tree):
    mount, remote = tree
    seed_card(mount)
    def added(cid):
        return card_document("running").replace("|  | Проверить", f"| {cid} <!-- id:{cid} --> | Проверить")
    colleague_commit(mount, remote, added("remote"))
    (mount.koi_root / 'project.md').write_text(added("local"))
    git(mount.repo_root, "add", ".")
    git(mount.repo_root, "commit", "-m", "local card")
    result = changes._execute(mount, changes.snapshot(mount), "merge")
    assert "объединены" in result
    assert set(changes._cards((mount.koi_root / "project.md").read_text(), "demo")) == {
        "b/c-memory", "b/local", "b/remote"}
    assert not git(mount.repo_root, "status", "--porcelain")


def test_done_publishes_chart_row_without_other_edits(tree, monkeypatch):
    from koi import experiments
    from koi.adapters import card_storage
    from koi.core.md_io import parse_project_md
    from koi.experiment_charts import freeze
    import json
    mount, _ = tree
    seed_card(mount)
    root = mount.koi_root
    before, after = [parse_project_md(card_document(s), project_id="demo") for s in ("running", "done")]
    report = root / "reports" / "test.md"
    report.parent.mkdir(exist_ok=True)
    (report.parent / "index.json").write_text(json.dumps({"c-memory": "test.md"}))
    report.write_text('Results\n\n```experiment\n{"metrics":["train/loss","env/return"],"runs":["r"]}\n```\n')
    monkeypatch.setattr(experiments, "snapshot", lambda project: [
        dict(id="r", name="Обучение", metrics={"train/loss": [[1,2],[2,1]], "env/return": [[1,1],[2,3]]})])
    (root / "private.md").write_text("unrelated")
    files = card_storage.prepare(root, after, before)
    files[root / "project.md"] = card_document("done").encode()
    charts = freeze(root, after, before, files)
    card_storage.commit(root, files)
    changes.on_project_saved(before, after, charts)
    changes.scan_once(fetch=True)
    remote = mount.repo_root.parent.parent / "remote.git"
    text = git(remote, "show", "koi/research:koi-structure/reports/test.md")
    assert "Results" in text and "```experiment" not in text
    png, = (report.parent / "assets").glob("chart-*.png")
    assert png.name in text and png.read_bytes().startswith(b"\x89PNG")
    names = git(remote, "ls-tree", "-r", "--name-only", "koi/research")
    assert png.name in names and "private.md" not in names


@pytest.fixture
def unpublished(tree):
    mount, _ = tree
    repo = mount.repo_root
    remote = repo.parent / "empty.git"
    git(repo, "init", "--bare", str(remote))
    git(repo, "remote", "rename", "origin", "old")
    git(repo, "remote", "add", "origin", str(remote))
    git(repo, "rm", "outside.txt")
    git(repo, "commit", "--amend", "-m", "Start research")
    (mount.koi_root / "project.md").write_text(card_document("running"))
    git(repo, "commit", "-am", "Add card")
    return mount, remote


def publish(chat, selected, question=changes.PUBLISH):
    item = queue.enqueue_question("demo", question, purpose="git_chat", conversation_id=chat["id"],
                                  git_snapshot=chat["git_snapshot"], git_selection=selected)
    changes.process(item)
    return queue.find_item(item["id"])["answer"]


def test_first_publish_requires_confirmation_and_preserves_selection(unpublished):
    mount, remote = unpublished
    (mount.koi_root / "project.md").write_text(card_document("done"))
    (mount.koi_root / "note.md").write_text("Local notes")
    chat = notice(mount)
    panel = chat["git_panel"]
    assert panel["publish_branch"] == "koi/research"
    assert [s.split(" ", 1)[1] for s in panel["commits"]] == ["Add card", "Start research"]
    assert "подтвердите" in publish(chat, ["b/c-memory"], "Отправить выбранные изменения")
    assert not git(remote, "branch")
    assert "Отправлено в Git" in publish(chat, ["b/c-memory"])
    assert git(remote, "rev-list", "--count", "koi/research") == "3"
    assert "note.md" not in git(remote, "ls-tree", "-r", "--name-only", "koi/research")
    assert (mount.koi_root / "note.md").read_text() == "Local notes"
    assert not changes.snapshot(mount)["panel"]["publish_branch"]


def test_first_publish_existing_commits_only(unpublished):
    mount, remote = unpublished
    chat = notice(mount)
    assert "Отправлено в Git" in publish(chat, [])
    assert git(remote, "rev-parse", "koi/research") == git(mount.repo_root, "rev-parse", "HEAD")


def test_first_publish_checks_intermediate_history(unpublished):
    mount, _ = unpublished
    (mount.repo_root / "outside.txt").write_text("outside")
    git(mount.repo_root, "add", ".")
    git(mount.repo_root, "commit", "-m", "Outside")
    git(mount.repo_root, "rm", "outside.txt")
    git(mount.repo_root, "commit", "-m", "Remove")
    assert "outside.txt" in changes.snapshot(mount)["panel"]["history_problem"]


def test_first_publish_rechecks_remote(unpublished):
    mount, remote = unpublished
    chat = notice(mount)
    git(mount.repo_root, "push", str(remote), "HEAD~1:refs/heads/koi/research")
    assert "Появились новые правки" in publish(chat, [])
    assert git(remote, "rev-list", "--count", "koi/research") == "1"


def test_first_publish_cannot_update_branch_created_after_check(unpublished):
    from koi.agent_chat.git_selection import send
    mount, remote = unpublished
    state = changes.snapshot(mount)
    git(mount.repo_root, "push", str(remote), "HEAD~1:refs/heads/koi/research")
    assert "не удалась" in send(mount, state, [], publish=True)
    assert git(remote, "rev-list", "--count", "koi/research") == "1"


def test_first_publish_unreachable_origin_is_not_missing_branch(unpublished):
    mount, remote = unpublished
    git(mount.repo_root, "remote", "set-url", "origin", str(remote / "missing"))
    chat = notice(mount)
    assert "Не удалось получить" in publish(chat, [])
    assert not git(remote, "branch")


def test_invalid_remote_kanban_keeps_chat_usable(tree):
    mount, remote = tree
    seed_card(mount)
    original = git(mount.repo_root, "rev-parse", "HEAD")
    colleague_commit(mount, remote, card_document("done").rstrip() + " Лишняя <!-- id:c-extra --> |\n")
    chat = notice(mount)
    for question in ("а почему?", "Проверить изменения", "Объединить изменения"):
        answer = command(chat, question)["answer"]
        assert "входящих изменений" in answer and "лишние ячейки" in answer
    assert git(mount.repo_root, "rev-parse", "HEAD") == original


def test_quiet_area_updates_and_independent_schedule(tree):
    mount, remote = tree
    seed_card(mount)
    now = datetime(2026, 10, 27, 10)

    def scan(minutes):
        return changes.scan_once(now=now + timedelta(minutes=minutes), check_incoming=True)

    assert not scan(0)
    peer = remote.parent / "peer"
    git(remote.parent, "clone", "-b", "koi/research", str(remote), str(peer))
    git(peer, "config", "user.email", "peer@example.invalid")
    git(peer, "config", "user.name", "Peer")
    report = peer / "koi-structure/reports/result.md"
    report.parent.mkdir()
    report.write_text("New report")
    git(peer, "add", ".")
    git(peer, "commit", "-m", "report")
    git(peer, "push")
    assert not scan(9)
    assert changes._chat(mount)["git_panel"]["behind"] == 0
    assert not scan(10)
    panel = changes._chat(mount)["git_panel"]
    assert panel["behind"] == 1
    assert panel["areas"]["Эксперименты"][0]["path"] == "reports/result.md"
    (mount.koi_root / "sketch.excalidraw").write_text("{}")
    git(mount.repo_root, "add", ".")
    git(mount.repo_root, "commit", "-m", "canvas")
    assert not scan(20)
    assert changes._chat(mount)["git_panel"]["ahead"] == 1  # File preview updates on every scan, outgoing alerts remain hourly.
    assert not scan(60)
    chat = changes._chat(mount)
    assert chat["git_panel"]["ahead"] == 1
    assert chat["git_panel"]["areas"]["Холст"][0]["direction"] == "outgoing"
    assert not conversations.messages(chat["id"])
    for hour in (2, 3):
        (mount.koi_root / "project.md").write_text(card_document("running").replace("Memory check", f"Name {hour}"))
        item, = scan(hour * 60)
        changes.process(item)
    assert len(conversations.messages(chat["id"])) == 1
    assert changes._chat(mount)["unread_count"] == 1


def test_repair_requires_review_of_unchanged_tree(tree):
    mount, _ = tree
    seed_card(mount)
    conversations.ensure_git_chats(["demo"])
    chat = changes._chat(mount)
    assert "предпросмотра" in command(chat, "Примени исправление", changes.snapshot(mount)["token"])["answer"]
    preview = command(chat, "Подготовь исправление", changes.snapshot(mount)["token"])
    assert "Примени исправление" in preview["answer"]
    assert not (mount.koi_root / "reports/index.json").exists()
    (mount.koi_root / "project.md").write_text(card_document("done"))
    assert "изменилось" in command(changes._chat(mount), "Примени исправление")["answer"]
    command(changes._chat(mount), "Подготовь исправление")
    assert "применено локально" in command(changes._chat(mount), "Примени исправление")["answer"]
    assert (mount.koi_root / "reports/index.json").exists()


@pytest.mark.parametrize("incoming", [True, False])
def test_ten_research_files_notify_once_in_either_direction(tree, incoming):
    mount, remote = tree
    seed_card(mount)
    repo = mount.repo_root
    if incoming:
        repo = remote.parent / "other"
        git(remote.parent, "clone", "-b", "koi/research", str(remote), str(repo))
        git(repo, "config", "user.email", "other@example.invalid")
        git(repo, "config", "user.name", "Other")
    folder = repo / "koi-structure/paper"
    folder.mkdir()
    for hour, count in enumerate([9, 10, 10]):
        for n in range(count):
            (folder / f"{n}.md").write_text("Notes")
        if incoming and hour < 2:
            git(repo, "add", ".")
            git(repo, "commit", "-m", f"Notes {count}")
            git(repo, "push")
        items = changes.scan_once(now=datetime(2026, 10, 27, 10 + hour), check_incoming=True)
        assert len(items) == int(hour == 1)
        if items:
            changes.process(items[0])
            chat = changes._chat(mount)
            direction = "incoming" if incoming else "outgoing"
            assert chat["git_panel"]["alerts"][direction] == ["Статья"]
            assert "файлов: 10" in chat["git_summary"]
            if incoming:
                assert len(chat["git_panel"]["history"][direction]) == 2


def test_separate_proposed_commits_and_unselected_file(tree):
    from koi.agent_chat.git_selection import send
    mount, remote = tree
    seed_card(mount)
    for folder in ["paper", "literature", "knowledge"]:
        (mount.koi_root / folder).mkdir()
        (mount.koi_root / folder / "test.md").write_text(folder)
    state = changes.snapshot(mount)
    chosen = [p["id"] for p in state["panel"]["plans"] if p["area"] != "Статья"]
    assert len(chosen) == 2
    assert send(mount, state, chosen).startswith("Отправлено")
    assert git(remote, "rev-list", "--count", state["head"] + "..koi/research") == "2"
    assert git(mount.repo_root, "status", "--porcelain") == "?? koi-structure/paper/"


def test_overlap_is_important_even_for_one_report(tree):
    mount, remote = tree
    seed_card(mount)
    other = remote.parent / "other"
    git(remote.parent, "clone", "-b", "koi/research", str(remote), str(other))
    for repo in [mount.repo_root, other]:
        (repo / "koi-structure/reports").mkdir()
        (repo / "koi-structure/reports/r.md").write_text(repo.name)
    git(other, "add", ".")
    git(other, "-c", "user.email=test@example.invalid", "-c", "user.name=Other", "commit", "-m", "report")
    git(other, "push")
    git(mount.repo_root, "fetch")
    state = changes.snapshot(mount)
    assert "Возможен конфликт" in changes._summary(state)
    assert state["panel"]["alerts"]["incoming"] == ["Эксперименты"]


def test_agent_commit_groups_are_bounded_by_reviewed_files(tree, monkeypatch):
    from koi.agent_chat.git_overview import regenerate
    mount, _ = tree
    seed_card(mount)
    folder = mount.koi_root / "paper"
    folder.mkdir()
    for doc in ("introduction", "methods"):
        (folder / f"{doc}.md").write_text("Draft")
    state = changes.snapshot(mount)
    with pytest.raises(RuntimeError):
        regenerate(state, "Статья", lambda _: '[{"title":"extra","detail":"bad","files":[0,2]}]')
    groups = '[{"title":"Introduction","detail":"First","files":[0]},{"title":"Methods","detail":"Second","files":[1]}]'
    monkeypatch.setattr(changes, "_suggest", lambda *_: groups)
    changes.scan_once(now=datetime(2026, 10, 27, 10), check_incoming=True)
    cid = changes._chat(mount)["id"]
    changes._prepare_plans(cid, state, None)
    assert len(changes._chat(mount)["git_panel"]["plans"]) == 2
    assert not conversations.messages(cid)
    assert git(mount.repo_root, "rev-parse", "HEAD") == state["head"]


def test_git_panel_refreshes_after_local_excludes_change(tree, monkeypatch):
    from api.routers import agents
    from koi.adapters.project_install import ensure_research_excludes

    mount, _ = tree
    frames = mount.koi_root / "reports/demo/assets/run/episodes/episode_01/frames"
    frames.mkdir(parents=True)
    (frames / "001.png").touch()
    (mount.koi_root / "reports/demo/plot.png").touch()
    conversations.ensure_git_chats(["demo"])
    cid = changes._chat(mount)["id"]
    monkeypatch.setattr(agents, "_check_scope", lambda *args: None)

    def files():
        row = agents.get_conversation(cid)["conversation"]
        return {f["path"] for f in row["git_panel"]["areas"]["Эксперименты"]}

    assert len(files()) == 2
    ensure_research_excludes(mount.repo_root)
    assert files() == {"reports/demo/plot.png"}
    monkeypatch.setattr(changes, "snapshot", lambda *_: pytest.fail("unnecessary rescan"))
    assert files() == {"reports/demo/plot.png"}


def test_pull_replays_uncommitted_cards_without_publishing(tree):
    mount, remote = tree
    knowledge = mount.koi_root / "KNOWLEDGE.md"
    knowledge.write_text("before")
    seed_card(mount)
    def added(cid):
        return card_document("running").replace("|  | Проверить", f"| {cid} <!-- id:{cid} --> | Проверить")
    colleague_commit(mount, remote, added("remote"))
    project = mount.koi_root / "project.md"
    project.write_text(added("local"))
    peer = remote.parent / "colleague"
    (peer / "koi-structure/KNOWLEDGE.md").write_text("incoming")
    git(peer, "commit", "-am", "knowledge")
    git(peer, "push", "origin", "koi/research")
    git(mount.repo_root, "fetch", "origin")
    state = changes.snapshot(mount)
    assert "объединены" in changes._execute(mount, state, "merge")
    assert knowledge.read_text() == "incoming"
    assert set(changes._cards(project.read_text(), "demo")) == {"b/c-memory", "b/local", "b/remote"}
    assert git(mount.repo_root, "rev-parse", "HEAD") == state["remote"]
    assert git(mount.repo_root, "status", "--porcelain") == "M koi-structure/project.md"
    assert not git(mount.repo_root, "diff", "--cached", "--name-only")


def test_pull_asks_before_overwriting_uncommitted_card(tree):
    mount, remote = tree
    seed_card(mount)
    colleague_commit(mount, remote, card_document("done"))
    project = mount.koi_root / "project.md"
    project.write_text(card_document("backlog"))
    state = changes.snapshot(mount)
    with pytest.raises(changes.MergeConflict, match="c-memory"):
        changes._execute(mount, state, "merge")
    assert changes.snapshot(mount)["token"] == state["token"]
    assert project.read_text() == card_document("backlog")
    assert not git(mount.repo_root, "ls-files", "-u")
    changes._execute(mount, state, "merge_ours")
    assert changes._cards(project.read_text(), "demo")["b/c-memory"]["column"] == "backlog"
    assert git(mount.repo_root, "rev-parse", "HEAD") == state["remote"]


def test_pull_combines_node_fields_without_a_board(tree):
    mount, remote = tree
    project = mount.koi_root / "project.md"
    base = card_document("running").split("<!-- koi:kanban")[0]
    project.write_text(base)
    git(mount.repo_root, "commit", "-am", "nodes")
    git(mount.repo_root, "push", "origin", "koi/research")
    colleague_commit(mount, remote, base + "Incoming description\n")
    project.write_text(base.replace("Memory check", "Local title"))
    state = changes.snapshot(mount)
    changes._execute(mount, state, "merge")
    assert "Local title\n\nIncoming description" in project.read_text()
    assert git(mount.repo_root, "rev-parse", "HEAD") == state["remote"]


def test_unpublished_files_follow_report_links(tree):
    mount, _ = tree
    seed_card(mount)
    root = mount.koi_root / "reports"
    assets = root / "method/assets"
    assets.mkdir(parents=True)
    (root / "index.json").write_text('{"c-memory":"method/check.md"}')
    report = assets.parent / "check.md"
    report.write_text("Results\n")
    files = ["a [1].gif", "data.csv", "view.html", "temp.png", "hidden.png"]
    for name in files:
        (assets / name).write_bytes(b"sample")
    exclude = changes._exclude_path(mount.repo_root)
    with exclude.open("a") as out:
        out.write("hidden.png\n")
    original = exclude.read_bytes()
    state = changes.snapshot(mount)
    assert not any("/assets/" in p for p in state["files"])
    assert git(mount.repo_root, "check-ignore", str(assets / files[0]))
    assert exclude.read_bytes().startswith(original)
    report.write_text('![figure](assets/a%20%5B1%5D.gif)\n\n<a href="assets/data.csv">data</a>\n\n'
                      '[viewer](assets/view.html#plot)\n\n![private](assets/hidden.png)\n\n'
                      '```md\n![example](assets/temp.png)\n```\n')
    updated = changes.snapshot(mount)
    assert updated["token"] != state["token"]
    assert {Path(p).name for p in updated["files"] if "/assets/" in p} == set(files[:3])
    plan = next(p for p in updated["panel"]["plans"] if p["card"] == "b/c-memory")
    assert plan["area"] == "Дерево"
    assert {Path(p).name for p in plan["paths"]} == {"check.md", *files[:3]}
    report.write_text("Results\n")
    assert not any("/assets/" in p for p in changes.snapshot(mount)["files"])
    assert all((assets / name).exists() for name in files)


def test_tracked_and_shared_report_images(tree):
    mount, _ = tree
    seed_card(mount)
    root = mount.koi_root / "reports"
    root.mkdir(exist_ok=True)
    (root / "index.json").write_text('{"a":"a.md","b":"b.md"}')
    image = root / "plot.png"
    image.write_bytes(b"one")
    for name in ["a.md", "b.md"]:
        (root / name).write_text("![chart](plot.png)")
    (root / "a.md").write_text("No image")
    assert "koi-structure/reports/plot.png" in changes.snapshot(mount)["files"]
    git(mount.repo_root, "add", "koi-structure/reports/plot.png")
    git(mount.repo_root, "commit", "-m", "published plot")
    (root / "b.md").write_text("No image")
    image.write_bytes(b"two")
    assert "koi-structure/reports/plot.png" in changes.snapshot(mount)["files"]


def test_selected_report_sends_only_referenced_assets(tree):
    from koi.agent_chat.git_selection import send
    mount, remote = tree
    seed_card(mount)
    root = mount.koi_root / "reports"
    root.mkdir(exist_ok=True)
    (root / "index.json").write_text('{"c-memory":"check.md"}')
    (root / "check.md").write_text("Before")
    git(mount.repo_root, "add", ".")
    git(mount.repo_root, "commit", "-m", "report")
    git(mount.repo_root, "push", "origin", "koi/research")
    (root / "local.csv").write_text("raw")
    (root / "plot.png").write_bytes(b"chart")
    changes.snapshot(mount)
    (root / "check.md").write_text("![Plot](plot.png)")
    state = changes.snapshot(mount)
    plan, = state["panel"]["plans"]
    assert send(mount, state, [plan["id"]]).startswith("Отправлено в Git")
    names = git(remote, "ls-tree", "-r", "--name-only", "koi/research")
    assert "plot.png" in names and "local.csv" not in names
    assert (root / "local.csv").read_text() == "raw"


def test_legacy_checks_allowed_only_on_receipt(tree):
    mount, remote = tree
    repo = mount.repo_root
    folder = mount.koi_root / "reports/method/checks"
    folder.mkdir(parents=True)
    (folder / "notes.md").write_text("Checks")
    git(repo, "add", ".")
    git(repo, "commit", "-m", "report")
    git(repo, "push", "origin", "koi/research")
    colleague_commit(mount, remote, "touch SHOULD_NOT_RUN\n", "reports/method/checks/check.sh")
    state = changes.snapshot(mount)
    assert not state["panel"]["incoming_problem"]
    assert "объединены" in changes._execute(mount, state, "merge")
    assert (folder / "check.sh").exists() and not (repo / "SHOULD_NOT_RUN").exists()
    (folder / "local.py").write_text("pass")
    assert not changes.snapshot(mount)["files"]
    git(repo, "add", ".")
    git(repo, "commit", "-m", "local script")
    assert "local.py" in changes.snapshot(mount)["panel"]["history_problem"]


def test_legacy_checks_reject_symlinks_and_other_locations(tree):
    mount, _ = tree
    repo = mount.repo_root
    base = git(repo, "rev-parse", "HEAD")
    script = mount.koi_root / "reports/method/checks/run.py"
    script.parent.mkdir(parents=True)
    script.symlink_to("../../../project.md")
    git(repo, "add", ".")
    git(repo, "commit", "-m", "link")
    assert "run.py" in changes._history_problem(repo, "koi-structure", base, "HEAD", incoming=True)
    assert not changes._legacy_report_check("koi-structure", "koi-structure/reports/run.py")
    assert not changes._legacy_report_check("koi-structure", "koi-structure/checks/run.sh")


@pytest.mark.parametrize("via_save", [True, False])
def test_deleted_node_triggers_named_notice_without_card_change(tree, monkeypatch, via_save):
    from koi.core.md_io import parse_project_md
    mount, _ = tree
    path = mount.koi_root / "project.md"
    after = card_document("running")
    before = after + "\n## program: full-training-pipeline\n\nФреймворк полного цикла обучения\n"
    path.write_text(before)
    git(mount.repo_root, "commit", "-am", "add program")
    git(mount.repo_root, "push", "origin", "koi/research")
    now = datetime(2026, 10, 27, 10)
    if not via_save:
        assert not changes.scan_once(now=now, fetch=False)
    path.write_text(after)
    if via_save:
        changes.on_project_saved(parse_project_md(before), parse_project_md(after))
        assert "demo" in changes._load_schedule()["pending"]
    expected = "Удалён узел «Фреймворк полного цикла обучения»"
    response = "Изменения в дереве." if via_save else f"Из дерева {expected.lower()}."
    monkeypatch.setattr(changes, "_suggest", lambda *_: response)
    item, = changes.scan_once(now=now, fetch=False)
    changes.process(item)
    assert queue.find_item(item["id"])["answer"].casefold().count(expected.casefold()) == 1
    assert expected in changes._chat(mount)["git_summary"]
    assert not changes.scan_once(now=now, fetch=False)
    assert git(mount.repo_root, "status", "--porcelain") == "M koi-structure/project.md"


def test_upgrade_notices_recent_node_deletion_offline(tree, monkeypatch):
    mount, _ = tree
    path = mount.koi_root / "project.md"
    path.write_text(card_document("running") + "\n## program: pipeline\n\nTraining pipeline\n")
    git(mount.repo_root, "commit", "-am", "program")
    git(mount.repo_root, "push", "origin", "koi/research")
    path.write_text(card_document("running"))
    changes._save_schedule({"columns": {"demo": {"b/c-memory": "running"}}, "outgoing_slot": 1})
    monkeypatch.setattr(changes, "_refresh_branch", lambda _: False)
    item, = changes.scan_once(now=datetime(2026, 10, 27, 10))
    assert changes._chat(mount)["git_fetch_failed"]
    monkeypatch.setattr(changes, "_suggest", lambda *_: None)
    changes.process(item)
    assert "Удалён узел «Training pipeline»" in queue.find_item(item["id"])["answer"]
    assert not changes._chat(mount)["git_proposal"]
