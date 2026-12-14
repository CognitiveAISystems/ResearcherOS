<h1 align="center">
  <img src="docs/assets/readme-banner.gif" width="100%" alt="ResearcherOS — Every experiment should make the next one smarter.">
</h1>

**ResearcherOS helps research teams keep a record of what they tried, what they learned and under which conditions.**

Researchers and AI agents can test different hypotheses in parallel. Agents log progress and write experiment reports. Your team shares plans and findings through Git, so even a result that never makes it into a paper can guide the next experiment.

<p align="center">
  <a href="#how-it-works">How it works</a> ·
  <a href="#features">Features</a> ·
  <a href="#project-news">News</a> ·
  <a href="#installation">Installation</a> ·
  <a href="#use-your-own-ide">Use your own IDE</a> ·
  <a href="#starterkit">StarterKit</a>
</p>

## How it works

**Does a larger context window improve model accuracy?** Imagine two researchers testing the same model in parallel. One sees no improvement. The other sees a clear gain.

**Log the experiment.** Each researcher works with an agent to record the dataset, context limit and accuracy for each run. One researcher tested documents that already fit within the original window. The other tested longer documents that the model previously had to truncate.

**Share the findings.** Each researcher includes the document lengths in their conclusion and pushes the experiment card and its linked finding through Git. Once colleagues pull both updates, they can see why the results might differ.

**Plan the next test.** The team decides to vary document length on a single dataset. The run that showed no improvement helped identify which variable to isolate.

![ResearcherOS tour — research tree, experiment board, findings, paper editor, literature map and project canvas](docs/assets/readme-tour.gif)

[Watch the demo on YouTube](https://youtu.be/FZC6wRcdMI8)

## Features

- **Experiment logging.** Agents update the task checklist and record progress in the experiment monitor. Each report brings together the question, method, metrics, results and conclusions.
- **Git sync.** Review changes before sharing them. Selecting cards includes their linked findings and excludes report files and run artifacts. To share report files too, sync the full research tree. Teammates can review incoming changes before merging them into their local copy.
- **Research tree and Kanban.** Connect hypotheses to a common question, plan experiments and track which tests are underway.
- **Knowledge base.** Ask what the team has already tried and check the evidence in the original reports.
- **Literature review.** Group papers from your local library, arXiv and Zotero by topic and draft a review.
- **Paper writing.** Write with your team using shared reports. Trace claims in the manuscript back to the experiments that support them.

## Project news

![ResearcherOS roadmap, approximate dates — Alpha 15 Oct, Beta (current) 15 Dec, Pre-prod 15 Mar, Prod 15 Jul](docs/assets/readme-roadmap.png)

**ResearcherOS is free to use and currently in beta.** [Try it with your team](#installation) or [explore a sample project](#starterkit).

Before release, we plan to test the full workflow from question to finding. After release, we plan to add more ways to visualize results and expand the ResearcherOS Hub catalog.

### What’s new in Beta

| Area | Update |
|------|--------|
| **New IDE and design** | The [ResearcherOS IDE](#researcheros-desktop-app) brings the research tree, experiment reports and agent conversations into one workspace. You can still use [your own IDE](#use-your-own-ide). |
| **Research trees** | Rename trees to make projects easier to find across the workspace. If setup is interrupted, pick up where you left off or start over. |
| **Kanban** | Switch views and filter cards by tag to see which experiments are underway. Check progress on each card and return to the board when you close it. |
| **Agent skills** | Agents follow ResearcherOS skills more consistently. They log progress in the monitor and keep the experiment setup, results and conclusions together in the report. |

**Stability and reliability**<br>
Chat follows the selected tree, and Git sync checks outgoing commits while preserving staged code. We also improved local compilation of NeurIPS drafts and made language settings more consistent across the interface and built-in skills.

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
