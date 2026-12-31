#!/usr/bin/env node
import { execFileSync } from "node:child_process";
import { extname } from "node:path";
import { pathToFileURL } from "node:url";

const PATCH = "changes.patch";
const SLASH = new Set([".js", ".mjs", ".cjs", ".jsx", ".ts", ".tsx", ".mts", ".cts", ".css"]);
const HASH = new Set([".sh", ".yml", ".yaml"]);
const ALLOWED =
  /^!|eslint|oxlint|prettier-ignore|@ts-|@license|SPDX-|copyright|shellcheck|vite-ignore|@vitest-environment/i;
const POINTER = /^(see:?\s+)?(https?:\/\/\S+|docs\/adr\/\S+|#\d+)\s*$/i;

const styleOf = (file) => {
  const extension = extname(file);
  if (SLASH.has(extension)) return "slash";
  return HASH.has(extension) ? "hash" : null;
};

const outsideQuotes = (text) =>
  ["'", '"', "`"].every((quote) => (text.split(quote).length - 1) % 2 === 0);

function commentText(line, style) {
  const text = line.trim();
  if (style === "hash") {
    if (text.startsWith("#")) return text.slice(1).trim();
    const trailing = /^(.*?\S)\s+#\s(.*)$/.exec(text);
    return trailing && outsideQuotes(trailing[1]) ? trailing[2] : null;
  }
  const whole = /^(?:\/\/|\{?\/\*+|\*(?=\s+\S))(.*?)(?:\*\/\s*\}?)?$/.exec(text);
  if (whole) return whole[1].trim();
  const trailing = /^(.*?\S)\s+(?:\/\/\s|\/\*)(.*)$/.exec(text);
  return trailing && outsideQuotes(trailing[1]) ? trailing[2].trim() : null;
}

export function commentsIn(lines, file) {
  const style = styleOf(file);
  if (style === null) return [];
  return lines.filter((line) => {
    const text = commentText(line, style);
    return text && !ALLOWED.test(text) && !POINTER.test(text);
  });
}

export function without(lines, known) {
  const left = new Map();
  for (const line of known) left.set(line.trim(), (left.get(line.trim()) ?? 0) + 1);
  return lines.filter((line) => {
    const count = left.get(line.trim()) ?? 0;
    left.set(line.trim(), count - 1);
    return count <= 0;
  });
}

export function patchComments(patch) {
  return patch.split(/^diff --git /m).flatMap((section) => {
    const file = /^\+\+\+ b\/(.+)$/m.exec(section)?.[1];
    if (!file) return [];
    const changed = section.slice(section.indexOf("\n@@")).split("\n");
    const starting = (sign) =>
      commentsIn(
        changed.filter((line) => line.startsWith(sign)).map((line) => line.slice(1)),
        file,
      );
    return without(starting("+"), starting("-"));
  });
}

const git = (...args) =>
  execFileSync("git", args, {
    encoding: "utf8",
    maxBuffer: 64 << 20,
    stdio: ["ignore", "pipe", "pipe"],
  });

function commentsAt(commit) {
  return git("ls-tree", "-r", "--name-only", "-z", commit)
    .split("\0")
    .filter((file) => file === PATCH || styleOf(file) !== null)
    .flatMap((file) => {
      const content = git("show", `${commit}:${file}`);
      return file === PATCH ? patchComments(content) : commentsIn(content.split("\n"), file);
    });
}

function resolveBase(requested) {
  const isAncestor = (commit) => {
    try {
      git("merge-base", "--is-ancestor", commit, "HEAD");
      return true;
    } catch {
      return false;
    }
  };
  if (requested && !/^0+$/.test(requested) && isAncestor(requested)) return requested;
  const shared = git("merge-base", "HEAD", "origin/main").trim();
  return shared === git("rev-parse", "HEAD").trim() ? "HEAD^" : shared;
}

function main() {
  const base = git("rev-parse", resolveBase(process.argv[2])).trim();
  const added = without(commentsAt("HEAD"), commentsAt(base));
  if (added.length === 0) {
    console.log(`No new comments since ${base.slice(0, 7)}.`);
    return;
  }
  console.error(`${added.length} new comment line(s) since ${base.slice(0, 7)}:`);
  for (const line of added) console.error(`  ${line.trim()}`);
  console.error("Say the reason with a clearer name, a type or a test instead.");
  process.exitCode = 1;
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) main();
