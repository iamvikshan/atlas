# AGENTS.md

Project conventions for the **atlas** agent plugin (v3.0.0).

---

## Overview

This is an Agent Plugins 1.1 package with a single source of truth under `src/`
and generated host adapters for GitHub Copilot / VS Code, Antigravity, Codex,
and Claude Code, backed by strict Bun 1.5.0 TypeScript lifecycle hooks and 25
domain skills.

## Plan Directory

`.agents/plans/`

## Runtime & Toolchain

- Runtime: `bun >= 1.5.0` (avoid `node:*` imports; use Bun native APIs)
- Typechecking: `bun check` (strict `tsconfig.json`)
- Formatting: `bun fmt` (`bunfig.toml`)
- Linting: `oxlint` (`.oxlintrc.json`)
- Testing: `bun test` (`tests/*.test.ts`)
- Adapter generation: `bun run generate` / `bun run generate:check`
- Host staging: `bun run install:host <antigravity|codex|claude>`

## File Types

| Extension   | Purpose                                                      |
| ----------- | ------------------------------------------------------------ |
| `.agent.md` | Copilot agent definitions under `com.github.copilot/agents/` |
| `.ts`       | Bun-native hook, generator, installer, and validation code   |
| `.sh`       | POSIX hook launcher (`launch.sh`)                            |
| `.ps1`      | Windows hook launcher (`launch.ps1`)                         |
| `.json`     | Plugin manifests, hook configs, MCP configs, tooling         |
| `.toml`     | Codex agent definitions and Bun configuration                |
| `.md`       | Source agents (`src/agents/`), Antigravity/Claude adapters   |

## Naming Conventions

- Markdown, JSON, and skill directory names: `kebab-case`
- TypeScript source files: `camelCase.ts`
- Agent names in prose: `**bold**` (e.g., **atlas**, **prometheus**, **killua**,
  **sentry**)

## Quality Gates

- `bun run verify` -- runs `bun check`, `oxlint`, `bun fmt --check`, `bun test`,
  `scripts/validatePlugin.ts` (including generated-adapter drift checks),
  `scripts/checkDesignCommandSync.ts`, and `scripts/checkDesignProtocol.ts`
- **sentry** review is mandatory for all changes

## Conventions

- Edit canonical personas in `src/agents/*.md` and MCP definitions in
  `src/mcp.json`, then run `bun run generate` -- never hand-edit generated
  adapter files
- No emojis in any output -- ASCII symbols only
- Agent instruction files use `---` YAML frontmatter for metadata
- Skills use `SKILL.md` + optional `NOTICE.md` for attribution
- Portable Agent Plugins 1.1 components use root `plugin.json`, `mcp.json`, and
  `hooks.json`
- Host-specific adapters live in `com.github.copilot/`,
  `com.google.antigravity/`, `com.anthropic.claude/`, `.claude-plugin/`,
  `agents/`, `.codex/agents/`, `mcp_config.json`, and `.mcp.json`
- Hook launchers fail open when the Bun runner is unavailable or errors
