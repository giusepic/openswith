import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, writeFileSync, mkdirSync, copyFileSync, realpathSync, existsSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import {
  parseNodeTestSummary,
  parseSwiftTestSummary,
  judgeLayer,
  loadLayers,
  withoutTestFilters,
  killTree,
  runLayer,
} from "./verify.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const script = join(here, "verify.mjs");

const nodeSummary = (tests, pass, fail, skipped = 0) =>
  `ℹ tests ${tests}\nℹ suites 0\nℹ pass ${pass}\nℹ fail ${fail}\nℹ cancelled 0\nℹ skipped ${skipped}\n`;

// ---------- parseNodeTestSummary ----------

test("parseNodeTestSummary sums two concatenated summaries", () => {
  const text = nodeSummary(3, 3, 0) + "some output\n" + nodeSummary(4, 3, 1);
  assert.deepEqual(parseNodeTestSummary(text), { tests: 7, pass: 6, fail: 1, skipped: 0, cancelled: 0, blocks: 2 });
});

test("parseNodeTestSummary sums skipped tests across summaries", () => {
  const text = nodeSummary(3, 2, 0, 1) + nodeSummary(4, 2, 0, 2);
  assert.equal(parseNodeTestSummary(text).skipped, 3);
});

test("parseNodeTestSummary reads ANSI-coloured output", () => {
  const text =
    "\x1b[34mℹ tests 5\x1b[39m\n\x1b[34mℹ pass 5\x1b[39m\n\x1b[34mℹ fail 0\x1b[39m\n";
  assert.deepEqual(parseNodeTestSummary(text), { tests: 5, pass: 5, fail: 0, skipped: 0, cancelled: 0, blocks: 1 });
});

test("parseNodeTestSummary returns zeros when there is no summary", () => {
  assert.deepEqual(parseNodeTestSummary("hello\nworld\n"), {
    tests: 0,
    pass: 0,
    fail: 0,
    skipped: 0,
    cancelled: 0,
    blocks: 0,
  });
});

// ---------- parseSwiftTestSummary ----------

test("parseSwiftTestSummary takes the line that closes the whole XCTest run", () => {
  const text =
    "Test Suite 'A' passed.\n\t Executed 4 tests, with 0 failures (0 unexpected) in 0.1 seconds\n" +
    "Test Suite 'All tests' failed.\n\t Executed 12 tests, with 1 failure (1 unexpected) in 0.3 seconds\n";
  assert.deepEqual(parseSwiftTestSummary(text), { tests: 12, failures: 1, skipped: 0 });
});

test("parseSwiftTestSummary reads a swift-testing passed summary", () => {
  const text = "✔ Test run with 9 tests in 2 suites passed after 0.1 seconds.\n";
  assert.deepEqual(parseSwiftTestSummary(text), { tests: 9, failures: 0, skipped: 0 });
});

test("parseSwiftTestSummary reads a swift-testing failed summary", () => {
  const text = "✘ Test run with 9 tests in 2 suites failed after 0.1 seconds with 2 issues.\n";
  const r = parseSwiftTestSummary(text);
  assert.equal(r.tests, 9);
  assert.ok(r.failures >= 1);
});

test("parseSwiftTestSummary returns null for unrelated text", () => {
  assert.equal(parseSwiftTestSummary("nothing to see here\n"), null);
});

// ---------- judgeLayer ----------

const nodeLayer = { name: "x", run: "x", kind: "node-test" };

test("judgeLayer: node-test with tests and no failures is ok", () => {
  const r = judgeLayer(nodeLayer, 0, nodeSummary(3, 3, 0));
  assert.deepEqual(r, { ok: true, count: 3, reason: "ok" });
});

test("judgeLayer: node-test with zero tests is 'zero tests'", () => {
  const r = judgeLayer(nodeLayer, 0, nodeSummary(0, 0, 0));
  assert.equal(r.ok, false);
  assert.equal(r.reason, "zero tests");
});

