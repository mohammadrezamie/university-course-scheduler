"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");

const workflows = {
  ".github/workflows/scoped-combined-runtime.yml": "scoped-combined-runtime",
  ".github/workflows/scoped-optimized-qualification.yml": "scoped-optimized",
  ".github/workflows/scoped-renderer-runtime.yml": "scoped-renderer-runtime",
  ".github/workflows/scoped-proxy-rehearsal.yml": "scoped-proxy",
};

for (const [file, name] of Object.entries(workflows)) {
  const source = fs.readFileSync(file, "utf8");
  const expectedGroup = new RegExp("^\\s*group:\\s*" + name +
    "-\\$\\{\\{\\s*github\\.event_name\\s*\\}\\}-\\$\\{\\{\\s*github\\.ref\\s*\\}\\}\\s*$", "m");
  assert.match(source, expectedGroup, file + " must isolate push, pull_request and dispatch concurrency groups");
  assert.match(source, /^\s*cancel-in-progress:\s*true\s*$/m,
    file + " must cancel obsolete runs only within the same event class");
}

console.log("Release workflow concurrency: event-scoped groups verified for all four workflows");
