<h1 align="center">
  <img src="docs/assets/readme-banner.gif" width="100%" alt="ResearcherOS — Every experiment should make the next one smarter.">
</h1>

ResearcherOS helps your team test hypotheses with AI agents. Explore the research tree to see who’s working on each question and trace each finding back to the experiment report.

<p align="center">
  <a href="#how-it-works">How it works</a> ·
  <a href="#features">Features</a> ·
  <a href="#project-news">News</a> ·
  <a href="#installation">Installation</a> ·
  <a href="#use-your-own-ide">Use your own IDE</a> ·
  <a href="#starterkit">StarterKit</a>
</p>

## How it works

<p align="center"><strong>Question → Hypothesis → Test → Finding</strong></p>

Does the new version of your model make fewer mistakes on long documents? Decide how much the error rate needs to drop for the change to count as a success. Ask your agent to test both versions on the same documents, then review the results in the report.

[Watch the demo on YouTube](https://youtu.be/FZC6wRcdMI8)

## Features

- **Research tree.** Connect each question to the hypotheses and methods you want to test.
- **Experiments.** Plan work on a Kanban board and keep each report with its experiment card.
- **Knowledge base.** Find past conclusions and the reports that support them.
- **Literature review.** Group papers from your local library, arXiv and Zotero by topic and draft a review.
- **Paper writing.** Collect research materials and work on a manuscript with your team.
- **Git sync.** Track changes to your tree, reports and research materials in Git.

## Project news

![ResearcherOS roadmap, approximate dates — Alpha 15 Oct, Beta (current) 15 Dec, Pre-prod 15 Mar, Prod 15 Jul](docs/assets/readme-roadmap.png)

**ResearcherOS is in beta.** Teams can save experiment results and share them through Git. Before release, we plan to test the reliability of the full workflow from question to finding. After release, we plan to add more ways to visualize results and expand the ResearcherOS Hub catalog.

### What’s new in Beta

Beta introduces the [ResearcherOS IDE](#researcheros-desktop-app) with a redesigned workspace for research trees, experiments and agent conversations. You can also keep using [your own IDE](#use-your-own-ide) with ResearcherOS skills.

| Area | Update |
|------|--------|
| **Research trees** | Rename trees across the workspace. If setup is interrupted, resume where you left off or start over. |
| **Kanban** | Switch board views, filter cards, tag experiments and track progress. When you close an experiment card, you return to the board. |
| **Agent skills** | Agents now follow ResearcherOS skills more consistently. Progress updates go to the monitor so reports stay focused on methods, results and conclusions. |
| **Research chat** | Conversations stay linked to their tree or experiment. When you switch trees, chat filters and new conversations follow your selection. |
| **Git sync** | Choose which research changes to share. ResearcherOS checks outgoing commits and keeps your staged code intact. |
| **Paper drafts** | Create and compile a NeurIPS draft locally without an AI agent. The desktop app now includes the NeurIPS style file. |
| **Language settings** | Choose English or Russian for the interface and built-in skills. |

<details>
<summary>Earlier updates</summary>

| Date | Update |
|------|--------|
| 2026-11-10 | **Desktop installers.** Download ResearcherOS for macOS, Windows and Linux from GitHub Releases. |
| 2026-11-10 | **Report editor.** Add and edit tables, checklists and equations directly in a report. |
| 2026-11-10 | **Claude Code support.** Choose Claude Code alongside Cursor and Codex when creating a tree. The repository now includes `CLAUDE.md` and a hooks template for IDE users. |
| 2026-11-10 | **Project skills.** Write agent instructions for a card, a method or an entire tree. |
| 2026-11-09 | **Agent connections.** An ACP-style interface lets you work with different agents in ResearcherOS chat. |
| 2026-11-09 | **OpenCode integration.** Use OpenCode in chat or assign it research tasks. |
| 2026-11-02 | **Engineering trees.** Record engineering decisions alongside methods and tasks. |
| 2026-07-24 | **Widgets.** Add custom panels to your project workspace. |
| 2026-07-22 | **Literature review.** Organize papers from your library, arXiv and Zotero by topic and draft a related work section. |
| 2026-07-22 | **Hub skills catalog.** Share agent skill packages through public projects. |

</details>

## Installation

### Prerequisites

- **Git 2.42.0 or later**<br>ResearcherOS uses `git worktree add --orphan` to create a research branch with its own history. Check your version with `git --version` or [download Git](https://git-scm.com/downloads).
- **One AI agent**<br>Install and configure [Codex CLI](https://developers.openai.com/codex/cli/), [Cursor CLI](https://cursor.com/docs/cli/installation), [Claude Code](https://www.anthropic.com/claude-code) or [OpenCode CLI](https://opencode.ai/docs/).
- **A project**<br>Use a local Git repository with at least one commit.

### ResearcherOS desktop app

Choose your platform to open [GitHub Releases](https://github.com/CognitiveAISystems/ResearcherOS/releases). Under **Assets**, download the matching file for your system.

<p align="center">
  <a href="https://github.com/CognitiveAISystems/ResearcherOS/releases"><img src="docs/assets/download-mac.png" width="260" alt="macOS — .dmg for Apple Silicon (arm64) or Intel (x64)"></a>
  <a href="https://github.com/CognitiveAISystems/ResearcherOS/releases"><img src="docs/assets/download-windows.png" width="260" alt="Windows — .exe installer"></a>
  <a href="https://github.com/CognitiveAISystems/ResearcherOS/releases"><img src="docs/assets/download-linux.png" width="260" alt="Linux — .AppImage for x86_64"></a>
</p>

<details>
<summary><strong>macOS — installation and first launch</strong></summary>

1. Open the DMG for your processor and drag `ResearcherOS.app` into `/Applications`. If you lack write access, use `~/Applications`.
2. Open the app and complete setup.
3. If macOS blocks the first launch, verify that you downloaded the app from the project’s release page before allowing it to open under **System Settings → Privacy & Security**.

The macOS builds use an ad hoc signature and lack Apple Developer ID signing and notarization. The automated launch test does not cover Gatekeeper checks after a browser download on another Mac.

**Install from source**

Clone the beta branch and open the installer folder.

```bash
git clone --branch beta https://github.com/CognitiveAISystems/ResearcherOS.git ResearcherOS
cd ResearcherOS
open installers
```

Double-click the `.command` file. The script needs an internet connection to download dependencies and builds the app at `~/Applications/ResearcherOS.app`. See the [Mac installation guide (in Russian)](docs/site/start/mac.html).

</details>

<details>
<summary><strong>Windows — installation</strong></summary>

1. Download and run the `.exe` installer for your release.
2. Follow the installer prompts, then open ResearcherOS.

</details>

<details>
<summary><strong>Linux — installation and requirements</strong></summary>

The Linux build targets Intel and AMD x86_64 systems with glibc 2.35 or later, including Ubuntu 22.04 and later. We’ve tested it on Pop!_OS 22.04. Testing on other distributions is ongoing.

1. Download the `.AppImage` file and enable execution in its file properties.
2. Run the file and complete setup.

</details>

<details>
<summary><strong>Updating the desktop app</strong></summary>

Back up your research data before your first update. ResearcherOS stores settings and research data separately from the app, but in-place upgrades still need manual verification.

Quit ResearcherOS and install the new version from the same release channel. On macOS, replace the app in your Applications folder. If you installed from source, run `git pull` in the repository and rerun the installer script.

</details>

### Use your own IDE

[Install the research skills](skills-instalation.md) in your project repository to work with your agent without the desktop app. The installation guide is in Russian.

## StarterKit

Try [StarterKit](https://github.com/ZoyaV/researcheros_starter_kit), a hands-on sample project for exploring ResearcherOS.
