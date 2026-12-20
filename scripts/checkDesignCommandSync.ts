const ROOT_DIR = new URL("..", import.meta.url).pathname.replace(/\/$/, "")

type CheckResult = { name: string; problems: string[] }

function extractFrontmatterName(content: string): string | null {
  const match = /^name:\s*['"]?([^'"\s]+)['"]?/m.exec(content)
  return match?.[1] ?? null
}

async function collectCanonicalCommands(): Promise<string[]> {
  const glob = new Bun.Glob("skills/design-*/SKILL.md")
  const files: string[] = []
  for await (const rel of glob.scan({ cwd: ROOT_DIR })) {
    files.push(rel)
  }

  const frontendSkill = "skills/frontend-design/SKILL.md"
  if (await Bun.file(`${ROOT_DIR}/${frontendSkill}`).exists()) {
    files.push(frontendSkill)
  }

  const commands = new Set<string>()
  for (const rel of files.sort()) {
    const content = await Bun.file(`${ROOT_DIR}/${rel}`).text()
    const name = extractFrontmatterName(content)
    if (name) {
      commands.add(`/${name}`)
    }
  }

  return [...commands].sort()
}

async function collectDesignCommandsFromFile(rel: string): Promise<string[]> {
  const content = await Bun.file(`${ROOT_DIR}/${rel}`).text()
  const matches = content.match(/\/(design-[a-z-]+|frontend-design)/g) ?? []
  return [...new Set(matches)].sort()
}

async function diffAgainstCanonical(
  rel: string,
  canonical: readonly string[],
): Promise<string | null> {
  const actual = await collectDesignCommandsFromFile(rel)
  const canonicalSet = new Set(canonical)
  const actualSet = new Set(actual)

  const missing = canonical.filter((cmd) => !actualSet.has(cmd))
  const extra = actual.filter((cmd) => !canonicalSet.has(cmd))

  if (missing.length === 0 && extra.length === 0) {
    return null
  }

  const parts: string[] = [rel]
  if (missing.length > 0) parts.push(`missing: ${missing.join(" ")}`)
  if (extra.length > 0) parts.push(`extra: ${extra.join(" ")}`)
  return parts.join(" ")
}

async function runChecks(): Promise<CheckResult[]> {
  const canonical = await collectCanonicalCommands()
  const results: CheckResult[] = [
    {
      name: "command-sync-canonical-command-set-is-non-empty",
      problems:
        canonical.length > 0
          ? []
          : ["No canonical commands discovered from skills frontmatter"],
    },
  ]

  const docProblems: string[] = []
  for (const rel of ["README.md", "docs/ARCHITECTURE.md"]) {
    const diff = await diffAgainstCanonical(rel, canonical)
    if (diff) docProblems.push(diff)
  }
  results.push({
    name: "command-sync-docs-match-canonical-set",
    problems: docProblems,
  })

  const fragment = "Recognized design skills are any slash command matching"
  const agentProblems: string[] = []
  for (const rel of [
    "com.github.copilot/agents/atlas.agent.md",
    "com.github.copilot/agents/sentry.agent.md",
  ]) {
    const content = (await Bun.file(`${ROOT_DIR}/${rel}`).text()).replaceAll(
      /\s+/g,
      " ",
    )
    if (!content.includes(fragment)) {
      agentProblems.push(
        `${rel} missing reference sentence fragment: ${fragment}`,
      )
    }
  }
  results.push({
    name: "command-sync-agent-reference-sentence",
    problems: agentProblems,
  })

  const critiqueDiff = await diffAgainstCanonical(
    "skills/design-critique/SKILL.md",
    canonical,
  )
  results.push({
    name: "command-sync-design-critique-list-matches-canonical-set",
    problems: critiqueDiff ? [critiqueDiff] : [],
  })

  const helpDiff = await diffAgainstCanonical(
    "skills/design-help/SKILL.md",
    canonical,
  )
  results.push({
    name: "command-sync-design-help-map-matches-canonical-set",
    problems: helpDiff ? [helpDiff] : [],
  })

  const canonicalSet = new Set(canonical)
  const nonexistentProblems: string[] = []
  for (const rel of [
    "README.md",
    "docs/ARCHITECTURE.md",
    "skills/design-critique/SKILL.md",
    "skills/design-help/SKILL.md",
  ]) {
    const actual = await collectDesignCommandsFromFile(rel)
    const extra = actual.filter((cmd) => !canonicalSet.has(cmd))
    if (extra.length > 0) {
      nonexistentProblems.push(
        `${rel} references non-canonical commands: ${extra.join(" ")}`,
      )
    }
  }
  results.push({
    name: "command-sync-no-nonexistent-command-references",
    problems: nonexistentProblems,
  })

  return results
}

if (import.meta.main) {
  const results = await runChecks()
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
      `\ncheckDesignCommandSync: FAILED (${String(failures)} assertion(s) failed)`,
    )
    process.exit(1)
  }
  console.info("\ncheckDesignCommandSync: PASSED")
}
