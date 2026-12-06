@AGENTS.md

## Claude Code specifics

- Use plan mode before non-trivial changes; use subagents for noisy exploration.
- For UI checks use Playwright (CLI/tests) or Claude in Chrome against `localhost`; save screenshots to `changes/assets/`.
- Commit messages end with the `Co-Authored-By` line from the session's attribution settings.
