import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// Static checks of the deploy files (TE-03). The running stack is checked by hand (docs/guides/operations/staging-deploy-and-backup.md).
const read = (path: string) =>
  readFileSync(new URL(`../../../../../../config/${path}`, import.meta.url), "utf8");
const proxy = read("deploy/docker/edge/proxy.Caddyfile");
const compose = read("deploy/docker-compose.yml");
const testOverlay = read("deploy/docker-compose.test.yml");
const mailRoute = read("deploy/docker/edge/proxy.mail.caddy");
const funnel = read("deploy/docker-compose.funnel.yml");
const store = read("deploy/docker-compose.store.yml");
const buildOverlay = read("deploy/docker-compose.build.yml");
// The deploy runs on the CI runner (TE-21): the script and the env file helper replace deploy.sh and apply-env.sh.
const remoteDeploy = read("deploy/scripts/remote-deploy.sh");
const serveConfig = JSON.parse(read("deploy/docker/tailscale/serve.json")) as {
  TCP: Record<string, { HTTPS: boolean }>;
  Web: Record<string, { Handlers: Record<string, { Proxy: string }> }>;
  AllowFunnel: Record<string, boolean>;
};
const initDb = read("deploy/docker/db-init/init-db.sh");
const envExample = read("deploy/.env.example");
const realmFile = read("deploy/keycloak/pflanzendex-realm.json");
const realm = JSON.parse(realmFile) as Record<string, unknown>;
const devRealm = JSON.parse(read("dev/keycloak/pflanzendex-realm.json")) as Record<string, unknown>;

type Client = { clientId: string } & Record<string, unknown>;
const clientOf = (r: Record<string, unknown>, id: string) =>
  (r["clients"] as Client[]).find((c) => c.clientId === id);

/** The block of one service in the compose file (up to the next service). */
function service(text: string, name: string): string {
  const start = text.indexOf(`\n  ${name}:\n`);
  expect(start, `service "${name}" exists`).toBeGreaterThan(-1);
  const next = text.slice(start + 1).search(/\n {2}[a-z-]+:\n|\nvolumes:/);
  return text.slice(start, next < 0 ? undefined : start + 1 + next);
}

