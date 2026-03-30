import { McpManifest, ValidationResult, ValidationError, ValidationWarning } from "./types.js";
import Ajv from "ajv";
import addFormats from "ajv-formats";
import { readFileSync } from "fs";
import { join } from "path";

let schemaCache: object | null = null;

function loadSchema(): object {
  if (schemaCache) return schemaCache;
  // Try multiple possible locations relative to the dist/src directory
  const candidates = [
    join(__dirname, "..", "schema", "mcp-manifest.schema.json"),
    join(__dirname, "..", "..", "schema", "mcp-manifest.schema.json"),
    join(process.cwd(), "schema", "mcp-manifest.schema.json"),
  ];
  for (const schemaPath of candidates) {
    try {
      schemaCache = JSON.parse(readFileSync(schemaPath, "utf-8"));
      return schemaCache!;
    } catch {}
  }
  throw new Error("Could not find mcp-manifest.schema.json");
}

export function validate(manifest: unknown): ValidationResult {
  const errors: ValidationError[] = [];
  const warnings: ValidationWarning[] = [];

  // JSON Schema validation
  const ajv = new Ajv({ allErrors: true, strict: false });
  addFormats(ajv);
  const schema = loadSchema();
  const valid = ajv.validate(schema, manifest);

  if (!valid && ajv.errors) {
    for (const err of ajv.errors) {
      errors.push({
        path: err.instancePath || "/",
        message: err.message || "Validation error",
      });
    }
  }

  // If schema invalid, return early
  if (errors.length > 0) {
    return { valid: false, errors, warnings };
  }

  const m = manifest as McpManifest;

  // Semantic warnings (valid but could be better)
  if (!m.install || m.install.length === 0) {
    warnings.push({
      path: "/install",
      message: "No installation methods specified",
      suggestion: "Add at least one install method so clients can auto-install",
    });
  }

  if (!m.config || m.config.length === 0) {
    warnings.push({
      path: "/config",
      message: "No configuration parameters specified",
      suggestion: "If your server needs env vars or API keys, declare them here",
    });
  }

  if (!m.transport) {
    warnings.push({
      path: "/transport",
      message: "No transport specified",
      suggestion: "Add at least stdio or sse transport so clients know how to connect",
    });
  }

  if (!m.tools || m.tools.length === 0) {
    warnings.push({
      path: "/tools",
      message: "No tools listed",
      suggestion: "List your MCP tools so agents know what this server can do",
    });
  }

  if (!m.when_to_use) {
    warnings.push({
      path: "/when_to_use",
      message: "No usage heuristics specified",
      suggestion: "Add when_to_use scenarios so agents know when to call your server",
    });
  }

  if (!m.server.homepage && !m.server.repository) {
    warnings.push({
      path: "/server",
      message: "No homepage or repository URL",
      suggestion: "Add a homepage or repository URL for discoverability",
    });
  }

  // Check for secrets without obtain_url
  if (m.config) {
    for (const param of m.config) {
      if (param.required && param.secret && !param.obtain_url) {
        warnings.push({
          path: `/config/${param.name}`,
          message: `Secret parameter "${param.name}" has no obtain_url`,
          suggestion: "Add obtain_url so users know where to get this credential",
        });
      }
    }
  }

  // Check transport env references match config
  if (m.transport?.stdio?.env && m.config) {
    const configNames = new Set(m.config.map((c) => c.name));
    for (const [, value] of Object.entries(m.transport.stdio.env)) {
      const match = value.match(/\{\{(\w+)\}\}/);
      if (match && !configNames.has(match[1])) {
        warnings.push({
          path: "/transport/stdio/env",
          message: `Template variable {{${match[1]}}} not found in config`,
          suggestion: `Add "${match[1]}" to the config array`,
        });
      }
    }
  }

  return { valid: true, errors, warnings };
}
