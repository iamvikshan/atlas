import type { HookInput, HookOutput } from "./types.ts"

const TEMP_GLOBS = ["*.tmp", "*.bak", "debug-*", "scratch-*"]

async function countTempArtifacts(cwd: string): Promise<number> {
  const found = new Set<string>()
  for (const pattern of TEMP_GLOBS) {
    const glob = new Bun.Glob(`**/${pattern}`)
    try {
      for await (const relPath of glob.scan({ cwd, dot: false })) {
        if (
          relPath.startsWith("node_modules/") ||
          relPath.includes("/node_modules/") ||
          relPath.startsWith(".git/")
        ) {
          continue
        }
        found.add(relPath)
      }
    } catch {
      continue
    }
  }
  return found.size
}

function countUncommittedChanges(cwd: string): number {
  const proc = Bun.spawnSync(["git", "-C", cwd, "status", "--porcelain"], {
    stdout: "pipe",
    stderr: "ignore",
  })
  if (proc.exitCode !== 0) {
    return 0
  }
  const output = new TextDecoder().decode(proc.stdout).trim()
  if (output.length === 0) {
    return 0
  }
  return output.split(/\r?\n/).length
}

export async function handleSessionStop(
  input: HookInput,
): Promise<HookOutput | null> {
  if (
    input.stop_hook_active === true ||
    input.stop_hook_active === "true" ||
    input.continuation_active === true
  ) {
    return null
  }
  if (!input.cwd) {
    return null
  }

  const warnings: string[] = []
  const dirtyCount = countUncommittedChanges(input.cwd)
  if (dirtyCount > 0) {
    warnings.push(
      `- Uncommitted changes detected (${String(dirtyCount)} file(s)). Consider committing or stashing.`,
    )
  }

  const tempCount = await countTempArtifacts(input.cwd)
  if (tempCount > 0) {
    warnings.push(
      `- Found ${String(tempCount)} temp/debug artifact(s) in workspace (*.tmp, *.bak, debug-*, scratch-*).`,
    )
  }

  if (warnings.length === 0) {
    return null
  }

  return { systemMessage: warnings.join("\n") }
}
