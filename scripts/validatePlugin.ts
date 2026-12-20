import { checkAdaptersInSync } from "./generateAdapters.ts"

const ROOT_DIR = `${import.meta.dir}/..`
const PLUGIN_SCHEMA =
  "https://agent-plugins.org/schemas/1.1.0/plugin.schema.json"
const MCP_SCHEMA = "https://agent-plugins.org/schemas/1.1.0/mcp.schema.json"
const PORTABLE_HOOK_SCHEMA =
  "https://agent-plugins.org/schemas/1.1.0/hooks.schema.json"
const PLUGIN_FIELDS = new Set([
  "$schema",
  "name",
  "description",
  "version",
  "author",
  "homepage",
  "repository",
  "license",
  "keywords",
  "extensions",
])
const PORTABLE_COMMANDS: Record<string, string> = {
  SessionStart: "session-start",
  UserPromptSubmit: "prompt-submit",
  PreToolUse: "pre-tool-use",
  PostToolUse: "post-tool-use",
}
const COPILOT_REQUIRED_EVENTS = [
  "SessionStart",
  "UserPromptSubmit",
  "PreToolUse",
  "PostToolUse",
  "PreCompact",
  "Stop",
] as const
const MARKETPLACE_PATHS = {
  agents: "com.github.copilot/agents/",
  skills: "skills/",
  hooks: "com.github.copilot/hooks/hooks.json",
  mcpServers: "mcp.json",
} as const
const AGENT_NAMES = ["atlas", "prometheus", "killua", "sentry"] as const

type PluginManifest = {
  $schema?: string
  name?: string
  version?: string
  [key: string]: unknown
}

type MarketplaceManifest = {
  metadata?: { version?: string }
  plugins?: MarketplacePlugin[]
}

type MarketplacePlugin = {
  version?: string
  agents?: string
  skills?: string
  hooks?: string
  mcpServers?: string
}

type ValidationResult = { name: string; problems: string[] }

async function readJson<T>(relPath: string): Promise<T> {
  const text = await Bun.file(`${ROOT_DIR}/${relPath}`).text()
  return JSON.parse(text) as T
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}

function validatePluginManifest(
  plugin: PluginManifest,
  problems: string[],
): void {
  if (plugin.$schema !== PLUGIN_SCHEMA) {
    problems.push("plugin.json must declare the Agent Plugins 1.1 schema")
  }
  if (!plugin.name) {
    problems.push("plugin.json is missing name")
  }
  if (!plugin.version) {
    problems.push("plugin.json is missing version")
  }
  for (const key of Object.keys(plugin)) {
    if (!PLUGIN_FIELDS.has(key)) {
      problems.push(`plugin.json has unsupported top-level property '${key}'`)
    }
  }
}

function validateMarketplaceVersions(
  plugin: PluginManifest,
  marketplace: MarketplaceManifest,
  problems: string[],
): MarketplacePlugin | undefined {
  if (marketplace.metadata?.version !== plugin.version) {
    problems.push(
      `marketplace.json metadata.version (${String(marketplace.metadata?.version)}) != plugin.json version (${String(plugin.version)})`,
    )
  }

  const entry = marketplace.plugins?.[0]
  if (entry?.version !== plugin.version) {
    problems.push("marketplace.json plugins[0].version != plugin.json version")
  }
  return entry
}

async function validateMarketplacePaths(
  entry: MarketplacePlugin | undefined,
  problems: string[],
): Promise<void> {
  for (const [key, expectedPath] of Object.entries(MARKETPLACE_PATHS)) {
    if (entry?.[key as keyof MarketplacePlugin] !== expectedPath) {
      problems.push(`marketplace.json '${key}' must point to '${expectedPath}'`)
    }
    if (key !== "agents" && key !== "skills") {
      if (!(await Bun.file(`${ROOT_DIR}/${expectedPath}`).exists())) {
        problems.push(`Plugin component target not found: ${expectedPath}`)
      }
    }
  }
}

