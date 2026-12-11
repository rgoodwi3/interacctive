// Leak scan of the public ma/tutor/ files (the Jillian D'Orr tutoring desk).
// Always: no INSTRUCTOR, no G, D or R codes, no wording from the other course's help desk, and no Problem
// Solvers directory names (checked against salted hashes, so the names never appear in this public file).
// With PRIVATE_DIR set to the private tutor folder for this course (staff-chat/tutor-1102), it also checks that no 8-word run from those
// files appears in a public file. Optional: SYLLABUS_DOCX (the course syllabus .docx) adds the syllabus text;
// PRIVATE_EXTRA (folders separated by the OS path delimiter) adds more private folders; COMPANY_MAP (the course
// map that lists the directory) confirms the name hashes below. Review files are skipped.
// Public-by-design text is removed from both sides before comparing: the starter questions, the "Need help now?"
// sentences and any element marked data-public-quote (a sentence the page repeats from the syllabus on purpose).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, existsSync, statSync } from "node:fs";
import { join, delimiter } from "node:path";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { MA } from "./tutor-harness.mjs";

const PAGE = ["tutor/index.html", "tutor/tutor.js", "tutor/tutor.css"].map((f) => join(MA, f));
const PUBLIC = [...PAGE, ...["tests/tutor-leak.test.mjs", "tests/tutor-harness.mjs", "tests/tutor.test.mjs", "tests/package.json"].map((f) => join(MA, f))];
const words = (t) => t.toLowerCase().replace(/<[^>]+>/g, " ").match(/[a-z0-9']+/g) || [];
const NAMES = new Set(["nora", "feldman", "jillian", "d'orr", "d’orr"]);
const shingles = (t, n = 8) => { const w = words(t), s = new Set(); for (let i = 0; i + n <= w.length; i++) { const run = w.slice(i, i + n); if (!run.every((x) => NAMES.has(x))) s.add(run.join(" ")); } return s; };

// sha256("ps:" + token), first 16 hex, for each directory full name and each of its words (lowercase).
const DIRECTORY = new Set(["04bd9dd83c3c9907", "06c420edbf9585f7", "09e2e336b8a5cf0d", "16c90d43d1257b7d", "1c6f398a82e0bf9c", "250305886fa73202", "25deea40cceba512", "262d122ad14e3562", "3a19a6e59878651d", "3c13876a214f739f", "3e722812f11c6c66", "44130fb4f4a0d054", "51c06216d35fb860", "52918bfd91a95907", "5aeabfe6222f45ba", "683b8bcb5f013c29", "7b1789660df2ef1a", "801db2b1c5b5f894", "84052cdd4a1e3cf4", "89a72e2bc27a61f8", "8a0a5f3d5a9daa0d", "9073572babd274b5", "9700401172bbca28", "a28caffe5002299d", "a399ef35908f5de8", "a98c16be27e1be99", "b58619628d672fec", "c18fd0fd7de04498", "c3b7b455c1436315", "c67588b468213799", "c6e5ccf4f83c750b", "ca94b80dbabe83ac", "d6e116074b6dc6a5", "dd63ba45a7b75e98", "e0caeec78a67d328", "e7293dbf4cb74daa", "f401f41d6bc4a061", "f9d520781a068be1", "fa6dd083af71070e"]);
const h = (t) => createHash("sha256").update("ps:" + t).digest("hex").slice(0, 16);

test("no INSTRUCTOR, no G, D or R codes, no Lab Q3 in the page files", () => {
  for (const f of PAGE) {
    const t = readFileSync(f, "utf8");
    assert.doesNotMatch(t, /INSTRUCTOR/, f);
    assert.doesNotMatch(t, /\b[GDR]\d{1,2}\b/, f);
    assert.doesNotMatch(t, /\bQ3\b/, f);
  }
});

test("no wording from the other course's help desk in the page files", () => {
  for (const f of PAGE) {
    const t = readFileSync(f, "utf8");
    for (const bad of [/Trailhead/i, /ACCT\s*2250/i, /\b2250\b/, /\b6641\b/, /NetSuite/i, /\bMarcus\b/i, /Payroll Coordinator/i, /Accounting Information Systems/i, /\bais\//i])
      assert.doesNotMatch(t, bad, f + " contains " + bad);
  }
});

test("no Problem Solvers directory names in the page files", () => {
  for (const f of PAGE) {
    const w = words(readFileSync(f, "utf8"));
    for (let i = 0; i < w.length; i++) {
      assert.ok(!DIRECTORY.has(h(w[i])), f + ": a directory name appears (word " + i + ")");
      if (i + 1 < w.length) assert.ok(!DIRECTORY.has(h(w[i] + " " + w[i + 1])), f + ": a directory name appears (words " + i + "-" + (i + 1) + ")");
    }
  }
});

test("the directory name hashes match the course map", { skip: !process.env.COMPANY_MAP && "set COMPANY_MAP to run" }, () => {
  const src = readFileSync(process.env.COMPANY_MAP, "utf8");
  const block = (src.match(/COMPANY_PEOPLE = \[([\s\S]*?)\n\]/) || [])[1] || "";
  const names = [...block.matchAll(/\(\s*"([^"]+)"/g)].map((m) => m[1].toLowerCase());
  assert.equal(names.length, 13);
  const toks = new Set(names.flatMap((n) => [n, ...n.split(" ")]));
  assert.deepEqual([...toks].map(h).sort(), [...DIRECTORY].sort());
});

test("no instructor-file or syllabus text in public files", { skip: !process.env.PRIVATE_DIR && "set PRIVATE_DIR to run" }, () => {
  const P = process.env.PRIVATE_DIR.replace(/[\\/]+$/, "");
  const dirs = [P, ...(process.env.PRIVATE_EXTRA || "").split(delimiter).filter(Boolean)];
  const sources = [];
  for (const dir of dirs) if (existsSync(dir)) for (const f of readdirSync(dir)) if (/_INSTRUCTOR\.md$/.test(f) && !/REVIEW/.test(f) && statSync(join(dir, f)).isFile()) sources.push([join(dir, f), readFileSync(join(dir, f), "utf8")]);
  assert.ok(existsSync(join(P, "jillian-dorr-1102_INSTRUCTOR.md")) && existsSync(join(P, "shared-instructions-tutor-1102_INSTRUCTOR.md")),
    "PRIVATE_DIR must be the private tutor folder for this course (it holds the persona card and the shared template)");
  const syl = process.env.SYLLABUS_DOCX;
  if (syl) { assert.ok(existsSync(syl), "SYLLABUS_DOCX not found: " + syl); sources.push(["syllabus", execFileSync("unzip", ["-p", syl, "word/document.xml"]).toString("utf8").replace(/<\/w:p>/g, "\n").replace(/<[^>]+>/g, "")]); }
  // The page's starter questions are public by design (the saved-answer file repeats them word for word): drop them first.
  const page = readFileSync(join(MA, "tutor/index.html"), "utf8");
  const starters = [...page.matchAll(/data-q="([^"]+)"/g)].map((m) => m[1]);
  // The "Need help now?" sentences were written for the page (the same box as the HR help desk).
  const help = (page.match(/<div class="tu-help"[\s\S]*?<\/div>/) || [""])[0].replace(/<[^>]+>/g, "").replace(/&amp;/g, "&").split(/(?<=[.;?])\s+/).map((x) => x.trim().replace(/[.;?]$/, "")).filter((x) => x.split(" ").length >= 4);
  starters.push(...help);
  const quotes = [...page.matchAll(/<p data-public-quote>([\s\S]*?)<\/p>/g)].map((m) => m[1].replace(/<[^>]+>/g, "").replace(/&amp;/g, "&")).join(" ").split(/(?<=[.;?])\s+/).map((x) => x.trim().replace(/[.;?]$/, "")).filter((x) => x.split(" ").length >= 4);
  starters.push(...quotes);
  // Strip from both sides: a private sentence that merely starts like a starter question must not fail the scan.
  const strip = (t) => starters.reduce((x, q) => x.split(q.toLowerCase()).join(" "), t.toLowerCase());
  const pub = PUBLIC.map((f) => [f, shingles(strip(readFileSync(f, "utf8")))]);
  let checked = 0;
  for (const [name, raw] of sources) { const text = strip(raw); for (const s of shingles(text)) { checked++; for (const [f, set] of pub) assert.ok(!set.has(s), `${name} text in ${f}: "${s}"`); } }
  console.log("leak scan: " + checked + " eight-word fragments from " + sources.length + " private files; none found");
});

// The course never-list (completion and access codes, answer keys, story figures, other-course terms) lives
// only in the private checker. Run its scan over the page files when PRIVATE_DIR holds it.
test("page files pass the private never-list scan (check_tutor.py never_problems)", { skip: !(process.env.PRIVATE_DIR && existsSync(join(process.env.PRIVATE_DIR, "check_tutor.py"))) && "set PRIVATE_DIR (with check_tutor.py) to run" }, () => {
  const py = [
    "import sys, importlib.util, pathlib",
    "sys.dont_write_bytecode = True",
    "d = pathlib.Path(sys.argv[1]); sys.path[:0] = [str(d), str(d.parent)]",
    "sys.path.insert(0, str(d.parent / 'hr-1102'))",
    "s = importlib.util.spec_from_file_location('check_tutor', d / 'check_tutor.py'); m = importlib.util.module_from_spec(s); s.loader.exec_module(m)",
    "probs = [p for f in sys.argv[2:] for p in m.never_problems(pathlib.Path(f).read_text(encoding='utf-8'), f, page=True)]",
    "print('\\n'.join(probs)); sys.exit(1 if probs else 0)",
  ].join("\n");
  let out = "";
  try { out = execFileSync("python3", ["-B", "-c", py, process.env.PRIVATE_DIR, ...PAGE], { encoding: "utf8" }); }
  catch (e) { assert.fail("never-list hits:\n" + (e.stdout || e.message)); }
  assert.equal(out.trim(), "");
});
