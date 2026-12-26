import * as grpc from "@grpc/grpc-js";
import { GnmiConnectionError } from "./errors.js";
import { formatGnmiPath, parseGnmiPath, type GnmiPath } from "./path.js";
import { GnmiServiceClient } from "./proto.js";
import type {
  GnmiCapabilities,
  GnmiClientOptions,
  GnmiEncoding,
  GnmiGetOptions,
  GnmiGetResult,
  GnmiModel,
  GnmiSubscribeEvent,
  GnmiSubscribeOptions,
  GnmiUpdate,
} from "./types.js";

interface ProtoPathElem {
  name: string;
  key?: Record<string, string>;
}

interface ProtoPath {
  origin?: string;
  elem?: ProtoPathElem[];
  target?: string;
}

interface ProtoTypedValue {
  value?: string;
  string_val?: string;
  int_val?: string;
  uint_val?: string;
  bool_val?: boolean;
  bytes_val?: Buffer;
  float_val?: number;
  double_val?: number;
  decimal_val?: { digits?: string; precision?: number };
  leaflist_val?: { element?: ProtoTypedValue[] };
  json_val?: Buffer;
  json_ietf_val?: Buffer;
  ascii_val?: string;
  proto_bytes?: Buffer;
}

interface ProtoNotification {
  timestamp?: string;
  prefix?: ProtoPath;
  update?: Array<{ path?: ProtoPath; val?: ProtoTypedValue }>;
  delete?: ProtoPath[];
  atomic?: boolean;
}

interface ProtoCapabilityResponse {
  supported_models?: Array<{ name?: string; organization?: string; version?: string }>;
  supported_encodings?: string[];
  gnmi_version?: string;
}

interface ProtoGetResponse {
  notification?: ProtoNotification[];
}

interface ProtoSubscribeResponse {
  response?: string;
  update?: ProtoNotification;
  sync_response?: boolean;
  error?: { code?: number; message?: string };
}

type UnaryCallback<TResponse> = (error: grpc.ServiceError | null, response: TResponse) => void;

interface RawGnmiClient extends grpc.Client {
  Capabilities(
    request: Record<string, never>,
    metadata: grpc.Metadata,
    options: grpc.CallOptions,
    callback: UnaryCallback<ProtoCapabilityResponse>,
  ): grpc.ClientUnaryCall;
  Get(
    request: unknown,
    metadata: grpc.Metadata,
    options: grpc.CallOptions,
    callback: UnaryCallback<ProtoGetResponse>,
  ): grpc.ClientUnaryCall;
  Subscribe(
    metadata: grpc.Metadata,
  ): grpc.ClientDuplexStream<unknown, ProtoSubscribeResponse>;
}

function toBuffer(value: string | Buffer | undefined): Buffer | null {
  if (value === undefined) return null;
  return Buffer.isBuffer(value) ? value : Buffer.from(value);
}

function createCredentials(options: GnmiClientOptions): grpc.ChannelCredentials {
  if (options.insecure === true) {
    return grpc.credentials.createInsecure();
  }

  const tls = options.tls ?? {};
  return grpc.credentials.createSsl(
    toBuffer(tls.ca),
    toBuffer(tls.key),
    toBuffer(tls.cert),
    tls.rejectUnauthorized === undefined
      ? undefined
      : { rejectUnauthorized: tls.rejectUnauthorized },
  );
}

function toProtoPath(path: string): ProtoPath {
  const parsed = parseGnmiPath(path);
  return {
    ...(parsed.origin === undefined ? {} : { origin: parsed.origin }),
    elem: parsed.elements.map((element) => ({
      name: element.name,
      key: element.keys,
    })),
  };
}

function fromProtoPath(path: ProtoPath | undefined): GnmiPath {
  return {
    ...(path?.origin ? { origin: path.origin } : {}),
    elements: (path?.elem ?? []).map((element) => ({
      name: element.name,
      keys: element.key ?? {},
    })),
  };
}

function joinPaths(prefix: ProtoPath | undefined, path: ProtoPath | undefined): string {
  const prefixPath = fromProtoPath(prefix);
  const childPath = fromProtoPath(path);
  const origin = childPath.origin ?? prefixPath.origin;
  return formatGnmiPath({
    ...(origin === undefined ? {} : { origin }),
    elements: [...prefixPath.elements, ...childPath.elements],
  });
}

function parseJsonBytes(bytes: Buffer): unknown {
  const text = bytes.toString("utf8");
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return text;
  }
}