async function validateManifests(): Promise<ValidationResult> {
  const problems: string[] = []
  const plugin = await readJson<PluginManifest>("plugin.json")
  const marketplace = await readJson<MarketplaceManifest>(
    ".github/plugin/marketplace.json",
  )

  validatePluginManifest(plugin, problems)
  const entry = validateMarketplaceVersions(plugin, marketplace, problems)
  await validateMarketplacePaths(entry, problems)
  return { name: "plugin-manifests-and-paths", problems }
}

function validatePortableHandler(
  event: string,
  rawHandler: unknown,
  index: number,
  problems: string[],
): void {
  const relPath = "hooks.json"
  if (!isRecord(rawHandler)) {
    problems.push(`${relPath} event '${event}' handler ${index} is invalid`)
    return
  }
  const args = rawHandler.args
  const command = Array.isArray(args) ? args.at(-1) : undefined
  if (
    rawHandler.command !== "bun" ||
    !Array.isArray(args) ||
    !args.every((arg) => typeof arg === "string") ||
    command !== PORTABLE_COMMANDS[event] ||
    args[0] !== "run" ||
    args[1] !== "${PLUGIN_ROOT}/scripts/hooks/portable.ts"
  ) {
    problems.push(
      `${relPath} event '${event}' handler ${index} must invoke the Bun portable hook runner`,
    )
  }
  for (const key of Object.keys(rawHandler)) {
    if (key !== "command" && key !== "args" && key !== "extensions") {
      problems.push(
        `${relPath} event '${event}' handler ${index} has unsupported property '${key}'`,
      )
    }
  }
}

function validatePortableEvent(
  event: string,
  rawHandlers: unknown,
  problems: string[],
): void {
  if (!Object.hasOwn(PORTABLE_COMMANDS, event)) {
    problems.push(`hooks.json has unsupported portable hook event '${event}'`)
  }
  if (!Array.isArray(rawHandlers) || rawHandlers.length === 0) {
    problems.push(`hooks.json event '${event}' must have hook handlers`)
    return
  }
  rawHandlers.forEach((handler, index) => {
    validatePortableHandler(event, handler, index, problems)
  })
}

async function validatePortableHookConfig(): Promise<ValidationResult> {
  const problems: string[] = []
  const config = await readJson<{
    $schema?: unknown
    hooks?: Record<string, unknown>
    [key: string]: unknown
  }>("hooks.json")

  if (config.$schema !== PORTABLE_HOOK_SCHEMA) {
    problems.push("hooks.json must declare the Agent Plugins 1.1 hook schema")
  }
  for (const key of Object.keys(config)) {
    if (key !== "$schema" && key !== "hooks") {
      problems.push(`hooks.json has unsupported top-level property '${key}'`)
    }
  }
  if (!config.hooks || !isRecord(config.hooks)) {
    problems.push("hooks.json is missing the hooks map")
    return { name: "portable-hook-config", problems }
  }
  for (const [event, handlers] of Object.entries(config.hooks)) {
    validatePortableEvent(event, handlers, problems)
  }
  for (const event of Object.keys(PORTABLE_COMMANDS)) {
    if (!(event in config.hooks)) {
      problems.push(`hooks.json is missing portable event '${event}'`)
    }
  }
  return { name: "portable-hook-config", problems }
}

function validateCopilotEventHandlers(
  relPath: string,
  event: string,
  rawHandlers: unknown,
  problems: string[],
): void {
  if (!Array.isArray(rawHandlers) || rawHandlers.length === 0) {
    problems.push(`${relPath} event '${event}' must have hook handlers`)
    return
  }
  for (const [index, rawHandler] of rawHandlers.entries()) {
    if (
      !isRecord(rawHandler) ||
      typeof rawHandler.bash !== "string" ||
      typeof rawHandler.powershell !== "string"
    ) {
      problems.push(
        `${relPath} event '${event}' handler ${index} needs bash and powershell launchers`,
      )
    }
  }
}

