import { McpManifest } from "./types.js";

type ClientType = "claude" | "cursor" | "windsurf" | "vscode";

interface ClientSpec {
  configPath: string;
  configKey: string;
}

const CLIENT_SPECS: Record<ClientType, ClientSpec> = {
  claude: {
    configPath: "~/.claude/settings.json",
    configKey: "mcpServers",
  },
  cursor: {
    configPath: "~/.cursor/mcp.json",
    configKey: "mcpServers",
  },
  windsurf: {
    configPath: "~/.codeium/windsurf/mcp_config.json",
    configKey: "mcpServers",
  },
  vscode: {
    configPath: "~/.vscode/mcp.json",
    configKey: "mcpServers",
  },
};

/**
 * Generate client-specific MCP configuration from a manifest.
 */
export function convert(
  manifest: McpManifest,
  client: ClientType,
  configValues: Record<string, string> = {}
): { configPath: string; config: Record<string, unknown> } {
  const spec = CLIENT_SPECS[client];
  if (!spec) {
    throw new Error(`Unknown client: ${client}. Supported: ${Object.keys(CLIENT_SPECS).join(", ")}`);
  }

  // Check for pre-built client config in manifest
  if (manifest.clients?.[client]?.template) {
    const template = JSON.parse(JSON.stringify(manifest.clients[client].template));
    const configPath = manifest.clients[client].config_path || spec.configPath;
    const resolved = resolveTemplateValues(template, configValues);
    return { configPath, config: { [spec.configKey]: resolved } };
  }

  // Build from transport
  if (!manifest.transport?.stdio) {
    throw new Error("Manifest has no stdio transport — cannot generate client config");
  }

  const serverName = manifest.server.name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

  const env: Record<string, string> = {};
  if (manifest.transport.stdio.env) {
    for (const [key, value] of Object.entries(manifest.transport.stdio.env)) {
      const match = value.match(/\{\{(\w+)\}\}/);
      if (match) {
        env[key] = configValues[match[1]] || value;
      } else {
        env[key] = value;
      }
    }
  }

  const serverConfig: Record<string, unknown> = {
    command: manifest.transport.stdio.command,
    args: manifest.transport.stdio.args || [],
  };

  if (Object.keys(env).length > 0) {
    serverConfig.env = env;
  }

  return {
    configPath: spec.configPath,
    config: {
      [spec.configKey]: {
        [serverName]: serverConfig,
      },
    },
  };
}

function resolveTemplateValues(
  obj: unknown,
  values: Record<string, string>
): unknown {
  if (typeof obj === "string") {
    return obj.replace(/\{\{(\w+)\}\}/g, (_, key) => values[key] || `{{${key}}}`);
  }
  if (Array.isArray(obj)) {
    return obj.map((item) => resolveTemplateValues(item, values));
  }
  if (obj && typeof obj === "object") {
    const result: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(obj as Record<string, unknown>)) {
      result[key] = resolveTemplateValues(value, values);
    }
    return result;
  }
  return obj;
}

export function getSupportedClients(): ClientType[] {
  return Object.keys(CLIENT_SPECS) as ClientType[];
}