test("judgeLayer: node-test with no summary is 'no test summary'", () => {
  const r = judgeLayer(nodeLayer, 0, "all good\n");
  assert.equal(r.ok, false);
  assert.equal(r.reason, "no test summary");
});

test("judgeLayer: node-test reporting failures with exit 0 is 'failures reported'", () => {
  const r = judgeLayer(nodeLayer, 0, nodeSummary(3, 2, 1));
  assert.equal(r.ok, false);
  assert.equal(r.reason, "failures reported");
});

test("judgeLayer: node-test with a skipped test is 'skipped tests'", () => {
  const r = judgeLayer(nodeLayer, 0, nodeSummary(3, 2, 0, 1));
  assert.equal(r.ok, false);
  assert.equal(r.reason, "skipped tests");
});

test("judgeLayer: node-test where every test skipped is 'skipped tests'", () => {
  const r = judgeLayer(nodeLayer, 0, nodeSummary(1, 0, 0, 1));
  assert.equal(r.ok, false);
  assert.equal(r.reason, "skipped tests");
});

test("judgeLayer: non-zero exit is 'exit <code>'", () => {
  const r = judgeLayer(nodeLayer, 1, nodeSummary(3, 2, 1));
  assert.equal(r.ok, false);
  assert.equal(r.reason, "exit 1");
});

test("judgeLayer: exit 127 is 'missing command'", () => {
  assert.equal(judgeLayer(nodeLayer, 127, "").reason, "missing command");
});

test("judgeLayer: npm Missing script is 'missing command'", () => {
  const r = judgeLayer(nodeLayer, 1, 'npm error Missing script: "x"\n');
  assert.equal(r.reason, "missing command");
});

test("judgeLayer: command not found is 'missing command'", () => {
  const r = judgeLayer(nodeLayer, 1, "sh: nope: command not found\n");
  assert.equal(r.reason, "missing command");
});

test("judgeLayer: passing test names that mention missing commands do not mask a real failure", () => {
  const output =
    "✔ judgeLayer: npm Missing script is 'missing command' (0.05ms)\n" +
    "✔ judgeLayer: command not found is 'missing command' (0.04ms)\n" +
    "✖ something real (0.10ms)\n" +
    nodeSummary(3, 2, 1);
  assert.equal(judgeLayer(nodeLayer, 1, output).reason, "exit 1");
});

test("judgeLayer: null exit is 'killed'", () => {
  assert.equal(judgeLayer(nodeLayer, null, "").reason, "killed");
});

test("judgeLayer: exit-code layer with exit 0 is ok with null count", () => {
  const r = judgeLayer({ name: "b", run: "b", kind: "exit-code" }, 0, "built\n");
  assert.deepEqual(r, { ok: true, count: null, reason: "ok" });
});

test("judgeLayer: swift-test with zero tests is 'zero tests'", () => {
  const r = judgeLayer(
    { name: "h", run: "h", kind: "swift-test" },
    0,
    "\t Executed 0 tests, with 0 failures (0 unexpected) in 0.0 seconds\n",
  );
  assert.equal(r.reason, "zero tests");
});

test("judgeLayer: swift-test with tests is ok", () => {
  const r = judgeLayer(
    { name: "h", run: "h", kind: "swift-test" },
    0,
    "\t Executed 12 tests, with 0 failures (0 unexpected) in 0.3 seconds\n",
  );
  assert.deepEqual(r, { ok: true, count: 12, reason: "ok" });
});

// ---------- loadLayers ----------

const L = (name) => ({ name, run: `echo ${name}`, kind: "exit-code" });

test("loadLayers: fast returns the fast list", () => {
  const pkg = { verify: { fast: [L("a"), L("b")], full: [L("c")] } };
  assert.deepEqual(loadLayers(pkg, "fast").map((l) => l.name), ["a", "b"]);
});

test("loadLayers: full is fast followed by full, in order", () => {
  const pkg = { verify: { fast: [L("a"), L("b")], full: [L("c")] } };
  assert.deepEqual(loadLayers(pkg, "full").map((l) => l.name), ["a", "b", "c"]);
});

