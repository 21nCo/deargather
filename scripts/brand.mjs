// Copies the pinned DearGather brand version in at build time, from the 21n CDN, checked against its SHA-256 sums:
// - static/brand/: the favicons, apple-touch icon, the home page's social card and the header lockups;
// - static/favicon.ico, for browsers that ask for it at the root;
// - src/lib/brand/host.css: the host pages' colours (landing, sign-in, dashboard), generated from the version's
//   tokens.json. Light on :root, dark on .host under prefers-color-scheme: dark, as the host pages scope it.
// - src/lib/brand/colors.ts: the light host colours as values, for HTML email, which can't use CSS variables.
//
//   node scripts/brand.mjs
//
// Only files.json's SHA-256 is pinned here; every other file is checked against the sum files.json lists for it.
// Production CDN first, then the development CDN: any copy with the right checksum will do. Verified downloads are
// cached in node_modules/.cache, so each pin is downloaded once; the outputs are rewritten from the cache on every run
// (never trusted as they stand), atomically and only when they change. All of it is git-ignored, and
// scripts/check-brand-copies.mjs fails CI if a copy gets committed.
//
// DEARGATHER_BRAND_DIR=<folder> reads the files from a local folder instead (a 21nCo/21n checkout's
// cms/content/deargather/brand/v1/, for example); the checksums still have to match.
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, realpathSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

/** The pinned brand version and the SHA-256 of its files.json. Move to a new version deliberately, here. */
export const VERSION = "v1";
export const FILES_JSON_SHA256 = "4d7a7ea41a7b142f050277bc201214e3395c8cc2aac4879328db5743b7337725";
const SOURCES = [`https://cdn.21n.org/deargather/brand/${VERSION}/`, `https://cms-cdn.21n.dev/deargather/brand/${VERSION}/`];

/** The files the site copies into static/brand/. */
export const STATIC_FILES = ["favicon.svg", "favicon.ico", "apple-touch-icon.png", "social-card.png", "lockup-light.svg", "lockup-dark.svg"];

const root = new URL("..", import.meta.url);
const cacheDir = new URL(`node_modules/.cache/deargather-brand/${VERSION}/`, root);

function sha256(data) {
  return createHash("sha256").update(data).digest("hex");
}

/** Writes through a temporary file and a rename, only when the content changes. */
function writeIfChanged(url, data) {
  if (existsSync(url) && sha256(readFileSync(url)) === sha256(data)) return false;
  mkdirSync(new URL(".", url), { recursive: true });
  const temporary = new URL(`${url.href}.${process.pid}.${Date.now()}.tmp`);
  writeFileSync(temporary, data);
  renameSync(temporary, url);
  return true;
}

async function fetchBytes(url) {
  const response = await fetch(url, { signal: AbortSignal.timeout(15_000) });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return Buffer.from(await response.arrayBuffer());
}

/** A brand file whose SHA-256 must be `expected`: from the cache, else the first source that has it. */
async function brandFile(name, expected) {
  if (!/^[a-z0-9][a-z0-9.-]*$/.test(name)) throw new Error(`bad brand file name: ${name}`);
  // The cache only saves downloads: a cache that can't be read or written never stops a verified copy being used.
  const cached = new URL(name, cacheDir);
  try {
    const data = readFileSync(cached);
    if (sha256(data) === expected) return data;
  } catch {
    // Not cached yet, or unreadable: download it.
  }
  const local = process.env.DEARGATHER_BRAND_DIR;
  const targets = local ? [join(local, name)] : SOURCES.map((source) => new URL(name, source).href);
  const failures = [];
  for (const target of targets) {
    let data;
    try {
      data = local ? readFileSync(target) : await fetchBytes(target);
    } catch (error) {
      failures.push(`${target}: ${error instanceof Error ? error.message : String(error)}`);
      continue;
    }
    const sum = sha256(data);
    if (sum !== expected) {
      failures.push(`${target}: sha256 ${sum}, expected ${expected}`);
      continue;
    }
    try {
      writeIfChanged(cached, data);
    } catch (error) {
      console.warn(`DearGather brand: couldn't cache ${name} (${error instanceof Error ? error.message : String(error)})`);
    }
    return data;
  }
  throw new Error(`Could not get DearGather brand ${VERSION} ${name}:\n  ${failures.join("\n  ")}`);
}

