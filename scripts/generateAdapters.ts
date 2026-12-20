import { POST_TOOL_EDIT_TOOLS } from "./hooks/postToolUse.ts"
import {
  PRE_TOOL_EDIT_TOOLS,
  PRE_TOOL_TERMINAL_TOOLS,
} from "./hooks/preToolUse.ts"

const ROOT_DIR = `${import.meta.dir}/..`
const MCP_SCHEMA = "https://agent-plugins.org/schemas/1.1.0/mcp.schema.json"
const MCP_PREFIX = "atlas-"

type AgentName = "atlas" | "prometheus" | "killua" | "sentry"

type CopilotHandoff = {
  label: string
  agent: AgentName
  prompt: string
  send: boolean
  showContinueOn: boolean
}

type AgentSpec = {
  name: AgentName
  argumentHint?: string
  description: string
  disableModelInvocation?: boolean
  userInvocable?: boolean
  copilotAgents?: AgentName[]
  copilotTools?: string[]
  copilotHandoffs?: CopilotHandoff[]
  antigravityTools: string[]
  antigravityMainAgent: boolean
  antigravitySubagent: boolean
  antigravityCommandPolicy: string
  claudeTools: string[]
  claudeDisallowedTools?: string[]
}

const AGENT_SPECS: readonly AgentSpec[] = [
  {
    name: "atlas",
    argumentHint: "Describe the feature, bug fix, or refactor to execute",
    description:
      "Primary coding conductor and builder -- investigates, implements with TDD, delegates exploration and adversarial review, and ships clean code",
    disableModelInvocation: true,
    copilotAgents: ["killua", "sentry"],
    copilotHandoffs: [
      {
        label: "Plan with prometheus",
        agent: "prometheus",
        prompt:
          "Research requirements, clarify ambiguity, and draft a validated phased plan before returning to atlas for execution.",
        send: false,
        showContinueOn: false,
      },
    ],
    antigravityTools: [
      "read_file",
      "edit_file",
      "write_file",
      "run_command",
      "send_message",
    ],
    antigravityMainAgent: true,
    antigravitySubagent: true,
    antigravityCommandPolicy: "sandbox",
    claudeTools: [
      "Read",
      "Grep",
      "Glob",
      "Edit",
      "Write",
      "Bash",
      "Agent",
      "WebSearch",
      "WebFetch",
    ],
  },
  {
    name: "prometheus",
    argumentHint: "Outline the goal, system, or problem to architect and plan",
    description:
      "Deep planning and architecture specialist -- researches requirements, stress-tests assumptions, and drafts validated phased plans",
    disableModelInvocation: true,
    copilotAgents: ["killua"],
    copilotHandoffs: [
      {
        label: "Execute plan with atlas",
        agent: "atlas",
        prompt:
          "Implement the approved plan under .agents/plans/ with TDD and sentry review.",
        send: false,
        showContinueOn: false,
      },
    ],
    antigravityTools: [
      "read_file",
      "write_file",
      "edit_file",
      "search_web",
      "send_message",
    ],
    antigravityMainAgent: true,
    antigravitySubagent: true,
    antigravityCommandPolicy: "ask",
    claudeTools: [
      "Read",
      "Grep",
      "Glob",
      "Write",
      "Edit",
      "Agent",
      "WebSearch",
      "WebFetch",
    ],
  },
  {
    name: "killua",
    description:
      "Fast read-only codebase scout and researcher -- finds files, maps dependencies, summarizes conventions, and looks up docs",
    userInvocable: false,
    copilotTools: ["read", "search", "web", "vscode/memory"],
    antigravityTools: ["read_file", "search_web", "send_message"],
    antigravityMainAgent: false,
    antigravitySubagent: true,
    antigravityCommandPolicy: "off",
    claudeTools: ["Read", "Grep", "Glob", "WebSearch", "WebFetch"],
    claudeDisallowedTools: ["Edit", "Write", "Bash"],
  },
  {
    name: "sentry",
    description:
      "Adversarial read-only code reviewer -- verifies correctness, security, tests, and requirements without editing files",
    userInvocable: false,
    copilotTools: [
      "read",
      "search",
      "execute/runInTerminal",
      "execute/getTerminalOutput",
      "vscode/memory",
    ],
    antigravityTools: ["read_file", "run_command", "send_message"],
    antigravityMainAgent: false,
    antigravitySubagent: true,
    antigravityCommandPolicy: "sandbox",
    claudeTools: ["Read", "Grep", "Glob", "Bash"],
    claudeDisallowedTools: ["Edit", "Write"],
  },
]