describe("TE-03 · reverse proxy in front of the host", () => {
  it("TE-03 serves both hostnames and picks plain HTTP or HTTPS by one variable", () => {
    expect(proxy).toContain("{$CADDY_SCHEME}{$APP_HOST} {");
    expect(proxy).toContain("{$CADDY_SCHEME}{$AUTH_HOST} {");
  });

  it("TE-03 believes forwarded headers only from the configured proxy addresses", () => {
    expect(proxy).toMatch(/trusted_proxies static \{\$TRUSTED_PROXIES\}/);
    expect(proxy).not.toMatch(/private_ranges/);
  });

  it("TE-03 routes /health and /api to the API (prefix removed) and the rest to web", () => {
    expect(proxy).toMatch(/handle \/health \{\s*reverse_proxy api:3000/);
    expect(proxy).toMatch(/handle_path \/api\/\* \{[\s\S]*?handle \{\s*reverse_proxy api:3000/);
    expect(proxy).toMatch(/handle \{\s*reverse_proxy web:8080/);
  });

  it("US-KI-07 the app host sends the protected resource metadata to the API and no /.well-known/ to the SPA", () => {
    const app = proxy.slice(
      proxy.indexOf("{$CADDY_SCHEME}{$APP_HOST} {"),
      proxy.indexOf("{$CADDY_SCHEME}{$AUTH_HOST} {"),
    );
    // Root and path-inserted address (RFC 9728) reach the API, which serves both; /api/.well-known/... via /api/*.
    expect(app).toMatch(
      /handle \/\.well-known\/oauth-protected-resource\* \{\s*reverse_proxy api:3000\s*\}/,
    );
    // Everything else under /.well-known/ (oauth-authorization-server, openid-configuration) is a 404, not HTML.
    expect(app).toMatch(/handle \/\.well-known\/\* \{\s*respond 404\s*\}/);
    // The Caddyfile is baked into the proxy image (TE-21): a new routes file is a new image, which the deploy starts.
    expect(service(compose, "proxy")).not.toContain("Caddyfile:/etc/caddy");
    expect(read("deploy/docker/edge/Dockerfile")).toContain(
      "COPY --link config/deploy/docker/edge/proxy.Caddyfile /etc/caddy/Caddyfile",
    );
  });

  it("TE-03 routes the sign-in hostname to Keycloak and compresses both hosts (NFR-12)", () => {
    expect(proxy).toMatch(/handle \{\s*reverse_proxy keycloak:8080/);
    expect(proxy.match(/import compress/g)).toHaveLength(2);
  });

  it("TE-03 the mail catcher route exists only in the test overlay", () => {
    expect(proxy).toContain("import /etc/caddy/conf.d/*");
    expect(proxy).not.toContain("mailpit");
    expect(compose).not.toContain("mailpit");
    expect(mailRoute).toMatch(/handle \/mail\/\* \{[\s\S]*reverse_proxy mailpit:8025/);
    // The route is baked into the proxy-mail image (TE-21): the test overlay runs that image instead of the proxy image.
    expect(testOverlay).toContain(
      "image: ghcr.io/pflanzendex/pflanzendex-proxy-mail:${IMAGE_TAG_PROXY_MAIL",
    );
    expect(read("deploy/docker/edge/Dockerfile")).toContain(
      "COPY --link config/deploy/docker/edge/proxy.mail.caddy /etc/caddy/conf.d/mail.caddy",
    );
    expect(testOverlay).toContain("MP_WEBROOT: /mail");
  });
});

describe("TE-03 · public test environment through Tailscale Funnel", () => {
  it("TE-03 the funnel overlay publishes no host port except the proxy's port 80 on loopback", () => {
    const mappings = [...funnel.matchAll(/^\s+- "([^"]*:\d+)"$/gm)].map((m) => m[1]);
    expect(mappings).toEqual(["127.0.0.1:${HTTP_PORT:-80}:80"]);
    expect(service(funnel, "proxy")).toContain("ports: !override");
    expect(funnel).not.toContain("443:");
  });

  it("TE-03 two Tailscale nodes in userspace mode, pinned image, state volumes and memory limits", () => {
    // The node image is ours (TE-21); its base is the pinned Tailscale image in docker/tailscale/Dockerfile.
    expect(funnel).toContain(
      "image: ghcr.io/pflanzendex/pflanzendex-tailscale:${IMAGE_TAG_TAILSCALE",
    );
    expect(read("deploy/docker/tailscale/Dockerfile")).toMatch(
      /^FROM tailscale\/tailscale:v\d+\.\d+\.\d+@sha256:[0-9a-f]{64}$/m,
    );
    expect(funnel).toContain('TS_USERSPACE: "true"');
    expect(funnel).not.toMatch(/\/dev\/net\/tun|cap_add|privileged/);
    // Optional: after the first registration the state volume is enough and the key leaves .env.
    expect(funnel).toContain("TS_AUTHKEY: ${TS_AUTHKEY:-}");
    for (const [name, env] of [
      ["ts-app", "TS_APP_NAME"],
      ["ts-auth", "TS_AUTH_NAME"],
    ] as const) {
      const block = service(funnel, name);
      expect(block, name).toContain(`TS_HOSTNAME: \${${env}}`);
      expect(block, name).toContain(`tsstate2-${name.slice(3)}:/var/lib/tailscale`);
    }
    expect(funnel).toMatch(/limits:\s+memory: \d+m/);
  });

  it("TE-03 the serve config allows Funnel on 443 only and proxies to the proxy service", () => {
    const host = "${TS_CERT_DOMAIN}:443";
    expect(Object.keys(serveConfig.TCP)).toEqual(["443"]);
    expect(serveConfig.TCP["443"]?.HTTPS).toBe(true);
    expect(serveConfig.AllowFunnel).toEqual({ [host]: true });
    expect(Object.keys(serveConfig.Web)).toEqual([host]);
    expect(serveConfig.Web[host]?.Handlers["/"]?.Proxy).toBe("http://proxy:80");
    expect(funnel).toContain("TS_SERVE_CONFIG: /config/serve.json");
  });

  it("TE-03 #2872 the Funnel nodes run as the nonroot user with a new, empty state volume; the root-owned volumes are not reused", () => {
    const anchor = funnel.slice(funnel.indexOf("x-tailscale:"), funnel.indexOf("\nservices:"));
    expect(anchor).toMatch(/\n {2}user: "65532:65532"\n/);
    expect(anchor).not.toMatch(/\n {2}user: "?(0|root)/);
    // The old volumes (tsstate-app, tsstate-auth) hold state owned by root; a new name starts empty, owned by the image's user.
    expect(funnel).not.toMatch(/tsstate-(app|auth)/);
    expect(funnel).toContain("\nvolumes:\n  tsstate2-app:\n  tsstate2-auth:");
    // Docker copies the owner of the image's directory into a new named volume: the node image makes it writable at build time.
    expect(read("deploy/docker/tailscale/Dockerfile")).toContain(
      "RUN mkdir -p /var/lib/tailscale && chown 65532:65532 /var/lib/tailscale && chmod 0700 /var/lib/tailscale",
    );
  });

  it("TE-03 only the two Tailscale nodes are trusted proxies: fixed subnet and addresses", () => {
    expect(funnel).toContain("subnet: 172.29.40.0/24");
    // Dynamic addresses stay outside the fixed ones, otherwise an earlier container takes .2 or .3.
    expect(funnel).toContain("ip_range: 172.29.40.128/25");
    expect(service(funnel, "ts-app")).toContain("ipv4_address: 172.29.40.2");
    expect(service(funnel, "ts-auth")).toContain("ipv4_address: 172.29.40.3");
    expect(envExample).toContain("TRUSTED_PROXIES=172.29.40.2/32 172.29.40.3/32");
  });

  it("TE-03 the app host serves only the status of /health; the details stay inside the stack (#759)", () => {
    const app = proxy.slice(
      proxy.indexOf("{$CADDY_SCHEME}{$APP_HOST} {"),
      proxy.indexOf("{$CADDY_SCHEME}{$AUTH_HOST} {"),
    );
    expect(app).toContain("handle /health/* {\n\t\trespond 404\n\t}");
    expect(app).toMatch(/handle_path \/api\/\* \{\s*handle \/health\/\* \{\s*respond 404/);
    expect(remoteDeploy).toContain("exec -T api wget -qO- http://127.0.0.1:3000/health/details");
  });

  it("TE-03 the sign-in host denies Keycloak's admin, master realm and management paths", () => {
    const auth = proxy.slice(proxy.indexOf("{$CADDY_SCHEME}{$AUTH_HOST} {"));
    for (const path of ["/admin*", "/realms/master*", "/metrics*", "/health*"])
      expect(auth, path).toContain(`handle ${path} {\n\t\trespond 404\n\t}`);
    expect(auth.indexOf("respond 404")).toBeLessThan(auth.indexOf("import /etc/caddy/conf.d/*"));
    expect(auth).not.toMatch(/handle \/(realms\/pflanzendex|resources|js)/);
  });

  it("TE-03 the mail catcher UI requires basic auth with a hash from the environment", () => {
    expect(mailRoute).toMatch(/basic_auth \{\s+\{\$MAIL_UI_USER\} \{\$MAIL_UI_HASH\}/);
    expect(mailRoute.indexOf("basic_auth")).toBeLessThan(mailRoute.indexOf("reverse_proxy"));
    expect(service(testOverlay, "proxy")).toContain("MAIL_UI_HASH: ${MAIL_UI_HASH:?");
    expect(envExample).toMatch(/^MAIL_UI_HASH='[^']*'$/m);
  });

  it("TE-03 .env.example names every funnel variable and holds no real key", () => {
    const names = [...funnel.matchAll(/\$\{(TS_[A-Z_]+)[:}]/g)]
      .map((m) => m[1])
      .filter((n) => n !== "TS_CERT_DOMAIN");
    expect(names.length).toBeGreaterThan(2);
    const assigned = envExample.split("\n").map((line) => line.replace(/^#/, "").split("=")[0]);
    for (const name of new Set(names)) expect(assigned, name).toContain(name);
    expect(envExample).toMatch(/^TS_AUTHKEY=PUT_A_TAILSCALE_AUTH_KEY_HERE$/m);
  });
});

describe("TE-03 · log size limits (#762)", () => {
  const services = (text: string) =>
    [...text.slice(text.indexOf("\nservices:\n")).matchAll(/^ {2}([a-z][a-z-]*):$/gm)]
      .map((m) => m[1] as string)
      .filter((name) => !["dbdata", "caddydata", "default"].includes(name));
  const limit = /logging:\s+driver: json-file\s+options:\s+max-size: 10m\s+max-file: "3"/;

  it("TE-03 every service of the base stack keeps at most 3 log files of 10 MB", () => {
    expect(compose).toMatch(
      /x-logging: &logging\s+driver: json-file\s+options:\s+max-size: 10m\s+max-file: "3"/,
    );
    const names = services(compose.slice(0, compose.indexOf("\nvolumes:")));
    expect(names).toEqual([
      "db",
      "keycloak-db",
      "db-roles",
      "migrate",
      "keycloak",
      "keycloak-mcp",
      "keycloak-realm",
      "api",
      "web",
      "proxy",
    ]);
    for (const name of names) expect(service(compose, name), name).toContain("logging: *logging");
  });

  it("TE-03 the services of the test and funnel overlays have the same limit", () => {
    expect(service(testOverlay, "mailpit")).toMatch(limit);
    const anchor = funnel.slice(funnel.indexOf("x-tailscale:"), funnel.indexOf("\nservices:"));
    expect(anchor).toMatch(limit);
    for (const name of ["ts-app", "ts-auth"])
      expect(service(funnel, name)).toContain("<<: *tailscale");
  });
});

describe("TE-03 · container privileges and pinned images (#761, NFR-10)", () => {
  const hardened = /security_opt: \[no-new-privileges:true\]\n\s+cap_drop: \[ALL\]\n/;
  const files = { compose, testOverlay, funnel, store };
  const apiImage = read("deploy/docker/api/Dockerfile");
  const webImage = read("deploy/docker/edge/Dockerfile");
  const keycloakImage = read("deploy/docker/keycloak/Dockerfile");
  const dbInitImage = read("deploy/docker/db-init/Dockerfile");
  const tailscaleImage = read("deploy/docker/tailscale/Dockerfile");
  // The shared settings of the Funnel nodes (x-tailscale), which both node services merge in.
  const tailscaleAnchor = funnel.slice(
    funnel.indexOf("x-tailscale:"),
    funnel.indexOf("\nservices:"),
  );
  /**
   * Names of the services a file defines with an image of its own (not the ones it only extends). An overlay that swaps the
   * image of a base service (the test proxy, TE-21) extends it: the base file is where it is defined.
   */
  const ownServices = (text: string) =>
    [...text.slice(text.indexOf("\nservices:\n")).matchAll(/^ {2}([a-z][a-z-]*):$/gm)]
      .filter((m) => text === compose || !compose.includes(`\n  ${m[1]}:\n`))
      .map((m) => m[1] as string)
      .filter((name) => /\n {4}(image: |build:|<<: )/.test(service(text, name)));

  // How each service avoids root. A new service fails here until someone decides it.
  const nonRoot: Record<string, () => void> = {
    db: () => expect(service(compose, "db")).toContain("user: postgres\n"),
    "keycloak-db": () => expect(service(compose, "keycloak-db")).toContain("user: postgres\n"),
    "db-roles": () => expect(service(compose, "db-roles")).toContain("user: postgres\n"),
    // One-shot MCP realm setup (US-KI-07): the node image's own user.
    "keycloak-mcp": () => expect(service(compose, "keycloak-mcp")).toContain("user: node\n"),
    // One-shot realm settings job (US-QS-32, #2881): the same image and user as keycloak-mcp.
    "keycloak-realm": () => expect(service(compose, "keycloak-realm")).toContain("user: node\n"),
    migrate: () => expect(apiImage).toMatch(/\nUSER node\n(?![\s\S]*\nUSER )/),
    api: () => expect(apiImage).toMatch(/\nUSER node\n(?![\s\S]*\nUSER )/),
    // The upstream image runs as uid 1000 (no `user:` needed); the version is pinned below.
    keycloak: () => expect(service(compose, "keycloak")).not.toMatch(/\n {4}user: /),
    // The edge image's stages: unprivileged Caddy (user caddy), then the web and proxy targets on top of it (TE-21).
    web: () => expect(webImage).toMatch(/AS caddy\n[\s\S]*\nUSER caddy\n\nFROM caddy AS web\n/),
    proxy: () => {
      expect(service(compose, "proxy")).toMatch(
        /\n {4}image: ghcr\.io\/pflanzendex\/pflanzendex-proxy:/,
      );
      expect(webImage).toMatch(/\nFROM caddy AS proxy\n/);
    },
    mailpit: () => expect(service(testOverlay, "mailpit")).toContain('user: "65534:65534"'),
    // US-WAC-06: the store runs as the image's own user (nonroot, named here); the bucket one-shot is the API image (USER node).
    "object-store": () => expect(service(store, "object-store")).toContain('user: "65532:65532"'),
    "object-store-bucket": () => expect(apiImage).toMatch(/\nUSER node\n(?![\s\S]*\nUSER )/),
    // The Funnel nodes (#2872): the shared anchor of the funnel file sets the nonroot user of the node image (uid 65532).
    "ts-app": () => expect(tailscaleAnchor).toContain('user: "65532:65532"'),
    "ts-auth": () => expect(tailscaleAnchor).toContain('user: "65532:65532"'),
  };

  it("TE-03 every service sets no-new-privileges and drops every capability; none adds one back", () => {
    for (const [file, text] of Object.entries(files)) {
      expect(text, file).not.toMatch(/^\s+(cap_add|privileged|devices|network_mode|pid|ipc):/m);
      for (const name of ownServices(text)) {
        const block = service(text, name);
        if (block.includes("<<: *tailscale")) continue;
        expect(block, `${file}: ${name}`).toMatch(hardened);
      }
    }
    expect(tailscaleAnchor).toMatch(
      /\n {2}security_opt: \[no-new-privileges:true\]\n {2}cap_drop: \[ALL\]\n/,
    );
  });

  it("TE-03 every service runs as a non-root user (#2872: the Tailscale nodes too)", () => {
    const all = Object.values(files).flatMap(ownServices);
    expect(all.sort()).toEqual(Object.keys(nonRoot).sort());
    for (const [name, check] of Object.entries(nonRoot)) {
      try {
        check();
      } catch (error) {
        throw new Error(`${name}: ${String(error)}`, { cause: error });
      }
    }
  });

  it("TE-03 Caddy runs from a copy of its binary without the file capability", () => {
    // Under no-new-privileges a non-root user cannot execute a binary with file capabilities.
    expect(webImage).toContain("cp /usr/bin/caddy /tmp/caddy && mv /tmp/caddy /usr/bin/caddy");
    expect(webImage).toContain("chown -R caddy:caddy /data /config");
  });

  it("TE-03 every image is pinned to an exact version and a digest (deploy and development)", () => {
    const dev = { dev: read("dev/compose.yaml"), storage: read("dev/storage.compose.yaml") };
    // The stack's own images (ghcr.io/pflanzendex/...) carry their content tag in IMAGE_TAG_<NAME>, not a digest; see the TE-22 test.
    const refs = [
      ...Object.values({ ...files, ...dev }).flatMap((text) =>
        [...text.matchAll(/^\s+image: (\S+)$/gm)]
          .map((m) => m[1] as string)
          .filter((ref) => !ref.startsWith("ghcr.io/pflanzendex/")),
      ),
      // A FROM with a colon names an image; a bare stage name (FROM caddy AS web) does not.
      ...[apiImage, webImage, keycloakImage, dbInitImage, tailscaleImage].flatMap((text) =>
        [...text.matchAll(/^FROM (\S+)/gm)]
          .map((m) => m[1] as string)
          .filter((ref) => ref.includes(":")),
      ),
    ];
    expect(refs.length).toBeGreaterThan(10);
    for (const ref of refs) {
      expect(ref, ref).toMatch(/^[a-z0-9./-]+:[\w.-]+@sha256:[0-9a-f]{64}$/);
      // Chainguard's free images carry only `latest`; the digest is the pin there.
      if (!ref.startsWith("cgr.dev/")) expect(ref, ref).toMatch(/:v?\d+\.\d+[-.@]/);
    }
  });

  it("TE-03 the CI services, the test database, the scripts and the scanner use pinned images too", () => {
    const fromRoot = (path: string) =>
      readFileSync(new URL(`../../../../../../../${path}`, import.meta.url), "utf8");
    const texts = {
      ci: fromRoot(".github/workflows/ci.yml"),
      nightly: fromRoot(".github/workflows/nightly.yml"),
      makefile: fromRoot("Makefile"),
      restoreTest: read("deploy/scripts/restore/restore-test.sh"),
      deploy: remoteDeploy,
      imageScan: fromRoot("tools/lint/image-scan.sh"),
    };
    const refs = Object.entries(texts).flatMap(([file, text]) =>
      [...text.matchAll(/\b(?:postgres|alpine|anchore\/grype):v?\d[^\s"']*/g)].map((m) => [
        file,
        m[0],
      ]),
    );
    // The CI jobs take PostgreSQL from the pin of docker-compose.yml (`make ci-db-up`, issue 3383), so no workflow names an image.
    expect(refs.filter(([file]) => file === "ci" || file === "nightly")).toEqual([]);
    expect(refs.length).toBeGreaterThanOrEqual(4);
    for (const [file, ref] of refs)
      expect(ref, `${file}: ${ref}`).toMatch(/^[a-z/]+:v?\d+\.\d+[\w.-]*@sha256:[0-9a-f]{64}$/);
  });
});

describe("TE-03 · sign-in service in the stack", () => {
  const keycloak = service(compose, "keycloak");
  const api = service(compose, "api");

  it("TE-03 runs Keycloak in production mode with its own database and forwarded headers", () => {
    // The image is ours, built from the pinned Keycloak image with the realm and the theme baked in (TE-21).
    expect(keycloak).toContain(
      "image: ghcr.io/pflanzendex/pflanzendex-keycloak:${IMAGE_TAG_KEYCLOAK",
    );
    expect(read("deploy/docker/keycloak/Dockerfile")).toContain(
      "FROM quay.io/keycloak/keycloak:26.8.4@sha256:",
    );
    expect(keycloak).toContain('command: ["start", "--optimized", "--import-realm"]');
    expect(keycloak).not.toContain("start-dev");
    expect(keycloak).toContain("KC_DB: postgres");
    expect(keycloak).toContain("KC_PROXY_HEADERS: xforwarded");
    expect(keycloak).toContain("KC_HOSTNAME: ${AUTH_URL");
    expect(keycloak).toContain("KC_HEALTH_ENABLED");
    expect(keycloak).toMatch(/KC_BOOTSTRAP_ADMIN_PASSWORD: \$\{KEYCLOAK_ADMIN_PASSWORD:\?/);
  });

  it("TE-03 the deploy turns on brute-force protection in the master realm after Keycloak is healthy (#758)", () => {
    const healthy = remoteDeploy.indexOf("wait_healthy keycloak");
    expect(healthy).toBeGreaterThan(-1);
    // The job runs in the jobs phase, after the wait phase (#2855); the part is wrapped in part "…" (a log group).
    expect(remoteDeploy.indexOf("./keycloak/master-realm.sh")).toBeGreaterThan(healthy);
    expect(keycloak).toContain("KC_BOOTSTRAP_ADMIN_USERNAME: ${KEYCLOAK_ADMIN_USER");
  });

  it("TE-03 the same Keycloak version as the development stack", () => {
    const dev = read("dev/compose.yaml");
    const image = /(?:image: |FROM )(quay\.io\/keycloak\/keycloak:\S+)/;
    expect(image.exec(read("deploy/docker/keycloak/Dockerfile"))?.[1]).toBe(image.exec(dev)?.[1]);
  });

  it("TE-03 the API verifies the public issuer and fetches keys inside the network", () => {
    expect(api).toContain("OIDC_ISSUER: ${AUTH_URL:?AUTH_URL is missing}/realms/pflanzendex");
    expect(api).toContain("OIDC_JWKS_URL: http://keycloak:8080/");
    expect(api).toContain("OIDC_AUDIENCE: pflanzendex-api");
    expect(api).toContain("WEB_ORIGIN: ${APP_URL");
  });

  it("TE-03 the web build gets the sign-in and API addresses", () => {
    // The build arguments live in the build overlay (TE-21); the deploy's web image is built per environment in CI.
    const web = service(buildOverlay, "web");
    for (const arg of ["VITE_OIDC_AUTHORITY", "VITE_OIDC_CLIENT_ID", "VITE_API_URL"])
      expect(web).toContain(`${arg}:`);
    expect(service(compose, "web")).toContain(
      "image: ghcr.io/pflanzendex/pflanzendex-web-${DEPLOY_ENV:?DEPLOY_ENV is missing}:${IMAGE_TAG_WEB:?IMAGE_TAG_WEB is missing}",
    );
    expect(read("deploy/docker/edge/Dockerfile")).toContain("ARG VITE_API_URL");
  });

  it("TE-03 the sign-in role cannot reach the app database and only the proxy is published", () => {
    expect(initDb).toContain("revoke connect on database %I from public', :'appdb'");
    expect(initDb).not.toMatch(/grant [^\n]*:'appdb'[^\n]*:'kcuser'/);
    expect(compose.match(/^\s+ports:/gm)).toHaveLength(2);
    expect(service(compose, "proxy")).toContain("ports:");
  });

  it("TE-03 the sign-in host's root redirects to the app, not to the admin console", () => {
    expect(proxy).toMatch(/handle \/ \{\s+redir \{\$APP_URL\} 302\s+\}/);
    expect(service(compose, "proxy")).toContain("APP_URL: ${APP_URL:?");
  });

  it("TE-03 the app host sends security headers and allows only itself and the sign-in host", () => {
    const app = proxy.slice(proxy.indexOf("{$APP_HOST} {"), proxy.indexOf("{$AUTH_HOST} {"));
    for (const h of [
      "Strict-Transport-Security",
      'X-Content-Type-Options "nosniff"',
      "Referrer-Policy",
      'X-Frame-Options "DENY"',
      "-Server",
      "-Via",
    ])
      expect(app, h).toContain(h);
    const csp = /Content-Security-Policy "([^"]+)"/.exec(app)?.[1] ?? "";
    expect(csp).toContain("script-src 'self';");
    expect(csp).not.toMatch(/script-src[^;]*unsafe/);
    expect(csp).toContain("connect-src 'self' {$AUTH_URL}");
    expect(csp).toContain("frame-ancestors 'none'");
    expect(service(compose, "proxy")).toContain("AUTH_URL: ${AUTH_URL:?");
  });

  it("TE-03 the admin console has its own address on the host's loopback only", () => {
    expect(keycloak).toContain("KC_HOSTNAME_ADMIN: http://localhost:${KEYCLOAK_ADMIN_PORT:-8180}");
    expect(keycloak).toContain('- "127.0.0.1:${KEYCLOAK_ADMIN_PORT:-8180}:8080"');
    const published = [...compose.matchAll(/^\s+- "([^"]+:\d+)"$/gm)].map((m) => m[1] ?? "");
    const keycloakPorts = published.filter((p) => p.endsWith(":8080"));
    expect(keycloakPorts).toHaveLength(1);
    for (const port of keycloakPorts) expect(port, port).toMatch(/^127\.0\.0\.1:/);
  });

  it("TE-03 every service has a memory limit", () => {
    for (const name of ["db", "keycloak-db", "migrate", "keycloak", "api", "web", "proxy"])
      expect(service(compose, name), name).toMatch(/limits:\s+memory: \d+m/);
    expect(service(testOverlay, "mailpit")).toMatch(/limits:\s+memory: \d+m/);
  });

  it("TE-03 db-roles runs after keycloak-db, not next to it (#2853)", () => {
    // Both change the pg_database row of the app database; in parallel one fails with "tuple concurrently updated".
    expect(service(compose, "db-roles")).toContain(
      "keycloak-db:\n        condition: service_completed_successfully",
    );
    expect(service(compose, "keycloak-db")).not.toContain("db-roles:");
  });

  it("TE-03 .env.example names every variable the compose file requires and holds no secret", () => {
    const required = [...compose.matchAll(/\$\{([A-Z_]+):\?/g)].map((m) => m[1]);
    expect(required.length).toBeGreaterThan(5);
    const assigned = envExample.split("\n").map((line) => line.split("=")[0]);
    for (const name of required) expect(assigned, name).toContain(name);
    for (const line of envExample.split("\n").filter((l) => /PASSWORD=/.test(l)))
      expect(line, line).toMatch(/=(PUT_A_LONG_RANDOM_PASSWORD_HERE)?$/);
  });
});

describe("TE-03 · realm for deployments", () => {
  const web = clientOf(realm, "pflanzendex-web") as Client;
  const devWeb = clientOf(devRealm, "pflanzendex-web") as Client;

  it("TE-03 takes redirect addresses and origins from the environment, never from localhost", () => {
    expect(realmFile).not.toMatch(/localhost|127\.0\.0\.1/);
    expect(web["redirectUris"]).toEqual(["${WEB_BASE_URL}/*"]);
    expect(web["webOrigins"]).toEqual(["${WEB_BASE_URL}"]);
  });

  it("TE-03 keeps clients, audience mapper, token lifetimes and theme of the development realm", () => {
    const skip = ["rootUrl", "redirectUris", "webOrigins", "attributes"];
    const strip = (c: Client) =>
      Object.fromEntries(Object.entries(c).filter(([k]) => !skip.includes(k)));
    expect(strip(web)).toEqual(strip(devWeb));
    expect(clientOf(realm, "pflanzendex-api")).toEqual(clientOf(devRealm, "pflanzendex-api"));
    expect((web["attributes"] as Record<string, string>)["pkce.code.challenge.method"]).toBe(
      "S256",
    );
    for (const key of [
      "loginTheme",
      "accessTokenLifespan",
      "verifyEmail",
      "registrationAllowed",
      "bruteForceProtected",
      "sslRequired",
    ])
      expect(realm[key], key).toEqual(devRealm[key]);
  });

  // Deliberately stricter than the development realm, whose test users and their passwords stay as they are (#757).
  it("TE-03 deployments get a stronger password policy, shorter sessions and login events (#757)", () => {
    expect(realm["passwordPolicy"]).toBe(
      "length(12) and maxLength(128) and notUsername and notEmail",
    );
    // The dev realm holds the same rules but a length of 10: its accounts have the password `testtest12`, and the import of a
    // password shorter than the policy fails (US-QS-32, FX-56).
    expect(devRealm["passwordPolicy"]).toBe(
      "length(10) and maxLength(128) and notUsername and notEmail",
    );
    const day = 86400;
    // "Angemeldet bleiben" is dropped (Q-157), so the long session is the one of every keeper; the realm has no "RememberMe" limits.
    expect(realm).toMatchObject({
      rememberMe: false,
      ssoSessionIdleTimeout: 7 * day,
      ssoSessionMaxLifespan: 30 * day,
      eventsEnabled: true,
      eventsExpiration: 30 * day,
      adminEventsEnabled: true,
      adminEventsDetailsEnabled: false,
    });
  });

  it("TE-03 US-QS-32, #2881 the runbook leaves the realm defaults to the deploy's realm job, not to kcadm.sh (#757)", () => {
    const runbook = readFileSync(
      new URL(
        "../../../../../../../docs/guides/operations/staging-deploy-and-backup.md",
        import.meta.url,
      ),
      "utf8",
    );
    // The job reads pflanzendex-realm.json itself, so the runbook names the job and the file instead of repeating the values.
    expect(runbook).toContain("keycloak/realm/job.mjs");
    expect(runbook).toContain("pflanzendex-realm.json");
    expect(runbook).not.toContain("-s 'passwordPolicy=");
    expect(runbook).not.toContain("$c update realms/pflanzendex");
    expect(runbook).not.toContain("$c update events/config");
  });

  it("TE-03 ships no users and sends mail through a configurable server", () => {
    expect(realm["users"]).toBeUndefined();
    const smtp = realm["smtpServer"] as Record<string, string>;
    expect(smtp["host"]).toBe("${KC_SMTP_HOST}");
    expect(smtp["password"]).toBe("${KC_SMTP_PASSWORD}");
  });
});

describe("US-DEV-07 · PostgreSQL in the stack", () => {
  const db = service(compose, "db");
  const readRoot = (path: string) =>
    readFileSync(new URL(`../../../../../../../${path}`, import.meta.url), "utf8");

  it("US-DEV-07 every PostgreSQL image, the client of the one-shots and the migration lint have the same major", () => {
    const texts = [
      compose,
      read("deploy/scripts/restore/restore-test.sh"),
      readRoot(".github/workflows/ci.yml"),
      readRoot(".github/workflows/nightly.yml"),
      readRoot("Makefile"),
    ];
    const majors = texts.flatMap((text) =>
      [...text.matchAll(/postgres:(\d+)[.\d]*-alpine/g)].map((m) => m[1]),
    );
    // 3 references: the stack, the restore test and `make db-up`. The CI jobs read the pin of the stack (`make ci-db-up`, issue
    // 3383). The one-shots of the stack are one image (db-init, TE-21): Alpine with the PostgreSQL client, no server image (issue 2856).
    expect(majors).toHaveLength(3);
    const client = /postgresql(\d+)-client/.exec(read("deploy/docker/db-init/Dockerfile"))?.[1];
    const lint = /^pg_version = "(\d+)"$/m.exec(read("lint/squawk.toml"))?.[1];
    expect(new Set([...majors, client, lint])).toEqual(new Set(["19"]));
  });

  it("US-DEV-07 the data volume is mounted one level up, where PostgreSQL keeps one folder per major", () => {
    expect(db).toContain("- dbdata:/var/lib/postgresql\n");
    expect(db).not.toContain("/var/lib/postgresql/data");
  });

  it("US-DEV-07 remote-deploy.sh checks the data volume in the pull phase before its pull, and before the stack starts (P-10)", () => {
    const pullPhase = remoteDeploy.indexOf("pull_phase() {");
    expect(pullPhase).toBeGreaterThan(-1);
    const check = remoteDeploy.indexOf("check_db_volume || return 1", pullPhase);
    expect(check).toBeGreaterThan(-1);
    expect(check).toBeLessThan(remoteDeploy.indexOf('docker pull "$ref"', pullPhase));
    expect(check).toBeLessThan(remoteDeploy.indexOf("docker compose up -d --remove-orphans"));
  });
});

describe("TE-21 · remote deploy from the runner (CI-built images, no host checkout)", () => {
  const stackFiles = { compose, testOverlay, funnel, store };

  it("TE-21 no file the host runs builds an image or mounts a repository file (bind mounts of ./ or ../ and absolute paths)", () => {
    for (const [name, text] of Object.entries(stackFiles)) {
      expect(text, name).not.toMatch(/^\s+build:/m);
      expect(text, name).not.toMatch(/^\s+- \.{1,2}\//m);
      expect(text, name).not.toMatch(/^\s+- \/[^:\n]*:/m);
      expect(text, name).not.toMatch(/type: bind/);
    }
  });

  it("TE-22 every image of the stack comes from GHCR under its own content tag (IMAGE_TAG_<NAME>), and the web image by DEPLOY_ENV", () => {
    const ghcr = [
      ...Object.values(stackFiles)
        .join("\n")
        // The whole value: the Compose defaults carry spaces (`:?IMAGE_TAG_API is missing`).
        .matchAll(/image: (ghcr\.io\/.+)$/gm),
    ].map((m) => m[1] as string);
    expect(ghcr.length).toBeGreaterThanOrEqual(9);
    const names = new Set<string>();
    for (const ref of ghcr) {
      // The image name picks the tag variable: pflanzendex-proxy-mail takes IMAGE_TAG_PROXY_MAIL (TE-22).
      const match =
        /^ghcr\.io\/pflanzendex\/pflanzendex-([a-z-]+?)(?:-\$\{DEPLOY_ENV:\?DEPLOY_ENV is missing\})?:\$\{(IMAGE_TAG_[A-Z_]+):\?\2 is missing\}$/.exec(
          ref,
        );
      expect(match, ref).not.toBeNull();
      const name = match?.[1] ?? "";
      expect(match?.[2], ref).toBe(`IMAGE_TAG_${name.toUpperCase().replace(/-/g, "_")}`);
      names.add(name);
    }
    expect([...names].sort()).toEqual([
      "api",
      "db-init",
      "keycloak",
      "proxy",
      "proxy-mail",
      "tailscale",
      "web",
    ]);
    expect(ghcr.filter((ref) => ref.includes("-web-"))).toHaveLength(1);
  });

  it("TE-21 the build overlay builds every image the host pulls, under the same name, from one Dockerfile per image folder", () => {
    for (const dockerfile of [
      "config/deploy/docker/api/Dockerfile",
      "config/deploy/docker/edge/Dockerfile",
      "config/deploy/docker/keycloak/Dockerfile",
      "config/deploy/docker/db-init/Dockerfile",
      "config/deploy/docker/tailscale/Dockerfile",
    ])
      expect(buildOverlay, dockerfile).toContain(`dockerfile: ${dockerfile}`);
    for (const target of ["web", "proxy", "proxy-mail"])
      expect(buildOverlay, target).toContain(`target: ${target}`);
    expect(buildOverlay).toContain("profiles: [images]");
  });

  it("TE-21 the Keycloak image carries the realm import and the theme; the api image carries the MCP setup (/mcp)", () => {
    const keycloakDockerfile = read("deploy/docker/keycloak/Dockerfile");
    expect(keycloakDockerfile).toContain(
      "COPY --link config/deploy/keycloak/pflanzendex-realm.json",
    );
    expect(keycloakDockerfile).toContain(
      "COPY --link config/dev/keycloak-theme/pflanzendex /opt/keycloak/themes/pflanzendex",
    );
    expect(read("deploy/docker/api/Dockerfile")).toContain(
      "COPY --link config/deploy/keycloak/mcp /mcp",
    );
    expect(service(compose, "keycloak-mcp")).toContain('command: ["node", "/mcp/setup.mjs"]');
  });

  it("US-QS-32, #2881 the realm settings job is a one-shot of the api image that reads the realm file baked in (/realm, /pflanzendex-realm.json)", () => {
    const apiDockerfile = read("deploy/docker/api/Dockerfile");
    expect(apiDockerfile).toContain("COPY --link config/deploy/keycloak/realm /realm");
    expect(apiDockerfile).toContain(
      "COPY --link config/deploy/keycloak/pflanzendex-realm.json /pflanzendex-realm.json",
    );
    const job = service(compose, "keycloak-realm");
    expect(job).toContain('command: ["node", "/realm/job.mjs"]');
    expect(job).toContain("profiles: [setup]");
    expect(job).toContain('restart: "no"');
    expect(job).toContain("WEB_BASE_URL: ${APP_URL:?APP_URL is missing}");
    expect(job).toContain("KC_ADMIN_PASSWORD: ${KEYCLOAK_SETUP_PASSWORD:-");
    expect(job).toContain("condition: service_healthy");
    expect(buildOverlay).toContain("  keycloak-realm:\n    build: *api-build");
  });

  it("TE-21 the deploy script checks the free space before anything changes, and smoke-tests the public names", () => {
    // The check runs in the check-host phase, which changes nothing on the host; the first pull comes after it (#2855, TE-23).
    const phase = (name: string) => {
      const from = remoteDeploy.indexOf(`\n${name}() {`);
      expect(from, name).toBeGreaterThan(-1);
      return remoteDeploy.slice(from, remoteDeploy.indexOf("\n}\n", from));
    };
    const checkHost = phase("check_host_phase");
    expect(checkHost).toMatch(/df -Pk \/docker-root/);
    expect(checkHost).toContain('[ "$avail_kb" -lt $((min_free_mb * 1024)) ]');
    expect(checkHost).not.toContain("docker pull");
    expect(remoteDeploy).toContain("MIN_FREE_MB:-1536");
    // In one process (deploy, all, reset-db): check-host runs first, then the steps that begin with the pull.
    const all = phase("deploy_all");
    expect(all.indexOf("check_host_phase")).toBeGreaterThan(-1);
    expect(all.indexOf("check_host_phase")).toBeLessThan(all.indexOf('"${step}_phase"'));
    // In the workflow: the deploy job, which pulls, waits for the check-host job and its success.
    const workflow = readFileSync(
      new URL("../../../../../../../.github/workflows/deploy.yml", import.meta.url),
      "utf8",
    );
    expect(service(workflow, "check-host")).toContain("remote-deploy.sh check-host");
    const deployJob = service(workflow, "deploy");
    expect(deployJob).toMatch(/needs: \[[^\]]*check-host[^\]]*\]/);
    expect(deployJob).toContain("needs.check-host.result == 'success'");
    expect(remoteDeploy).toContain('"$APP_URL" "$expected"');
  });

  it("TE-21 the host scripts deploy.sh and apply-env.sh are gone; the settings file helper replaces apply-env", () => {
    expect(
      existsSync(new URL("../../../../../../config/deploy/scripts/deploy.sh", import.meta.url)),
    ).toBe(false);
    expect(
      existsSync(new URL("../../../../../../config/deploy/scripts/apply-env.sh", import.meta.url)),
    ).toBe(false);
    expect(read("deploy/scripts/compose-env.sh")).toContain("umask 077");
  });
});

describe("US-WAC-06 · object store of the test environment (opt-in overlay)", () => {
  const limit = /logging:\s+driver: json-file\s+options:\s+max-size: 10m\s+max-file: "3"/;
  const devStorage = read("dev/storage.compose.yaml");

  it("US-WAC-06 the store runs the image of the development storage, pinned by digest, with a 256 MB limit", () => {
    const image = /image: (cgr\.dev\/chainguard\/minio:\S+)/;
    expect(image.exec(store)?.[1]).toBe(image.exec(devStorage)?.[1]);
    expect(service(store, "object-store")).toMatch(/limits:\s+memory: 256m/);
    expect(service(store, "object-store")).toMatch(limit);
    expect(service(store, "object-store-bucket")).toMatch(limit);
  });

  it("US-WAC-06 the store publishes no port: photos reach it over the Docker network only", () => {
    expect(store).not.toMatch(/^\s+ports:/m);
  });

  it("US-WAC-06 the bucket one-shot runs the API image before the API starts, and the API gets the store settings", () => {
    const bucket = service(store, "object-store-bucket");
    expect(bucket).toContain('command: ["node", "dist/ensure-bucket-cli.mjs"]');
    expect(bucket).toContain('restart: "no"');
    expect(bucket).toMatch(/limits:\s+memory: 512m/);
    expect(service(store, "api")).toContain("<<: *s3");
    expect(service(store, "api")).toContain(
      "object-store-bucket:\n        condition: service_completed_successfully",
    );
  });

  it("US-WAC-06 the S3 settings are written once, and every password line takes the store's password from the environment", () => {
    expect(store.match(/S3_ENDPOINT: /g)).toHaveLength(1);
    expect(store).toContain("S3_ENDPOINT: http://object-store:9000");
    expect(store).toContain("S3_BUCKET: pflanzendex-photos");
    const passwordLines = store
      .split("\n")
      .filter((line) => /PASSWORD/.test(line) && !line.trimStart().startsWith("#"));
    expect(passwordLines.length).toBeGreaterThan(1);
    for (const line of passwordLines) expect(line, line).toContain("${MINIO_ROOT_PASSWORD:?");
  });

  it("US-WAC-06 .env.example names the store's variables, and its password stays optional and commented", () => {
    const assigned = envExample.split("\n").map((line) => line.replace(/^#/, "").split("=")[0]);
    for (const name of new Set([...store.matchAll(/\$\{([A-Z_]+):\?/g)].map((m) => m[1])))
      expect(assigned, name).toContain(name);
    expect(envExample).toMatch(/^#MINIO_ROOT_PASSWORD=PUT_A_LONG_RANDOM_PASSWORD_HERE$/m);
    expect(envExample).toMatch(/^#COMPOSE_FILE=.*docker-compose\.store\.yml$/m);
  });
});
