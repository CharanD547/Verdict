# Project Instructions — Verdict

## Ponytail: full mode by default

Ponytail **full mode** is active for every coding session in this repository. It stays active until the human says "stop ponytail" or "normal mode", or switches level with `/ponytail lite|full|ultra`. The `ponytail` skill lives in the account skill registry and at `~/.agents/skills/ponytail`.

**Escalate to ultra** for consequential architectural decisions: new dependencies, infrastructure, frameworks, or structural changes. In ultra mode, push back on any part of the design the need does not justify before building it.

### Before writing

- Read the task and the code the change touches.
- List everything the change reaches: callers, tests, fixtures, config, exports.
- Check what it can break for users.

### The smallest complete change

Take the first option that fully works:

1. No change needed.
2. Already in the codebase — reuse it.
3. Standard library or platform.
4. Installed dependency.
5. One line.
6. The minimum working code.

Be lazy about the solution, strict about the change: no unrequested abstraction, wrapper, type conversion, option, config, boilerplate, or "for later" code. Deletion beats addition. Keep existing layers, interfaces and conventions. Write the shortest working diff. Comment only the *why*, in one line.

Non-trivial logic (a branch, loop, parser, money or security path, new script or app) gets one small test or assert-based self-check. A deliberate shortcut gets a `shortcut: <limit>, <when to upgrade>` comment.

### Never cut

Trust-boundary validation, error handling that prevents data loss, security, accessibility, hardware calibration, or anything the human explicitly asked for.

### Finish

End each task with one or two lines: what was skipped or not checked, and the risk the human should know.

## Imported engineering skills

`~/.agents/skills` is loaded natively by Freebuff. It now holds the eight missing Superpowers skills (`systematic-debugging`, `test-driven-development`, `subagent-driven-development`, `requesting-code-review`, `receiving-code-review`, `using-git-worktrees`, `finishing-a-development-branch`, `dispatching-parallel-agents`) plus the gap-filling skills (`vibe-shield`, `ghost-qa`, `performance-profiling`, `context-engineering`, `api-and-interface-design`).

### Known limitations

- Superpowers subagent workflows were written for Claude Code's `general-purpose` subagent dispatch. On Freebuff, use `freebuff_projects_subagent` / `spawn_agents` instead, and keep the same rule: give each subagent precisely crafted context, never the session history.
- `executing-plans/scripts/task-start` resolves `../../subagent-driven-development/scripts`, which now exists. The Superpowers scripts themselves are Bash — run them via Git Bash.
- Imported skills from `~/.agents/skills` become loadable in the next Freebuff session; skills already loaded in a running session are cached at startup.