const PRE_TOOL_TERMINAL_MATCHER = [...PRE_TOOL_TERMINAL_TOOLS].join("|")

const PRE_TOOL_EDIT_MATCHER = [...PRE_TOOL_EDIT_TOOLS].join("|")

const POST_TOOL_EDIT_MATCHER = [...POST_TOOL_EDIT_TOOLS].join("|")

type SourceMcpServer =
  | { transport: "http"; url: string }
  | {
      transport: "stdio"
      command: string
      args?: string[]
      env?: Record<string, string>
    }

type SourceMcpConfig = { servers: Record<string, SourceMcpServer> }

type PluginManifest = {
  name: string
  description: string
  version: string
  author?: { name: string; url?: string }
  homepage?: string
  repository?: string
  license?: string
  keywords?: string[]
}

function formatJson(value: unknown): string {
  return `${JSON.stringify(value, null, 2)}\n`
}

function renderCopilotFrontmatter(spec: AgentSpec): string {
  const lines = ["---", `name: ${spec.name}`]
  if (spec.argumentHint) {
    lines.push(`argument-hint: ${JSON.stringify(spec.argumentHint)}`)
  }
  lines.push(`description: ${JSON.stringify(spec.description)}`)
  if (spec.disableModelInvocation !== undefined) {
    lines.push(
      `disable-model-invocation: ${String(spec.disableModelInvocation)}`,
    )
  }
  if (spec.userInvocable !== undefined) {
    lines.push(`user-invocable: ${String(spec.userInvocable)}`)
  }
  if (spec.copilotTools) {
    lines.push("tools:")
    for (const tool of spec.copilotTools) {
      lines.push(`  - ${tool}`)
    }
  }
  if (spec.copilotAgents) {
    lines.push(`agents: ${JSON.stringify(spec.copilotAgents)}`)
  }
  if (spec.copilotHandoffs) {
    lines.push("handoffs:")
    for (const handoff of spec.copilotHandoffs) {
      lines.push(`  - label: ${JSON.stringify(handoff.label)}`)
      lines.push(`    agent: ${handoff.agent}`)
      lines.push(`    prompt: ${JSON.stringify(handoff.prompt)}`)
      lines.push(`    send: ${String(handoff.send)}`)
      lines.push(`    showContinueOn: ${String(handoff.showContinueOn)}`)
    }
  }
  lines.push("---")
  return lines.join("\n")
}

function renderAntigravityFrontmatter(spec: AgentSpec): string {
  const lines = [
    "---",
    `name: ${spec.name}`,
    `description: ${JSON.stringify(spec.description)}`,
    "tools:",
  ]
  for (const tool of spec.antigravityTools) {
    lines.push(`  - ${tool}`)
  }
  lines.push(`mainAgent: ${String(spec.antigravityMainAgent)}`)
  lines.push(`subagent: ${String(spec.antigravitySubagent)}`)
  lines.push("model: inherit")
  lines.push(`commandExecutionPolicy: ${spec.antigravityCommandPolicy}`)
  lines.push("---")
  return lines.join("\n")
}

function renderClaudeFrontmatter(spec: AgentSpec): string {
  const lines = [
    "---",
    `name: ${spec.name}`,
    `description: ${JSON.stringify(spec.description)}`,
    "tools:",
  ]
  for (const tool of spec.claudeTools) {
    lines.push(`  - ${tool}`)
  }
  if (spec.claudeDisallowedTools) {
    lines.push("disallowedTools:")
    for (const tool of spec.claudeDisallowedTools) {
      lines.push(`  - ${tool}`)
    }
  }
  lines.push("---")
  return lines.join("\n")
}

function escapeTomlMultiline(body: string): string {
  return body.replaceAll("\\", "\\\\").replaceAll('"""', '\\"\\"\\"')
}

function renderCodexAgent(spec: AgentSpec, body: string): string {
  return [
    `name = ${JSON.stringify(spec.name)}`,
    `description = ${JSON.stringify(spec.description)}`,
    `developer_instructions = """`,
    escapeTomlMultiline(body.trim()),
    `"""`,
    "",
  ].join("\n")
}

