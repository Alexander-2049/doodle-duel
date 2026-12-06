# 00 · Repository setup

**Date:** 2026-12-06

## Goal

Prepare an empty, well-organised repository before any application code is written.

## What was done

### Separate git repository

The parent folder `E:\Study-7-semester` is already a git repository (semester monorepo), and
`web-programming/` will hold several course projects. This project therefore lives in its own
sub-folder with its own repository:

```
Study-7-semester/                 ← semester monorepo (existing git repo)
├── .gitignore                    ← NEW: ignores web-programming/doodle-duel/
└── web-programming/              ← container for course projects (no own git)
    └── doodle-duel/              ← NEW: this project, separate git repo (branch main)
        ├── .editorconfig
        ├── .gitattributes
        ├── .gitignore
        ├── README.md
        └── changes/
            ├── README.md
            ├── 00-repository-setup.md
            └── assets/
```

In the parent repository, a separate commit added `web-programming/doodle-duel/` to `.gitignore`,
so the monorepo does not track this project as an embedded repository.

### Files added

| File                | Purpose                                                                                                                                |
| ------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| `README.md`         | Project summary and the **course requirements as a task checklist** (deliverables + guidelines 1–8)                                    |
| `.gitignore`        | Ignores `node_modules`, Nuxt/Nitro build output, test reports, `.env*` secrets (except `.env.example`), editor/OS files                |
| `.editorconfig`     | UTF-8, LF, 2-space indent for all editors                                                                                              |
| `.gitattributes`    | Normalises line endings to LF (the project is developed on Windows and runs on Linux in CI/hosting); marks images, PDF, PPTX as binary |
| `changes/README.md` | Index of the development log                                                                                                           |

## Verification

| Check                                                | Result                                                          |
| ---------------------------------------------------- | --------------------------------------------------------------- |
| `git rev-parse --show-toplevel` inside `doodle-duel` | `E:/Study-7-semester/web-programming/doodle-duel` (own repo) ✅ |
| `git status` in the parent repo                      | `doodle-duel/` is not listed (ignored) ✅                       |
| Secrets are excluded                                 | `.env` and `.env.*` are in `.gitignore` ✅                      |

## Requirements progress

Nothing is implemented yet. The checklist in the [README](../README.md#course-requirements-task-checklist) is set up.

## Next step

01 · Specification: `docs/spec.md`, architecture decision records (ADR), architecture diagrams.
