// Types of console-guard.mjs for its import in the web test setup.
export function installConsoleGuard(options: {
  afterEach: (hook: () => void) => void;
  afterAll: (hook: () => void) => void;
  target?: Pick<Console, "error" | "warn">;
}): void;
