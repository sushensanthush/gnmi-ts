export type GnmiEncoding = "JSON" | "BYTES" | "PROTO" | "ASCII" | "JSON_IETF";

export interface GnmiTlsOptions {
  ca?: string | Buffer;
  cert?: string | Buffer;
  key?: string | Buffer;
  serverName?: string;
  rejectUnauthorized?: boolean;
}

export interface GnmiClientOptions {
  address: string;
  username?: string;
  password?: string;
  tls?: GnmiTlsOptions;
  /** Use plaintext gRPC. Intended for local labs and tests only. */
  insecure?: boolean;
  timeoutMs?: number;
}

export interface GnmiModel {
  name: string;
  organization: string;
  version: string;
}

export interface GnmiCapabilities {
  version: string;
  supportedEncodings: GnmiEncoding[];
  supportedModels: GnmiModel[];
}

export interface GnmiGetOptions {
  paths: string[];
  encoding?: GnmiEncoding;
  type?: "ALL" | "CONFIG" | "STATE" | "OPERATIONAL";
}

export interface GnmiReconnectOptions {
  maxAttempts?: number;
  initialDelayMs?: number;
  maxDelayMs?: number;
}

export interface GnmiSubscribeOptions {
  paths: string[];
  mode?: "SAMPLE" | "ON_CHANGE" | "TARGET_DEFINED";
  sampleIntervalMs?: number;
  heartbeatIntervalMs?: number;
  suppressRedundant?: boolean;
  updatesOnly?: boolean;
  encoding?: GnmiEncoding;
  signal?: AbortSignal;
  reconnect?: boolean | GnmiReconnectOptions;
}

export type GnmiSubscribeEvent =
  | {
      type: "update";
      path: string;
      value: unknown;
      timestamp: Date;
    }
  | {
      type: "delete";
      path: string;
      timestamp: Date;
    }
  | {
      type: "sync";
    };

export interface GnmiUpdate<TValue = unknown> {
  path: string;
  value: TValue;
  timestamp: Date;
}

export interface GnmiGetResult {
  updates: GnmiUpdate[];
  deletedPaths: string[];
}