test("loadLayers throws on an unknown mode", () => {
  assert.throws(() => loadLayers({ verify: { fast: [L("a")] } }, "slow"), /mode/i);
});

test("loadLayers throws when the verify block is missing", () => {
  assert.throws(() => loadLayers({}, "fast"), /verify/);
});

test("loadLayers throws on an empty fast list", () => {
  assert.throws(() => loadLayers({ verify: { fast: [] } }, "fast"), /empty|no layers/i);
});

test("loadLayers throws on an unknown kind", () => {
  const pkg = { verify: { fast: [{ name: "a", run: "x", kind: "weird" }] } };
  assert.throws(() => loadLayers(pkg, "fast"), /kind/);
});

test("loadLayers throws on a missing name or run", () => {
  assert.throws(() => loadLayers({ verify: { fast: [{ run: "x", kind: "exit-code" }] } }, "fast"), /name/);
  assert.throws(() => loadLayers({ verify: { fast: [{ name: "a", kind: "exit-code" }] } }, "fast"), /run/);
});

test("loadLayers throws on a duplicate layer name", () => {
  const pkg = { verify: { fast: [L("a"), L("a")] } };
  assert.throws(() => loadLayers(pkg, "fast"), /duplicate/i);
});

// ---------- CLI ----------

function makeConfig(layers, mode = "fast") {
  const dir = mkdtempSync(join(tmpdir(), "verify-test-"));
  const pkg = { name: "t", private: true, verify: { [mode]: layers } };
  if (mode === "full") pkg.verify.fast = pkg.verify.fast ?? [];
  const cfg = join(dir, "package.json");
  writeFileSync(cfg, JSON.stringify(pkg));
  return cfg;
}

const printSummary = (n) =>
  `node -e "console.log('ℹ tests ${n}');console.log('ℹ pass ${n}');console.log('ℹ fail 0')"`;

function runCli(args, opts = {}) {
  return spawnSync(process.execPath, [opts.script ?? script, ...args], {
    encoding: "utf8",
    cwd: opts.cwd,
    env: opts.env,
    timeout: 60000,
  });
}

test("CLI: all layers passing exits 0 and prints the total line", () => {
  const cfg = makeConfig([
    { name: "one", run: printSummary(2), kind: "node-test" },
    { name: "two", run: printSummary(3), kind: "node-test" },
  ]);
  const r = runCli(["fast", "--config", cfg]);
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.match(r.stdout, /verify fast: 2 layers, 5 tests/);
});

test("CLI: a zero-test layer fails with 'zero tests'", () => {
  const cfg = makeConfig([{ name: "empty", run: printSummary(0), kind: "node-test" }]);
  const r = runCli(["fast", "--config", cfg]);
  assert.equal(r.status, 1);
  assert.match(r.stdout, /zero tests/);
});

test("CLI: a layer whose tests were skipped fails with 'skipped tests'", () => {
  const cfg = makeConfig([
    {
      name: "skippy",
      run: `node -e "console.log('ℹ tests 2');console.log('ℹ pass 1');console.log('ℹ fail 0');console.log('ℹ skipped 1')"`,
      kind: "node-test",
    },
  ]);
  const r = runCli(["fast", "--config", cfg]);
  assert.equal(r.status, 1);
  assert.match(r.stdout, /skipped tests/);
});

test("CLI: a failing layer passes its exit code through", () => {
  const cfg = makeConfig([{ name: "bad", run: `node -e "process.exit(3)"`, kind: "exit-code" }]);
  const r = runCli(["fast", "--config", cfg]);
  assert.equal(r.status, 3);
});

test("CLI: a missing npm script is reported as 'missing command'", () => {
  const cfg = makeConfig([{ name: "nope", run: "npm run nope", kind: "exit-code" }]);
  const r = runCli(["fast", "--config", cfg]);
  assert.notEqual(r.status, 0);
  assert.match(r.stdout, /missing command/);
});

