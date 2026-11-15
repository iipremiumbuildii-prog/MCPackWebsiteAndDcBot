// Tolerant JSON parser for Bedrock JSON-UI files.
// Handles // line comments, /* block */ comments and trailing commas,
// while leaving string contents (which may contain "//" e.g. URLs) untouched.
export function stripJsonc(src) {
  let out = '';
  let i = 0;
  const n = src.length;
  let inStr = false;
  while (i < n) {
    const c = src[i];
    if (inStr) {
      out += c;
      if (c === '\\' && i + 1 < n) { out += src[i + 1]; i += 2; continue; }
      if (c === '"') inStr = false;
      i++;
      continue;
    }
    if (c === '"') { inStr = true; out += c; i++; continue; }
    if (c === '/' && src[i + 1] === '/') {
      while (i < n && src[i] !== '\n') i++;
      continue;
    }
    if (c === '/' && src[i + 1] === '*') {
      i += 2;
      while (i < n && !(src[i] === '*' && src[i + 1] === '/')) i++;
      i += 2;
      continue;
    }
    out += c;
    i++;
  }
  // remove trailing commas before } or ]
  return out.replace(/,(\s*[}\]])/g, '$1');
}

export function parseJsonc(src) {
  if (src.charCodeAt(0) === 0xfeff) src = src.slice(1);
  return JSON.parse(stripJsonc(src));
}
