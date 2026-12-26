import { formatGnmiPath, parseGnmiPath } from "../src/index.js";

const path = parseGnmiPath("/interfaces/interface[name=eth0]/state/counters");

console.log(path);
console.log(formatGnmiPath(path));