test("CLI: a missing npm script is still 'missing command' under `npm run --silent`", () => {
  const cfg = makeConfig([{ name: "nope", run: "npm run nope", kind: "exit-code" }]);
  const r = runCli(["fast", "--config", cfg], { env: { ...process.env, npm_config_loglevel: "silent" } });
  assert.notEqual(r.status, 0);
  assert.match(r.stdout, /missing command/);
});

test("CLI: `loglevel=silent` in .npmrc cannot hide a missing npm script", () => {
  const cfg = makeConfig([{ name: "nope", run: "npm run nope; true", kind: "exit-code" }]);
  writeFileSync(join(dirname(cfg), ".npmrc"), "loglevel=silent\n");
  const r = runCli(["fast", "--config", cfg]);
  assert.equal(r.status, 1, r.stdout);
  assert.match(r.stdout, /missing command/);
});

test("CLI: `if-present=true` in .npmrc cannot let a missing npm script pass", () => {
  const cfg = makeConfig([{ name: "nope", run: "npm run nope", kind: "exit-code" }]);
  writeFileSync(join(dirname(cfg), ".npmrc"), "if-present=true\n");
  const r = runCli(["fast", "--config", cfg]);
  assert.equal(r.status, 1, r.stdout);
  assert.match(r.stdout, /missing command/);
});

test("CLI: stops at the first failing layer", () => {
  const cfg = makeConfig([
    { name: "first", run: `node -e "process.exit(1)"`, kind: "exit-code" },
    { name: "second", run: `node -e "require('fs').writeFileSync('second-ran', '')"`, kind: "exit-code" },
  ]);
  const r = runCli(["fast", "--config", cfg]);
  assert.equal(r.status, 1);
  assert.ok(!existsSync(join(dirname(cfg), "second-ran")), "the second layer ran");
});

test("CLI: a hung layer times out, is killed, and the run ends quickly", () => {
  const cfg = makeConfig([
    {
      name: "hang",
      run: `node -e "setTimeout(()=>{},60000)"`,
      kind: "exit-code",
      timeoutSeconds: 1,
    },
  ]);
  const start = Date.now();
  const r = runCli(["fast", "--config", cfg]);
  assert.ok(Date.now() - start < 10000, "took too long");
  assert.notEqual(r.status, 0);
  assert.match(r.stdout, /timeout/);
});

test("CLI: a bad mode exits 2", () => {
  const cfg = makeConfig([{ name: "a", run: "true", kind: "exit-code" }]);
  assert.equal(runCli(["slow", "--config", cfg]).status, 2);
});

test("CLI: ANSI-coloured child output is still parsed", () => {
  const cfg = makeConfig([
    {
      name: "colour",
      run: `node -e "console.log('\\x1b[34mℹ tests 4\\x1b[39m');console.log('ℹ fail 0')"`,
      kind: "node-test",
    },
  ]);
  const r = runCli(["fast", "--config", cfg]);
  assert.equal(r.status, 0, r.stdout);
  assert.match(r.stdout, /4 tests/);
});

test("CLI: run from a subdirectory resolves the repo root config and cwd", () => {
  const root = mkdtempSync(join(tmpdir(), "verify-root-"));
  mkdirSync(join(root, "scripts"));
  mkdirSync(join(root, "sub"));
  copyFileSync(script, join(root, "scripts", "verify.mjs"));
  writeFileSync(
    join(root, "package.json"),
    JSON.stringify({
      verify: {
        fast: [
          {
            name: "rootcheck",
            run: `node -e "process.exit(require('fs').existsSync('package.json')?0:1)"`,
            kind: "exit-code",
          },
        ],
      },
    }),
  );
  const r = runCli(["fast"], {
    script: join(realpathSync(root), "scripts", "verify.mjs"),
    cwd: join(root, "sub"),
  });
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.match(r.stdout, /verify fast: 1 layers/);
});

// ---------- false passes ----------