function buildMcpOutputs(source: SourceMcpConfig): Record<string, string> {
  const portable: Record<string, unknown> = {}
  const antigravity: Record<string, unknown> = {}
  const claude: Record<string, unknown> = {}

  for (const [name, server] of Object.entries(source.servers)) {
    const prefixedName = name.startsWith(MCP_PREFIX)
      ? name
      : `${MCP_PREFIX}${name}`
    if (server.transport === "http") {
      portable[name] = { type: "streamable-http", url: server.url }
      antigravity[prefixedName] = { url: server.url }
      claude[name] = { type: "http", url: server.url }
      continue
    }
    const base: Record<string, unknown> = { command: server.command }
    if (server.args) base.args = server.args
    if (server.env) base.env = server.env
    portable[name] = { type: "stdio", ...base }
    antigravity[prefixedName] = base
    claude[name] = base
  }

  return {
    "mcp.json": formatJson({ $schema: MCP_SCHEMA, mcpServers: portable }),
    "mcp_config.json": formatJson({ mcpServers: antigravity }),
    ".mcp.json": formatJson({ mcpServers: claude }),
  }
}

function copilotHookEntry(
  hook: string,
  timeoutSec: number,
  matcher?: string,
): Record<string, unknown> {
  const entry: Record<string, unknown> = { type: "command" }
  if (matcher) entry.matcher = matcher
  entry.bash = `bash "\${PLUGIN_ROOT}/scripts/hooks/launch.sh" ${hook}`
  entry.powershell = `powershell.exe -NoProfile -NonInteractive -ExecutionPolicy Bypass -File "\${PLUGIN_ROOT}/scripts/hooks/launch.ps1" ${hook}`
  entry.timeoutSec = timeoutSec
  return entry
}

function buildCopilotHooks(): string {
  return formatJson({
    version: 1,
    hooks: {
      SessionStart: [copilotHookEntry("session-start", 10)],
      UserPromptSubmit: [copilotHookEntry("prompt-submit", 5)],
      PreToolUse: [
        copilotHookEntry(
          "pre-tool-use",
          10,
          `${PRE_TOOL_TERMINAL_MATCHER}|${PRE_TOOL_EDIT_MATCHER}`,
        ),
      ],
      PostToolUse: [
        copilotHookEntry("post-tool-use", 10, POST_TOOL_EDIT_MATCHER),
      ],
      PreCompact: [copilotHookEntry("pre-compact", 10)],
      Stop: [copilotHookEntry("session-stop", 10)],
    },
  })
}

function buildAntigravityHooks(): string {
  return formatJson({
    atlas: {
      SessionStart: [
        {
          type: "command",
          command: "bun run scripts/hooks/antigravity.ts session-start",
          timeout: 10,
        },
      ],
      PreInvocation: [
        {
          type: "command",
          command: "bun run scripts/hooks/antigravity.ts pre-invocation",
          timeout: 5,
        },
      ],
      PreToolUse: [
        {
          matcher: "run_command",
          hooks: [
            {
              type: "command",
              command: "bun run scripts/hooks/antigravity.ts pre-tool-use",
              timeout: 10,
            },
          ],
        },
      ],
    },
  })
}

function claudeHookEntry(
  hook: string,
  timeout: number,
  matcher?: string,
): Record<string, unknown> {
  const handler = {
    type: "command",
    command: `bash "\${CLAUDE_PLUGIN_ROOT}/scripts/hooks/launch.sh" ${hook}`,
    timeout,
  }
  return matcher ? { matcher, hooks: [handler] } : { hooks: [handler] }
}

function buildClaudeHooks(): string {
  return formatJson({
    hooks: {
      SessionStart: [claudeHookEntry("session-start", 10)],
      UserPromptSubmit: [claudeHookEntry("prompt-submit", 5)],
      PreToolUse: [claudeHookEntry("pre-tool-use", 10, "Bash|Edit|Write")],
      PostToolUse: [claudeHookEntry("post-tool-use", 10, "Edit|Write")],
      PreCompact: [claudeHookEntry("pre-compact", 10)],
      Stop: [claudeHookEntry("session-stop", 10)],
    },
  })
}

