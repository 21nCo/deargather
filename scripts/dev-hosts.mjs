// Whether the dev environment in wrangler.jsonc could serve a production hostname, so a dev deploy can never take
// over deargather.co. A production hostname is any host in env.production's routes, its PUBLIC_ORIGIN or its
// ALIAS_HOSTS. Dev overlaps production when one of its routes (custom domain or route pattern, wildcards included)
// could match a production hostname or a subdomain of one, or when its PUBLIC_ORIGIN or ALIAS_HOSTS name one.
// Used by scripts/check-dev-hosts.mjs (run by `pnpm deploy:dev`) and src/lib/server/environments.test.ts (CI).

/** Parses JSONC: `//` and block comments and trailing commas outside strings are dropped. */
export function parseJsonc(text) {
  let out = "";
  let pendingComma = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === '"') {
      if (pendingComma) out += ",";
      pendingComma = false;
      let j = i + 1;
      while (j < text.length && text[j] !== '"') j += text[j] === "\\" ? 2 : 1;
      out += text.slice(i, j + 1);
      i = j;
    } else if (c === "/" && text[i + 1] === "/") {
      while (i < text.length && text[i] !== "\n") i++;
      out += "\n";
    } else if (c === "/" && text[i + 1] === "*") {
      const end = text.indexOf("*/", i + 2);
      if (end < 0) throw new Error("unterminated block comment in JSONC");
      i = end + 1;
    } else if (c === ",") {
      if (pendingComma) out += ",";
      pendingComma = true;
    } else if (/\s/.test(c)) {
      out += c;
    } else {
      if (pendingComma && c !== "}" && c !== "]") out += ",";
      pendingComma = false;
      out += c;
    }
  }
  if (pendingComma) out += ",";
  return JSON.parse(out);
}

/** The lower-case hostname of a route pattern (`host/path*`, maybe with a scheme or wildcards) or a URL. */
function hostOf(pattern) {
  return pattern.trim().replace(/^[a-z][a-z0-9+.-]*:\/\//i, "").split(/[/:?#]/)[0].toLowerCase();
}

function patterns(env) {
  const routes = [...(env.routes ?? []), ...(env.route ? [env.route] : [])];
  return routes.map((r) => (typeof r === "string" ? r : r.pattern));
}

function aliasHosts(env) {
  return (env.vars?.ALIAS_HOSTS ?? "").split(",").map((h) => h.trim().toLowerCase()).filter(Boolean);
}

/** Whether a host glob (`*` matches any run of characters, dots included) matches the hostname. */
function globMatches(glob, host) {
  const body = glob.split("*").map((part) => part.replace(/[.+?^${}()|[\]\\]/g, "\\$&")).join(".*");
  return new RegExp(`^${body}$`).test(host);
}

/** Every way the config's env.dev could serve a production hostname; empty when it can't. */
export function productionHostsInDev(config) {
  const dev = config.env?.dev;
  const prod = config.env?.production;
  if (!dev || !prod) throw new Error("wrangler.jsonc needs env.dev and env.production");
  if (!prod.vars?.PUBLIC_ORIGIN) throw new Error("env.production has no PUBLIC_ORIGIN");
  const production = new Set([...patterns(prod).map(hostOf), hostOf(prod.vars.PUBLIC_ORIGIN), ...aliasHosts(prod)]);
  production.delete("");
  const problems = [];
  for (const pattern of patterns(dev)) {
    const host = hostOf(pattern);
    for (const p of production) {
      // A subdomain glob such as `*.deargather.co` could serve any host under p, so test one of those as well.
      if (host === p || host.endsWith(`.${p}`) || globMatches(host, p) || globMatches(host, `any.${p}`)) {
        problems.push(`env.dev route "${pattern}" could serve production host ${p}`);
      }
    }
  }
  const origin = dev.vars?.PUBLIC_ORIGIN;
  if (origin && production.has(hostOf(origin))) problems.push(`env.dev PUBLIC_ORIGIN is production host ${hostOf(origin)}`);
  for (const alias of aliasHosts(dev)) {
    if (production.has(alias)) problems.push(`env.dev ALIAS_HOSTS lists production host ${alias}`);
  }
  return problems;
}

/** env.dev's route patterns, for reporting. */
export function devPatterns(config) {
  return patterns(config.env?.dev ?? {});
}
