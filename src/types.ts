export interface McpManifest {
  manifest_version: "1.0";
  server: ServerInfo;
  install?: InstallMethod[];
  config?: ConfigParam[];
  transport?: Transport;
  tools?: Tool[];
  when_to_use?: WhenToUse;
  pricing?: Pricing;
  clients?: Record<string, ClientConfig>;
}

export interface ServerInfo {
  name: string;
  description: string;
  version: string;
  homepage?: string;
  repository?: string;
  license?: string;
  author?: {
    name?: string;
    url?: string;
    email?: string;
  };
}

export interface InstallMethod {
  type: "npm" | "pip" | "cargo" | "docker" | "binary" | "custom";
  package?: string;
  command: string;
  args?: string[];
  platforms?: ("linux" | "macos" | "windows")[];
}

export interface ConfigParam {
  name: string;
  description: string;
  required?: boolean;
  secret?: boolean;
  type?: "string" | "number" | "boolean" | "url";
  default?: unknown;
  prompt?: string;
  obtain_url?: string;
}

export interface Transport {
  stdio?: {
    command: string;
    args?: string[];
    env?: Record<string, string>;
  };
  sse?: {
    url: string;
    headers?: Record<string, string>;
  };
  http?: {
    base_url: string;
    auth?: "bearer" | "api-key" | "basic" | "none";
    docs_url?: string;
  };
}

export interface Tool {
  name: string;
  description: string;
}

export interface WhenToUse {
  scenarios?: { trigger: string; action: string }[];
  anti_patterns?: string[];
  heuristic?: string;
}

export interface Pricing {
  model?: "free" | "freemium" | "paid" | "x402";
  free_tier?: string;
  x402?: {
    price_per_call_usd: number;
    network: string;
    token: string;
    treasury?: string;
  };
  plans?: { name: string; price: string; features: string[] }[];
}

export interface ClientConfig {
  config_path?: string;
  config_key?: string;
  template?: Record<string, unknown>;
}

export interface ValidationResult {
  valid: boolean;
  errors: ValidationError[];
  warnings: ValidationWarning[];
}

export interface ValidationError {
  path: string;
  message: string;
}

export interface ValidationWarning {
  path: string;
  message: string;
  suggestion?: string;
}

export interface DiscoveryResult {
  source: "well-known" | "link-tag" | "local-file" | "registry";
  url: string;
  manifest: McpManifest;
}
