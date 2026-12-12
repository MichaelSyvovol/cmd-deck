---
status: accepted
date: 2026-12-12
decision-makers: Michael Syvovol
---

# Versioning scheme

## Context and Problem Statement

cmd-deck is a Claude Code plugin (a mod: a TypeScript hooks module in `plugin/hooks/` run by the mod engine) consumed by installing it from the root marketplace, which points at `./plugin`. Its manifest `plugin/.claude-plugin/plugin.json` has no `version` field today, there are no release tags, and CI is `.github/workflows/ci.yml` and `.github/workflows/pr-title.yml`. Its public surface is the status line, band, pane tabs and hook behaviour. The plugin-surface detector covers skills, agents, commands, hooks and the plugin name only; it does not detect changes inside the hooks module's behaviour, so for those the PR title is the floor. Which scheme identifies and controls its releases?

## Decision Drivers

* Plugin consumers resolve dependencies by release tag and expect SemVer meaning in the version.
* Anthropic's plugin rules: SemVer, `version` in `plugin.json` only, tags `{plugin-name}--v{version}` (see release-steward `references/ecosystems.md`).
* Releases only through an owner-merged release PR
* One version source; the audit fails on any drift

## Considered Options

* SemVer with `{name}--v{version}` tags (decision matrix row 1, Claude Code plugin)
* CalVer (`YYYY.MM.PATCH`): no release-please strategy, loses the commit-derived bump
* Status quo: no version, no tags

## Decision Outcome

Chosen option: "SemVer with `{name}--v{version}` tags", because Anthropic's plugins reference says plugin versions follow SemVer and plugin dependencies resolve release tags named `{plugin-name}--v{version}` ([plugins reference](https://code.claude.com/docs/en/plugins-reference), [plugin dependencies](https://code.claude.com/docs/en/plugin-dependencies)).

| Field | Value |
|---|---|
| Product type | Claude Code plugin (matrix row 1) |
| Scheme | semver |
| Tag format | {name}--v{version} |
| release-please release-type | simple, `extra-files` = `plugin/.claude-plugin/plugin.json` `$.version` |
| Version source | `plugin/.claude-plugin/plugin.json`, field `version` |
| Breaking-change detector | plugin-surface |
| Start version | 0.1.0 |
| Other versioned surfaces | none |

### Consequences

* Good, because versions, tags and changelog are written by release-please from Conventional Commits, and the audit catches drift.
* Bad, because PR title discipline is required and release-please plus two workflows are added to CI.
* Neutral, because the root marketplace entry stays versionless; the version lives in `plugin/.claude-plugin/plugin.json` only.

### Confirmation

The release-steward audit runs on every PR and in the release workflow; the guard hook blocks hand-made version edits and tags.

Accepted 2026-12-11: the owner asked for versioning to be set up with release-steward before the repository goes public.

## Pros and Cons of the Options

### SemVer with `{name}--v{version}` tags

* Good, because it is what the host requires for dependency resolution.
* Bad, because a wrong bump is visible to consumers; mitigated by the plugin-surface detector.

### CalVer

* Good, because the date is self-explanatory.
* Bad, because release-please has no CalVer strategy (unverified) and consumers lose the change-size signal.

### Status quo

* Good, because there is no setup cost.
* Bad, because releases are not traceable or revertible and dependents cannot pin a version.

## Standards

| Source | Rule | How this project meets it |
|---|---|---|
| ISO/IEC/IEEE 12207, Configuration Management | Versions are configuration items under a defined process | setup (release-please is the only writer); guard hook blocks hand edits |
| IEEE 828; ISO 10007: identification | Every release has one identifier and all places agree | audit `manifest-mismatch`, `tag-mismatch` |
| IEEE 828; ISO 10007: change control | Each change is described and approved before release | audit `title-format`; squash-only merge; owner merges the release PR |
| IEEE 828; ISO 10007: status accounting | The record shows what changed in each version | audit `changelog-missing`; release-please writes `CHANGELOG.md` |
| SemVer 2.0.0 items 1, 8 | Declare a public API; incompatible change means major | `plugin-surface` detector; audit `bump-too-small` |
| Claude Code plugins and manifest reference | Plugins follow SemVer; `version` in `plugin.json` | setup `extra-files`; audit `manifest-mismatch` |
| Claude Code plugin dependencies | Release tags `{plugin-name}--v{version}` | release-please tag configuration |

## Not adopted yet (v2)

* CRA security-only backport lines: security updates separate from functionality updates (EU Cyber Resilience Act Annex I, obligations from 2027-12-11).
* SBOM generation per release.
* SLSA build provenance.
