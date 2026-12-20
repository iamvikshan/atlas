import {
  basenameOf,
  extractTargetFiles,
  type HookInput,
  type HookOutput,
} from "./types.ts"

export const PRE_TOOL_TERMINAL_TOOLS = new Set([
  "execute/runInTerminal",
  "execute/createAndRunTask",
  "run_command",
  "runInTerminal",
  "bash",
  "Bash",
])

export const PRE_TOOL_EDIT_TOOLS = new Set([
  "editFiles",
  "edit/editFiles",
  "replace_string_in_file",
  "multi_replace_string_in_file",
  "write_to_file",
  "replace_file_content",
  "multi_replace_file_content",
  "Edit",
  "Write",
])

const DESTRUCTIVE_PATTERNS: readonly { pattern: RegExp; label: string }[] = [
  {
    pattern: /(^|[^a-z0-9_./-])([^\s]+\/)*rm(\s+.*-r.*-f|\s+.*-f.*-r)/,
    label: "recursive force delete (rm -rf)",
  },
  {
    pattern: /(^|[^a-z0-9_./-])drop\s+database(\s|$|;)/,
    label: "DROP DATABASE",
  },
  { pattern: /(^|[^a-z0-9_./-])drop\s+table(\s|$|;)/, label: "DROP TABLE" },
  {
    pattern: /(^|[^a-z0-9_./-])truncate\s+table(\s|$|;)/,
    label: "TRUNCATE TABLE",
  },
  {
    pattern: /(^|[^a-z0-9_./-])([^\s]+\/)*chmod(\s+-r)?\s+[0-7]*777(\s|$)/,
    label: "chmod 777",
  },
  {
    pattern:
      /(^|[^a-z0-9_./-])git\s+push\b(?:[^;&|\n]*\s(?:-f|--force)\b[^;&|\n]*\b(main|master)\b|[^;&|\n]*\b(main|master)\b[^;&|\n]*\s(?:-f|--force)\b)/,
    label: "force push to main/master",
  },
]

function normalizeCommand(raw: string): string {
  return raw
    .toLowerCase()
    .replaceAll(/\s+/g, " ")
    .replaceAll("--recursive", " -r ")
    .replaceAll("--recurse", " -r ")
    .replaceAll("--force", " -f ")
    .replaceAll("-rf", "-r -f")
    .replaceAll("-fr", "-f -r")
}

function checkTerminalCommand(rawCommand: string): HookOutput | null {
  const normalized = normalizeCommand(rawCommand)
  for (const rule of DESTRUCTIVE_PATTERNS) {
    if (rule.pattern.test(normalized)) {
      return {
        hookSpecificOutput: {
          hookEventName: "PreToolUse",
          permissionDecision: "ask",
          permissionDecisionReason: `Destructive command detected (${rule.label}). Confirm before executing.`,
        },
      }
    }
  }
  return null
}

function escapeRegExp(value: string): string {
  return value.replaceAll(/[.*+?^${}()|[\]\\]/g, "\\$&")
}

async function checkBlindEdit(input: HookInput): Promise<HookOutput | null> {
  const files = extractTargetFiles(input.tool_input, input.tool_profile)
  if (files.length === 0 || !input.transcript_path) {
    return null
  }

  const transcriptFile = Bun.file(input.transcript_path)
  if (!(await transcriptFile.exists())) {
    return null
  }

  const transcript = await transcriptFile.text()
  const unread: string[] = []

  for (const filePath of files) {
    if (transcript.includes(filePath)) {
      continue
    }
    const base = basenameOf(filePath)
    const baseRegex = new RegExp(`(^|[\\\\/])${escapeRegExp(base)}(["'\\s]|$)`)
    if (!baseRegex.test(transcript)) {
      unread.push(base)
    }
  }

  if (unread.length === 0) {
    return null
  }

  return {
    hookSpecificOutput: {
      hookEventName: "PreToolUse",
      additionalContext: `WARNING: Editing ${unread.join(", ")} without evidence of reading it in this session. Read files before modifying them.`,
    },
  }
}

export async function handlePreToolUse(
  input: HookInput,
): Promise<HookOutput | null> {
  if (input.tool_profile?.name === "shell") {
    const command = input.tool_profile.input.command
    if (command) {
      return checkTerminalCommand(command)
    }
  }

  const toolName = input.tool_name
  if (!toolName) {
    return null
  }

  if (PRE_TOOL_TERMINAL_TOOLS.has(toolName)) {
    const rawCommand =
      input.tool_input?.command ?? input.tool_input?.CommandLine
    if (!rawCommand) {
      return null
    }
    return checkTerminalCommand(rawCommand)
  }

  if (PRE_TOOL_EDIT_TOOLS.has(toolName)) {
    return checkBlindEdit(input)
  }

  return null
}