// Output lines as `swift test` really prints them.
const xctestRun = (executed, skipped = 0) =>
  `Test Suite 'All tests' passed at 2030-01-01 10:00:00.000.\n\t Executed ${executed} tests, with ` +
  (skipped ? `${skipped} test${skipped > 1 ? "s" : ""} skipped and ` : "") +
  "0 failures (0 unexpected) in 0.002 (0.012) seconds\n";
const swiftTestingRun = (n) => `✔ Test run with ${n} tests in 1 suite passed after 0.001 seconds.\n`;
const swiftLayer = { name: "h", run: "h", kind: "swift-test" };

test("CLI: a test-name filter in NODE_OPTIONS cannot hide a failing test", () => {
  const dir = mkdtempSync(join(tmpdir(), "verify-filter-"));
  writeFileSync(
    join(dir, "a.test.mjs"),
    'import { test } from "node:test";\ntest("boom", () => { throw new Error("boom"); });\n',
  );
  const cfg = join(dir, "package.json");
  const layer = { name: "unit", run: "node --test a.test.mjs", kind: "node-test" };
  writeFileSync(cfg, JSON.stringify({ verify: { fast: [layer] } }));
  for (const options of [
    "--test-name-pattern=matches_nothing",
    '--test-name-pattern "matches nothing"',
    "--test_name_pattern=matches_nothing",
    "--test-skip-pattern=boom",
    "--test-only",
  ]) {
    const env = { ...process.env, NODE_OPTIONS: options };
    delete env.NODE_TEST_CONTEXT;
    const r = runCli(["fast", "--config", cfg], { env });
    assert.equal(r.status, 1, `${options}\n${r.stdout}${r.stderr}`);
  }
});

test("withoutTestFilters keeps every other NODE_OPTIONS entry", () => {
  assert.equal(
    withoutTestFilters('--max-old-space-size=4096 --test-name-pattern "a b" --require "./x y.js" --test-only'),
    '--max-old-space-size=4096 --require "./x y.js"',
  );
});

test("judgeLayer: a summary without a 'fail' line is 'incomplete test summary'", () => {
  assert.equal(judgeLayer(nodeLayer, 0, "ℹ tests 3\nℹ pass 3\n").reason, "incomplete test summary");
  const second = nodeSummary(3, 3, 0) + "ℹ tests 2\nℹ pass 2\n";
  assert.equal(judgeLayer(nodeLayer, 0, second).reason, "incomplete test summary");
});

test("loadLayers: full throws when the fast or full list is missing or empty", () => {
  assert.throws(() => loadLayers({ verify: { fast: [L("a")] } }, "full"), /"full"/);
  assert.throws(() => loadLayers({ verify: { fast: [L("a")], full: [] } }, "full"), /"full"/);
  assert.throws(() => loadLayers({ verify: { full: [L("a")] } }, "full"), /"fast"/);
  assert.throws(() => loadLayers({ verify: { fast: [], full: [L("a")] } }, "full"), /"fast"/);
});

test("judgeLayer: skipped XCTest tests are 'skipped tests'", () => {
  const out = xctestRun(3, 1) + xctestRun(0);
  assert.equal(judgeLayer(swiftLayer, 0, out).reason, "skipped tests");
});

test("judgeLayer: skipped Swift Testing tests and suites are 'skipped tests'", () => {
  for (const line of [
    "➜ Test skippedNoReason() skipped.",
    '➜ Test skippedCases(_:) skipped: "cases"',
    '➜ Test "Named display" skipped: "no hardware"',
    '➜ Suite Off skipped: "whole suite"',
  ]) {
    const out = `${line}\n${swiftTestingRun(6)}`;
    assert.equal(judgeLayer(swiftLayer, 0, out).reason, "skipped tests", line);
  }
});

test("judgeLayer: a Swift test whose name mentions skipping is not a skip", () => {
  const out = '✔ Test "a skipped: frame is dropped" passed after 0.001 seconds.\n' + swiftTestingRun(1);
  assert.equal(judgeLayer(swiftLayer, 0, out).reason, "ok");
});

