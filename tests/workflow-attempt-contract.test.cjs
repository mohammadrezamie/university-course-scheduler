"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");
const contracts = [
  [".github/workflows/scoped-combined-runtime.yml", 1],
  [".github/workflows/scoped-optimized-qualification.yml", 3],
  [".github/workflows/scoped-renderer-runtime.yml", 3],
];

for (const [relative, expectedResolvers] of contracts) {
  const source = fs.readFileSync(path.join(root, relative), "utf8");
  assert.match(source, /permissions:\n  actions: read\n  contents: read/, relative + " must grant read-only Actions metadata access");
  const resolverCount = (source.match(/id: attempt/g) || []).length;
  const apiCount = (source.match(/gh api "repos\/\$GITHUB_REPOSITORY\/actions\/runs\/\$GITHUB_RUN_ID" --jq \.run_attempt/g) || []).length;
  assert.equal(resolverCount, expectedResolvers, relative + " resolver count");
  assert.equal(apiCount, expectedResolvers, relative + " must query the canonical run attempt in every artifact job");

  const lines = source.split(/\r?\n/);
  let artifactCount = 0;
  for (let index = 0; index < lines.length; index++) {
    if (!/^\s+- uses: actions\/(?:upload|download)-artifact@v4\s*$/.test(lines[index])) continue;
    artifactCount++;
    const block = lines.slice(index, index + 10).join("\n");
    const name = block.split(/\r?\n/).find(line => /^\s+name:\s*/.test(line));
    assert.ok(name, relative + " artifact action must declare a name");
    assert.ok(name.includes("steps.attempt.outputs.value"),
      relative + " artifact name must use the authoritative API attempt: " + name.trim());
    assert.ok(!name.includes("github.run_attempt"),
      relative + " must not use the rerun-stale github.run_attempt context");
  }
  assert.ok(artifactCount > 0, relative + " must retain artifact evidence");
}
console.log("Workflow attempt contract: 3 workflows, 7 resolver jobs and all artifact names use the authoritative GitHub API attempt.");
