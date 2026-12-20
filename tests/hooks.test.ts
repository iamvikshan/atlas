import { describe, expect, test } from "bun:test"

import { toPortableOutput } from "../scripts/hooks/portable.ts"
import {
  analyzeCommentDensity,
  handlePostToolUse,
  POST_TOOL_EDIT_TOOLS,
} from "../scripts/hooks/postToolUse.ts"
import { handlePreCompact } from "../scripts/hooks/preCompact.ts"
import {
  handlePreToolUse,
  PRE_TOOL_EDIT_TOOLS,
  PRE_TOOL_TERMINAL_TOOLS,
} from "../scripts/hooks/preToolUse.ts"
import { dispatchHook } from "../scripts/hooks/run.ts"
import { handleSessionStart } from "../scripts/hooks/sessionStart.ts"
import { handleSessionStop } from "../scripts/hooks/sessionStop.ts"
import { parseHookInput } from "../scripts/hooks/types.ts"
import { handleUserPromptSubmit } from "../scripts/hooks/userPromptSubmit.ts"

describe("parseHookInput", () => {
  test("parses valid hook JSON payload", () => {
    const parsed = parseHookInput(
      JSON.stringify({
        cwd: "/tmp/demo",
        tool_name: "execute/runInTerminal",
        tool_input: { command: "bun test" },
      }),
    )
    expect(parsed).toEqual({
      cwd: "/tmp/demo",
      tool_name: "execute/runInTerminal",
      tool_input: { command: "bun test" },
    })
  })

  test("returns empty object for blank stdin and null for invalid JSON", () => {
    expect(parseHookInput("   ")).toEqual({})
    expect(parseHookInput("{bad json")).toBeNull()
  })

  test("parses Agent Plugins event names and tool profiles", () => {
    const parsed = parseHookInput(
      JSON.stringify({
        hook_event_name: "PreToolUse",
        tool_profile: { name: "shell", input: { command: "rm -rf ./dist" } },
      }),
    )
    expect(parsed).toEqual({
      hook_event_name: "PreToolUse",
      tool_profile: { name: "shell", input: { command: "rm -rf ./dist" } },
    })
  })
})

describe("handlePreToolUse", () => {
  test("Copilot matchers cover all terminal, pre-edit, and post-edit tools", async () => {
    const config = JSON.parse(
      await Bun.file("com.github.copilot/hooks/hooks.json").text(),
    ) as {
      hooks: {
        PreToolUse: Array<{ matcher: string }>
        PostToolUse: Array<{ matcher: string }>
      }
    }
    const preMatcher = config.hooks.PreToolUse[0]?.matcher.split("|") ?? []
    for (const tool of PRE_TOOL_TERMINAL_TOOLS) {
      expect(preMatcher).toContain(tool)
    }
    for (const tool of PRE_TOOL_EDIT_TOOLS) {
      expect(preMatcher).toContain(tool)
    }
    const postMatcher = config.hooks.PostToolUse[0]?.matcher.split("|") ?? []
    for (const tool of POST_TOOL_EDIT_TOOLS) {
      expect(postMatcher).toContain(tool)
    }
  })

  test("requests confirmation on destructive rm -rf command", async () => {
    const result = await handlePreToolUse({
      tool_name: "execute/runInTerminal",
      tool_input: { command: "rm -rf ./dist" },
    })
    expect(result?.hookSpecificOutput?.permissionDecision).toBe("ask")
    expect(result?.hookSpecificOutput?.permissionDecisionReason).toContain(
      "rm -rf",
    )
  })

  test("checks portable shell profiles without relying on host tool names", async () => {
    const input = parseHookInput(
      JSON.stringify({
        hook_event_name: "PreToolUse",
        tool_profile: { name: "shell", input: { command: "rm -rf ./dist" } },
      }),
    )
    expect(input).not.toBeNull()
    const result = input ? await handlePreToolUse(input) : null
    expect(result?.hookSpecificOutput?.permissionDecision).toBe("ask")
    expect(toPortableOutput("PreToolUse", result)?.decision).toBe("deny")
  })

  test("requests confirmation on long-flag rm --recursive --force", async () => {
    const result = await handlePreToolUse({
      tool_name: "Bash",
      tool_input: { command: "rm --recursive --force /tmp/foo" },
    })
    expect(result?.hookSpecificOutput?.permissionDecision).toBe("ask")
  })

  test("requests confirmation on force push to main", async () => {
    const result = await handlePreToolUse({
      tool_name: "run_command",
      tool_input: { CommandLine: "git push --force origin main" },
    })
    expect(result?.hookSpecificOutput?.permissionDecision).toBe("ask")
  })

  test("requests confirmation when the force flag follows the protected branch", async () => {
    for (const command of [
      "git push origin main --force",
      "git push origin master -f",
    ]) {
      const result = await handlePreToolUse({
        tool_name: "run_command",
        tool_input: { command },
      })
      expect(result?.hookSpecificOutput?.permissionDecision).toBe("ask")
    }
  })

  test("allows safe terminal commands", async () => {
    const result = await handlePreToolUse({
      tool_name: "execute/runInTerminal",
      tool_input: { command: "bun test" },
    })
    expect(result).toBeNull()
  })

  test("warns on blind edit when file is absent from transcript", async () => {
    const transcriptPath = `/tmp/atlas-test-transcript-${String(Date.now())}.json`
    await Bun.write(transcriptPath, JSON.stringify(["read otherFile.ts"]))
    try {
      const result = await handlePreToolUse({
        tool_name: "editFiles",
        tool_input: { filePath: "/workspaces/demo/unreadFile.ts" },
        transcript_path: transcriptPath,
      })
      expect(result?.hookSpecificOutput?.additionalContext).toContain(
        "unreadFile.ts",
      )
      expect(result?.hookSpecificOutput?.permissionDecision).toBeUndefined()
    } finally {
      await Bun.file(transcriptPath).delete()
    }
  })

  test("passes silently when edited file was read in transcript", async () => {
    const transcriptPath = `/tmp/atlas-test-transcript-ok-${String(Date.now())}.json`
    await Bun.write(
      transcriptPath,
      JSON.stringify(["read /workspaces/demo/readFile.ts"]),
    )
    try {
      const result = await handlePreToolUse({
        tool_name: "editFiles",
        tool_input: { filePath: "/workspaces/demo/readFile.ts" },
        transcript_path: transcriptPath,
      })
      expect(result).toBeNull()
    } finally {
      await Bun.file(transcriptPath).delete()
    }
  })
})

