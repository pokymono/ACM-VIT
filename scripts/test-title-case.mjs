import assert from "node:assert/strict";
import { titleCaseIfUppercase } from "../src/utils/title-case.ts";

assert.equal(titleCaseIfUppercase("CHASING THE GHOST OF HUMAN INTELLIGENCE"), "Chasing The Ghost Of Human Intelligence");
assert.equal(titleCaseIfUppercase("ACM-VIT AI / ML WORKSHOP"), "ACM-VIT AI / ML Workshop");
assert.equal(titleCaseIfUppercase("CLI RPG"), "CLI RPG");
assert.equal(titleCaseIfUppercase("ACM-VIT'S CAFÉ: WHAT’S NEW"), "ACM-VIT's Café: What’s New");
assert.equal(titleCaseIfUppercase("CTF 2026: RESEARCH & DEVELOPMENT"), "CTF 2026: Research & Development");
assert.equal(titleCaseIfUppercase("Conclave: Meetings, built from scratch."), "Conclave: Meetings, built from scratch.");
assert.equal(titleCaseIfUppercase(""), "");
assert.equal(titleCaseIfUppercase("#FEFCD9"), "#FEFCD9");
console.log("Title case preserves acronyms, punctuation and existing mixed case.");
