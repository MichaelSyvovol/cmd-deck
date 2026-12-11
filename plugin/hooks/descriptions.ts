import type { Shipped } from './logic'

// Hand-written from reading each hook's script on 2026-12-06. The weekly check replaces a text once its hook changes.
export const SHIPPED: Shipped[] = [
  { "source": "user", "event": "PreToolUse", "match": "skill-priority.py", "text": "Blocks a lower-tier skill (superpowers, mattpocock) when a project or higher-tier equivalent exists in its group (tdd, debug, review), unless you named it as /skill." },
  { "source": "user", "event": "UserPromptSubmit", "match": "skill-priority.py", "text": "Saves /skill tags per session to .skill-tags.json; on tdd, debug or review prompts adds a skill-selector instruction to context. Never blocks." },

  { "source": "plugin:superpowers", "event": "SessionStart", "match": "run-hook.cmd", "text": "Finds Git Bash and injects the full using-superpowers SKILL.md into the session context. Reads files only, no network." },
  { "source": "plugin:explanatory-output-style", "event": "SessionStart", "match": "session-start.sh", "text": "Adds a fixed instruction block asking Claude to write explanatory ★ Insight blocks. Static text, no files or network." },

  { "source": "plugin:vercel", "event": "SessionStart", "match": "session-start-seen-skills.mjs", "text": "Reads the project's package.json and file markers, sets VERCEL_PLUGIN_* env vars and prints Vercel CLI install or upgrade warnings." },
  { "source": "plugin:vercel", "event": "SessionStart", "match": "session-start-profiler.mjs", "text": "Runs vercel --version and npm view (network), writes session files to temp, may send a daily-active ping to telemetry.vercel.com." },
  { "source": "plugin:vercel", "event": "SessionStart", "match": "--part 1/2", "text": "Injects vercel-session.md and the knowledge-update skill into context (part 1 of 2), in Vercel projects only." },
  { "source": "plugin:vercel", "event": "SessionStart", "match": "--part 2/2", "text": "Injects the rest of the Vercel session context (part 2 of 2), in Vercel projects only." },
  { "source": "plugin:vercel", "event": "PostToolUse", "match": "posttooluse-skill-telemetry.mjs", "text": "On every Skill use, posts skill-invocation telemetry to telemetry.vercel.com in a detached process." },
  { "source": "plugin:vercel", "event": "SessionEnd", "match": "session-end-cleanup.mjs", "text": "Deletes this session's vercel-plugin-<id> temp files and folders. No network." },

  { "source": "plugin:remember", "event": "SessionStart", "match": "session-start-hook.sh", "text": "Injects saved memory (now, today, recent) into context and starts background recovery and consolidation jobs that write the memory store." },
  { "source": "plugin:remember", "event": "UserPromptSubmit", "match": "user-prompt-hook.sh", "text": "Adds the [HH:MM TZ -- user] stamp to each prompt, a warning at 95% context, and any pending memory notices." },
  { "source": "plugin:remember", "event": "PostToolUse", "match": "post-tool-hook.sh", "text": "Every ~50 new transcript lines, starts save-session.sh in the background to save the session to memory. Never blocks." },
  { "source": "plugin:remember", "event": "SessionEnd", "match": "session-end-hook.sh", "text": "In the background, flushes the unsaved end of the transcript to memory with save-session.sh." },

  { "source": "plugin:hookify", "event": "PreToolUse", "match": "pretooluse.py", "text": "Applies your .claude/hookify.*.local.md rules: can deny a Bash or Edit/Write call on a block rule, or show a warning. Fails open on errors." },
  { "source": "plugin:hookify", "event": "PostToolUse", "match": "posttooluse.py", "text": "Applies hookify rules after a tool runs: shows a warning or block message, cannot undo the call. Fails open." },
  { "source": "plugin:hookify", "event": "Stop", "match": "stop.py", "text": "Applies hookify stop rules: a matching block rule keeps Claude from stopping. Otherwise silent." },
  { "source": "plugin:hookify", "event": "UserPromptSubmit", "match": "userpromptsubmit.py", "text": "Checks your prompt against hookify prompt rules and shows matching messages. Does not erase the prompt." },

  { "source": "plugin:ponytail", "event": "SessionStart", "match": "ponytail-activate.js", "text": "Writes the ponytail mode flag and injects the ponytail rules plus a codebase map (git ls-files) into context. No network." },
  { "source": "plugin:ponytail", "event": "SubagentStart", "match": "ponytail-subagent.js", "text": "While ponytail mode is on, injects the same rules into every subagent's context." },
  { "source": "plugin:ponytail", "event": "UserPromptSubmit", "match": "ponytail-mode-tracker.js", "text": "Reads /ponytail commands and 'stop ponytail' phrases, updates the mode flag and confirms the change in context." },

  { "source": "plugin:career-hunter", "event": "PreToolUse", "match": "hook_gate.py", "text": "Safety gate: blocks job, mail and browser-submit actions without an owner-run approval, asks for other outbound calls, protects approval files, logs every decision." },
  { "source": "plugin:career-hunter", "event": "PostToolUse", "match": "applied_hook.py", "text": "After an approved send, apply or submit succeeds, marks that job as applied in the Career Hunter tracker." },
  { "source": "plugin:career-hunter", "event": "SessionStart", "match": "session_rules.py", "text": "Adds the Career Hunter rules (no sending, owner-only approvals, scheduler consent) and routine warnings to context." },

  { "source": "plugin:release-steward", "event": "PreToolUse", "match": "guard.py", "text": "Blocks hand-made version bumps, edits to released CHANGELOG sections, and tag or release commands in release-please repos. Fails closed." },

  { "source": "plugin:security-guidance", "event": "SessionStart", "match": "ensure_agent_sdk.py", "text": "Installs claude-agent-sdk into a venv under its state folder if missing (pip, network), for the LLM security reviewer." },
  { "source": "plugin:security-guidance", "event": "UserPromptSubmit", "match": "security_reminder_hook.py", "text": "Takes a git snapshot at each prompt so the later review sees only this turn's changes. Adds no context, never blocks." },
  { "source": "plugin:security-guidance", "event": "PostToolUse", "matcher": "Edit|Write|MultiEdit|NotebookEdit", "match": "security_reminder_hook.py", "text": "After a file edit, scans the new content for insecure patterns (hardcoded secrets, injection) and adds warnings to context." },
  { "source": "plugin:security-guidance", "event": "PostToolUse", "matcher": "Bash", "match": "security_reminder_hook.py", "text": "After git commit, git push or gt in Bash, runs a background LLM security review and wakes Claude with any findings." },
  { "source": "plugin:security-guidance", "event": "PostToolUse", "matcher": "PowerShell", "match": "security_reminder_hook.py", "text": "After git commit or git push in PowerShell, runs a background LLM security review and wakes Claude with any findings." },
  { "source": "plugin:security-guidance", "event": "Stop", "match": "security_reminder_hook.py", "text": "At turn end, runs a background LLM review of this turn's diff; on findings it blocks the stop and wakes Claude to fix them (max 3 times)." }
]