async function validateCopilotHookConfig(): Promise<ValidationResult> {
  const problems: string[] = []
  const relPath = MARKETPLACE_PATHS.hooks
  const config = await readJson<{
    version?: unknown
    hooks?: Record<string, unknown>
    [key: string]: unknown
  }>(relPath)

  if (config.version !== 1) {
    problems.push(`${relPath} must use Copilot hook config version 1`)
  }
  if (config.$schema !== undefined) {
    problems.push(
      `${relPath} must use the native Copilot hook format, not a portable hook schema`,
    )
  }
  if (!config.hooks || !isRecord(config.hooks)) {
    problems.push(`${relPath} is missing the hooks map`)
    return { name: "native-copilot-hook-config", problems }
  }

  for (const event of COPILOT_REQUIRED_EVENTS) {
    if (!(event in config.hooks)) {
      problems.push(`${relPath} is missing Copilot hook event '${event}'`)
    }
  }

  for (const [event, rawHandlers] of Object.entries(config.hooks)) {
    validateCopilotEventHandlers(relPath, event, rawHandlers, problems)
  }

  for (const rel of [
    "scripts/hooks/launch.sh",
    "scripts/hooks/launch.ps1",
    "scripts/hooks/run.ts",
    "scripts/hooks/portable.ts",
    "scripts/hooks/antigravity.ts",
  ]) {
    if (!(await Bun.file(`${ROOT_DIR}/${rel}`).exists())) {
      problems.push(`Hook runtime file not found: ${rel}`)
    }
  }

  return { name: "native-copilot-hook-config", problems }
}

async function validateAntigravityConfig(): Promise<ValidationResult> {
  const problems: string[] = []
  const hooks = await readJson<Record<string, unknown>>(
    "com.google.antigravity/hooks.json",
  )
  const atlasHook = hooks["atlas"]
  if (!isRecord(atlasHook)) {
    problems.push("com.google.antigravity/hooks.json must define 'atlas' map")
  } else {
    for (const event of ["SessionStart", "PreInvocation", "PreToolUse"]) {
      if (!Array.isArray(atlasHook[event]) || atlasHook[event].length === 0) {
        problems.push(
          `com.google.antigravity/hooks.json missing event '${event}'`,
        )
      }
    }
  }

  const mcp = await readJson<{ mcpServers?: unknown }>("mcp_config.json")
  if (!isRecord(mcp.mcpServers)) {
    problems.push("mcp_config.json is missing mcpServers map")
  } else {
    for (const [name, raw] of Object.entries(mcp.mcpServers)) {
      if (!name.startsWith("atlas-")) {
        problems.push(
          `mcp_config.json server '${name}' should be prefixed with 'atlas-'`,
        )
      }
      if (!isRecord(raw) || "type" in raw) {
        problems.push(
          `mcp_config.json server '${name}' must not declare a portable 'type' field`,
        )
      }
    }
  }

  return { name: "antigravity-adapter-config", problems }
}

