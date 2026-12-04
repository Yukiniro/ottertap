# OtterTap agent notes

Issues and specs are GitHub issues. Labels: `docs/agents/triage-labels.md`. Glossary: `CONTEXT.md`. Tracker commands: `docs/agents/issue-tracker.md`.

When changing a WXT background script, content script, extension message, or manifest permission, read `.agents/skills/wxt-browser-extensions`. If it conflicts with this file, this file wins.

## What the checks cannot decide

- Remove a dead path. Do not add a compatibility layer.
- Use the smallest design that meets the current behavior. No speculative abstraction.
- Keep a working end-to-end slice before adding machinery around it.
- Keep components modular.
- Prefer a maintained library already in the repo. Read its types before deciding it cannot do the job.
- Do not land a temporary path you already plan to replace.
- A behavior change runs the matching journey under `.cursor/skills/verify-ottertap/features/` and puts the evidence in the PR. A new behavior adds a feature file and a row in `features/README.md`.
- Changeset: patch for a fix, minor for a user-facing feature, `pnpm changeset add --empty` when nothing ships. CI runs `pnpm changeset status`.
- Commit subjects use `feat`, `fix`, `docs`, `style`, `refactor`, `perf`, `test`, `chore`, `revert`, or `conflict`.

Review comments that are not executable stay in `REVIEW.md`.