describe("handlePostToolUse", () => {
  test("computes comment density excluding JSDoc and directives", () => {
    const code = [
      "/**",
      " * Public doc",
      " */",
      "// eslint-disable-next-line",
      "// obvious comment 1",
      "// obvious comment 2",
      "// obvious comment 3",
      "// obvious comment 4",
      "const a = 1",
      "const b = 2",
      "const c = 3",
      "const d = 4",
      "const e = 5",
      "export const sum = a + b + c + d + e",
    ].join("\n")

    const stats = analyzeCommentDensity(code, "ts")
    expect(stats.commentLines).toBe(4)
    expect(stats.totalLines).toBe(14)
  })

  test("flags file with >30% comment density from tool_input.filePath", async () => {
    const targetPath = `/tmp/atlas-comment-slop-${String(Date.now())}.ts`
    const sloppy = [
      "// comment 1",
      "// comment 2",
      "// comment 3",
      "// comment 4",
      "// comment 5",
      "const a = 1",
      "const b = 2",
      "const c = 3",
      "const d = 4",
      "export const total = a + b + c + d",
    ].join("\n")
    await Bun.write(targetPath, sloppy)
    try {
      const result = await handlePostToolUse({
        tool_name: "editFiles",
        tool_input: { filePath: targetPath },
      })
      expect(result?.hookSpecificOutput?.additionalContext).toContain(
        "comment density",
      )
    } finally {
      await Bun.file(targetPath).delete()
    }
  })

  test("supports portable file.modify operations", async () => {
    const targetPath = `/tmp/atlas-portable-edit-${String(Date.now())}.ts`
    await Bun.write(
      targetPath,
      [
        "// comment 1",
        "// comment 2",
        "// comment 3",
        "// comment 4",
        "// comment 5",
        "const a = 1",
        "const b = 2",
        "const c = 3",
        "const d = 4",
        "export const total = a + b + c + d",
      ].join("\n"),
    )
    try {
      const result = await handlePostToolUse({
        tool_profile: {
          name: "file.modify",
          input: { operations: [{ kind: "write", path: targetPath }] },
        },
      })
      expect(
        toPortableOutput("PostToolUse", result)?.additional_context,
      ).toContain("comment density")
    } finally {
      await Bun.file(targetPath).delete()
    }
  })

  test("resolves relative portable file.modify paths against the hook cwd", async () => {
    const fileName = `atlas-portable-relative-${String(Date.now())}.ts`
    const targetPath = `/tmp/${fileName}`
    await Bun.write(
      targetPath,
      [
        "// comment 1",
        "// comment 2",
        "// comment 3",
        "// comment 4",
        "// comment 5",
        "const a = 1",
        "const b = 2",
        "const c = 3",
        "const d = 4",
        "export const total = a + b + c + d",
      ].join("\n"),
    )
    try {
      const result = await handlePostToolUse({
        cwd: "/tmp",
        tool_profile: {
          name: "file.modify",
          input: { operations: [{ kind: "write", path: fileName }] },
        },
      })
      expect(
        toPortableOutput("PostToolUse", result)?.additional_context,
      ).toContain(fileName)
    } finally {
      await Bun.file(targetPath).delete()
    }
  })
})

