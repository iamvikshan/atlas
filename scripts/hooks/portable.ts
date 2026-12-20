import { dispatchHook } from "./run.ts"
import {
  type HookCommand,
  type HookEventName,
  type HookOutput,
  parseHookInput,
} from "./types.ts"

const PORTABLE_COMMANDS: Partial<Record<HookCommand, HookEventName>> = {
  "session-start": "SessionStart",
  "prompt-submit": "UserPromptSubmit",
  "pre-tool-use": "PreToolUse",
  "post-tool-use": "PostToolUse",
}

function isHookCommand(value: string): value is HookCommand {
  return Object.hasOwn(PORTABLE_COMMANDS, value)
}

export function toPortableOutput(
  event: HookEventName,
  output: HookOutput | null,
): Record<string, string> | null {
  if (!output) return null

  if (event === "PreToolUse") {
    return preToolOutput(output)
  }

  const additionalContext = output.hookSpecificOutput?.additionalContext
  if (additionalContext) {
    return { additional_context: additionalContext }
  }

  return null
}

function preToolOutput(output: HookOutput): Record<string, string> | null {
  const specific = output.hookSpecificOutput
  if (specific?.permissionDecision === "allow") {
    return { decision: "allow" }
  }
  if (
    specific?.permissionDecision !== "deny" &&
    specific?.permissionDecision !== "ask"
  ) {
    return null
  }

  const reason = specific.permissionDecisionReason ?? "Command denied."
  return {
    decision: "deny",
    reason:
      specific.permissionDecision === "ask"
        ? `${reason} Ask the user to confirm before retrying.`
        : reason,
  }
}

async function main(): Promise<void> {
  const commandArg = Bun.argv[2] ?? ""
  if (!isHookCommand(commandArg)) {
    console.error(`atlas: unknown portable hook command '${commandArg}'`)
    return
  }

  const event = PORTABLE_COMMANDS[commandArg]
  if (!event) return

  const input = parseHookInput(await Bun.stdin.text())
  if (!input) return

  if (input.hook_event_name && input.hook_event_name !== event) {
    console.error(
      `atlas: portable hook event mismatch (expected ${event}, received ${input.hook_event_name})`,
    )
    return
  }

  const output = toPortableOutput(event, await dispatchHook(commandArg, input))
  if (output) {
    await Bun.write(Bun.stdout, `${JSON.stringify(output)}\n`)
  }
}

if (import.meta.main) {
  main().catch((error: unknown) => {
    const message = error instanceof Error ? error.message : String(error)
    console.error(`atlas portable hook error (fail-open): ${message}`)
  })
}
