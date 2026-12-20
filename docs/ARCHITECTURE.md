# **atlas** v3 Architecture

## System Model

**atlas** v3 replaces the legacy 10-agent hierarchy with 4 focused roles and
generates every host-specific adapter from one canonical source:

- `src/agents/*.md` -- shared persona instructions
- `src/mcp.json` -- shared MCP server declarations
- `plugin.json` -- shared version and package metadata

Run `bun run generate` after editing any source file. `bun run verify` fails
automatically if any generated adapter drifts.

```text
src/agents/*.md + src/mcp.json + plugin.json
  |
  +---> scripts/generateAdapters.ts
          +---> com.github.copilot/   (GitHub Copilot / VS Code)
          +---> agents/ + mcp_config.json + com.google.antigravity/  (Antigravity)
          +---> .claude-plugin/ + .mcp.json + com.anthropic.claude/  (Claude Code)
          +---> .codex/agents/        (Codex)
          +---> mcp.json              (Agent Plugins 1.1)
```

### Agents

| Agent          | Role                                                                      |
| -------------- | ------------------------------------------------------------------------- |
| **atlas**      | Primary conductor and builder. Implements with TDD and runs **sentry**.   |
| **prometheus** | Deep planner. Researches, validates plans, and returns them to **atlas**. |
| **killua**     | Read-only codebase scout and technical researcher.                        |
| **sentry**     | Read-only adversarial reviewer with verification commands.                |

No adapter hardcodes a model override so each host uses its configured model.

---

## Host Compatibility Matrix

| Target            | Manifest                          | Agents                                 | MCP               | Hooks                                   |
| ----------------- | --------------------------------- | -------------------------------------- | ----------------- | --------------------------------------- |
| Agent Plugins 1.1 | `plugin.json`                     | N/A (not in spec)                      | `mcp.json`        | `hooks.json` (`portable.ts`)            |
| Copilot / VS Code | `.github/plugin/marketplace.json` | `com.github.copilot/agents/*.agent.md` | `mcp.json`        | `com.github.copilot/hooks/hooks.json`   |
| Antigravity       | `plugin.json` (staged)            | `agents/*.md`                          | `mcp_config.json` | `com.google.antigravity/hooks.json`     |
| Claude Code       | `.claude-plugin/plugin.json`      | `com.anthropic.claude/agents/*.md`     | `.mcp.json`       | `com.anthropic.claude/hooks/hooks.json` |
| Codex             | N/A                               | `.codex/agents/*.toml`                 | N/A               | N/A                                     |

Why staging instead of symlinks:

- Antigravity and Agent Plugins 1.1 both claim root `hooks.json` with
  incompatible schemas, so `bun run install:host antigravity` stages
  `com.google.antigravity/hooks.json` into the plugin directory's root
  `hooks.json` without breaking portable compliance in the repo.
- Git symlinks fail on Windows without developer mode and break inside remote
  and archive plugin caches. Generated files committed in git work everywhere
  and are drift-checked by CI.

---

## Hook Architecture

Core logic lives once in `scripts/hooks/`:

- `sessionStart.ts`
- `userPromptSubmit.ts`
- `preToolUse.ts` (exports shared `PRE_TOOL_TERMINAL_TOOLS` and
  `PRE_TOOL_EDIT_TOOLS`)
- `postToolUse.ts` (exports shared `POST_TOOL_EDIT_TOOLS`)
- `preCompact.ts`
- `sessionStop.ts`

Three thin entrypoint adapters translate I/O dialects:

1. `scripts/hooks/run.ts` -- Copilot and Claude Code (`launch.sh` /
   `launch.ps1`)
2. `scripts/hooks/portable.ts` -- Agent Plugins 1.1 (`tool_profile`,
   `additional_context`)
3. `scripts/hooks/antigravity.ts` -- Antigravity protojson (`toolCall`,
   `injectSteps`, `decision`)

### Design Invariants

1. **Bun-native only:** Zero `node:*` imports, zero `jq` dependency, and no
   executable-bit requirement on hook scripts.
2. **Self-contained Copilot hooks:** `com.github.copilot/hooks/hooks.json`
   declares all 6 events so VS Code keeps full coverage even when
   `marketplace.json` overrides root `hooks.json`.
3. **Fail-open execution:** Launchers and adapters exit `0` on unexpected errors
   or missing Bun so a hook problem never blocks workspace tools.
4. **Non-intrusive defaults:** Session and prompt hooks stay silent unless
   workspace metadata, `ULW`/`YOLO`, or explicit skip-testing phrases appear.
5. **Prefixed Antigravity MCP IDs:** `mcp_config.json` prefixes server names
   with `atlas-` to avoid global MCP namespace collisions.

---

## Design Skills Inventory

Canonical design slash commands synchronized across docs, agents, and skills:

- `/frontend-design`
- `/design-adapt`
- `/design-animate`
- `/design-arrange`
- `/design-audit`
- `/design-bolder`
- `/design-clarify`
- `/design-colorize`
- `/design-critique`
- `/design-extract`
- `/design-harden`
- `/design-help`
- `/design-normalize`
- `/design-onboard`
- `/design-optimize`
- `/design-overdrive`
- `/design-polish`
- `/design-quieter`
- `/design-typeset`

---

## Quality Gates

Run `bun run verify` to execute all checks:

1. `bun check` -- strict TypeScript typechecking (`tsconfig.json`)
2. `oxlint` -- strict lint rules including banned `node:*` imports
   (`.oxlintrc.json`)
3. `bun fmt --check` -- native Bun formatting (`bunfig.toml`)
4. `bun test` -- hook, adapter, installer, and plugin tests (`tests/`)
5. `bun run validate:plugin` -- manifest, config, adapter, and drift checks
6. `bun run validate:design` -- design command sync and protocol invariant
   checks
