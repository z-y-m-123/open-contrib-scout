import { execFileSync } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import { readFileSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { git } from "./rag/repository.js";

// Apply only to a disposable Git index. HEAD, staged files and working files are untouched.
const [dir, patchFile, approval] = process.argv.slice(2);
if (!dir || !patchFile)
  throw Error("Expected repository path and a unified diff");
const patch = readFileSync(patchFile);
const commit = git(dir, "rev-parse", "HEAD").trim();
const fingerprint = createHash("sha256")
  .update(commit)
  .update(patch)
  .digest("hex");
const tmp = mkdtempSync(join(tmpdir(), "scout-"));
const env = { ...process.env, GIT_INDEX_FILE: join(tmp, "index") };
const run = (args: string[], input?: Buffer) =>
  execFileSync("git", ["-C", dir, ...args], {
    env,
    input,
    maxBuffer: 32 * 1024 * 1024,
    windowsHide: true,
  });
try {
  run(["read-tree", commit]);
  run(["apply", "--cached", "--whitespace=error", "-"], patch);
  const diff = run([
    "diff",
    "--cached",
    "--no-ext-diff",
    "--no-textconv",
    commit,
  ]).toString();
  if (!diff.trim()) throw Error("No changes");
  console.log(diff.replace(/[\x00-\x08\x0b-\x1f\x7f]/g, ""));
  if (!approval)
    console.log(
      "Review before running isolated node --test. Append this digest only after approval:",
      fingerprint,
    );
  else {
    if (fingerprint !== approval) throw Error("Approval mismatch");
    const tree = run(["write-tree"]).toString().trim();
    const archive = run(["archive", "--format=tar", tree]);
    const id = "scout-test-" + randomUUID();
    try {
      execFileSync(
        "docker",
        [
          "run",
          "--rm",
          "--name",
          id,
          "-i",
          "--network=none",
          "--read-only",
          "--cap-drop=ALL",
          "--security-opt=no-new-privileges",
          "--user=1000:1000",
          "--pids-limit=64",
          "--cpus=1",
          "--memory=512m",
          "--tmpfs=/tmp:rw,nosuid,nodev,size=96m",
          "node:24-alpine",
          "sh",
          "-ec",
          "mkdir /tmp/project && cd /tmp/project && tar -xf - && node --test",
        ],
        {
          input: archive,
          stdio: ["pipe", "inherit", "inherit"],
          timeout: 60000,
          windowsHide: true,
        },
      );
      console.log(JSON.stringify({ commit, fingerprint, tests: "passed" }));
    } finally {
      try {
        execFileSync("docker", ["rm", "-f", id], {
          stdio: "ignore",
          windowsHide: true,
        });
      } catch {
        /* --rm */
      }
    }
  }
} finally {
  rmSync(tmp, { recursive: true, force: true });
}
