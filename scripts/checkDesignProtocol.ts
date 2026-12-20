const ROOT_DIR = new URL("..", import.meta.url).pathname.replace(/\/$/, "")

const EXPECTED_DESIGN_SKILL_COUNT = 18

const NEW_DESIGN_SKILLS = [
  "skills/design-arrange/SKILL.md",
  "skills/design-overdrive/SKILL.md",
  "skills/design-typeset/SKILL.md",
]

const CLAUDE_PLACEHOLDER_PATTERN =
  /AskUserQuestionTool|ReadFileTool|WriteFileTool|EditFileTool|MultiEdit|TodoWrite|exit_plan_mode|attempt_completion/

type CheckResult = { name: string; problems: string[] }

async function discoverDesignSkills(): Promise<string[]> {
  const glob = new Bun.Glob("skills/design-*/SKILL.md")
  const files: string[] = []
  for await (const rel of glob.scan({ cwd: ROOT_DIR })) {
    files.push(rel)
  }
  return files.sort()
}

async function checkAllSkillsContain(
  skills: readonly string[],
  predicate: (content: string) => boolean,
  label: string,
): Promise<string[]> {
  const missing: string[] = []
  for (const rel of skills) {
    const content = await Bun.file(`${ROOT_DIR}/${rel}`).text()
    if (!predicate(content)) {
      missing.push(rel)
    }
  }
  return missing.length === 0 ? [] : [`${label}: ${missing.join(" ")}`]
}

async function checkNewSkillsFrontmatter(): Promise<string[]> {
  const problems: string[] = []
  for (const rel of NEW_DESIGN_SKILLS) {
    const folder = rel.split("/")[1] ?? ""
    const content = await Bun.file(`${ROOT_DIR}/${rel}`).text()
    const match = /^name:\s*['"]?([^'"\s]+)['"]?/m.exec(content)
    const actual = match?.[1] ?? ""
    if (actual !== folder) {
      problems.push(`${rel} (expected '${folder}', got '${actual}')`)
    }
  }
  return problems
}

async function checkNewSkillsProvenance(): Promise<string[]> {
  const problems: string[] = []
  for (const rel of NEW_DESIGN_SKILLS) {
    const content = await Bun.file(`${ROOT_DIR}/${rel}`).text()
    if (!content.includes("Adapted from pbakaus/impeccable")) {
      problems.push(`${rel} (missing provenance comment)`)
    }
    const noticeRel = rel.replace(/SKILL\.md$/, "NOTICE.md")
    const noticeFile = Bun.file(`${ROOT_DIR}/${noticeRel}`)
    if (!(await noticeFile.exists())) {
      problems.push(`${noticeRel} (missing file)`)
      continue
    }
    const noticeText = await noticeFile.text()
    if (
      !/impeccable/i.test(noticeText) ||
      !noticeText.includes("Original work:")
    ) {
      problems.push(`${noticeRel} (missing attribution details)`)
    }
  }
  return problems
}

async function checkNoClaudePlaceholders(
  skills: readonly string[],
): Promise<string[]> {
  const problems: string[] = []
  for (const rel of skills) {
    const content = await Bun.file(`${ROOT_DIR}/${rel}`).text()
    if (CLAUDE_PLACEHOLDER_PATTERN.test(content)) {
      problems.push(`${rel} contains Claude placeholder tool name`)
    }
  }
  return problems
}

async function runChecks(): Promise<CheckResult[]> {
  const designSkills = await discoverDesignSkills()
  const results: CheckResult[] = []

  results.push({
    name: `protocol-design-skill-cardinality-is-${String(EXPECTED_DESIGN_SKILL_COUNT)}`,
    problems:
      designSkills.length === EXPECTED_DESIGN_SKILL_COUNT
        ? []
        : [
            `Expected ${String(EXPECTED_DESIGN_SKILL_COUNT)} design skills, found ${String(designSkills.length)}`,
          ],
  })

  results.push({
    name: `protocol-all-${String(designSkills.length)}-design-skills-have-mandatory-preparation`,
    problems: await checkAllSkillsContain(
      designSkills,
      (text) => /^## MANDATORY PREPARATION$/m.test(text),
      "Missing section in",
    ),
  })

  results.push({
    name: `protocol-all-${String(designSkills.length)}-reference-frontend-context-protocol`,
    problems: await checkAllSkillsContain(
      designSkills,
      (text) =>
        text.includes("/frontend-design") &&
        text.includes("Context Gathering Protocol"),
      "Missing protocol references in",
    ),
  })

  results.push({
    name: "new-skills-frontmatter-name-matches-folder",
    problems: await checkNewSkillsFrontmatter(),
  })

  results.push({
    name: "new-skills-provenance-and-notice-present",
    problems: await checkNewSkillsProvenance(),
  })

  results.push({
    name: "protocol-critique-onboard-have-stop-without-context-guard",
    problems: await checkAllSkillsContain(
      ["skills/design-critique/SKILL.md", "skills/design-onboard/SKILL.md"],
      (text) => text.includes("STOP and run") && text.includes("teach-design"),
      "Missing stop guard text in",
    ),
  })

  results.push({
    name: "protocol-no-claude-placeholder-terms-introduced",
    problems: await checkNoClaudePlaceholders(designSkills),
  })

  const frontendText = await Bun.file(
    `${ROOT_DIR}/skills/frontend-design/SKILL.md`,
  ).text()
  results.push({
    name: "protocol-frontend-design-has-canonical-context-gathering-protocol",
    problems: /^## Context Gathering Protocol$/m.test(frontendText)
      ? []
      : ["Missing canonical heading in skills/frontend-design/SKILL.md"],
  })

  results.push({
    name: "protocol-animate-onboard-have-delight-anti-slop-mapping",
    problems: await checkAllSkillsContain(
      ["skills/design-animate/SKILL.md", "skills/design-onboard/SKILL.md"],
      (text) => /delight anti-slop mapping/i.test(text),
      "Missing delight anti-slop mapping section in",
    ),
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
      `\ncheckDesignProtocol: FAILED (${String(failures)} assertion(s) failed)`,
    )
    process.exit(1)
  }
  console.info("\ncheckDesignProtocol: PASSED")
}
