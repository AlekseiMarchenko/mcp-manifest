#!/usr/bin/env node

import { Command } from "commander";
import { readFileSync, writeFileSync, existsSync } from "fs";
import { validate } from "./validate.js";
import { generate } from "./generate.js";
import { discover } from "./discover.js";
import { convert, getSupportedClients } from "./convert.js";
import type { McpManifest } from "./types.js";

const program = new Command();

program
  .name("mcp-manifest")
  .description("Universal MCP manifest: auto-discovery, validation, and config generation")
  .version("1.0.0");

// --- init ---
program
  .command("init")
  .description("Generate mcp-manifest.json from your MCP server's package.json and server.json")
  .option("-d, --dir <path>", "Project directory", ".")
  .option("-o, --output <path>", "Output file path", "mcp-manifest.json")
  .action((opts) => {
    try {
      const manifest = generate(opts.dir);
      const json = JSON.stringify(manifest, null, 2);
      writeFileSync(opts.output, json + "\n");
      console.log(`✅ Generated ${opts.output}`);
      console.log(`   Server: ${manifest.server.name} v${manifest.server.version}`);
      if (manifest.install) console.log(`   Install: ${manifest.install[0].type} (${manifest.install[0].package})`);
      if (manifest.config) console.log(`   Config: ${manifest.config.length} parameter(s)`);
      if (manifest.tools) console.log(`   Tools: ${manifest.tools.length}`);
      console.log(`\nRun 'mcp-manifest validate' to check for issues.`);
    } catch (err) {
      console.error("❌", err instanceof Error ? err.message : err);
      process.exit(1);
    }
  });

// --- validate ---
program
  .command("validate")
  .description("Validate an mcp-manifest.json file against the spec")
  .argument("[file]", "Path to manifest file", "mcp-manifest.json")
  .action((file) => {
    try {
      if (!existsSync(file)) {
        console.error(`❌ File not found: ${file}`);
        console.error(`   Run 'mcp-manifest init' to generate one.`);
        process.exit(1);
      }
      const manifest = JSON.parse(readFileSync(file, "utf-8"));
      const result = validate(manifest);

      if (result.valid) {
        console.log(`✅ Valid manifest: ${file}`);
      } else {
        console.log(`❌ Invalid manifest: ${file}`);
        for (const err of result.errors) {
          console.log(`   ERROR ${err.path}: ${err.message}`);
        }
      }

      if (result.warnings.length > 0) {
        console.log(`\n⚠️  ${result.warnings.length} warning(s):`);
        for (const warn of result.warnings) {
          console.log(`   ${warn.path}: ${warn.message}`);
          if (warn.suggestion) console.log(`   → ${warn.suggestion}`);
        }
      }

      process.exit(result.valid ? 0 : 1);
    } catch (err) {
      console.error("❌", err instanceof Error ? err.message : err);
      process.exit(1);
    }
  });

// --- discover ---
program
  .command("discover")
  .description("Auto-discover MCP manifest from a URL or domain")
  .argument("<target>", "URL, domain, or local file path")
  .action(async (target) => {
    try {
      console.log(`🔍 Discovering MCP manifest for: ${target}\n`);
      const result = await discover(target);

      if (!result) {
        console.log("❌ No MCP manifest found.");
        console.log("   Checked: local file, /.well-known/mcp-manifest.json, HTML <link> tag");
        process.exit(1);
      }

      console.log(`✅ Found manifest via: ${result.source}`);
      console.log(`   URL: ${result.url}`);
      console.log(`   Server: ${result.manifest.server.name} v${result.manifest.server.version}`);
      console.log(`   Description: ${result.manifest.server.description}`);

      if (result.manifest.tools) {
        console.log(`   Tools: ${result.manifest.tools.map((t) => t.name).join(", ")}`);
      }
      if (result.manifest.pricing) {
        console.log(`   Pricing: ${result.manifest.pricing.model}`);
      }

      console.log(`\n${JSON.stringify(result.manifest, null, 2)}`);
    } catch (err) {
      console.error("❌", err instanceof Error ? err.message : err);
      process.exit(1);
    }
  });

