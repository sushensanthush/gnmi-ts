import { createGnmiClient } from "../src/index.js";
import { createFakeGnmiServer } from "../src/testing.js";

const server = await createFakeGnmiServer();
const client = createGnmiClient({
  address: server.address,
  insecure: true,
  username: "demo",
  password: "demo",
});

try {
  let updates = 0;

  for await (const event of client.subscribe({
    paths: ["/interfaces/interface[name=eth0]/state/counters"],
    mode: "SAMPLE",
    sampleIntervalMs: 1_000,
    encoding: "JSON_IETF",
  })) {
    console.log(event);
    if (event.type === "update") updates += 1;
    if (updates >= 5) break;
  }
} finally {
  client.close();
  await server.close();
}
