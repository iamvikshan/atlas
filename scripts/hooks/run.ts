import { handlePostToolUse } from "./postToolUse.ts"
import { handlePreCompact } from "./preCompact.ts"
import { handlePreToolUse } from "./preToolUse.ts"
import { handleSessionStart } from "./sessionStart.ts"
import { handleSessionStop } from "./sessionStop.ts"
import {
  type HookCommand,
  type HookInput,
  type HookOutput,
  parseHookInput,
} from "./types.ts"
import { handleUserPromptSubmit } from "./userPromptSubmit.ts"

const VALID_COMMANDS = new Set<string>([
  "session-start",
  "prompt-submit",
  "pre-tool-use",
  "post-tool-use",
  "pre-compact",
  "session-stop",
])

function isHookCommand(value: string): value is HookCommand {
  return VALID_COMMANDS.has(value)
}

export async function dispatchHook(
  command: HookCommand,
  input: HookInput,
): Promise<HookOutput | null> {
  switch (command) {
    case "session-start":
      return handleSessionStart(input)
    case "prompt-submit":
      return handleUserPromptSubmit(input)
    case "pre-tool-use":
      return handlePreToolUse(input)
    case "post-tool-use":
      return handlePostToolUse(input)
    case "pre-compact":
      return handlePreCompact(input)
    case "session-stop":
      return handleSessionStop(input)
  }
}

async function main(): Promise<void> {
  const commandArg = Bun.argv[2] ?? ""
  if (!isHookCommand(commandArg)) {
    console.error(`atlas: unknown hook command '${commandArg}'`)
    return
  }

  const rawStdin = await Bun.stdin.text()
  const input = parseHookInput(rawStdin)
  if (!input) {
    return
  }

  const output = await dispatchHook(commandArg, input)
  if (output !== null) {
    await Bun.write(Bun.stdout, `${JSON.stringify(output)}\n`)
  }
}

if (import.meta.main) {
  main().catch((error: unknown) => {
    const message = error instanceof Error ? error.message : String(error)
    console.error(`atlas hook error (fail-open): ${message}`)
  })
}
