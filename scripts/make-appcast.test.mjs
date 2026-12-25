// The update feed script, run against a throwaway app and key. Needs Sparkle's tools: `swift build`.

import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { generateKeyPairSync, verify } from "node:crypto";
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const SCRIPT = fileURLToPath(new URL("make-appcast.sh", import.meta.url));
const base64 = (base64url) => Buffer.from(base64url, "base64url").toString("base64");

function newKey() {
  const { publicKey, privateKey } = generateKeyPairSync("ed25519");
  const jwk = privateKey.export({ format: "jwk" });
  return { publicKey, publicText: base64(jwk.x), privateText: base64(jwk.d) };
}

function run(command, args) {
  const result = spawnSync(command, args, { encoding: "utf8" });
  assert.equal(result.status, 0, `${command}: ${result.stderr}`);
}

/** A signed, zipped app of version 9.8.7, its key file and release notes, in a temporary folder. */
function fixture(t) {
  const dir = mkdtempSync(join(tmpdir(), "appcast-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));

  const key = newKey();
  const app = join(dir, "OpensWith.app");
  mkdirSync(join(app, "Contents", "MacOS"), { recursive: true });
  copyFileSync("/usr/bin/true", join(app, "Contents", "MacOS", "OpensWith"));
  const entries = {
    CFBundleExecutable: "OpensWith",
    CFBundleIdentifier: "com.example.OpensWithTest",
    CFBundlePackageType: "APPL",
    CFBundleShortVersionString: "9.8.7",
    CFBundleVersion: "9.8.7",
    LSMinimumSystemVersion: "13.0",
    SUPublicEDKey: key.publicText,
  };
  writeFileSync(
    join(app, "Contents", "Info.plist"),
    `<?xml version="1.0" encoding="UTF-8"?>\n<plist version="1.0"><dict>` +
      Object.entries(entries).map(([k, v]) => `<key>${k}</key><string>${v}</string>`).join("") +
      `</dict></plist>\n`,
  );
  run("codesign", ["--force", "--sign", "-", app]);

  const zip = join(dir, "release.zip");
  run("ditto", ["-c", "-k", "--keepParent", app, zip]);
  const notes = join(dir, "notes.md");
  writeFileSync(notes, "- Fixes the frobnicator.\n");
  const keyFile = join(dir, "key");
  writeFileSync(keyFile, key.privateText);

  return { dir, key, zip, notes, keyFile, feed: join(dir, "appcast.xml") };
}

function makeAppcast({ zip, notes, keyFile, feed }, version = "9.8.7") {
  return spawnSync(SCRIPT, [zip, version, notes, feed], {
    encoding: "utf8",
    env: { ...process.env, OPENSWITH_ED_KEY_FILE: keyFile },
  });
}

test("writes a signed feed for the release", (t) => {
  const release = fixture(t);
  const result = makeAppcast(release);
  assert.equal(result.status, 0, result.stderr);

  const feed = readFileSync(release.feed, "utf8");
  assert.match(feed, /<sparkle:version>9\.8\.7<\/sparkle:version>/);
  assert.ok(feed.includes('url="https://github.com/giusepic/openswith/releases/download/v9.8.7/OpensWith.zip"'));
  assert.ok(feed.includes("Fixes the frobnicator."));
  const signature = feed.match(/sparkle:edSignature="([^"]+)"/);
  assert.ok(signature, "the feed has no signature");
  assert.ok(verify(null, readFileSync(release.zip), release.key.publicKey, Buffer.from(signature[1], "base64")));
});

function assertRefused(release, result, reason) {
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, reason);
  assert.equal(existsSync(release.feed), false, "a feed was written");
}

test("refuses a zip of another version", (t) => {
  const release = fixture(t);
  assertRefused(release, makeAppcast(release, "9.8.6"), /not for version 9\.8\.6/);
});

test("refuses a key that does not match the app", (t) => {
  const release = fixture(t);
  writeFileSync(release.keyFile, newKey().privateText);
  assertRefused(release, makeAppcast(release), /no signature/);
});

// The notes are copied into the feed, so their text must not pass for the feed's own fields.
test("refuses a wrong key when the notes mention a signature", (t) => {
  const release = fixture(t);
  writeFileSync(release.keyFile, newKey().privateText);
  writeFileSync(release.notes, 'The feed now has sparkle:edSignature="example".\n');
  assertRefused(release, makeAppcast(release), /no signature/);
});

test("refuses another version when the notes mention the requested one", (t) => {
  const release = fixture(t);
  writeFileSync(
    release.notes,
    "<sparkle:version>9.8.6</sparkle:version>\n" +
      'url="https://github.com/giusepic/openswith/releases/download/v9.8.6/OpensWith.zip"\n',
  );
  assertRefused(release, makeAppcast(release, "9.8.6"), /not for version 9\.8\.6/);
});

// Notes that can't be embedded become a second download for the app (ADR 0010).
test("refuses notes that would not be embedded in the feed", (t) => {
  const release = fixture(t);
  writeFileSync(release.notes, Buffer.from([0x2d, 0x20, 0xff, 0x0a]));
  assertRefused(release, makeAppcast(release), /notes are not embedded/);
});

test("refuses a missing notes file", (t) => {
  const release = fixture(t);
  rmSync(release.notes);
  assertRefused(release, makeAppcast(release), /no such notes file/);
});