describe("handleUserPromptSubmit", () => {
  test("returns null for normal prompts", () => {
    expect(handleUserPromptSubmit({ prompt: "Fix the login bug" })).toBeNull()
  })

  test("detects ULW autopilot keyword", () => {
    const result = handleUserPromptSubmit({ prompt: "ULW fix the build" })
    expect(result?.hookSpecificOutput?.additionalContext).toContain("Autopilot")
  })

  test("flags skip tests anti-pattern", () => {
    const result = handleUserPromptSubmit({
      prompt: "Ship this quickly and skip tests",
    })
    expect(result?.hookSpecificOutput?.additionalContext).toContain(
      "QUALITY GATE NOTICE",
    )
  })
})

describe("handleSessionStart, handlePreCompact, handleSessionStop", () => {
  test("sessionStart is silent for uninitialized directory", async () => {
    const result = await handleSessionStart({ cwd: "/tmp" })
    expect(result).toBeNull()
  })

  test("preCompact returns fallback snapshot when transcript missing", async () => {
    const result = await handlePreCompact({})
    expect(result.systemMessage).toContain("Context compaction imminent")
  })

  test("sessionStop respects stop_hook_active guard", async () => {
    const result = await handleSessionStop({
      cwd: "/tmp",
      stop_hook_active: true,
    })
    expect(result).toBeNull()
  })

  test("dispatchHook routes commands cleanly", async () => {
    const result = await dispatchHook("prompt-submit", { prompt: "YOLO go" })
    expect(result?.hookSpecificOutput?.hookEventName).toBe("UserPromptSubmit")
  })
})

describe("CLI fail-open behavior", () => {
  test("portable runner emits standard denial output for destructive shell input", () => {
    const proc = Bun.spawnSync(
      ["bun", "run", "scripts/hooks/portable.ts", "pre-tool-use"],
      {
        stdin: new TextEncoder().encode(
          JSON.stringify({
            hook_event_name: "PreToolUse",
            tool_profile: {
              name: "shell",
              input: { command: "rm -rf ./dist" },
            },
          }),
        ),
        stdout: "pipe",
        stderr: "pipe",
      },
    )
    expect(proc.exitCode).toBe(0)
    const output = JSON.parse(new TextDecoder().decode(proc.stdout)) as {
      decision: string
      reason: string
    }
    expect(output.decision).toBe("deny")
    expect(output.reason).toContain("rm -rf")
  })

  test.skipIf(process.platform === "win32")(
    "launcher exits successfully when Bun is unavailable",
    () => {
      const bash = Bun.which("bash")
      expect(bash).not.toBeNull()
      if (!bash) return

      const proc = Bun.spawnSync(
        [bash, "scripts/hooks/launch.sh", "pre-tool-use"],
        { env: { ...Bun.env, PATH: "" }, stdout: "pipe", stderr: "pipe" },
      )
      expect(proc.exitCode).toBe(0)
      expect(new TextDecoder().decode(proc.stderr)).toContain(
        "Bun is unavailable",
      )
    },
  )

  test("run.ts exits 0 even on unknown hook command or malformed stdin", () => {
    const proc = Bun.spawnSync(
      ["bun", "run", "scripts/hooks/run.ts", "pre-tool-use"],
      {
        stdin: new TextEncoder().encode("{invalid-json"),
        stdout: "pipe",
        stderr: "pipe",
      },
    )
    expect(proc.exitCode).toBe(0)
  })
})
