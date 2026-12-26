import * as grpc from "@grpc/grpc-js";
import * as protoLoader from "@grpc/proto-loader";
import { fileURLToPath } from "node:url";

const protoPath = fileURLToPath(new URL("../proto/gnmi.proto", import.meta.url));

const packageDefinition = protoLoader.loadSync(protoPath, {
  keepCase: true,
  longs: String,
  enums: String,
  defaults: true,
  oneofs: true,
});

const loaded = grpc.loadPackageDefinition(packageDefinition) as unknown as {
  gnmi: {
    gNMI: grpc.ServiceClientConstructor;
  };
};

export const GnmiServiceClient = loaded.gnmi.gNMI;
export const gnmiServiceDefinition = GnmiServiceClient.service;
