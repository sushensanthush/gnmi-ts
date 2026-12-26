import * as grpc from "@grpc/grpc-js";
import { gnmiServiceDefinition } from "./proto.js";

export interface FakeGnmiServer {
  address: string;
  close(): Promise<void>;
}

export async function createFakeGnmiServer(): Promise<FakeGnmiServer> {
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
    Subscribe: (call: grpc.ServerDuplexStream<unknown, unknown>) => {
      call.emit("error", {
        code: grpc.status.UNIMPLEMENTED,
        message: "Subscribe is not implemented by the fake server yet",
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
