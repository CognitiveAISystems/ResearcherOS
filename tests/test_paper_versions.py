"""Git snapshots for a paper's main.tex."""

from __future__ import annotations

import subprocess
from pathlib import Path

from koi.paper.versions import list_paper_versions, paper_tex_at_commit


def _git(cwd: Path, *args: str) -> str:
    result = subprocess.run(
        ["git", "-c", "user.name=test", "-c", "user.email=test@example.test", *args],
        cwd=cwd,
        check=True,
        capture_output=True,
        text=True,
    )
    return result.stdout.strip()


def test_list_and_show_paper_versions(tmp_path: Path) -> None:
    repo = tmp_path / "papers"
    repo.mkdir()
    _git(repo, "init", "-q")
    _git(repo, "branch", "-M", "main")
    tex = repo / "koi-structure" / "paper" / "neurips" / "main.tex"
    tex.parent.mkdir(parents=True)
    tex.write_text("first\n", encoding="utf-8")
    _git(repo, "add", "koi-structure/paper/neurips/main.tex")
    _git(repo, "commit", "-qm", "Add paper")
    first = _git(repo, "rev-parse", "HEAD")
    tex.write_text("second\n", encoding="utf-8")
    _git(repo, "add", "koi-structure/paper/neurips/main.tex")
    _git(repo, "commit", "-qm", "Rewrite opening")
    second = _git(repo, "rev-parse", "HEAD")
    tex.write_text("draft\n", encoding="utf-8")

    versions = list_paper_versions("demo", tex)
    assert versions["dirty"] is True
    assert versions["head"] == second
    assert [item["sha"] for item in versions["commits"]] == [second, first]
    assert versions["commits"][0]["subject"] == "Rewrite opening"
    assert paper_tex_at_commit("demo", tex, first[:8]) == "first\n"
    assert paper_tex_at_commit("demo", tex, second) == "second\n"


def test_incoming_commits_are_flagged(tmp_path: Path) -> None:
    repo = tmp_path / "papers"
    repo.mkdir()
    _git(repo, "init", "-q")
    _git(repo, "branch", "-M", "main")
    tex = repo / "koi-structure" / "paper" / "neurips" / "main.tex"
    tex.parent.mkdir(parents=True)
    tex.write_text("first\n", encoding="utf-8")
    _git(repo, "add", "koi-structure/paper/neurips/main.tex")
    _git(repo, "commit", "-qm", "Add paper")
    tex.write_text("remote\n", encoding="utf-8")
    _git(repo, "add", "koi-structure/paper/neurips/main.tex")
    _git(repo, "commit", "-qm", "Remote edit")
    remote = _git(repo, "rev-parse", "HEAD")
    _git(repo, "update-ref", "refs/remotes/origin/main", remote)
    _git(repo, "reset", "--hard", "HEAD~1")

    versions = list_paper_versions("demo", tex)
    assert versions["behind"] == 1
    assert versions["commits"][0]["sha"] == remote
    assert versions["commits"][0]["incoming"] is True
    assert versions["commits"][0]["subject"] == "Remote edit"


def test_paper_commit_and_divergent_pull_credit_koi(tmp_path):
    from koi.adapters.git_message import KOI_TRAILER
    from koi.paper.versions import commit_and_push_paper, pull_paper_versions

    remote = tmp_path / "remote.git"
    _git(tmp_path, "init", "--bare", "-b", "main", str(remote))
    repo = tmp_path / "local"
    _git(tmp_path, "clone", str(remote), str(repo))
    _git(repo, "config", "user.name", "Researcher")
    _git(repo, "config", "user.email", "researcher@example.org")
    _git(repo, "config", "pull.rebase", "false")
    _git(repo, "commit", "--allow-empty", "-m", "Initial")
    _git(repo, "push", "-u", "origin", "main")
    tex = repo / "paper" / "main.tex"
    tex.parent.mkdir()
    tex.write_text("Draft")
    commit_and_push_paper("demo", tex, slug="paper")
    assert _git(remote, "log", "-1", "--format=%(trailers)") == KOI_TRAILER

    other = tmp_path / "other"
    _git(tmp_path, "clone", str(remote), str(other))
    _git(other, "commit", "--allow-empty", "-m", "Remote")
    _git(other, "push")
    _git(repo, "commit", "--allow-empty", "-m", "Local")
    pull_paper_versions("demo", tex)
    assert _git(repo, "log", "-1", "--format=%(trailers)") == KOI_TRAILER
    assert _git(repo, "log", "-1", "--format=%B", "HEAD^") == "Local"