function decodeTypedValue(value: ProtoTypedValue | undefined): unknown {
  if (value === undefined) return undefined;

  switch (value.value) {
    case "string_val":
      return value.string_val;
    case "int_val":
      return value.int_val === undefined ? undefined : BigInt(value.int_val);
    case "uint_val":
      return value.uint_val === undefined ? undefined : BigInt(value.uint_val);
    case "bool_val":
      return value.bool_val;
    case "bytes_val":
      return value.bytes_val;
    case "float_val":
      return value.float_val;
    case "double_val":
      return value.double_val;
    case "decimal_val": {
      const digits = Number(value.decimal_val?.digits ?? "0");
      const precision = value.decimal_val?.precision ?? 0;
      return digits / 10 ** precision;
    }
    case "leaflist_val":
      return (value.leaflist_val?.element ?? []).map((element) => decodeTypedValue(element));
    case "json_val":
      return value.json_val === undefined ? undefined : parseJsonBytes(value.json_val);
    case "json_ietf_val":
      return value.json_ietf_val === undefined ? undefined : parseJsonBytes(value.json_ietf_val);
    case "ascii_val":
      return value.ascii_val;
    case "proto_bytes":
      return value.proto_bytes;
    default:
      return undefined;
  }
}

function notificationTimestamp(notification: ProtoNotification): Date {
  const nanos = BigInt(notification.timestamp ?? "0");
  return new Date(Number(nanos / 1_000_000n));
}

export class GnmiClient {
  readonly #client: RawGnmiClient;
  readonly #metadata: grpc.Metadata;
  readonly #timeoutMs: number;