// --- convert ---
program
  .command("convert")
  .description("Generate client-specific config from a manifest")
  .argument("[file]", "Path to manifest file", "mcp-manifest.json")
  .requiredOption("-c, --client <name>", `Target client: ${getSupportedClients().join(", ")}`)
  .option("--set <pairs...>", "Config values as KEY=VALUE pairs")
  .action((file, opts) => {
    try {
      if (!existsSync(file)) {
        console.error(`❌ File not found: ${file}`);
        process.exit(1);
      }

      const manifest = JSON.parse(readFileSync(file, "utf-8")) as McpManifest;

      // Parse KEY=VALUE pairs
      const configValues: Record<string, string> = {};
      if (opts.set) {
        for (const pair of opts.set) {
          const [key, ...rest] = pair.split("=");
          configValues[key] = rest.join("=");
        }
      }

      const result = convert(manifest, opts.client, configValues);

      console.log(`✅ Config for ${opts.client}:`);
      console.log(`   File: ${result.configPath}\n`);
      console.log(JSON.stringify(result.config, null, 2));

      // Check for unresolved templates
      const json = JSON.stringify(result.config);
      const unresolved = json.match(/\{\{\w+\}\}/g);
      if (unresolved) {
        console.log(`\n⚠️  Unresolved variables: ${[...new Set(unresolved)].join(", ")}`);
        console.log(`   Use --set KEY=VALUE to provide values`);
      }
    } catch (err) {
      console.error("❌", err instanceof Error ? err.message : err);
      process.exit(1);
    }
  });

// --- test ---
program
  .command("test")
  .description("Test a server's manifest discovery endpoints")
  .argument("<url>", "Server URL to test")
  .action(async (url) => {
    console.log(`🧪 Testing MCP manifest discovery for: ${url}\n`);

    let passed = 0;
    let failed = 0;

    // Test well-known
    const wellKnownUrl = new URL("/.well-known/mcp-manifest.json", url.startsWith("http") ? url : `https://${url}`).toString();
    try {
      const res = await fetch(wellKnownUrl, { signal: AbortSignal.timeout(10000) });
      if (res.ok) {
        const data = await res.json() as Record<string, unknown>;
        if (data.manifest_version) {
          console.log(`✅ /.well-known/mcp-manifest.json — found (${res.status})`);
          passed++;
        } else {
          console.log(`⚠️  /.well-known/mcp-manifest.json — JSON found but missing manifest_version`);
          failed++;
        }
      } else {
        console.log(`❌ /.well-known/mcp-manifest.json — ${res.status}`);
        failed++;
      }
    } catch {
      console.log(`❌ /.well-known/mcp-manifest.json — unreachable`);
      failed++;
    }

    // Test HTML link tag
    const pageUrl = url.startsWith("http") ? url : `https://${url}`;
    try {
      const res = await fetch(pageUrl, {
        headers: { Accept: "text/html" },
        signal: AbortSignal.timeout(10000),
      });
      if (res.ok) {
        const html = await res.text();
        const hasLink = /<link[^>]+rel=["']mcp-manifest["']/i.test(html);
        if (hasLink) {
          console.log(`✅ HTML <link rel="mcp-manifest"> — found`);
          passed++;
        } else {
          console.log(`⚠️  HTML <link rel="mcp-manifest"> — not found`);
          failed++;
        }
      }
    } catch {
      console.log(`❌ HTML page — unreachable`);
      failed++;
    }

    // Test existing well-known/mcp (our format)
    const mcpUrl = new URL("/.well-known/mcp", url.startsWith("http") ? url : `https://${url}`).toString();
    try {
      const res = await fetch(mcpUrl, { signal: AbortSignal.timeout(10000) });
      if (res.ok) {
        console.log(`ℹ️  /.well-known/mcp — found (existing format)`);
      }
    } catch {}

    console.log(`\n${passed > 0 ? "✅" : "❌"} ${passed} passed, ${failed} need attention`);
    process.exit(failed > 0 ? 1 : 0);
  });

program.parse();
