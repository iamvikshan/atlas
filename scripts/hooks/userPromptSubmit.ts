import type { HookInput, HookOutput } from "./types.ts"

const AUTOPILOT_PATTERN = /(^|[^a-zA-Z0-9_])(ULW|YOLO)([^a-zA-Z0-9_]|$)/i

const SKIP_QUALITY_PHRASES = [
  "without testing",
  "skip tests",
  "skip review",
  "don't test",
  "no tests",
]

export function handleUserPromptSubmit(input: HookInput): HookOutput | null {
  const prompt = input.prompt?.trim()
  if (!prompt) {
    return null
  }

  const directives: string[] = []

  if (AUTOPILOT_PATTERN.test(prompt)) {
    directives.push(
      "MODE OVERRIDE: Autopilot mode detected (ULW/YOLO). Proceed autonomously without unnecessary user stops, run full verification and sentry review, and present a concise final summary.",
    )
  }

  const normalized = prompt.toLowerCase().replaceAll(/[‘’]/g, "'")
  if (SKIP_QUALITY_PHRASES.some((phrase) => normalized.includes(phrase))) {
    directives.push(
      "QUALITY GATE NOTICE: The prompt mentions skipping tests or review. Confirm risk explicitly or run the repository's verification gates before finalizing.",
    )
  }

  if (directives.length === 0) {
    return null
  }

  return {
    hookSpecificOutput: {
      hookEventName: "UserPromptSubmit",
      additionalContext: directives.join("\n\n"),
    },
  }
}
