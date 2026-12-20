# cmd-deck

![cmd-deck banner](assets/github-social-preview.jpg)

[![ci](https://github.com/MichaelSyvovol/cmd-deck/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/MichaelSyvovol/cmd-deck/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
![Claude Code mod](https://img.shields.io/badge/Claude%20Code-mod-D97757)

**Your GitHub working day inside Claude Code's terminal.** cmd-deck is a Claude Code mod that adds a status line, a button band above the prompt and a side pane, so you can follow pull requests, CI, issues, subagents and test runs without leaving the session.

<!-- Screenshot or GIF: docs/assets/cmd-deck.png (band + PRs tab). -->

- **Pull requests:** every open PR you own, with CI, review and merge state, a ready badge and the name of the first failing check. Merge from the pane with a two-press confirm.
- **Honest CI:** jobs GitHub never started (billing, spending limit, no runner) are flagged as "CI not run" instead of a red failure.
- **Agents and tests:** a numbered list of this session's subagents that survives a resume, and a chip for local test runs (pytest, vitest, jest, `claude plugin test`) with a time estimate.
- **Hooks:** every settings and plugin hook in one list, with an on/off switch and a plain description.
- **Dictation:** switch `/voice` between Ukrainian and English with Alt+S.

## Quick start

```
claude plugin marketplace add MichaelSyvovol/cmd-deck
claude plugin install cmd-deck@cmd-deck-local
```

Needs Claude Code with mod support and the GitHub CLI signed in (`gh auth login`).

## How it is built and tested

- A TypeScript hooks module run by Claude Code's mod engine (no Node, no DOM). The state contract is `plugin/types/index.d.ts`; pure logic (PR and issue parsing, the GitHub query, test-run parsing) is kept apart from engine calls.
- 102 mod tests (`claude plugin test plugin`) cover the PRs, Issues and Agents tabs, refresh, merge notes, test-run tracking, dictation and layout.
- Python checks for the repo layout and the atom contract run in CI on Windows, macOS and Linux.
- Developed agent-first: spec, plan, a pull request with a Conventional Commit title, review, then the owner merges. [`AGENTS.md`](AGENTS.md) holds the rules the coding agents follow.

## Features in detail

- **Status line** (below the prompt): one row of numbers: model, context bar and %, estimated cost (`est`) and the 5h/7d limits. Below 110 columns the bars drop out and the values stay.
- **Band** (above the prompt):
  - Row 1 has four buttons (the `🎙` one shows once the setting is read): `▤ panels` opens the pane, `🎙 UA/EN` switches `/voice` dictation between Ukrainian and English (also Alt+S; it writes "language" in your user settings.json, removed for English; the same setting makes Claude reply in Ukrainian), `⎇ <branch> ↗` opens the branch's pull request (`gh pr view --web`; the branch page when it has none) and `⌂ <owner/repo> ↗` opens the repo root (`gh browse`).
  - Row 2 has the chips: `● hooks on/total`, `⇅ PRs n (k ready)`, `◎ issues n`, `⚙ agents n` (only while a subagent is active) and a test-run chip (running with an estimate, passed, failed, or running in the background). Click the hooks, PRs, issues or agents chip to open the pane on its tab.
- **Pane** (`/panels` opens it; keys `1`-`4` or a click switch tabs):
  1. **Hooks** (`/hooks-panel`): every settings and plugin hook with an on/off switch and a short description. Career Hunter hooks are locked on.
  2. **PRs** (`/prs-panel`): open PRs in every repository the signed-in GitHub account owns, with CI, review and merge state. A ready badge marks PRs that can merge; the first failing check is named, plus a `+n` count of the rest. Jobs GitHub never started (Actions billing or spending limit, or no runner) are not counted as failures: when they are the only red checks the badge reads `⊘ CI not run · billing or no runner`. The merge button needs a second press to confirm. It squash-merges where the repo allows it, otherwise it uses your default merge method for that repo (rebase or merge).
  3. **Issues** (`/issues-panel`): open issues assigned to you, grouped by project Status. View only.
  4. **Agents** (`/agents-panel`): a numbered list of every subagent seen in this conversation, in the order first seen; the tab label counts them all. One the engine stops listing stays as `finished`. The list is kept with the conversation: it survives `/reload-plugins`, a resume and a compaction; `/clear` starts a new one.
- **Refresh**: PRs and issues load in one GitHub request (about 3 API points), 2 seconds after start, every minute, after a merge, with `r` on the PRs or Issues tab, and on `/prs-panel`, `/issues-panel` and the PRs and issues chips. A second small request (1 point) runs only when some check is red, to tell jobs GitHub never started from real failures. A refresh never starts while one is running.
- **Start**: the pane opens at session start, on the PRs tab when a PR is ready to merge.
- **Merge note**: after a merge the session gets a note. It comes from the pane right away, or from GitHub at the next refresh (only for this session's own repo).
- **Reload**: a session that loads the mod with `/reload-plugins` starts it on the first draw.

## Requirements

- Claude Code with mod support (terminal).
- GitHub CLI (`gh`), signed in (`gh auth login`), for the PRs and Issues tabs and the branch and repo buttons.
- A docked pane needs a terminal at least 110 columns wide; narrower, the slash commands open it full-window (Escape closes it).

## Development

```
claude plugin validate plugin
claude plugin test plugin
pip install -r requirements-dev.txt
python -m pytest tests -q
```

## License

MIT, see [LICENSE](LICENSE).
