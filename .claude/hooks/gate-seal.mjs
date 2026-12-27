// Seals for the hook records (US-QG-07, issue 2554, second round). The first line of a sealed record is an HMAC-SHA256
// of the text after it. The key lives in the git common folder (shared by the worktrees), created once with mode 0600. A record or a
// log line whose MAC does not match is unsigned: the hook then asks, and the log shows UNSIGNED. This stops a forged record
// written without the key. It does not stop an agent that can read the key with its own code (see the report).
import { createHmac, randomBytes } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { KEY_FILE } from "./gate-names.mjs";

export const MAC_SUFFIX = ".mac";

// The key of the repository's records: read, or created on first use. Created exclusively, so two writers cannot race.
export function keyOf(common) {
  const file = path.join(common, KEY_FILE);
  if (!fs.existsSync(file)) {
    try {
      fs.writeFileSync(file, `${randomBytes(32).toString("hex")}\n`, { flag: "wx", mode: 0o600 });
    } catch (error) {
      if (error.code !== "EEXIST") throw error;
    }
  }
  return fs.readFileSync(file, "utf8").trim();
}

export const macOf = (key, text) => createHmac("sha256", key).update(text).digest("hex");

// Writes the MAC and the text of a record as one file: into a temporary file beside it, then renamed over it. A reader sees the old
// or the new record, never a mix (issue 3342: every hook of every agent reads these records while others write them).
export function sealWrite(file, key, text) {
  const temporary = `${file}.${process.pid}-${randomBytes(4).toString("hex")}.tmp`;
  try {
    fs.writeFileSync(temporary, `${macOf(key, text)}\n${text}`, { flag: "wx" });
    fs.renameSync(temporary, file);
  } catch (error) {
    fs.rmSync(temporary, { force: true });
    throw error;
  }
  // The MAC file of the old format has no meaning any more.
  fs.rmSync(`${file}${MAC_SUFFIX}`, { force: true });
}

// The MAC beside a record of the old format, or null.
function macBeside(file) {
  try {
    return fs.readFileSync(`${file}${MAC_SUFFIX}`, "utf8").trim();
  } catch {
    return null;
  }
}

// The text of a sealed record when its MAC matches, else null. A missing, unreadable or unsigned record reads as null (fail closed).
// A record of the old format (before issue 3342) has no MAC in its first line and is checked against the MAC beside it. That file
// is read first: when it is already gone, the record read after it has the new format.
export function sealRead(file, key) {
  const beside = macBeside(file);
  try {
    const content = fs.readFileSync(file, "utf8");
    const own = /^[0-9a-f]{64}\n/.exec(content)?.[0];
    const text = own ? content.slice(own.length) : content;
    return (own?.trim() ?? beside) === macOf(key, text) ? text : null;
  } catch {
    return null;
  }
}
