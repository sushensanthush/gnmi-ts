import { describe, expect, it } from "vitest";
import { formatGnmiPath, parseGnmiPath } from "../src/index.js";

describe("parseGnmiPath", () => {
  it("parses a simple path", () => {
    expect(parseGnmiPath("/interfaces/interface/state")).toEqual({
      elements: [
        { name: "interfaces", keys: {} },
        { name: "interface", keys: {} },
        { name: "state", keys: {} },
      ],
    });
  });

  it("parses list keys", () => {
    const path = parseGnmiPath("/interfaces/interface[name=eth0]/state/counters");
    expect(path.elements[1]).toEqual({
      name: "interface",
      keys: { name: "eth0" },
    });
  });

  it("parses an origin and multiple keys", () => {
    const path = parseGnmiPath("openconfig-interfaces:interfaces/interface[name=eth0][index=1]/state");
    expect(path.origin).toBe("openconfig-interfaces");
    expect(path.elements[1]?.keys).toEqual({ name: "eth0", index: "1" });
  });

  it("parses quoted values containing slashes", () => {
    const path = parseGnmiPath('/interfaces/interface[name="GigabitEthernet0/0/1"]/state');
    expect(path.elements[1]?.keys.name).toBe("GigabitEthernet0/0/1");
  });

  it("rejects duplicate keys", () => {
    expect(() => parseGnmiPath("/interfaces/interface[name=eth0][name=eth1]")).toThrow(
      'duplicate key "name"',
    );
  });

  it("rejects an empty path", () => {
    expect(() => parseGnmiPath(" ")).toThrow("path is empty");
  });
});

describe("formatGnmiPath", () => {
  it("formats a parsed path", () => {
    const input = "/interfaces/interface[name=eth0]/state/counters";
    expect(formatGnmiPath(parseGnmiPath(input))).toBe(input);
  });

  it("quotes values that need quoting", () => {
    const input = '/interfaces/interface[name="GigabitEthernet0/0/1"]/state';
    expect(formatGnmiPath(parseGnmiPath(input))).toBe(input);
  });
});