function buildClaudeManifest(plugin: PluginManifest): string {
  const manifest: Record<string, unknown> = {
    name: plugin.name,
    version: plugin.version,
    description: plugin.description,
  }
  if (plugin.author) manifest.author = plugin.author
  if (plugin.homepage) manifest.homepage = plugin.homepage
  if (plugin.repository) manifest.repository = plugin.repository
  if (plugin.license) manifest.license = plugin.license
  if (plugin.keywords) manifest.keywords = plugin.keywords
  manifest.skills = "./skills"
  manifest.agents = "./com.anthropic.claude/agents"
  manifest.hooks = "./com.anthropic.claude/hooks/hooks.json"
  manifest.mcpServers = "./.mcp.json"
  return formatJson(manifest)
}

function formatWithBun(relPath: string, content: string): string {
  const proc = Bun.spawnSync(["bun", "fmt", "--stdin-filepath", relPath], {
    stdin: new TextEncoder().encode(content),
    stdout: "pipe",
    stderr: "pipe",
  })
  if (proc.exitCode !== 0) {
    const err = new TextDecoder().decode(proc.stderr).trim()
    throw new Error(`bun fmt failed for ${relPath}: ${err}`)
  }
  return new TextDecoder().decode(proc.stdout)
}

export async function generateAllOutputs(): Promise<Record<string, string>> {
  const raw: Record<string, string> = {}
  const plugin = JSON.parse(
    await Bun.file(`${ROOT_DIR}/plugin.json`).text(),
  ) as PluginManifest
  const mcpSource = JSON.parse(
    await Bun.file(`${ROOT_DIR}/src/mcp.json`).text(),
  ) as SourceMcpConfig

  for (const spec of AGENT_SPECS) {
    const body = (
      await Bun.file(`${ROOT_DIR}/src/agents/${spec.name}.md`).text()
    ).trim()
    raw[`com.github.copilot/agents/${spec.name}.agent.md`] =
      `${renderCopilotFrontmatter(spec)}\n\n${body}\n`
    raw[`agents/${spec.name}.md`] =
      `${renderAntigravityFrontmatter(spec)}\n\n${body}\n`
    raw[`.codex/agents/${spec.name}.toml`] = renderCodexAgent(spec, body)
    raw[`com.anthropic.claude/agents/${spec.name}.md`] =
      `${renderClaudeFrontmatter(spec)}\n\n${body}\n`
  }

  Object.assign(raw, buildMcpOutputs(mcpSource))
  raw["com.github.copilot/hooks/hooks.json"] = buildCopilotHooks()
  raw["com.google.antigravity/hooks.json"] = buildAntigravityHooks()
  raw["com.anthropic.claude/hooks/hooks.json"] = buildClaudeHooks()
  raw[".claude-plugin/plugin.json"] = buildClaudeManifest(plugin)

  const outputs: Record<string, string> = {}
  for (const [relPath, content] of Object.entries(raw)) {
    outputs[relPath] = relPath.endsWith(".toml")
      ? content
      : formatWithBun(relPath, content)
  }

  return outputs
}

export async function checkAdaptersInSync(): Promise<string[]> {
  const outputs = await generateAllOutputs()
  const drift: string[] = []
  for (const [relPath, expected] of Object.entries(outputs)) {
    const file = Bun.file(`${ROOT_DIR}/${relPath}`)
    if (!(await file.exists())) {
      drift.push(`Missing generated file: ${relPath}`)
      continue
    }
    const actual = await file.text()
    if (actual !== expected) {
      drift.push(`Out of sync: ${relPath}`)
    }
  }
  return drift
}

async function writeAdapters(): Promise<void> {
  const outputs = await generateAllOutputs()
  for (const [relPath, content] of Object.entries(outputs)) {
    await Bun.write(`${ROOT_DIR}/${relPath}`, content)
  }
  console.info(
    `Generated ${String(Object.keys(outputs).length)} adapter files.`,
  )
}

if (import.meta.main) {
  const checkOnly = Bun.argv.includes("--check")
  if (checkOnly) {
    const drift = await checkAdaptersInSync()
    if (drift.length > 0) {
      console.error("generateAdapters: FAILED (drift detected)")
      for (const item of drift) {
        console.error(`  - ${item}`)
      }
      console.error("Run `bun run generate` to regenerate adapters.")
      process.exit(1)
    }
    console.info("generateAdapters: PASSED (all adapters in sync)")
  } else {
    await writeAdapters()
  }
}