/** files.json of the pinned version: name to { bytes, sha256 }. */
export async function listing() {
  const parsed = JSON.parse((await brandFile("files.json", FILES_JSON_SHA256)).toString("utf8"));
  if (parsed.product !== "deargather" || parsed.version !== VERSION) throw new Error(`files.json is for ${parsed.product} ${parsed.version}`);
  return parsed.files;
}

/** A file of the pinned version, checked against files.json. */
export async function pinned(name) {
  const files = await listing();
  if (!files[name]) throw new Error(`DearGather brand ${VERSION} has no ${name}`);
  return brandFile(name, files[name].sha256);
}

/** The host colours of one scheme from tokens.json, as name to #rrggbb. */
export function hostColours(tokens, scheme) {
  const group = tokens?.color?.host?.[scheme];
  if (!group) throw new Error(`tokens.json has no color.host.${scheme} group`);
  return Object.fromEntries(
    Object.entries(group).map(([name, token]) => {
      const hex = token?.$value?.hex;
      if (!/^#[0-9a-f]{6}$/.test(hex ?? "")) throw new Error(`tokens.json color.host.${scheme}.${name} has no #rrggbb hex`);
      return [name, hex];
    }),
  );
}

/** The host colours as CSS custom properties, light on :root and dark on .host, from tokens.json. */
export function hostCss(tokens) {
  const lines = (scheme, indent) =>
    Object.entries(hostColours(tokens, scheme)).map(([name, hex]) => `${indent}--deargather-host-${name}: ${hex};`);
  return [
    `/* Generated by scripts/brand.mjs from DearGather brand ${VERSION} tokens.json. Do not edit; git-ignored. */`,
    ":root {",
    ...lines("light", "\t"),
    "}",
    "",
    "@media (prefers-color-scheme: dark) {",
    "\t.host {",
    ...lines("dark", "\t\t"),
    "\t}",
    "}",
    "",
  ].join("\n");
}

/** The light host colours as a TypeScript module, for HTML email. */
export function hostColoursModule(tokens) {
  const entries = Object.entries(hostColours(tokens, "light")).map(([name, hex]) => `\t${JSON.stringify(name)}: ${JSON.stringify(hex)},`);
  return [
    `// Generated by scripts/brand.mjs from DearGather brand ${VERSION} tokens.json. Do not edit; git-ignored.`,
    "",
    "/** The host pages' light colours, as values, for HTML email (which can't use the CSS variables). */",
    "export const HOST_COLOURS = {",
    ...entries,
    "} as const;",
    "",
  ].join("\n");
}

/** Run as a script (also through a symlinked path), not imported by check-brand-copies.mjs. */
function isMain() {
  if (!process.argv[1]) return false;
  try {
    return realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return false;
  }
}

if (isMain()) {
  const written = [];
  for (const name of STATIC_FILES) {
    if (writeIfChanged(new URL(`static/brand/${name}`, root), await pinned(name))) written.push(`static/brand/${name}`);
  }
  if (writeIfChanged(new URL("static/favicon.ico", root), await pinned("favicon.ico"))) written.push("static/favicon.ico");
  const tokens = JSON.parse((await pinned("tokens.json")).toString("utf8"));
  if (writeIfChanged(new URL("src/lib/brand/host.css", root), Buffer.from(hostCss(tokens)))) written.push("src/lib/brand/host.css");
  if (writeIfChanged(new URL("src/lib/brand/colors.ts", root), Buffer.from(hostColoursModule(tokens)))) written.push("src/lib/brand/colors.ts");
  if (written.length > 0) console.log(`DearGather brand ${VERSION}: wrote ${written.join(", ")}`);
}
