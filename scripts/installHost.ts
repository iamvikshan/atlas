const ROOT_DIR = `${import.meta.dir}/..`

export type HostTarget = "antigravity" | "codex" | "claude"

type CopyOperation = { src: string; dest: string }

type InstallPlan = {
  target: HostTarget
  destination: string
  copies: CopyOperation[]
  generatedFiles: { dest: string; content: string }[]
  note: string
}

function getHomeDir(): string {
  const home = Bun.env.HOME ?? Bun.env.USERPROFILE
  if (!home) {
    throw new Error("Could not determine home directory (HOME/USERPROFILE).")
  }
  return home.replace(/[\\/]+$/, "")
}

function defaultDestination(target: HostTarget): string {
  const home = getHomeDir()
  switch (target) {
    case "antigravity":
      return `${home}/.gemini/config/plugins/atlas`
    case "codex":
      return `${home}/.codex`
    case "claude":
      return `${home}/.claude/plugins/atlas`
  }
}

async function scanPattern(
  pattern: string,
  cwd: string = ROOT_DIR,
): Promise<string[]> {
  const glob = new Bun.Glob(pattern)
  const files: string[] = []
  for await (const rel of glob.scan({ cwd, dot: true })) {
    files.push(rel)
  }
  return files.sort()
}

async function buildAntigravityPlan(destination: string): Promise<InstallPlan> {
  const copies: CopyOperation[] = []
  const patterns = [
    "agents/*.md",
    "skills/**",
    "scripts/hooks/*.ts",
    "mcp_config.json",
    "README.md",
  ]
  for (const pattern of patterns) {
    for (const rel of await scanPattern(pattern)) {
      copies.push({ src: rel, dest: `${destination}/${rel}` })
    }
  }
  copies.push({
    src: "com.google.antigravity/hooks.json",
    dest: `${destination}/hooks.json`,
  })

  const plugin = JSON.parse(
    await Bun.file(`${ROOT_DIR}/plugin.json`).text(),
  ) as Record<string, unknown>
  const stagedManifest: Record<string, unknown> = {}
  for (const key of [
    "name",
    "displayName",
    "description",
    "version",
    "author",
    "homepage",
    "repository",
  ]) {
    if (plugin[key] !== undefined) stagedManifest[key] = plugin[key]
  }

  return {
    target: "antigravity",
    destination,
    copies,
    generatedFiles: [
      {
        dest: `${destination}/plugin.json`,
        content: `${JSON.stringify(stagedManifest, null, 2)}\n`,
      },
    ],
    note: "Restart or refresh Antigravity Customizations if the plugin directory is newly created.",
  }
}

async function buildCodexPlan(destination: string): Promise<InstallPlan> {
  const copies: CopyOperation[] = []
  for (const rel of await scanPattern(".codex/agents/*.toml")) {
    const fileName = rel.slice(".codex/agents/".length)
    copies.push({ src: rel, dest: `${destination}/agents/${fileName}` })
  }
  for (const rel of await scanPattern("skills/**")) {
    copies.push({ src: rel, dest: `${destination}/${rel}` })
  }

  return {
    target: "codex",
    destination,
    copies,
    generatedFiles: [],
    note: "Codex agents and skills staged. Verify ~/.codex/config.toml if custom agent settings are needed.",
  }
}

async function buildClaudePlan(destination: string): Promise<InstallPlan> {
  const copies: CopyOperation[] = []
  const patterns = [
    ".claude-plugin/plugin.json",
    ".mcp.json",
    "com.anthropic.claude/**",
    "skills/**",
    "scripts/hooks/launch.sh",
    "scripts/hooks/launch.ps1",
    "scripts/hooks/*.ts",
    "README.md",
  ]
  for (const pattern of patterns) {
    for (const rel of await scanPattern(pattern)) {
      copies.push({ src: rel, dest: `${destination}/${rel}` })
    }
  }

  return {
    target: "claude",
    destination,
    copies,
    generatedFiles: [],
    note: `Run \`claude --plugin-dir ${destination}\` to load, or run \`claude --plugin-dir .\` directly from this repo.`,
  }
}

export async function buildInstallPlan(
  target: HostTarget,
  destination?: string,
): Promise<InstallPlan> {
  const resolved = (destination ?? defaultDestination(target)).replace(
    /[\\/]+$/,
    "",
  )
  switch (target) {
    case "antigravity":
      return buildAntigravityPlan(resolved)
    case "codex":
      return buildCodexPlan(resolved)
    case "claude":
      return buildClaudePlan(resolved)
  }
}

export async function applyInstallPlan(plan: InstallPlan): Promise<void> {
  for (const op of plan.copies) {
    await Bun.write(op.dest, Bun.file(`${ROOT_DIR}/${op.src}`))
  }
  for (const file of plan.generatedFiles) {
    await Bun.write(file.dest, file.content)
  }
}

function isHostTarget(value: string): value is HostTarget {
  return value === "antigravity" || value === "codex" || value === "claude"
}

function parseCliArgs(args: string[]): {
  target: HostTarget | null
  destination: string | undefined
  dryRun: boolean
} {
  let target: HostTarget | null = null
  let destination: string | undefined
  let dryRun = false

  for (let i = 0; i < args.length; i += 1) {
    const arg = args[i]
    if (!arg) continue
    if (arg === "--dry-run") {
      dryRun = true
    } else if (arg === "--dir") {
      destination = args[i + 1]
      i += 1
    } else if (isHostTarget(arg)) {
      target = arg
    }
  }

  return { target, destination, dryRun }
}

if (import.meta.main) {
  const { target, destination, dryRun } = parseCliArgs(Bun.argv.slice(2))
  if (!target) {
    console.error(
      "Usage: bun run scripts/installHost.ts <antigravity|codex|claude> [--dir <path>] [--dry-run]",
    )
    process.exit(1)
  }

  const plan = await buildInstallPlan(target, destination)
  const fileCount = plan.copies.length + plan.generatedFiles.length
  if (dryRun) {
    console.info(
      `[dry-run] Would install ${String(fileCount)} files for '${plan.target}' -> ${plan.destination}`,
    )
    console.info(plan.note)
    process.exit(0)
  }

  await applyInstallPlan(plan)
  console.info(
    `Installed ${String(fileCount)} files for '${plan.target}' -> ${plan.destination}`,
  )
  console.info(plan.note)
}