test("judgeLayer: a missing command is caught even when the shell exits 0", () => {
  const layer = { name: "b", run: "b", kind: "exit-code" };
  for (const line of [
    "sh: missing_command: command not found",
    "/bin/sh: line 1: missing_command: command not found",
    "sh: 1: missing_command: not found",
    "'missing_command' is not recognized as an internal or external command,\r",
    'npm error Missing script: "x"',
  ]) {
    assert.equal(judgeLayer(layer, 0, `${line}\n`).reason, "missing command", line);
  }
});

test("CLI: 'missing_command; true' fails", () => {
  const cfg = makeConfig([{ name: "m", run: "missing_command; true", kind: "exit-code" }]);
  const r = runCli(["fast", "--config", cfg]);
  assert.equal(r.status, 1, r.stdout);
  assert.match(r.stdout, /missing command/);
});

test("loadLayers throws on a whitespace-only name or run", () => {
  assert.throws(() => loadLayers({ verify: { fast: [{ name: "a", run: "  \t", kind: "exit-code" }] } }, "fast"), /run/);
  assert.throws(() => loadLayers({ verify: { fast: [{ name: " ", run: "x", kind: "exit-code" }] } }, "fast"), /name/);
});

// ---------- other runner guarantees ----------

test("judgeLayer: swift-test adds every XCTest and Swift Testing run", () => {
  const out = xctestRun(3) + xctestRun(0) + swiftTestingRun(0) + swiftTestingRun(6);
  assert.deepEqual(judgeLayer(swiftLayer, 0, out), { ok: true, count: 9, reason: "ok" });
});

test("judgeLayer: a Swift Testing run after an empty XCTest summary is not 'zero tests'", () => {
  const out = xctestRun(0) + swiftTestingRun(4);
  assert.deepEqual(judgeLayer(swiftLayer, 0, out), { ok: true, count: 4, reason: "ok" });
});

test("package.json: no layer goes through npm to find a tool", () => {
  // `npm exec` and `npx` ask the registry for a tool that isn't installed, even when told not to
  // install it. A layer runs the installed file instead.
  const pkg = JSON.parse(readFileSync(join(here, "..", "package.json"), "utf8"));
  for (const { name, run } of loadLayers(pkg, "full")) {
    assert.doesNotMatch(run, /\bnpx\b|\bnpm\b.*\bexec\b/, name);
  }
});

