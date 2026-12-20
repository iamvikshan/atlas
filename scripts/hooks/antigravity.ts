import { handlePreToolUse } from "./preToolUse.ts"
import { handleSessionStart } from "./sessionStart.ts"
import type { HookInput, HookOutput } from "./types.ts"
import { handleUserPromptSubmit } from "./userPromptSubmit.ts"

type AntigravityEvent =
  "session-start" | "pre-invocation" | "pre-tool-use" | "session-stop"

type AntigravityPayload = {
  cwd?: string
  transcriptPath?: string
  lastUserInput?: string
  invocationNum?: number
  toolCall?: { name?: string; args?: Record<string, unknown> }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}

function readString(
  record: Record<string, unknown>,
  key: string,
): string | undefined {
  const value = record[key]
  return typeof value === "string" ? value : undefined
}

export function parseAntigravityPayload(
  raw: string,
): AntigravityPayload | null {
  const trimmed = raw.trim()
  if (trimmed.length === 0) return {}
  let parsed: unknown
  try {
    parsed = JSON.parse(trimmed)
  } catch {
    return null
  }
  if (!isRecord(parsed)) return null

  const payload: AntigravityPayload = {}
  const cwd = readString(parsed, "cwd")
  if (cwd !== undefined) payload.cwd = cwd
  const transcriptPath = readString(parsed, "transcriptPath")
  if (transcriptPath !== undefined) payload.transcriptPath = transcriptPath
  const lastUserInput = readString(parsed, "lastUserInput")
  if (lastUserInput !== undefined) payload.lastUserInput = lastUserInput
  const invocationNum = parsed["invocationNum"]
  if (typeof invocationNum === "number") payload.invocationNum = invocationNum

  const rawToolCall = parsed["toolCall"]
  if (isRecord(rawToolCall)) {
    const toolCall: { name?: string; args?: Record<string, unknown> } = {}
    const name = readString(rawToolCall, "name")
    if (name !== undefined) toolCall.name = name
    if (isRecord(rawToolCall["args"])) toolCall.args = rawToolCall["args"]
    payload.toolCall = toolCall
  }
  return payload
}

function toInjectSteps(output: HookOutput | null): Record<string, unknown> {
  const text = output?.hookSpecificOutput?.additionalContext
  if (!text) return {}
  return { injectSteps: [{ systemMessage: { systemMessage: text } }] }
}

function toPreToolDecision(output: HookOutput | null): Record<string, unknown> {
  const decision = output?.hookSpecificOutput?.permissionDecision
  if (decision !== "allow" && decision !== "deny" && decision !== "ask") {
    return {}
  }
  const result: Record<string, unknown> = { decision }
  const reason = output?.hookSpecificOutput?.permissionDecisionReason
  if (reason) result["reason"] = reason
  return result
}

function toHookInput(payload: AntigravityPayload): HookInput {
  const input: HookInput = {}
  if (payload.cwd !== undefined) input.cwd = payload.cwd
  if (payload.transcriptPath !== undefined) {
    input.transcript_path = payload.transcriptPath
  }
  if (payload.lastUserInput !== undefined) input.prompt = payload.lastUserInput
  if (payload.toolCall?.name !== undefined) {
    input.tool_name = payload.toolCall.name
  }
  if (payload.toolCall?.args) {
    const cmd =
      readString(payload.toolCall.args, "CommandLine") ??
      readString(payload.toolCall.args, "command")
    if (cmd !== undefined) input.tool_input = { CommandLine: cmd }
  }
  return input
}

export async function dispatchAntigravityHook(
  event: AntigravityEvent,
  payload: AntigravityPayload,
): Promise<Record<string, unknown>> {
  const input = toHookInput(payload)
  switch (event) {
    case "session-start":
      return toInjectSteps(await handleSessionStart(input))
    case "pre-invocation":
      if (payload.invocationNum !== undefined && payload.invocationNum !== 0) {
        return {}
      }
      return toInjectSteps(handleUserPromptSubmit(input))
    case "pre-tool-use":
      return toPreToolDecision(await handlePreToolUse(input))
    case "session-stop":
      return { decision: "allow" }
  }
}

const VALID_EVENTS = new Set<string>([
  "session-start",
  "pre-invocation",
  "pre-tool-use",
  "session-stop",
])

function isAntigravityEvent(value: string): value is AntigravityEvent {
  return VALID_EVENTS.has(value)
}

async function main(): Promise<void> {
  const event = Bun.argv[2] ?? ""
  if (!isAntigravityEvent(event)) {
    console.error(`atlas: unknown antigravity hook event '${event}'`)
    return
  }

  const payload = parseAntigravityPayload(await Bun.stdin.text())
  if (!payload) return

  const output = await dispatchAntigravityHook(event, payload)
  await Bun.write(Bun.stdout, `${JSON.stringify(output)}\n`)
}

if (import.meta.main) {
  main().catch((error: unknown) => {
    const message = error instanceof Error ? error.message : String(error)
    console.error(`atlas antigravity hook error (fail-open): ${message}`)
  })
}
