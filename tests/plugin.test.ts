import { describe, expect, test } from "bun:test"

import {
  runPluginValidation,
  validateMcpServers,
} from "../scripts/validatePlugin.ts"

describe("plugin manifest and agent validation", () => {
  test("all plugin manifests, JSON configs, and agents pass validation", async () => {
    const results = await runPluginValidation()
    for (const result of results) {
      expect(result.problems).toEqual([])
    }
  })

  describe("validateMcpServers", () => {
    test("requires URLs and commands for their respective transports", () => {
      expect(
        validateMcpServers({
          remote: { type: "streamable-http" },
          local: { type: "stdio" },
        }),
      ).toEqual([
        "mcp.json server 'remote' requires a non-empty url",
        "mcp.json server 'local' requires a non-empty command",
      ])
    })

    test("accepts required fields for supported transports", () => {
      expect(
        validateMcpServers({
          remote: { type: "streamable-http", url: "https://example.test/mcp" },
          local: { type: "stdio", command: "bun", args: ["run", "server.ts"] },
        }),
      ).toEqual([])
    })
  })
})
