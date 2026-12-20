export type HookEventName =
  | "SessionStart"
  | "UserPromptSubmit"
  | "PreToolUse"
  | "PostToolUse"
  | "PreCompact"
  | "Stop"

export type HookCommand =
  | "session-start"
  | "prompt-submit"
  | "pre-tool-use"
  | "post-tool-use"
  | "pre-compact"
  | "session-stop"

export type ToolInput = {
  command?: string
  CommandLine?: string
  filePath?: string
  TargetFile?: string
  path?: string
  files?: string[]
  operations?: FileOperation[]
}

export type FileOperation = {
  kind?: string
  path?: string
  from?: string
  to?: string
}

export type PortableToolProfile = { name: string; input: ToolInput }

export type HookInput = {
  hook_event_name?: HookEventName
  cwd?: string
  prompt?: string
  tool_name?: string
  tool_input?: ToolInput
  tool_profile?: PortableToolProfile
  transcript_path?: string
  stop_hook_active?: boolean | string
  continuation_active?: boolean
}

export type PermissionDecision = "allow" | "deny" | "ask"

export type HookSpecificOutput = {
  hookEventName: HookEventName
  additionalContext?: string
  permissionDecision?: PermissionDecision
  permissionDecisionReason?: string
}

export type HookOutput = {
  systemMessage?: string
  hookSpecificOutput?: HookSpecificOutput
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}

function readOptionalString(
  record: Record<string, unknown>,
  key: string,
): string | undefined {
  const value = record[key]
  return typeof value === "string" ? value : undefined
}

function parseToolInput(raw: unknown): ToolInput | undefined {
  if (!isRecord(raw)) {
    return undefined
  }
  const result: ToolInput = {}
  const command = readOptionalString(raw, "command")
  if (command !== undefined) result.command = command
  const commandLine = readOptionalString(raw, "CommandLine")
  if (commandLine !== undefined) result.CommandLine = commandLine
  const filePath = readOptionalString(raw, "filePath")
  if (filePath !== undefined) result.filePath = filePath
  const targetFile = readOptionalString(raw, "TargetFile")
  if (targetFile !== undefined) result.TargetFile = targetFile
  const path = readOptionalString(raw, "path")
  if (path !== undefined) result.path = path
  const files = raw["files"]
  if (Array.isArray(files)) {
    result.files = files.filter(
      (item): item is string => typeof item === "string",
    )
  }
  const operations = raw["operations"]
  if (Array.isArray(operations)) {
    result.operations = operations.flatMap((operation) => {
      if (!isRecord(operation)) return []
      const parsed: FileOperation = {}
      for (const key of ["kind", "path", "from", "to"] as const) {
        const value = readOptionalString(operation, key)
        if (value !== undefined) parsed[key] = value
      }
      return [parsed]
    })
  }
  return result
}

function parseToolProfile(raw: unknown): PortableToolProfile | undefined {
  if (!isRecord(raw)) {
    return undefined
  }
  const name = readOptionalString(raw, "name")
  const input = parseToolInput(raw["input"])
  if (!name || !input) {
    return undefined
  }
  return { name, input }
}

function parseHookEventName(
  value: string | undefined,
): HookEventName | undefined {
  switch (value) {
    case "SessionStart":
    case "UserPromptSubmit":
    case "PreToolUse":
    case "PostToolUse":
    case "PreCompact":
    case "Stop":
      return value
    default:
      return undefined
  }
}

export function parseHookInput(raw: string): HookInput | null {
  const trimmed = raw.trim()
  if (trimmed.length === 0) {
    return {}
  }
  let parsed: unknown
  try {
    parsed = JSON.parse(trimmed)
  } catch {
    return null
  }
  if (!isRecord(parsed)) {
    return null
  }
  const result: HookInput = {}
  const hookEventName = parseHookEventName(
    readOptionalString(parsed, "hook_event_name"),
  )
  if (hookEventName) {
    result.hook_event_name = hookEventName
  }
  for (const key of [
    "cwd",
    "prompt",
    "tool_name",
    "transcript_path",
  ] as const) {
    const value = readOptionalString(parsed, key)
    if (value !== undefined) result[key] = value
  }
  const toolInput = parseToolInput(parsed["tool_input"])
  if (toolInput !== undefined) result.tool_input = toolInput
  const toolProfile = parseToolProfile(parsed["tool_profile"])
  if (toolProfile !== undefined) result.tool_profile = toolProfile
  const stopActive = parsed["stop_hook_active"]
  if (typeof stopActive === "boolean" || typeof stopActive === "string") {
    result.stop_hook_active = stopActive
  }
  const continuationActive = parsed["continuation_active"]
  if (typeof continuationActive === "boolean") {
    result.continuation_active = continuationActive
  }
  return result
}

export function extractTargetFiles(
  input: ToolInput | undefined,
  profile?: PortableToolProfile,
): string[] {
  const profilePaths =
    profile?.name === "file.modify"
      ? (profile.input.operations ?? []).flatMap((operation) => [
          operation.path,
          operation.from,
          operation.to,
        ])
      : []
  const candidates = [
    input?.filePath,
    input?.TargetFile,
    input?.path,
    ...(input?.files ?? []),
    ...profilePaths,
  ]
  return [
    ...new Set(candidates.filter((path): path is string => Boolean(path))),
  ]
}

export function basenameOf(filePath: string): string {
  const normalized = filePath.replaceAll("\\", "/")
  const idx = normalized.lastIndexOf("/")
  return idx === -1 ? normalized : normalized.slice(idx + 1)
}
