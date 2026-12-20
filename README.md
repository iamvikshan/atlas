# **atlas**

**atlas** (v3) is an Agent Plugins 1.1 package generated from a single source of
truth (`src/agents/` and `src/mcp.json`), shipping native adapters for **GitHub
Copilot / VS Code**, **Antigravity**, **Codex**, and **Claude Code**, plus Bun
1.5.0 TypeScript lifecycle hooks and 25 domain skills.

---

## Requirements

- [Bun](https://bun.sh) `>= 1.5.0` on `PATH` for lifecycle hooks, adapter
  generation, and validation scripts.
- One of the supported hosts:
  - Any Agent Plugins 1.1 client (portable `plugin.json`, `mcp.json`,
    `hooks.json`, `skills/`)
  - GitHub Copilot / VS Code (`com.github.copilot/`,
    `.github/plugin/marketplace.json`)
  - Antigravity (`agents/`, `mcp_config.json`,
    `com.google.antigravity/hooks.json`)
  - Claude Code (`.claude-plugin/plugin.json`, `.mcp.json`,
    `com.anthropic.claude/`)
  - Codex (`.codex/agents/`, `skills/`)

---

## Quick Start

### GitHub Copilot / VS Code

1. Open Command Palette (`Ctrl/Cmd+Shift+P`) ->
   `Chat: Install Plugin from Source` -> `iamvikshan/atlas`
2. Or via Copilot CLI:

```bash
copilot plugin install iamvikshan/atlas
```

### Claude Code

Run directly from a local clone:

```bash
claude --plugin-dir /path/to/atlas
```

Or stage into `~/.claude/plugins/atlas`:

```bash
bun run install:host claude
```

### Antigravity

Stage the native Antigravity layout (including root `hooks.json` translated to
Antigravity's protojson schema and `mcp_config.json`) into
`~/.gemini/config/plugins/atlas`:

```bash
bun run install:host antigravity
```

### Codex

Stage Codex agent TOMLs and skills into `~/.codex`:

```bash
bun run install:host codex
```

---

## Architecture Overview

```text
User
  |
  +---> prometheus (deep planner & plan validator)
  |      +---> killua (read-only scout & researcher)
  |
  +---> atlas (conductor & builder)
         +---> killua (read-only scout & researcher)
         +---> sentry (read-only adversarial reviewer)
```

| Agent          | Role                 | Use it for                                                          |
| -------------- | -------------------- | ------------------------------------------------------------------- |
| **atlas**      | Conductor & Builder  | End-to-end TDD implementation, skill invocation, and review loop    |
| **prometheus** | Deep Planner         | Multi-phase architecture and validated plans under `.agents/plans/` |
| **killua**     | Scout & Researcher   | Fast read-only file discovery, dependency mapping, docs lookup      |
| **sentry**     | Adversarial Reviewer | Mandatory read-only correctness, security, and test verification    |

See [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) for the single-source
generator, hook dialects, and compatibility matrix.

---

## Modes

- **Normal (default):** Confirms ambiguous decisions and presents a summary
  before committing.
- **Autopilot (`ULW` or `YOLO` in prompt):** Proceeds autonomously through
  implementation, verification, and **sentry** review.

---

## Hooks

Lifecycle hooks share core Bun TypeScript handlers under `scripts/hooks/` with
thin dialect adapters per standard:

- **Agent Plugins 1.1 (`hooks.json`):** Runs `scripts/hooks/portable.ts` for
  `SessionStart`, `UserPromptSubmit`, `PreToolUse` (destructive shell commands
  denied with confirmation message), and `PostToolUse` (comment density >30%).
- **Copilot (`com.github.copilot/hooks/hooks.json`):** Self-contained config
  covering all 6 events (`SessionStart`, `UserPromptSubmit`, `PreToolUse` for
  terminal + blind edits, `PostToolUse`, `PreCompact`, `Stop`) via `launch.sh` /
  `launch.ps1`.
- **Claude Code (`com.anthropic.claude/hooks/hooks.json`):** Covers all 6 events
  using `${CLAUDE_PLUGIN_ROOT}` and `launch.sh`.
- **Antigravity (`com.google.antigravity/hooks.json`):** Native protojson
  adapter (`scripts/hooks/antigravity.ts`) covering `SessionStart`,
  `PreInvocation` (gated to `invocationNum === 0`), and `PreToolUse`
  (`run_command` destructive-command confirmation).

---

## Skills

- **Design foundation:** `frontend-design`, `teach-design`
- **Design discovery:** `design-help`
- **Design review and polish:** `design-audit`, `design-polish`,
  `design-normalize`, `design-harden`, `design-critique`, `design-clarify`
- **Adaptation and interaction:** `design-adapt`, `design-optimize`,
  `design-animate`, `design-extract`, `design-onboard`, `design-arrange`
- **Visual direction:** `design-colorize`, `design-bolder`, `design-quieter`,
  `design-overdrive`
- **Typography:** `design-typeset`
- **Engineering:** `security-review`, `vibe-security`, `terraform-patterns`,
  `postgres-patterns`, `github-triage`

Design slash commands: `/frontend-design`, `/teach-design`, `/design-help`,
`/design-audit`, `/design-polish`, `/design-normalize`, `/design-harden`,
`/design-critique`, `/design-clarify`, `/design-adapt`, `/design-optimize`,
`/design-animate`, `/design-extract`, `/design-onboard`, `/design-colorize`,
`/design-bolder`, `/design-quieter`, `/design-arrange`, `/design-typeset`,
`/design-overdrive`.

---

## Development & Verification

```bash
bun install
bun run generate       # regenerate host adapters from src/
bun run generate:check # verify zero drift between src/ and adapters
bun run verify         # check, lint, fmt:check, test, plugin & design validators
```
