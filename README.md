# cmd-deck

Claude Code mod: status line, toggleable hooks panel and an open pull requests panel across your GitHub repos.

- **Status line**: model, folder, git branch, context and rate-limit bars, estimated cost. On a GitHub remote the branch is a link to its page (`↗`).
- **Band above the prompt**: `● hooks 32/34` and `⇅ PRs 1` chips; click one to open the pane on that tab. (The status line takes links only, no buttons, so the chips live here.)
- **One pane, two tabs** (`/panels` opens it, `1`/`2` or a click switches tabs; it opens at session start, on the PR tab when a PR is open):
  - **Hooks** (`/hooks-panel`): every settings and plugin hook with an on/off switch and a short description of what it does. Career Hunter hooks are locked on.
  - **Pull requests** (`/prs-panel`): open PRs in every repository the signed-in GitHub account owns, with CI, review and merge state. Each PR links to GitHub and has a merge button that needs a second press to confirm. It squash-merges where the repo allows it, otherwise it uses the repo's default method. The list refreshes every 5 minutes, after each merge, and with `r`.

## Install

```
claude plugin marketplace add <path-or-owner/repo>
claude plugin install cmd-deck@cmd-deck-local
```

## Requirements

- Claude Code with mod support (terminal).
- GitHub CLI (`gh`), signed in (`gh auth login`), for the pull requests pane.
- A docked pane needs a terminal at least 110 columns wide; narrower, the slash commands open it full-window (Escape closes it).

## Development

```
claude plugin validate plugin
claude plugin test plugin
pip install -r requirements-dev.txt
python -m pytest tests -q
```
