import type { HookInput, HookOutput } from "./types.ts"

const FILE_PATH_PATTERN = /\/[a-zA-Z0-9_./-]+\.[a-zA-Z0-9]+/g

function extractFilePaths(raw: string): string[] {
  const matches = raw.match(FILE_PATH_PATTERN) ?? []
  const filtered = matches.filter(
    (entry) =>
      !entry.includes("//") &&
      !entry.includes("http") &&
      !entry.includes("www."),
  )
  return [...new Set(filtered)].sort().slice(0, 20)
}

function countTranscriptItems(raw: string): string {
  try {
    const parsed: unknown = JSON.parse(raw)
    if (Array.isArray(parsed)) {
      return String(parsed.length)
    }
  } catch {
    const lines = raw.split(/\r?\n/).filter((line) => line.trim().length > 0)
    return String(lines.length)
  }
  return "unknown"
}

export async function handlePreCompact(input: HookInput): Promise<HookOutput> {
  if (!input.transcript_path) {
    return {
      systemMessage:
        "Context compaction imminent. Save critical session state to /memories/session/ before context is compacted.",
    }
  }

  const file = Bun.file(input.transcript_path)
  if (!(await file.exists())) {
    return {
      systemMessage:
        "Context compaction imminent. Save critical session state to /memories/session/ before context is compacted.",
    }
  }

  const raw = await file.text()
  const messageCount = countTranscriptItems(raw)
  const paths = extractFilePaths(raw)

  const lines = [
    "Context compaction imminent. Session state snapshot:",
    `- Messages in transcript: ${messageCount}`,
  ]

  if (paths.length > 0) {
    lines.push("- Key files referenced in this session:")
    for (const filePath of paths) {
      lines.push(`  ${filePath}`)
    }
  }

  lines.push("Save any critical state to /memories/session/ before it is lost.")

  return { systemMessage: lines.join("\n") }
}
