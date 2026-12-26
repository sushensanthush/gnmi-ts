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
  console.log("Capabilities:");
  console.log(await client.capabilities());

  console.log("\nInterface state:");
  console.log(
    await client.get({
      paths: ["/interfaces/interface[name=eth0]/state"],
      type: "STATE",
      encoding: "JSON_IETF",
    }),
  );
} finally {
  client.close();
  await server.close();
}
