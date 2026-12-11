# cmd-deck

Claude Code mod: a status line, a band above the prompt and a pane with four tabs (hooks, pull requests, issues, subagents).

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

## Install

```
claude plugin marketplace add <path-or-owner/repo>
claude plugin install cmd-deck@cmd-deck-local
```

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
