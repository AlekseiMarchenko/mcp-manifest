import { McpManifest } from "./types.js";
import { readFileSync, existsSync } from "fs";
import { join } from "path";

interface PackageJson {
  name?: string;
  version?: string;
  description?: string;
  author?: string | { name?: string; url?: string; email?: string };
  license?: string;
  repository?: string | { url?: string };
  homepage?: string;
  bin?: Record<string, string> | string;
  mcpName?: string;
}

interface ServerJson {
  name?: string;
  description?: string;
  version?: string;
  packages?: Array<{
    registryType?: string;
    identifier?: string;
    transport?: { type?: string };
    environmentVariables?: Array<{
      name: string;
      description?: string;
      isRequired?: boolean;
      isSecret?: boolean;
      format?: string;
    }>;
  }>;
}

export function generate(projectDir: string): McpManifest {
  // Read package.json
  const pkgPath = join(projectDir, "package.json");
  if (!existsSync(pkgPath)) {
    throw new Error(`No package.json found in ${projectDir}`);
  }
  const pkg: PackageJson = JSON.parse(readFileSync(pkgPath, "utf-8"));

  // Try to read server.json (MCP registry format)
  let serverJson: ServerJson | null = null;
  const serverJsonPath = join(projectDir, "server.json");
  if (existsSync(serverJsonPath)) {
    serverJson = JSON.parse(readFileSync(serverJsonPath, "utf-8"));
  }

  // Build manifest
  const manifest: McpManifest = {
    manifest_version: "1.0",
    server: {
      name: serverJson?.name || pkg.mcpName || pkg.name || "Unknown",
      description: serverJson?.description || pkg.description || "",
      version: serverJson?.version || pkg.version || "0.0.0",
    },
  };

  // Author
  if (pkg.author) {
    if (typeof pkg.author === "string") {
      manifest.server.author = { name: pkg.author };
    } else {
      manifest.server.author = pkg.author;
    }
  }

  // License
  if (pkg.license) {
    manifest.server.license = pkg.license;
  }

  // Homepage & repository
  if (pkg.homepage) {
    manifest.server.homepage = pkg.homepage;
  }
  if (pkg.repository) {
    manifest.server.repository =
      typeof pkg.repository === "string" ? pkg.repository : pkg.repository.url;
  }

  // Install method
  const packageName = serverJson?.packages?.[0]?.identifier || pkg.name;
  if (packageName) {
    manifest.install = [
      {
        type: "npm",
        package: packageName,
        command: "npx",
        args: [packageName],
      },
    ];
  }

  // Config from server.json env vars
  const envVars = serverJson?.packages?.[0]?.environmentVariables;
  if (envVars && envVars.length > 0) {
    manifest.config = envVars.map((v) => ({
      name: v.name,
      description: v.description || "",
      required: v.isRequired || false,
      secret: v.isSecret || false,
      type: "string" as const,
    }));
  }

  // Transport
  if (packageName) {
    const env: Record<string, string> = {};
    if (manifest.config) {
      for (const param of manifest.config) {
        env[param.name] = `{{${param.name}}}`;
      }
    }

    manifest.transport = {
      stdio: {
        command: "npx",
        args: [packageName],
        env: Object.keys(env).length > 0 ? env : undefined,
      },
    };
  }

  return manifest;
}
