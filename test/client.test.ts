import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createGnmiClient, type GnmiClient } from "../src/index.js";
import { createFakeGnmiServer, type FakeGnmiServer } from "../src/testing.js";

describe("GnmiClient with fake server", () => {
  let server: FakeGnmiServer;
  let client: GnmiClient;

  beforeAll(async () => {
    server = await createFakeGnmiServer();
    client = createGnmiClient({
      address: server.address,
      insecure: true,
      username: "demo",
      password: "demo",
      timeoutMs: 5_000,
    });
  });

  afterAll(async () => {
    client.close();
    await server.close();
  });

  it("reads capabilities", async () => {
    const capabilities = await client.capabilities();

    expect(capabilities.version).toBe("0.10.0");
    expect(capabilities.supportedEncodings).toContain("JSON_IETF");
    expect(capabilities.supportedModels[0]?.name).toBe("openconfig-interfaces");
  });

  it("gets and decodes JSON_IETF interface state", async () => {
    const result = await client.get({
      paths: ["/interfaces/interface[name=eth0]/state"],
      type: "STATE",
      encoding: "JSON_IETF",
    });

    expect(result.deletedPaths).toEqual([]);
    expect(result.updates).toHaveLength(1);
    expect(result.updates[0]?.path).toBe("/interfaces/interface[name=eth0]/state");
    expect(result.updates[0]?.value).toMatchObject({
      "openconfig-interfaces:state": {
        name: "eth0",
        oper_status: "UP",
      },
    });
    expect(result.updates[0]?.timestamp).toBeInstanceOf(Date);
  });

  it("streams subscribe updates and sync", async () => {
    const events = [];

    for await (const event of client.subscribe({
      paths: ["/interfaces/interface[name=eth0]/state/counters"],
      mode: "SAMPLE",
      sampleIntervalMs: 50,
      encoding: "JSON_IETF",
    })) {
      events.push(event);
      const updates = events.filter((item) => item.type === "update").length;
      const synced = events.some((item) => item.type === "sync");
      if (synced && updates >= 3) break;
    }

    expect(events[0]?.type).toBe("update");
    expect(events.some((event) => event.type === "sync")).toBe(true);
    expect(events.filter((event) => event.type === "update")).toHaveLength(3);
  });

  it("reconnects after the fake server ends the first subscription", async () => {
    const reconnectServer = await createFakeGnmiServer({
      disconnectFirstSubscriptionAfterUpdates: 2,
    });
    const reconnectClient = createGnmiClient({
      address: reconnectServer.address,
      insecure: true,
      timeoutMs: 5_000,
    });

    try {
      const events = [];
      for await (const event of reconnectClient.subscribe({
        paths: ["/interfaces/interface[name=eth0]/state/counters"],
        mode: "SAMPLE",
        sampleIntervalMs: 50,
        encoding: "JSON_IETF",
        reconnect: {
          maxAttempts: 3,
          initialDelayMs: 50,
          maxDelayMs: 100,
        },
      })) {
        events.push(event);
        const syncs = events.filter((item) => item.type === "sync").length;
        const updates = events.filter((item) => item.type === "update").length;
        if (syncs >= 2 && updates >= 4) break;
      }

      expect(events.filter((event) => event.type === "sync")).toHaveLength(2);
      expect(events.filter((event) => event.type === "update").length).toBeGreaterThanOrEqual(4);
    } finally {
      reconnectClient.close();
      await reconnectServer.close();
    }
  });
});
