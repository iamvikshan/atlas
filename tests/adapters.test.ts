import { describe, expect, test } from "bun:test"

import { checkAdaptersInSync } from "../scripts/generateAdapters.ts"
import {
  dispatchAntigravityHook,
  parseAntigravityPayload,
} from "../scripts/hooks/antigravity.ts"
import { applyInstallPlan, buildInstallPlan } from "../scripts/installHost.ts"

describe("generated adapters", () => {
  test("all generated host adapters are in sync with src/", async () => {
    expect(await checkAdaptersInSync()).toEqual([])
  })
})

describe("antigravity hook adapter", () => {
  test("parses camelCase Antigravity payloads", () => {
    const payload = parseAntigravityPayload(
      JSON.stringify({
        cwd: "/tmp/demo",
        transcriptPath: "/tmp/transcript.jsonl",
        lastUserInput: "ULW fix tests",
        invocationNum: 0,
        toolCall: { name: "run_command", args: { CommandLine: "rm -rf dist" } },
      }),
    )
    expect(payload).toEqual({
      cwd: "/tmp/demo",
      transcriptPath: "/tmp/transcript.jsonl",
      lastUserInput: "ULW fix tests",
      invocationNum: 0,
      toolCall: { name: "run_command", args: { CommandLine: "rm -rf dist" } },
    })
  })

  test("gates PreInvocation notices to invocationNum 0", async () => {
    const first = await dispatchAntigravityHook("pre-invocation", {
      lastUserInput: "ULW fix tests",
      invocationNum: 0,
    })
    expect(first["injectSteps"]).toBeDefined()

    const followUp = await dispatchAntigravityHook("pre-invocation", {
      lastUserInput: "ULW fix tests",
      invocationNum: 2,
    })
    expect(followUp).toEqual({})
  })

  test("returns protojson-safe PreToolUse decision for destructive commands", async () => {
    const blocked = await dispatchAntigravityHook("pre-tool-use", {
      toolCall: { name: "run_command", args: { CommandLine: "rm -rf dist" } },
    })
    expect(blocked["decision"]).toBe("ask")
    expect(typeof blocked["reason"]).toBe("string")
    expect(blocked["hookSpecificOutput"]).toBeUndefined()

    const safe = await dispatchAntigravityHook("pre-tool-use", {
      toolCall: { name: "run_command", args: { CommandLine: "bun test" } },
    })
    expect(safe).toEqual({})
  })

  test("CLI exits 0 on malformed stdin", () => {
    const proc = Bun.spawnSync(
      ["bun", "run", "scripts/hooks/antigravity.ts", "pre-tool-use"],
      {
        stdin: new TextEncoder().encode("{bad-json"),
        stdout: "pipe",
        stderr: "pipe",
      },
    )
    expect(proc.exitCode).toBe(0)
  })
})

describe("installHost", () => {
  test("stages Antigravity, Codex, and Claude layouts into temp directories", async () => {
    const base = `/tmp/atlas-install-test-${String(Date.now())}`

    const agyPlan = await buildInstallPlan("antigravity", `${base}/agy`)
    await applyInstallPlan(agyPlan)
    const agyHooks = JSON.parse(
      await Bun.file(`${base}/agy/hooks.json`).text(),
    ) as Record<string, unknown>
    expect(agyHooks["atlas"]).toBeDefined()
    expect(await Bun.file(`${base}/agy/mcp_config.json`).exists()).toBe(true)
    const agyManifest = JSON.parse(
      await Bun.file(`${base}/agy/plugin.json`).text(),
    ) as Record<string, unknown>
    expect(agyManifest["$schema"]).toBeUndefined()

    const codexPlan = await buildInstallPlan("codex", `${base}/codex`)
    await applyInstallPlan(codexPlan)
    expect(await Bun.file(`${base}/codex/agents/atlas.toml`).exists()).toBe(
      true,
    )

    const claudePlan = await buildInstallPlan("claude", `${base}/claude`)
    await applyInstallPlan(claudePlan)
    expect(
      await Bun.file(`${base}/claude/.claude-plugin/plugin.json`).exists(),
    ).toBe(true)
    expect(
      await Bun.file(
        `${base}/claude/com.anthropic.claude/agents/atlas.md`,
      ).exists(),
    ).toBe(true)

    Bun.spawnSync(["rm", "-rf", base])
  })
})