  public constructor(options: GnmiClientOptions) {
    if (options.address.trim().length === 0) {
      throw new GnmiConnectionError("gNMI address is empty");
    }

    this.#timeoutMs = options.timeoutMs ?? 10_000;
    this.#metadata = new grpc.Metadata();
    if (options.username !== undefined) this.#metadata.set("username", options.username);
    if (options.password !== undefined) this.#metadata.set("password", options.password);

    const channelOptions: grpc.ChannelOptions = {};
    if (options.tls?.serverName !== undefined) {
      channelOptions["grpc.ssl_target_name_override"] = options.tls.serverName;
    }

    this.#client = new GnmiServiceClient(
      options.address,
      createCredentials(options),
      channelOptions,
    ) as unknown as RawGnmiClient;
  }

  public async capabilities(): Promise<GnmiCapabilities> {
    const response = await this.#unary<ProtoCapabilityResponse>((callback) =>
      this.#client.Capabilities({}, this.#metadata, this.#callOptions(), callback),
    );

    const models: GnmiModel[] = (response.supported_models ?? []).map((model) => ({
      name: model.name ?? "",
      organization: model.organization ?? "",
      version: model.version ?? "",
    }));

    return {
      version: response.gnmi_version ?? "",
      supportedEncodings: (response.supported_encodings ?? []) as GnmiEncoding[],
      supportedModels: models,
    };
  }

  public async get(options: GnmiGetOptions): Promise<GnmiGetResult> {
    if (options.paths.length === 0) {
      throw new GnmiConnectionError("Get requires at least one path");
    }

    const request = {
      path: options.paths.map((path) => toProtoPath(path)),
      type: options.type ?? "ALL",
      encoding: options.encoding ?? "JSON_IETF",
    };

    const response = await this.#unary<ProtoGetResponse>((callback) =>
      this.#client.Get(request, this.#metadata, this.#callOptions(), callback),
    );

    const updates: GnmiUpdate[] = [];
    const deletedPaths: string[] = [];

    for (const notification of response.notification ?? []) {
      const timestamp = notificationTimestamp(notification);
      for (const update of notification.update ?? []) {
        updates.push({
          path: joinPaths(notification.prefix, update.path),
          value: decodeTypedValue(update.val),
          timestamp,
        });
      }
      for (const deleted of notification.delete ?? []) {
        deletedPaths.push(joinPaths(notification.prefix, deleted));
      }
    }

    return { updates, deletedPaths };
  }

  public async *subscribe(
    options: GnmiSubscribeOptions,
  ): AsyncIterable<GnmiSubscribeEvent> {
    const reconnect =
      options.reconnect === true
        ? {}
        : options.reconnect === false || options.reconnect === undefined
          ? undefined
          : options.reconnect;

    if (reconnect === undefined) {
      yield* this.#subscribeOnce(options);
      return;
    }

    const maxAttempts = reconnect.maxAttempts ?? 5;
    const initialDelayMs = reconnect.initialDelayMs ?? 1_000;
    const maxDelayMs = reconnect.maxDelayMs ?? 30_000;
    let attempt = 0;

    while (true) {
      try {
        yield* this.#subscribeOnce(options);
        if (options.signal?.aborted) return;
        if (attempt >= maxAttempts) return;
      } catch (error) {
        if (options.signal?.aborted || attempt >= maxAttempts) throw error;
      }

      attempt += 1;
      const delayMs = Math.min(maxDelayMs, initialDelayMs * 2 ** (attempt - 1));
      await new Promise<void>((resolve) => {
        const timer = setTimeout(resolve, delayMs);
        options.signal?.addEventListener(
          "abort",
          () => {
            clearTimeout(timer);
            resolve();
          },
          { once: true },
        );
      });
      if (options.signal?.aborted) return;
    }
  }

  async *#subscribeOnce(
    options: GnmiSubscribeOptions,
  ): AsyncIterable<GnmiSubscribeEvent> {
    if (options.paths.length === 0) {
      throw new GnmiConnectionError("Subscribe requires at least one path");
    }
    if (options.signal?.aborted === true) return;

    const mode = options.mode ?? "SAMPLE";
    const sampleIntervalMs = options.sampleIntervalMs ?? 5_000;
    const request = {
      subscribe: {
        subscription: options.paths.map((path) => ({
          path: toProtoPath(path),
          mode,
          sample_interval: String(BigInt(sampleIntervalMs) * 1_000_000n),
          suppress_redundant: options.suppressRedundant ?? false,
          heartbeat_interval:
            options.heartbeatIntervalMs === undefined
              ? "0"
              : String(BigInt(options.heartbeatIntervalMs) * 1_000_000n),
        })),
        mode: "STREAM",
        encoding: options.encoding ?? "JSON_IETF",
        updates_only: options.updatesOnly ?? false,
      },
    };

    const call = this.#client.Subscribe(this.#metadata);
    const queue: GnmiSubscribeEvent[] = [];
    let failure: Error | undefined;
    let ended = false;
    let wake: (() => void) | undefined;

    const notify = (): void => {
      wake?.();
      wake = undefined;
    };

    const onAbort = (): void => {
      call.cancel();
    };
    options.signal?.addEventListener("abort", onAbort, { once: true });

    call.on("data", (response: ProtoSubscribeResponse) => {
      if (response.response === "sync_response" || response.sync_response === true) {
        queue.push({ type: "sync" });
      } else if (response.response === "error" && response.error !== undefined) {
        failure = new GnmiConnectionError(
          response.error.message ?? `gNMI subscribe error ${response.error.code ?? ""}`.trim(),
        );
      } else if (response.update !== undefined) {
        const notification = response.update;
        const timestamp = notificationTimestamp(notification);
        for (const update of notification.update ?? []) {
          queue.push({
            type: "update",
            path: joinPaths(notification.prefix, update.path),
            value: decodeTypedValue(update.val),
            timestamp,
          });
        }
        for (const deleted of notification.delete ?? []) {
          queue.push({
            type: "delete",
            path: joinPaths(notification.prefix, deleted),
            timestamp,
          });
        }
      }
      notify();
    });

    call.on("error", (error: grpc.ServiceError) => {
      if (options.signal?.aborted !== true && error.code !== grpc.status.CANCELLED) {
        failure = new GnmiConnectionError(error.details || error.message, {
          cause: error,
        });
      }
      ended = true;
      notify();
    });

    call.on("end", () => {
      ended = true;
      notify();
    });

    call.write(request);
    call.end();

    try {
      while (true) {
        while (queue.length > 0) {
          const event = queue.shift();
          if (event !== undefined) yield event;
        }
        if (failure !== undefined) throw failure;
        if (ended || options.signal?.aborted) return;
        await new Promise<void>((resolve) => {
          wake = resolve;
        });
      }
    } finally {
      options.signal?.removeEventListener("abort", onAbort);
      if (!ended) call.cancel();
    }
  }

  public close(): void {
    this.#client.close();
  }

  #callOptions(): grpc.CallOptions {
    return { deadline: Date.now() + this.#timeoutMs };
  }

  #unary<TResponse>(
    start: (callback: UnaryCallback<TResponse>) => grpc.ClientUnaryCall,
  ): Promise<TResponse> {
    return new Promise((resolve, reject) => {
      start((error, response) => {
        if (error !== null) {
          reject(
            new GnmiConnectionError(error.details || error.message, {
              cause: error,
            }),
          );
          return;
        }
        resolve(response);
      });
    });
  }
}

export function createGnmiClient(options: GnmiClientOptions): GnmiClient {
  return new GnmiClient(options);
}
