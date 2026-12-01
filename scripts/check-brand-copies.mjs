// Fails when the repository commits a copy of the DearGather brand instead of taking it from the pinned version at
// build time (scripts/brand.mjs):
// - a tracked file byte-identical to a file of the pinned brand version;
// - a tracked file named like a favicon, app icon or social card, or at a path scripts/brand.mjs generates;
// - a tracked host-facing source file (host pages, their UI components, the app shell and host emails) that hard-codes
//   one of the version's colours (from its tokens.json), as hex or rgb(). Guest-facing code (invitation templates,
//   invitation pages and preview cards, the editor's design controls) chooses its own palettes and isn't checked.
// The same check as cms/scripts/check-brand-copies.mjs in 21nCo/21n, for this repository.
//
//   node scripts/check-brand-copies.mjs
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { extname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { FILES_JSON_SHA256, listing, pinned, VERSION } from "./brand.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const files = await listing();

const hashes = new Map(Object.entries(files).map(([name, { sha256 }]) => [sha256, name]));
hashes.set(FILES_JSON_SHA256, "files.json");
const tokens = (await pinned("tokens.json")).toString("utf8");
// Greys (white and black included) appear in every palette; they aren't the brand's.
const isGrey = (hex) => hex.slice(1, 3) === hex.slice(3, 5) && hex.slice(3, 5) === hex.slice(5, 7);
const colours = new Set(
  [...tokens.matchAll(/"hex":\s*"(#[0-9a-fA-F]{6})"/g)].map((m) => m[1].toLowerCase()).filter((hex) => !isGrey(hex)),
);

const ICON_NAME = /(^|\/)(favicon[^/]*|apple-touch-icon[^/]*|android-chrome[^/]*|mstile[^/]*|icon-\d+[^/]*|icon-maskable[^/]*|social-card[^/]*|og-image[^/]*)\.(png|ico|svg|jpe?g|webp)$/i;
const SOURCE = new Set([".css", ".scss", ".svelte", ".ts", ".js", ".mjs", ".cjs", ".html", ".json", ".webmanifest", ".svg"]);
const HEX = /(?<![\w&])#(?:[0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{3,4})(?![0-9a-zA-Z_-])/g;
// rgb() and rgba() in either syntax: three channels (numbers or percentages, comma- or space-separated), any alpha,
// including one written with var() or calc(): the capture stops at the first parenthesis, and only the channels count.
const RGB = /(?<![\w.])rgba?\(\s*([^()]*)/gi;
const CHANNEL = /^\+?(\d+(?:\.\d*)?|\.\d+)(%?)$/;
/** The #rrggbb an rgb()/rgba() argument list renders, or null if it isn't three plain channels. */
function rgbHex(args) {
  // Tailwind arbitrary values write spaces as underscores: bg-[rgb(94_39_80)].
  const parts = args.replace(/_/g, " ").split("/")[0].trim().split(/\s*,\s*|\s+/).filter(Boolean).slice(0, 3);
  if (parts.length < 3) return null;
  const channels = parts.map((part) => {
    const m = CHANNEL.exec(part);
    if (!m) return null;
    const value = m[2] ? (Number(m[1]) / 100) * 255 : Number(m[1]);
    return Math.min(255, Math.max(0, Math.round(value)));
  });
  return channels.includes(null) ? null : `#${channels.map((v) => v.toString(16).padStart(2, "0")).join("")}`;
}
/** What scripts/brand.mjs writes; git-ignored, never committed. */
const GENERATED = /^(static\/brand\/|static\/favicon\.ico$|src\/lib\/brand\/)/;
/** Host-facing sources: every route except the guest invitation pages, the shared UI, the app shell and host emails. */
const HOST_SOURCE = /^(src\/routes\/(?!\[slug\]\/)|src\/lib\/ui\/|src\/app\.html$|src\/lib\/server\/mail\.ts$)/;

const tracked = execFileSync("git", ["ls-files", "-z"], { cwd: root, encoding: "utf8" }).split("\0").filter(Boolean);
const problems = [];
for (const path of tracked) {
  // A generated path is wrong to track whatever its content, even when it's gone from the working tree.
  if (GENERATED.test(path)) {
    problems.push(`${path}: scripts/brand.mjs generates this from brand ${VERSION}; don't commit it`);
    continue;
  }
  let data;
  try {
    data = readFileSync(join(root, path));
  } catch (error) {
    if (error?.code === "ENOENT") continue; // deleted in the working tree
    throw error;
  }
  const copyOf = hashes.get(createHash("sha256").update(data).digest("hex"));
  if (copyOf) problems.push(`${path}: a copy of brand ${VERSION} ${copyOf}; take it from scripts/brand.mjs at build time`);
  else if (ICON_NAME.test(path)) problems.push(`${path}: favicons, app icons and social cards come from brand ${VERSION} (scripts/brand.mjs)`);
  if (!SOURCE.has(extname(path).toLowerCase()) || !HOST_SOURCE.test(path)) continue;
  const text = data.toString("utf8");
  for (const [hex] of text.matchAll(HEX)) {
    const h = hex.toLowerCase();
    const full = h.length <= 5 ? `#${h[1]}${h[1]}${h[2]}${h[2]}${h[3]}${h[3]}` : h.slice(0, 7);
    if (colours.has(full)) problems.push(`${path}: hard-codes the brand colour ${hex}; use the --color-* names (src/routes/layout.css) or HOST_COLOURS (#lib/brand/colors.ts)`);
  }
  for (const [match, args] of text.matchAll(RGB)) {
    const full = rgbHex(args);
    if (full && colours.has(full)) problems.push(`${path}: hard-codes the brand colour ${match}; use the --color-* names (src/routes/layout.css) or HOST_COLOURS (#lib/brand/colors.ts)`);
  }
}

if (problems.length > 0) {
  for (const problem of problems) console.error(`::error::${problem}`);
  process.exit(1);
}
console.log(`no copies of DearGather brand ${VERSION} (${tracked.length} tracked files)`);
