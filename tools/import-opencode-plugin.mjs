#!/usr/bin/env node
// Imports data only from the approved Maggy OpenCode plugin release.
import { lstat, mkdir, mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(fileURLToPath(new URL("..", import.meta.url)));
const SOURCE_REPO = "xavieroyj/maggy-opencode-plugin";
const SOURCE_PATH = "plugins/opencode-plugin";
const DEST_NAME = "opencode-plugin";
const REF_FILE = join(ROOT, "tools/maggy-opencode-plugin.ref");

function fail(message) {
  console.error(`import-opencode-plugin: ${message}`);
  process.exit(1);
}

async function copyData(source, destination) {
  const manifest = await readFile(join(source, "manifest.json"));
  JSON.parse(manifest);
  const samplesSource = join(source, "samples");
  const entries = await readdir(samplesSource, { withFileTypes: true });
  const names = entries.filter((entry) => entry.isFile() && /^[A-Za-z0-9][A-Za-z0-9._-]*\.json$/.test(entry.name))
    .map((entry) => entry.name).sort();
  if (!names.includes("settings.json") || !names.some((name) => name.endsWith(".response.json")) && !names.some((name) => name.endsWith(".post.json"))) {
    fail("source must include settings.json and at least one JSON sample response");
  }
  const samples = [];
  for (const name of names) {
    const bytes = await readFile(join(samplesSource, name));
    JSON.parse(bytes);
    samples.push([name, bytes]);
  }
  await mkdir(destination);
  await mkdir(join(destination, "samples"));
  await writeFile(join(destination, "manifest.json"), manifest);
  for (const [name, bytes] of samples) await writeFile(join(destination, "samples", name), bytes);
  console.log(`Imported manifest and ${samples.length} sample JSON files into ${destination}`);
}

const args = process.argv.slice(2);
const localIndex = args.indexOf("--source");
const sourceArg = localIndex === -1 ? null : args[localIndex + 1];
const destinationArg = args.find((arg) => !arg.startsWith("--") && arg !== sourceArg);
if (!destinationArg) fail("usage: node tools/import-opencode-plugin.mjs <staging-plugins-dir> [--source <local-plugin-dir>]");
const destination = join(resolve(destinationArg), DEST_NAME);
try {
  await lstat(destination);
  fail(`destination already exists: ${destination}`);
} catch (error) {
  if (error.code !== "ENOENT") throw error;
}

if (sourceArg) {
  await copyData(resolve(sourceArg), destination);
} else {
  let ref = (await readFile(REF_FILE, "utf8")).trim();
  if (!/^[0-9a-f]{40}$/.test(ref)) {
    fail(`${REF_FILE} must contain the approved release's immutable 40-character commit SHA; replace the provisional placeholder before commit`);
  }
  const headers = { Accept: "application/vnd.github+json", "User-Agent": "maggy-plugin-registry-importer" };
  const commitResponse = await fetch(`https://api.github.com/repos/${SOURCE_REPO}/git/commits/${ref}`, { headers });
  if (!commitResponse.ok) fail(`GitHub commit request failed (${commitResponse.status})`);
  const commit = await commitResponse.json();
  if (commit.sha !== ref || !/^[0-9a-f]{40}$/.test(commit.tree?.sha ?? "")) fail(`GitHub returned an unexpected commit for pinned SHA ${ref}`);
  const treeResponse = await fetch(`https://api.github.com/repos/${SOURCE_REPO}/git/trees/${commit.tree.sha}?recursive=1`, { headers });
  if (!treeResponse.ok) fail(`GitHub tree request failed (${treeResponse.status})`);
  const tree = await treeResponse.json();
  if (tree.sha !== commit.tree.sha || !Array.isArray(tree.tree)) fail(`GitHub returned an unexpected tree for pinned commit ${ref}`);
  const files = tree.tree.filter((item) => item.type === "blob" &&
    (item.path === `${SOURCE_PATH}/manifest.json` || (new RegExp(`^${SOURCE_PATH}/samples/[A-Za-z0-9][A-Za-z0-9._-]*\\.json$`).test(item.path)))
  ).map((item) => item.path).sort();
  if (!files.includes(`${SOURCE_PATH}/manifest.json`)) fail("pinned source has no expected manifest.json");
  const base = `https://raw.githubusercontent.com/${SOURCE_REPO}/${ref}/`;
  const tempRoot = await mkdtemp(join(tmpdir(), "maggy-opencode-plugin-"));
  try {
    await mkdir(join(tempRoot, "samples"));
    for (const path of files) {
      const download = await fetch(base + path);
      if (!download.ok) fail(`failed to fetch ${path} (${download.status})`);
      const bytes = Buffer.from(await download.arrayBuffer());
      const relative = path.slice(SOURCE_PATH.length + 1);
      await writeFile(join(tempRoot, relative), bytes, { flag: "wx" });
    }
    await copyData(tempRoot, destination);
  } finally {
    await rm(tempRoot, { recursive: true, force: true });
  }
}