async function validateClaudeConfig(): Promise<ValidationResult> {
  const problems: string[] = []
  const plugin = await readJson<PluginManifest>("plugin.json")
  const claude = await readJson<Record<string, unknown>>(
    ".claude-plugin/plugin.json",
  )
  if (claude.name !== plugin.name || claude.version !== plugin.version) {
    problems.push(
      ".claude-plugin/plugin.json name/version must match root plugin.json",
    )
  }

  for (const key of ["skills", "agents", "hooks", "mcpServers"] as const) {
    const val = claude[key]
    if (typeof val !== "string" || val.length === 0) {
      problems.push(`.claude-plugin/plugin.json missing '${key}'`)
      continue
    }
    if (key === "hooks" || key === "mcpServers") {
      const normalized = val.replace(/^\.\//, "")
      if (!(await Bun.file(`${ROOT_DIR}/${normalized}`).exists())) {
        problems.push(`.claude-plugin/plugin.json '${key}' not found: ${val}`)
      }
    }
  }

  const hooks = await readJson<{ hooks?: unknown }>(
    "com.anthropic.claude/hooks/hooks.json",
  )
  if (!isRecord(hooks.hooks)) {
    problems.push("com.anthropic.claude/hooks/hooks.json missing hooks map")
  }

  const mcp = await readJson<{ mcpServers?: unknown }>(".mcp.json")
  if (!isRecord(mcp.mcpServers)) {
    problems.push(".mcp.json is missing mcpServers map")
  }

  return { name: "claude-adapter-config", problems }
}

export function validateMcpServers(mcpServers: unknown): string[] {
  const problems: string[] = []
  if (!isRecord(mcpServers)) {
    problems.push("mcp.json is missing the mcpServers map")
    return problems
  }
  for (const [name, rawServer] of Object.entries(mcpServers)) {
    if (!isRecord(rawServer)) {
      problems.push(`mcp.json server '${name}' is invalid`)
      continue
    }
    if (rawServer.type === "streamable-http" || rawServer.type === "sse") {
      if (typeof rawServer.url !== "string" || rawServer.url.length === 0) {
        problems.push(`mcp.json server '${name}' requires a non-empty url`)
      }
    } else if (rawServer.type === "stdio") {
      if (
        typeof rawServer.command !== "string" ||
        rawServer.command.length === 0
      ) {
        problems.push(`mcp.json server '${name}' requires a non-empty command`)
      }
      if (
        rawServer.args !== undefined &&
        (!Array.isArray(rawServer.args) ||
          !rawServer.args.every((arg) => typeof arg === "string"))
      ) {
        problems.push(`mcp.json server '${name}' args must be strings`)
      }
    } else {
      problems.push(`mcp.json server '${name}' has an unsupported type`)
    }
  }
  return problems
}

async function validateJsonConfigs(): Promise<ValidationResult> {
  const problems: string[] = []
  const files = [
    "hooks.json",
    MARKETPLACE_PATHS.hooks,
    "com.google.antigravity/hooks.json",
    "com.anthropic.claude/hooks/hooks.json",
    ".claude-plugin/plugin.json",
    "mcp.json",
    "mcp_config.json",
    ".mcp.json",
    "src/mcp.json",
    ".agents/atlas.json",
  ]
  for (const rel of files) {
    const file = Bun.file(`${ROOT_DIR}/${rel}`)
    if (!(await file.exists())) {
      problems.push(`Missing required config file: ${rel}`)
      continue
    }
    try {
      JSON.parse(await file.text())
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : String(error)
      problems.push(`${rel} is not valid JSON: ${msg}`)
    }
  }
  try {
    const mcp = await readJson<{ $schema?: unknown; mcpServers?: unknown }>(
      "mcp.json",
    )
    if (mcp.$schema !== MCP_SCHEMA) {
      problems.push("mcp.json must declare the Agent Plugins 1.1 MCP schema")
    }
    problems.push(...validateMcpServers(mcp.mcpServers))
  } catch (error: unknown) {
    const msg = error instanceof Error ? error.message : String(error)
    problems.push(`mcp.json could not be validated: ${msg}`)
  }
  return { name: "json-configs-strictly-valid", problems }
}

async function validateAgents(): Promise<ValidationResult> {
  const problems: string[] = []
  const glob = new Bun.Glob("com.github.copilot/agents/*.agent.md")
  const discovered = new Set<string>()
  const declaredDelegations: { source: string; targets: string[] }[] = []

  for await (const rel of glob.scan({ cwd: ROOT_DIR })) {
    const text = await Bun.file(`${ROOT_DIR}/${rel}`).text()
    const fmMatch = /^---\r?\n([\s\S]*?)\r?\n---/.exec(text)
    if (!fmMatch?.[1]) {
      problems.push(`${rel} is missing YAML frontmatter`)
      continue
    }
    const fm = fmMatch[1]
    const nameMatch = /^name:\s*['"]?([^'"\s]+)['"]?/m.exec(fm)
    if (!nameMatch?.[1]) {
      problems.push(`${rel} frontmatter missing 'name'`)
      continue
    }
    discovered.add(nameMatch[1])

    const agentsMatch = /^agents:\s*\[([^\]]*)\]/m.exec(fm)
    if (agentsMatch?.[1]) {
      const targets = agentsMatch[1]
        .split(",")
        .map((item) => item.trim().replaceAll(/^['"]|['"]$/g, ""))
        .filter((item) => item.length > 0)
      declaredDelegations.push({ source: rel, targets })
    }
  }

  if (discovered.size === 0) {
    problems.push(
      "No agents discovered under com.github.copilot/agents/*.agent.md",
    )
  }

  for (const { source, targets } of declaredDelegations) {
    for (const target of targets) {
      if (!discovered.has(target)) {
        problems.push(`${source} delegates to unknown agent '${target}'`)
      }
    }
  }

  return { name: "agent-frontmatter-and-delegations", problems }
}

async function validateHostAgentAdapters(): Promise<ValidationResult> {
  const problems: string[] = []
  for (const name of AGENT_NAMES) {
    for (const rel of [
      `agents/${name}.md`,
      `com.anthropic.claude/agents/${name}.md`,
    ]) {
      const file = Bun.file(`${ROOT_DIR}/${rel}`)
      if (!(await file.exists())) {
        problems.push(`Agent adapter not found: ${rel}`)
      } else if (!(await file.text()).startsWith(`---\nname: ${name}\n`)) {
        problems.push(`${rel} has invalid agent frontmatter`)
      }
    }

    const codexPath = `.codex/agents/${name}.toml`
    const codex = Bun.file(`${ROOT_DIR}/${codexPath}`)
    if (!(await codex.exists())) {
      problems.push(`Codex agent adapter not found: ${codexPath}`)
    } else {
      try {
        const parsed = Bun.TOML.parse(await codex.text()) as Record<
          string,
          unknown
        >
        if (
          parsed["name"] !== name ||
          typeof parsed["description"] !== "string" ||
          typeof parsed["developer_instructions"] !== "string"
        ) {
          problems.push(`${codexPath} is missing required Codex agent fields`)
        }
      } catch (error: unknown) {
        const message = error instanceof Error ? error.message : String(error)
        problems.push(`${codexPath} is invalid TOML: ${message}`)
      }
    }
  }
  return { name: "host-agent-adapters", problems }
}

async function validateAdapterSync(): Promise<ValidationResult> {
  return {
    name: "generated-adapters-in-sync",
    problems: await checkAdaptersInSync(),
  }
}

export async function runPluginValidation(): Promise<ValidationResult[]> {
  return Promise.all([
    validateManifests(),
    validatePortableHookConfig(),
    validateCopilotHookConfig(),
    validateAntigravityConfig(),
    validateClaudeConfig(),
    validateJsonConfigs(),
    validateAgents(),
    validateHostAgentAdapters(),
    validateAdapterSync(),
  ])
}

if (import.meta.main) {
  const results = await runPluginValidation()
  let failures = 0
  for (const result of results) {
    if (result.problems.length === 0) {
      console.info(`[PASS] ${result.name}`)
    } else {
      failures += 1
      console.error(`[FAIL] ${result.name}`)
      for (const detail of result.problems) {
        console.error(`       - ${detail}`)
      }
    }
  }
  if (failures > 0) {
    console.error(
      `\nvalidatePlugin: FAILED (${String(failures)} assertion(s) failed)`,
    )
    process.exit(1)
  }
  console.info("\nvalidatePlugin: PASSED")
}
