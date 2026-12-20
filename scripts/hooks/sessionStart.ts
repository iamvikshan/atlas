import type { HookInput, HookOutput } from "./types.ts"

type MemoryEntry = { subject?: unknown; fact?: unknown }

async function loadRepoMemories(cwd: string): Promise<string[]> {
  const memoriesDir = `${cwd}/memories/repo`
  const glob = new Bun.Glob("*.json")
  const lines: string[] = []

  try {
    for await (const relPath of glob.scan({ cwd: memoriesDir })) {
      const text = await Bun.file(`${memoriesDir}/${relPath}`).text()
      const parsed: unknown = JSON.parse(text)
      if (typeof parsed !== "object" || parsed === null) continue
      const entry = parsed as MemoryEntry
      if (typeof entry.subject === "string" && typeof entry.fact === "string") {
        lines.push(`- ${entry.subject}: ${entry.fact}`)
      }
    }
  } catch {
    return []
  }

  return lines.sort()
}

export async function handleSessionStart(
  input: HookInput,
): Promise<HookOutput | null> {
  if (!input.cwd) {
    return null
  }

  const contextParts: string[] = []
  const manifestFile = Bun.file(`${input.cwd}/.agents/atlas.json`)
  if (await manifestFile.exists()) {
    contextParts.push(
      "Workspace manifest detected at .agents/atlas.json. Follow its declared conventions and quality gates.",
    )
  }

  const memories = await loadRepoMemories(input.cwd)
  if (memories.length > 0) {
    contextParts.push(`Project conventions:\n${memories.join("\n")}`)
  }

  if (contextParts.length === 0) {
    return null
  }

  return {
    hookSpecificOutput: {
      hookEventName: "SessionStart",
      additionalContext: contextParts.join("\n\n"),
    },
  }
}
