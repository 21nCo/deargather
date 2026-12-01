// Whether the dev environment in wrangler.jsonc could serve a production hostname, so a dev deploy can never take
// over deargather.co. Each environment is read with Wrangler's own config reader, so routes inherited from the top
// level, `route` and `routes`, and Wrangler's JSONC parsing all count exactly as `wrangler deploy` sees them.
// A production hostname is any host in env.production's routes, its PUBLIC_ORIGIN or its ALIAS_HOSTS. Dev overlaps
// production when one of its routes (custom domain or route pattern, wildcards included) could match a production
// hostname or a subdomain of one, or when its PUBLIC_ORIGIN or ALIAS_HOSTS name one.
// Used by scripts/check-dev-hosts.mjs (run by `pnpm deploy:dev`) and src/lib/server/environments.test.ts (CI).
import { unstable_readConfig } from "wrangler";

/** The effective config of one environment, as `wrangler deploy --env <env> --config <path>` reads it. */
export function readEnv(configPath, env) {
  const config = unstable_readConfig({ config: configPath, env });
  return { name: config.name, routes: config.routes, route: config.route, vars: config.vars ?? {} };
}

/** A hostname as a browser or Cloudflare would compare it: lower case, percent-decoded, IDNA-mapped, no final dot. */
function canonical(host) {
  const plain = host.trim().toLowerCase();
  let name = plain;
  if (!plain.includes("*")) {
    try {
      name = new URL(`https://${plain}`).hostname;
    } catch {
      name = plain;
    }
  }
  return name.replace(/\.$/, "");
}

/** The hostname of a route pattern (`host/path*`, maybe with a scheme or wildcards). */
function hostOfPattern(pattern) {
  return canonical(pattern.trim().replace(/^[a-z][a-z0-9+.-]*:\/\//i, "").split(/[/?#]/)[0].replace(/:\d*$/, ""));
}

/** The hostname of an origin such as PUBLIC_ORIGIN, parsed as a URL. */
function hostOfOrigin(origin) {
  return canonical(new URL(origin).hostname);
}

/** The route patterns Wrangler deploys: `routes` when it is set (even empty), otherwise `route`. */
function patterns(env) {
  const routes = env.routes ?? (env.route ? [env.route] : []);
  return routes.map((r) => (typeof r === "string" ? r : r.pattern));
}

function aliasHosts(env) {
  return String(env.vars?.ALIAS_HOSTS ?? "").split(",").map((h) => h.trim()).filter(Boolean).map(canonical);
}

/** Whether a host glob (`*` matches any run of characters, dots included) matches the hostname. */
function globMatches(glob, host) {
  const body = glob.split("*").map((part) => part.replace(/[.+?^${}()|[\]\\]/g, "\\$&")).join(".*");
  return new RegExp(`^${body}$`).test(host);
}

/**
 * Every way `dev` could serve a production hostname of `prod`; empty when it can't. Both are effective environment
 * configs (`readEnv`). Throws when production's hosts can't be known exactly, so the check never passes by mistake.
 */
export function productionHostsInDev(dev, prod) {
  if (!prod.vars?.PUBLIC_ORIGIN) throw new Error("env.production has no PUBLIC_ORIGIN");
  const routeHosts = patterns(prod).map(hostOfPattern);
  const wild = routeHosts.filter((h) => h.includes("*"));
  if (wild.length) throw new Error(`env.production has wildcard route hosts (${wild.join(", ")}); this check needs exact hosts`);
  const production = new Set([...routeHosts, hostOfOrigin(prod.vars.PUBLIC_ORIGIN), ...aliasHosts(prod)]);
  production.delete("");
  const problems = [];
  for (const pattern of patterns(dev)) {
    const host = hostOfPattern(pattern);
    for (const p of production) {
      // A subdomain glob such as `*.deargather.co` could serve any host under p, so test one of those as well.
      if (host === p || host.endsWith(`.${p}`) || globMatches(host, p) || globMatches(host, `any.${p}`)) {
        problems.push(`env.dev route "${pattern}" could serve production host ${p}`);
      }
    }
  }
  if (dev.vars?.PUBLIC_ORIGIN) {
    const origin = hostOfOrigin(dev.vars.PUBLIC_ORIGIN);
    if (production.has(origin)) problems.push(`env.dev PUBLIC_ORIGIN is production host ${origin}`);
  }
  for (const alias of aliasHosts(dev)) {
    if (production.has(alias)) problems.push(`env.dev ALIAS_HOSTS lists production host ${alias}`);
  }
  return problems;
}

/** env.dev's route patterns, for reporting. */
export function devPatterns(dev) {
  return patterns(dev);
}
