import { McpManifest, DiscoveryResult } from "./types.js";
import { readFileSync, existsSync } from "fs";

/**
 * Discover an MCP manifest from various sources.
 * Resolution order:
 * 1. Local file (mcp-manifest.json in current directory)
 * 2. Well-known URL (/.well-known/mcp-manifest.json)
 * 3. HTML link tag (<link rel="mcp-manifest">)
 */
export async function discover(target: string): Promise<DiscoveryResult | null> {
  // 1. Local file
  if (existsSync(target)) {
    try {
      const manifest = JSON.parse(readFileSync(target, "utf-8")) as McpManifest;
      return { source: "local-file", url: target, manifest };
    } catch {
      // Not valid JSON, try as URL
    }
  }

  // Check if target looks like a URL
  if (!target.startsWith("http://") && !target.startsWith("https://")) {
    target = `https://${target}`;
  }

  // 2. Well-known URL
  const wellKnownUrl = new URL("/.well-known/mcp-manifest.json", target).toString();
  try {
    const res = await fetch(wellKnownUrl, {
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(10000),
    });
    if (res.ok) {
      const manifest = (await res.json()) as McpManifest;
      if (manifest.manifest_version) {
        return { source: "well-known", url: wellKnownUrl, manifest };
      }
    }
  } catch {}

  // 3. HTML link tag
  try {
    const res = await fetch(target, {
      headers: { Accept: "text/html" },
      signal: AbortSignal.timeout(10000),
    });
    if (res.ok) {
      const html = await res.text();
      const linkMatch = html.match(/<link[^>]+rel=["']mcp-manifest["'][^>]+href=["']([^"']+)["']/i)
        || html.match(/<link[^>]+href=["']([^"']+)["'][^>]+rel=["']mcp-manifest["']/i);

      if (linkMatch) {
        const manifestUrl = new URL(linkMatch[1], target).toString();
        const manifestRes = await fetch(manifestUrl, {
          headers: { Accept: "application/json" },
          signal: AbortSignal.timeout(10000),
        });
        if (manifestRes.ok) {
          const manifest = (await manifestRes.json()) as McpManifest;
          return { source: "link-tag", url: manifestUrl, manifest };
        }
      }
    }
  } catch {}

  return null;
}
