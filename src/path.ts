import { GnmiPathError } from "./errors.js";

export interface GnmiPathElement {
  name: string;
  keys: Record<string, string>;
}

export interface GnmiPath {
  origin?: string;
  elements: GnmiPathElement[];
}

const NAME_PATTERN = /^[A-Za-z_][A-Za-z0-9_.-]*$/;
const KEY_PATTERN = /^[A-Za-z_][A-Za-z0-9_.-]*$/;

function readQuotedValue(input: string, start: number, fullPath: string): { value: string; next: number } {
  const quote = input[start];
  if (quote !== '"' && quote !== "'") {
    throw new GnmiPathError(fullPath, "expected a quoted key value");
  }

  let value = "";
  let index = start + 1;

  while (index < input.length) {
    const char = input[index] as string;

    if (char === "\\") {
      const next = input[index + 1];
      if (next === undefined) {
        throw new GnmiPathError(fullPath, "unterminated escape in key value");
      }
      value += next;
      index += 2;
      continue;
    }

    if (char === quote) {
      return { value, next: index + 1 };
    }

    value += char;
    index += 1;
  }

  throw new GnmiPathError(fullPath, "unterminated quoted key value");
}

function parseElement(raw: string, fullPath: string): GnmiPathElement {
  const bracketIndex = raw.indexOf("[");
  const name = bracketIndex === -1 ? raw : raw.slice(0, bracketIndex);

  if (!NAME_PATTERN.test(name)) {
    throw new GnmiPathError(fullPath, `invalid element name "${name}"`);
  }

  const keys: Record<string, string> = {};
  let index = bracketIndex;

  while (index !== -1 && index < raw.length) {
    if (raw[index] !== "[") {
      throw new GnmiPathError(fullPath, `unexpected text after key in "${raw}"`);
    }

    const equalsIndex = raw.indexOf("=", index + 1);
    if (equalsIndex === -1) {
      throw new GnmiPathError(fullPath, `missing "=" in key selector "${raw}"`);
    }

    const key = raw.slice(index + 1, equalsIndex).trim();
    if (!KEY_PATTERN.test(key)) {
      throw new GnmiPathError(fullPath, `invalid key name "${key}"`);
    }
    if (Object.hasOwn(keys, key)) {
      throw new GnmiPathError(fullPath, `duplicate key "${key}"`);
    }

    let valueStart = equalsIndex + 1;
    while (raw[valueStart] === " ") valueStart += 1;

    let value: string;
    let valueEnd: number;

    if (raw[valueStart] === '"' || raw[valueStart] === "'") {
      const parsed = readQuotedValue(raw, valueStart, fullPath);
      value = parsed.value;
      valueEnd = parsed.next;
    } else {
      const closeIndex = raw.indexOf("]", valueStart);
      if (closeIndex === -1) {
        throw new GnmiPathError(fullPath, `missing "]" in key selector "${raw}"`);
      }
      value = raw.slice(valueStart, closeIndex).trim();
      valueEnd = closeIndex;
    }

    if (value.length === 0) {
      throw new GnmiPathError(fullPath, `empty value for key "${key}"`);
    }
    if (raw[valueEnd] !== "]") {
      throw new GnmiPathError(fullPath, `missing "]" after key "${key}"`);
    }

    keys[key] = value;
    index = valueEnd + 1;
    if (index >= raw.length) break;
  }

  return { name, keys };
}

function splitPath(input: string): string[] {
  const parts: string[] = [];
  let current = "";
  let quote: string | undefined;
  let bracketDepth = 0;

  for (let index = 0; index < input.length; index += 1) {
    const char = input[index] as string;

    if (quote !== undefined) {
      current += char;
      if (char === "\\" && index + 1 < input.length) {
        current += input[index + 1] as string;
        index += 1;
      } else if (char === quote) {
        quote = undefined;
      }
      continue;
    }

    if (char === '"' || char === "'") {
      quote = char;
      current += char;
      continue;
    }

    if (char === "[") bracketDepth += 1;
    if (char === "]") bracketDepth -= 1;

    if (char === "/" && bracketDepth === 0) {
      if (current.length > 0) parts.push(current);
      current = "";
      continue;
    }

    current += char;
  }

  if (current.length > 0) parts.push(current);
  return parts;
}

export function parseGnmiPath(input: string): GnmiPath {
  const trimmed = input.trim();
  if (trimmed.length === 0) {
    throw new GnmiPathError(input, "path is empty");
  }
  if (trimmed === "/") {
    return { elements: [] };
  }

  let origin: string | undefined;
  let pathPart = trimmed;

  const colonIndex = trimmed.indexOf(":");
  const slashIndex = trimmed.indexOf("/");
  if (colonIndex > 0 && (slashIndex === -1 || colonIndex < slashIndex)) {
    origin = trimmed.slice(0, colonIndex);
    if (!NAME_PATTERN.test(origin)) {
      throw new GnmiPathError(input, `invalid origin "${origin}"`);
    }
    pathPart = trimmed.slice(colonIndex + 1);
  }

  const rawElements = splitPath(pathPart);
  if (rawElements.length === 0) {
    throw new GnmiPathError(input, "path has no elements");
  }

  const elements = rawElements.map((element) => parseElement(element, input));
  return origin === undefined ? { elements } : { origin, elements };
}

function needsQuoting(value: string): boolean {
  return /[\s/\[\]=]/.test(value);
}

function formatKeyValue(value: string): string {
  if (!needsQuoting(value)) return value;
  return `"${value.replaceAll("\\", "\\\\").replaceAll('"', '\\"')}"`;
}

export function formatGnmiPath(path: GnmiPath): string {
  const body = path.elements
    .map((element) => {
      const keys = Object.entries(element.keys)
        .map(([key, value]) => `[${key}=${formatKeyValue(value)}]`)
        .join("");
      return `${element.name}${keys}`;
    })
    .join("/");

  const prefix = path.origin === undefined ? "" : `${path.origin}:`;
  return `${prefix}/${body}`;
}
