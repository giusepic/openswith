#!/usr/bin/env node
// Verify runner: runs the layers listed in package.json ("verify" block), in order, and fails
// loudly on a failing, missing, silent (zero tests) or hung layer. Node built-ins only.
// Identical in every repo: change it in all of them in the same piece of work.
//
//   node scripts/verify.mjs <fast|full> [--config <path-to-package.json>]

import { spawn, spawnSync } from "node:child_process";
import { mkdtempSync, openSync, closeSync, readFileSync, realpathSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const KINDS = ["node-test", "swift-test", "exit-code"];
const DEFAULT_TIMEOUT_SECONDS = 600;
const FAILURE_TAIL_LINES = 40;

const ANSI = /\x1b\[[0-9;]*[A-Za-z]/g;
const stripAnsi = (text) => text.replace(ANSI, "");

/** Sums every `ℹ tests N` / `ℹ pass N` / `ℹ fail N` line (several node --test runs add up). */
export function parseNodeTestSummary(text) {
  const clean = stripAnsi(text);
  const sum = (key) =>
    [...clean.matchAll(new RegExp(`^ℹ ${key} (\\d+)`, "gm"))].reduce((n, m) => n + Number(m[1]), 0);
  const blocks = [...clean.matchAll(/^ℹ tests (\d+)/gm)].length;
  return { tests: sum("tests"), pass: sum("pass"), fail: sum("fail"), skipped: sum("skipped"), cancelled: sum("cancelled"), blocks };
}

/**
 * Adds up every run in `swift test` output: XCTest and Swift Testing each print their own summary,
 * once per test product, and one of the two is often empty.
 */
export function parseSwiftTestSummary(text) {
  const clean = stripAnsi(text);
  const executed =
    "Executed (\\d+) tests?, with (?:(\\d+) tests? skipped and )?(\\d+) failures?";
  // Suites print their own "Executed" line too; only the one closing a whole run counts.
  let xc = [...clean.matchAll(
    new RegExp(`Test Suite '(?:All|Selected) tests' (?:passed|failed).*\\r?\\n\\s*${executed}`, "g"),
  )];
  if (xc.length === 0) xc = [...clean.matchAll(new RegExp(executed, "g"))].slice(-1);
  const st = [...clean.matchAll(/Test run with (\d+) tests?.*?(passed|failed)/g)];
  if (xc.length === 0 && st.length === 0) return null;

  // Swift Testing reports a skip on its own line and still counts the test in the run total.
  const stSkipped = [
    ...clean.matchAll(/^\S+ (?:Test|Suite) (?:"(?:\\.|[^"\\])*"|[^"\s]\S*) skipped(?:\.\r?$|: )/gm),
  ].length;
  const sum = (matches, value) => matches.reduce((n, m) => n + value(m), 0);
  return {
    tests: sum(xc, (m) => Number(m[1])) + sum(st, (m) => Number(m[1])),
    failures: sum(xc, (m) => Number(m[3])) + sum(st, (m) => (m[2] === "passed" ? 0 : 1)),
    // Every "Executed" line is searched: a skip must not get lost with a line that isn't counted.
    skipped: sum([...clean.matchAll(new RegExp(executed, "g"))], (m) => Number(m[2] ?? 0)) + stSkipped,
  };
}

// Real npm and shell error lines only. Anchored so a passing test whose *name* mentions a missing
// command (the runner's own tests do) cannot mask a genuine failure.
const MISSING_COMMAND = /^npm (?:error|ERR!) [Mm]issing script:|: command not found$/m;

// A layer can swallow the failure (`nope; true`), so exit 0 is checked too. Stricter than the
// pattern above: the line must end as the shell's own message does, and may have other output
// before it. This reads messages, so a layer that hides them (`nope 2>/dev/null; true`) passes.
const SHELL = String.raw`\b(?:ba|da)?sh: (?:(?:line )?\d+: )?`;
const MISSING_COMMAND_AT_EXIT_0 = new RegExp(
  [
    String.raw`^npm (?:error|ERR!) [Mm]issing script:`,
    String.raw`${SHELL}.+: (?:command )?not found\r?$`,
    String.raw`${SHELL}[^:\n]*\/[^:\n]*: (?:No such file or directory|Permission denied)\r?$`,
    String.raw`^env: .+: No such file or directory\r?$`,
    String.raw`^'.+' is not recognized as an internal or external command`,
    String.raw`^The system cannot find the path specified\.`,
  ].join("|"),
  "m",
);

/**
 * NODE_OPTIONS without any test-runner option. One inherited from the environment can filter tests
 * out, or replay an earlier pass, and still report success. Everything else is kept as written.
 */
