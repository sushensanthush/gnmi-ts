import * as grpc from "@grpc/grpc-js";
import { gnmiServiceDefinition } from "./proto.js";

export interface FakeGnmiServer {
  address: string;
  close(): Promise<void>;
}

export interface FakeGnmiServerOptions {
  /** End only the first subscription after this many updates. Useful for reconnect tests. */
  disconnectFirstSubscriptionAfterUpdates?: number;
}

export async function createFakeGnmiServer(
  options: FakeGnmiServerOptions = {},
): Promise<FakeGnmiServer> {
  let subscriptionCount = 0;
  const server = new grpc.Server();

  server.addService(gnmiServiceDefinition, {
    Capabilities: (
      _call: grpc.ServerUnaryCall<unknown, unknown>,
      callback: grpc.sendUnaryData<unknown>,
    ) => {
      callback(null, {
        supported_models: [
          {
            name: "openconfig-interfaces",
            organization: "OpenConfig working group",
            version: "3.0.0",
          },
        ],
        supported_encodings: ["JSON", "JSON_IETF", "PROTO"],
        gnmi_version: "0.10.0",
      });
    },
    Get: (
      call: grpc.ServerUnaryCall<{ path?: unknown[] }, unknown>,
      callback: grpc.sendUnaryData<unknown>,
    ) => {
      const requestedPath = call.request.path?.[0] ?? { elem: [] };
      callback(null, {
        notification: [
          {
            timestamp: String(BigInt(Date.now()) * 1_000_000n),
            update: [
              {
                path: requestedPath,
                val: {
                  json_ietf_val: Buffer.from(
                    JSON.stringify({
                      "openconfig-interfaces:state": {
                        name: "eth0",
                        oper_status: "UP",
                        counters: {
                          in_octets: "123456",
                          out_octets: "654321",
                        },
                      },
                    }),
                  ),
                },
              },
            ],
          },
        ],
      });
    },
    Subscribe: (
      call: grpc.ServerDuplexStream<
        {
          subscribe?: {
            subscription?: Array<{
              path?: unknown;
              sample_interval?: string;
            }>;
          };
        },
        unknown
      >,
    ) => {
      subscriptionCount += 1;
      const thisSubscription = subscriptionCount;
      let timer: NodeJS.Timeout | undefined;
      let sequence = 0;

      const stop = (): void => {
        if (timer !== undefined) clearInterval(timer);
        timer = undefined;
      };

      call.on("data", (request) => {
        const subscription = request.subscribe?.subscription?.[0];
        const requestedPath = subscription?.path ?? { elem: [] };
        const sampleIntervalMs = Math.max(
          50,
          Math.min(
            5_000,
            Number(BigInt(subscription?.sample_interval ?? "1000000000") / 1_000_000n),
          ),
        );

        const sendUpdate = (): void => {
          sequence += 1;
          call.write({
            update: {
              timestamp: String(BigInt(Date.now()) * 1_000_000n),
              update: [
                {
                  path: requestedPath,
                  val: {
                    json_ietf_val: Buffer.from(
                      JSON.stringify({
                        "openconfig-interfaces:state": {
                          name: "eth0",
                          oper_status: "UP",
                          counters: {
                            in_octets: String(123_456 + sequence * 1_000),
                            out_octets: String(654_321 + sequence * 2_000),
                          },
                        },
                      }),
                    ),
                  },
                },
              ],
            },
          });
        };

        const sendAndMaybeDisconnect = (): void => {
          sendUpdate();
          if (
            thisSubscription === 1 &&
            options.disconnectFirstSubscriptionAfterUpdates !== undefined &&
            sequence >= options.disconnectFirstSubscriptionAfterUpdates
          ) {
            stop();
            call.end();
          }
        };

        sendAndMaybeDisconnect();
        if (timer === undefined && sequence < (options.disconnectFirstSubscriptionAfterUpdates ?? Infinity)) {
          call.write({ sync_response: true });
        } else if (thisSubscription !== 1 || options.disconnectFirstSubscriptionAfterUpdates === undefined) {
          call.write({ sync_response: true });
        }
        if (
          thisSubscription !== 1 ||
          options.disconnectFirstSubscriptionAfterUpdates === undefined ||
          sequence < options.disconnectFirstSubscriptionAfterUpdates
        ) {
          stop();
          timer = setInterval(sendAndMaybeDisconnect, sampleIntervalMs);
        }
      });

      call.on("cancelled", stop);
      call.on("error", stop);
      call.on("end", () => {
        // Keep streaming after the client half-closes its request side.
        // The interval is cleared when the client cancels the call.
      });
    },
  });

  const port = await new Promise<number>((resolve, reject) => {
    server.bindAsync(
      "127.0.0.1:0",
      grpc.ServerCredentials.createInsecure(),
      (error, boundPort) => {
        if (error !== null) reject(error);
        else resolve(boundPort);
      },
    );
  });

  return {
    address: `127.0.0.1:${port}`,
    close: () =>
      new Promise<void>((resolve) => {
        server.tryShutdown(() => resolve());
      }),
  };
}
