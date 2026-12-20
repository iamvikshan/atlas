import {
  basenameOf,
  extractTargetFiles,
  type HookInput,
  type HookOutput,
} from "./types.ts"

export const POST_TOOL_EDIT_TOOLS = new Set([
  "editFiles",
  "edit/editFiles",
  "create_file",
  "edit/createFile",
  "replace_string_in_file",
  "multi_replace_string_in_file",
  "write_to_file",
  "replace_file_content",
  "multi_replace_file_content",
  "Edit",
  "Write",
])

const SLASH_EXTS = new Set([
  "js",
  "ts",
  "tsx",
  "jsx",
  "mts",
  "mjs",
  "go",
  "java",
  "c",
  "cpp",
  "rs",
  "swift",
  "kt",
  "cs",
])

const HASH_EXTS = new Set([
  "py",
  "sh",
  "bash",
  "zsh",
  "yml",
  "yaml",
  "toml",
  "rb",
])

const SLASH_DIRECTIVE =
  /^\/\/\s*(eslint-disable|oxlint-disable|@ts-|prettier-ignore|noinspection|NOLINT|nosec|nolint|istanbul)/

const HASH_DIRECTIVE =
  /^#\s*(type:|noqa|pylint:|fmt:|isort:|pragma:|shellcheck|rubocop)/

type CommentStats = { totalLines: number; commentLines: number }

function resolveFilePath(filePath: string, cwd?: string): string {
  if (
    !cwd ||
    filePath.startsWith("/") ||
    filePath.startsWith("\\") ||
    /^[a-zA-Z]:[\\/]/.test(filePath)
  ) {
    return filePath
  }
  const separator = cwd.includes("\\") && !cwd.includes("/") ? "\\" : "/"
  return `${cwd.replace(/[\\/]+$/, "")}${separator}${filePath.replace(
    /^[\\/]+/,
    "",
  )}`
}

function isSingleLineComment(trimmed: string, ext: string): boolean {
  if (SLASH_EXTS.has(ext) && trimmed.startsWith("//")) {
    return !SLASH_DIRECTIVE.test(trimmed)
  }
  if (HASH_EXTS.has(ext) && trimmed.startsWith("#")) {
    if (trimmed.startsWith("#!/")) return false
    return !HASH_DIRECTIVE.test(trimmed)
  }
  if (
    (ext === "html" || ext === "xml" || ext === "svg" || ext === "vue") &&
    trimmed.startsWith("<!--")
  ) {
    return true
  }
  return false
}

export function analyzeCommentDensity(
  content: string,
  ext: string,
): CommentStats {
  let totalLines = 0
  let commentLines = 0
  let inJsDoc = false
  let inBlockComment = false

  for (const rawLine of content.split(/\r?\n/)) {
    const trimmed = rawLine.trim()
    if (trimmed.length === 0) continue
    totalLines += 1

    if (inJsDoc) {
      if (trimmed.includes("*/")) inJsDoc = false
      continue
    }

    if (inBlockComment) {
      commentLines += 1
      if (trimmed.includes("*/")) inBlockComment = false
      continue
    }

    if (trimmed.startsWith("/**")) {
      if (!trimmed.includes("*/")) inJsDoc = true
      continue
    }

    if (trimmed.startsWith("/*")) {
      commentLines += 1
      if (!trimmed.includes("*/")) inBlockComment = true
      continue
    }

    if (isSingleLineComment(trimmed, ext)) {
      commentLines += 1
    }
  }

  return { totalLines, commentLines }
}

export async function handlePostToolUse(
  input: HookInput,
): Promise<HookOutput | null> {
  if (
    (!input.tool_name || !POST_TOOL_EDIT_TOOLS.has(input.tool_name)) &&
    input.tool_profile?.name !== "file.modify"
  ) {
    return null
  }

  const files = extractTargetFiles(input.tool_input, input.tool_profile).map(
    (filePath) => resolveFilePath(filePath, input.cwd),
  )
  const warnings: string[] = []

  for (const filePath of files) {
    const file = Bun.file(filePath)
    if (!(await file.exists())) continue

    const base = basenameOf(filePath)
    const dotIdx = base.lastIndexOf(".")
    const ext = dotIdx === -1 ? "" : base.slice(dotIdx + 1).toLowerCase()
    if (!ext) continue

    const content = await file.text()
    const { totalLines, commentLines } = analyzeCommentDensity(content, ext)
    if (totalLines < 10) continue

    const ratio = Math.floor((commentLines * 100) / totalLines)
    if (ratio > 30) {
      warnings.push(
        `${base} has ${String(ratio)}% comment density (${String(commentLines)}/${String(totalLines)} non-blank lines). Remove comments that restate obvious code.`,
      )
    }
  }

  if (warnings.length === 0) {
    return null
  }

  return {
    hookSpecificOutput: {
      hookEventName: "PostToolUse",
      additionalContext: `WARNING: ${warnings.join(" ")}`,
    },
  }
}