export function withoutTestFilters(options) {
  const words = options.match(/(?:[^\s"]|"(?:\\.|[^"\\])*")+/g) ?? [];
  const kept = [];
  for (let i = 0; i < words.length; i++) {
    // Inside quotes node reads a backslash as "take the next character".
    const word = words[i].replace(/"((?:\\.|[^"\\])*)"/g, (_, inner) => inner.replace(/\\(.)/g, "$1"));
    const flag = word.split("=")[0].replaceAll("_", "-"); // node accepts either spelling
    if (!flag.startsWith("--test")) kept.push(words[i]);
    else if (!word.includes("=") && words[i + 1] && !words[i + 1].startsWith("-")) i++; // its value
  }
  return kept.join(" ");
}

/** Decides whether a finished layer counts as success, and why not. */
export function judgeLayer(layer, exitCode, output) {
  const fail = (reason) => ({ ok: false, count: null, reason });
  if (exitCode === null) return fail("killed");
  if (exitCode === 127 || (exitCode !== 0 && MISSING_COMMAND.test(output))) {
    return fail("missing command");
  }
  if (exitCode !== 0) return fail(`exit ${exitCode}`);
  if (MISSING_COMMAND_AT_EXIT_0.test(stripAnsi(output))) return fail("missing command");

  if (layer.kind === "exit-code") return { ok: true, count: null, reason: "ok" };

  if (layer.kind === "node-test") {
    const s = parseNodeTestSummary(output);
    if (s.blocks === 0) return fail("no test summary");
    // Every run that reports a test count must also say how many failed.
    const runs = stripAnsi(output).split(/^(?=ℹ tests \d)/m).filter((part) => part.startsWith("ℹ tests "));
    if (!runs.every((run) => /^ℹ fail \d+/m.test(run))) {
      return fail("incomplete test summary");
    }
    if (s.tests === 0) return fail("zero tests");
    if (s.fail > 0) return fail("failures reported");
    // A test that hit its own timeout is counted here, not under `fail`.
    if (s.cancelled > 0) return fail("cancelled tests");
    // A skipped test did not run: a guard that trips (a moved file, a missing browser) must not
    // read as a pass. Node counts skipped tests inside `tests N`.
    if (s.skipped > 0) return fail("skipped tests");
    return { ok: true, count: s.tests, reason: "ok" };
  }

  if (layer.kind === "swift-test") {
    const s = parseSwiftTestSummary(output);
    if (s === null) return fail("no test summary");
    if (s.tests === 0) return fail("zero tests");
    if (s.failures > 0) return fail("failures reported");
    if (s.skipped > 0) return fail("skipped tests");
    return { ok: true, count: s.tests, reason: "ok" };
  }

  return fail("unknown kind");
}

/** Reads the layer list for a mode out of a parsed package.json. `full` = fast + full. */
export function loadLayers(pkg, mode) {
  if (mode !== "fast" && mode !== "full") {
    throw new Error(`unknown mode "${mode}" (expected fast or full)`);
  }
  const block = pkg?.verify;
  if (!block || typeof block !== "object") {
    throw new Error('package.json has no "verify" block');
  }
  const layers = [];
  for (const list of mode === "full" ? ["fast", "full"] : ["fast"]) {
    if (!Array.isArray(block[list]) || block[list].length === 0) {
      throw new Error(`the "${list}" layer list is missing or empty`);
    }
    layers.push(...block[list]);
  }

  const seen = new Set();
  for (const layer of layers) {
    if (typeof layer?.name !== "string" || layer.name.trim() === "") {
      throw new Error("a layer is missing its name");
    }
    if (typeof layer.run !== "string" || layer.run.trim() === "") {
      throw new Error(`layer "${layer.name}" is missing its run command`);
    }
    if (!KINDS.includes(layer.kind)) {
      throw new Error(`layer "${layer.name}" has an unknown kind "${layer.kind}"`);
    }
    if (seen.has(layer.name)) throw new Error(`duplicate layer name "${layer.name}"`);
    seen.add(layer.name);
  }
  return layers;
}

// ---------- CLI ----------

/** Kills a layer and everything it started. Windows has no process groups to signal. */
export function killTree(pid, { platform = process.platform, kill = process.kill, run = spawnSync } = {}) {
  if (platform !== "win32") {
    kill(-pid, "SIGKILL");
    return true;
  }
  const result = run("taskkill", ["/pid", String(pid), "/t", "/f"]);
  return !result.error && result.status === 0;
}

/** The environment of a layer: the caller's, without test filters. */
function layerEnv() {
  const env = { ...process.env, FORCE_COLOR: "0", NO_COLOR: "1" };
  // npm's own node-options (environment or .npmrc) replaces NODE_OPTIONS in every nested npm, so
  // both are set. A single space overrides an .npmrc without adding any option.
  // npm reads its variables in any case, so every spelling has to go.
  let fromNpm = "";
  for (const key of Object.keys(env).filter((k) => k.toLowerCase() === "npm_config_node_options")) {
    fromNpm ||= env[key].trim();
    delete env[key];
  }
  // A missing npm script must fail and say so. `npm run --silent` or an .npmrc can hide the message,
  // and `if-present=true` turns it into a pass. Deleting a variable would leave the .npmrc in charge,
  // so both are set.
  const forced = { npm_config_loglevel: "notice", npm_config_if_present: "false" };
  for (const key of Object.keys(env)) if (key.toLowerCase() in forced) delete env[key];
  Object.assign(env, forced);
  const options = withoutTestFilters(fromNpm || env.NODE_OPTIONS || "");
  env.NODE_OPTIONS = options;
  env.npm_config_node_options = options || " ";
  return env;
}

export function runLayer(layer, cwd, logPath, { kill = killTree } = {}) {
  const env = layerEnv();
  return new Promise((resolve) => {
    const fd = openSync(logPath, "w");
    const child = spawn(layer.run, {
      shell: true,
      cwd,
      detached: true,
      stdio: ["ignore", fd, fd],
      env,
    });
    let timedOut = false;
    const seconds = layer.timeoutSeconds ?? DEFAULT_TIMEOUT_SECONDS;
    const timer = setTimeout(() => {
      timedOut = true;
      let killed = true;
      try {
        killed = kill(child.pid);
      } catch (error) {
        killed = error.code === "ESRCH"; // already gone, so "close" is on its way
      }
      if (killed === false) {
        console.error(`verify: could not kill the process tree of "${layer.name}" (pid ${child.pid})`);
        child.kill("SIGKILL");
        child.unref();
        done(null);
      }
    }, seconds * 1000);
    let finished = false;
    const done = (exitCode) => {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      closeSync(fd);
      resolve({ exitCode, timedOut });
    };
    child.on("error", () => done(127));
    child.on("close", (code) => done(code));
  });
}

function usage(message) {
  if (message) console.error(message);
  console.error("usage: node scripts/verify.mjs <fast|full> [--config <path>]");
  process.exit(2);
}

async function main(argv) {
  const mode = argv[0];
  if (mode !== "fast" && mode !== "full") usage(`unknown mode "${mode ?? ""}"`);

  let configPath = join(dirname(dirname(fileURLToPath(import.meta.url))), "package.json");
  const i = argv.indexOf("--config");
  if (i !== -1) {
    if (!argv[i + 1]) usage("--config needs a path");
    configPath = argv[i + 1];
  }

  let layers;
  try {
    layers = loadLayers(JSON.parse(readFileSync(configPath, "utf8")), mode);
  } catch (error) {
    console.error(`verify: ${error.message}`);
    process.exit(2);
  }

  const cwd = dirname(realpathSync(configPath));
  const logDir = mkdtempSync(join(tmpdir(), "verify-"));
  const started = Date.now();
  let totalTests = 0;

  for (const [index, layer] of layers.entries()) {
    const logPath = join(logDir, `${String(index + 1).padStart(2, "0")}-${layer.name}.log`);
    const layerStart = Date.now();
    const { exitCode, timedOut } = await runLayer(layer, cwd, logPath);
    const output = readFileSync(logPath, "utf8");
    const verdict = timedOut
      ? { ok: false, count: null, reason: "timeout" }
      : judgeLayer(layer, exitCode, output);
    const secs = ((Date.now() - layerStart) / 1000).toFixed(1);

    if (!verdict.ok) {
      console.log(`✗ ${layer.name}  ${verdict.reason}  ${secs}s`);
      const lines = stripAnsi(output).replace(/\r?\n$/, "").split("\n");
      console.log(lines.slice(-FAILURE_TAIL_LINES).join("\n"));
      console.log(`log: ${logPath}`);
      process.exit(exitCode ? exitCode : 1);
    }

    totalTests += verdict.count ?? 0;
    const shown = verdict.count === null ? "-" : `${verdict.count} tests`;
    console.log(`✓ ${layer.name}  ${shown}  ${secs}s`);
  }

  const total = ((Date.now() - started) / 1000).toFixed(1);
  console.log(
    `verify ${mode}: ${layers.length} layers, ${totalTests} tests, ${total}s · logs: ${logDir}`,
  );
}

const entry = process.argv[1] ? realpathSync(process.argv[1]) : "";
if (entry === fileURLToPath(import.meta.url)) {
  await main(process.argv.slice(2));
}
