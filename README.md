# gnmi-ts

[![CI](https://github.com/sushensanthush/gnmi-ts/actions/workflows/ci.yml/badge.svg)](https://github.com/sushensanthush/gnmi-ts/actions/workflows/ci.yml)
[![npm version](https://img.shields.io/npm/v/gnmi-ts.svg)](https://www.npmjs.com/package/gnmi-ts)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://github.com/sushensanthush/gnmi-ts/blob/main/LICENSE)

A modern TypeScript gNMI client for Node.js streaming network telemetry.

> Status: early development. Capabilities, Get and Subscribe streaming work against the included fake gNMI server.

## Why

gNMI is used to read configuration and operational state from network devices and subscribe to streaming telemetry. Mature clients are mainly available for Go and Python. gnmi-ts aims to bring a typed, modern API to Node.js dashboards, automation tools and telecom observability systems.

## Install

```bash
npm install gnmi-ts
```

## Usage

```ts
import { createGnmiClient } from "gnmi-ts";

const client = createGnmiClient({
  address: "router.example.net:57400",
  username: process.env.GNMI_USERNAME,
  password: process.env.GNMI_PASSWORD,
  tls: {
    ca: process.env.GNMI_CA,
  },
});

try {
  const capabilities = await client.capabilities();
  console.log(capabilities.version, capabilities.supportedEncodings);

  const result = await client.get({
    paths: ["/interfaces/interface[name=eth0]/state"],
    type: "STATE",
    encoding: "JSON_IETF",
  });

  console.log(result.updates[0]?.path);
  console.log(result.updates[0]?.value);
} finally {
  client.close();
}
```

TLS is used by default. Set `insecure: true` only for local labs and tests.

## Subscribe to streaming telemetry

```ts
for await (const event of client.subscribe({
  paths: ["/interfaces/interface[name=eth0]/state/counters"],
  mode: "SAMPLE",
  sampleIntervalMs: 5_000,
  encoding: "JSON_IETF",
})) {
  if (event.type === "sync") {
    console.log("Initial state received");
  } else if (event.type === "update") {
    console.log(event.path, event.value);
  } else {
    console.log("Deleted", event.path);
  }
}
```

Breaking out of the loop cancels the subscription. An `AbortSignal` can also be passed as `signal`.

Reconnect with exponential backoff can be enabled for long-running collectors:

```ts
client.subscribe({
  paths: ["/interfaces/interface[name=eth0]/state/counters"],
  reconnect: {
    maxAttempts: 10,
    initialDelayMs: 1_000,
    maxDelayMs: 30_000,
  },
});
```

## Fake server demo

The testing entry point includes a fake gNMI server, so the client can be tried without a router.

```bash
npm run demo:fake
npm run demo:subscribe
```

## Path parsing

```ts
import { formatGnmiPath, parseGnmiPath } from "gnmi-ts";

const path = parseGnmiPath("/interfaces/interface[name=eth0]/state/counters");
console.log(formatGnmiPath(path));
// /interfaces/interface[name=eth0]/state/counters
```

## Roadmap

- [x] Package scaffold
- [x] gNMI path parser and formatter
- [x] Wire-compatible gNMI protobuf subset
- [x] TLS connection and username/password metadata
- [x] Capabilities RPC
- [x] Get RPC with JSON and JSON_IETF decoding
- [x] Fake gNMI server for tests and demos
- [x] Subscribe RPC with async iterator API
- [x] Reconnect with exponential backoff
- [ ] Set RPC after read-only support is stable

## Development

```bash
npm install
npm test
npm run typecheck
npm run build
npm run demo:fake
npm run demo:subscribe
```

## Licence

[MIT](https://github.com/sushensanthush/gnmi-ts/blob/main/LICENSE)