const PIPED_RUN = /npm run [^`\n]*\|\s*grep/g;
const keepsExitStatus = (doc) =>
  !/grep -E/.test(doc) ||
  ((doc.match(PIPED_RUN) ?? []).length > 0 &&
    [...doc.matchAll(PIPED_RUN)].every((m) => doc.slice(0, m.index).endsWith("set -o pipefail; ")));

test("AGENTS.md: a piped test run keeps the exit status of the run", () => {
  assert.ok(keepsExitStatus(readFileSync(join(here, "..", "AGENTS.md"), "utf8")));
});

test("the AGENTS.md check rejects a grep that hides the exit status", () => {
  assert.ok(!keepsExitStatus('`npm run verify | grep -E "^x"`'));
  assert.ok(!keepsExitStatus('end it with `grep -E "^x"`, after `set -o pipefail`'));
  assert.ok(keepsExitStatus('`set -o pipefail; npm run verify:full | grep -E "^x"`'));
});

test("killTree kills the process group, or the whole tree on Windows", () => {
  const calls = [];
  const fake = {
    kill: (pid, signal) => calls.push([pid, signal]),
    run: (command, args) => calls.push([command, ...args]),
  };
  killTree(123, { ...fake, platform: "darwin" });
  killTree(123, { ...fake, platform: "win32" });
  assert.deepEqual(calls, [[-123, "SIGKILL"], ["taskkill", "/pid", "123", "/t", "/f"]]);
});

test("CLI: failure output shows the last 40 log lines", () => {
  const cfg = makeConfig([
    {
      name: "long",
      run: `node -e "for (let i = 1; i <= 60; i++) console.log('line-' + i); process.exit(1)"`,
      kind: "exit-code",
    },
  ]);
  const shown = runCli(["fast", "--config", cfg]).stdout.split("\n").filter((l) => l.startsWith("line-"));
  assert.equal(shown.length, 40);
  assert.equal(shown[0], "line-21");
});

test("CLI: a timeout kills the layer's child processes too", async () => {
  const cfg = makeConfig([
    { name: "tree", run: "node parent.cjs", kind: "exit-code", timeoutSeconds: 1 },
  ]);
  const dir = dirname(cfg);
  writeFileSync(
    join(dir, "parent.cjs"),
    "const c = require('child_process').spawn(process.execPath, ['-e', 'setTimeout(() => {}, 30000)'], { stdio: 'ignore' });\n" +
      "require('fs').writeFileSync('child.pid', String(c.pid));\n" +
      "setTimeout(() => {}, 30000);\n",
  );
  assert.match(runCli(["fast", "--config", cfg]).stdout, /timeout/);
  const pid = Number(readFileSync(join(dir, "child.pid"), "utf8"));
  const alive = () => {
    try {
      process.kill(pid, 0);
      return true;
    } catch {
      return false;
    }
  };
  for (let i = 0; i < 20 && alive(); i++) await new Promise((r) => setTimeout(r, 100));
  const survived = alive();
  if (survived) process.kill(pid, "SIGKILL");
  assert.ok(!survived, "the child process outlived the timeout");
});

test("CLI: a test filter in npm's node-options cannot hide a failing test", () => {
  const dir = mkdtempSync(join(tmpdir(), "verify-npmrc-"));
  writeFileSync(
    join(dir, "a.test.mjs"),
    'import { test } from "node:test";\ntest("boom", () => { throw new Error("boom"); });\n',
  );
  const cfg = join(dir, "package.json");
  const layer = { name: "unit", run: "npm test", kind: "node-test" };
  writeFileSync(cfg, JSON.stringify({ scripts: { test: "node --test a.test.mjs" }, verify: { fast: [layer] } }));
  const filter = "--test-name-pattern=matches_nothing";
  const env = { ...process.env };
  delete env.NODE_TEST_CONTEXT;
  delete env.NODE_OPTIONS;
  delete env.npm_config_node_options;

  const fromEnv = runCli(["fast", "--config", cfg], { env: { ...env, npm_config_node_options: filter } });
  assert.equal(fromEnv.status, 1, fromEnv.stdout);

  writeFileSync(join(dir, ".npmrc"), `node-options=${filter}\n`);
  const fromFile = runCli(["fast", "--config", cfg], { env });
  assert.equal(fromFile.status, 1, fromFile.stdout);
});

test("judgeLayer: a missing file invoked by path is caught when the shell exits 0", () => {
  const layer = { name: "b", run: "b", kind: "exit-code" };
  for (const line of [
    "sh: ./missing_command: No such file or directory",
    "/bin/sh: line 1: ./node_modules/.bin/tsc: No such file or directory",
    "sh: ./tool.sh: Permission denied",
    "The system cannot find the path specified.\r",
  ]) {
    assert.equal(judgeLayer(layer, 0, `${line}\n`).reason, "missing command", line);
  }
  assert.equal(judgeLayer(layer, 0, "cat: ./optional: No such file or directory\n").reason, "ok");
});

test("judgeLayer: a cancelled test is 'cancelled tests'", () => {
  const out = "ℹ tests 1\nℹ pass 0\nℹ fail 0\nℹ cancelled 1\nℹ skipped 0\n";
  assert.equal(judgeLayer(nodeLayer, 0, out).reason, "cancelled tests");
});

test("killTree reports a taskkill that failed", () => {
  const win = (result) => killTree(123, { platform: "win32", run: () => result });
  assert.equal(win({ status: 0 }), true);
  assert.equal(win({ status: 1 }), false);
  assert.equal(win({ status: null, error: new Error("ENOENT") }), false);
});

test("runLayer ends even when the process tree cannot be killed", { timeout: 10000 }, async () => {
  const dir = mkdtempSync(join(tmpdir(), "verify-stuck-"));
  await assertEndsDespite(dir, () => false);
});

test("runLayer ends even when killing the process tree throws", { timeout: 10000 }, async () => {
  const dir = mkdtempSync(join(tmpdir(), "verify-eperm-"));
  await assertEndsDespite(dir, () => {
    throw Object.assign(new Error("not permitted"), { code: "EPERM" });
  });
});

/** Runs a hung layer whose kill does not work, then cleans the process up. */
async function assertEndsDespite(dir, failingKill) {
  const layer = { name: "stuck", run: 'node -e "setTimeout(()=>{},30000)"', kind: "exit-code", timeoutSeconds: 1 };
  let pid;
  const kill = (p) => {
    pid = p;
    return failingKill();
  };
  const start = Date.now();
  const result = await runLayer(layer, dir, join(dir, "log"), { kill });
  try {
    process.kill(process.platform === "win32" ? pid : -pid, "SIGKILL");
  } catch {
    // already gone
  }
  assert.ok(pid, "the injected kill was not used");
  assert.equal(result.timedOut, true);
  assert.ok(Date.now() - start < 8000, "waited for the process to end by itself");
}

test("withoutTestFilters drops every test-runner option, however it is written", () => {
  for (const option of [
    "--test-rerun-failures=state.json",
    "--test-rerun-failures state.json",
    '"--test-name-\\pattern=x"',
    '"--test-name-patter\\n=x"',
    "--test-reporter=dot",
  ]) {
    assert.equal(withoutTestFilters(`--no-warnings ${option} --trace-warnings`), "--no-warnings --trace-warnings", option);
  }
  assert.equal(withoutTestFilters("--test-only --no-warnings"), "--no-warnings");
});

test("CLI: an upper-case NPM_CONFIG_NODE_OPTIONS cannot hide a failing test", () => {
  const dir = mkdtempSync(join(tmpdir(), "verify-upper-"));
  writeFileSync(
    join(dir, "a.test.mjs"),
    'import { test } from "node:test";\ntest("boom", () => { throw new Error("boom"); });\n',
  );
  const cfg = join(dir, "package.json");
  const layer = { name: "unit", run: "npm test", kind: "node-test" };
  writeFileSync(cfg, JSON.stringify({ scripts: { test: "node --test a.test.mjs" }, verify: { fast: [layer] } }));
  const env = { ...process.env, NPM_CONFIG_NODE_OPTIONS: "--test-name-pattern=matches_nothing" };
  delete env.NODE_TEST_CONTEXT;
  delete env.NODE_OPTIONS;
  delete env.npm_config_node_options;
  const r = runCli(["fast", "--config", cfg], { env });
  assert.equal(r.status, 1, r.stdout);
});

test("judgeLayer: a missing command is caught behind a prefix or through env", () => {
  const layer = { name: "b", run: "b", kind: "exit-code" };
  for (const line of [
    "checking: /bin/sh: missing_command: command not found",
    "Running checks... sh: ./missing_command: No such file or directory",
    "env: missing_command: No such file or directory",
  ]) {
    assert.equal(judgeLayer(layer, 0, `${line}\n`).reason, "missing command", line);
  }
  const named = "✔ reports 'sh: x: command not found' (0.04ms)\n";
  assert.equal(judgeLayer(layer, 0, named).reason, "ok");
});

test("judgeLayer: each summary needs its own 'fail' line", () => {
  const out = "ℹ tests 2\nℹ pass 2\nℹ fail 0\nℹ fail 0\nℹ tests 3\nℹ pass 3\n";
  assert.equal(judgeLayer(nodeLayer, 0, out).reason, "incomplete test summary");
});

test("judgeLayer: an XCTest skip counts even without the suite headers", () => {
  const out =
    "Executed 2 tests, with 1 test skipped and 0 failures\nExecuted 1 test, with 0 failures\n";
  assert.equal(judgeLayer(swiftLayer, 0, out).reason, "skipped tests");
});
