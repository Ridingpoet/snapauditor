import assert from "node:assert/strict";
import test from "node:test";
import { translationProblems } from "./translator-policy.ts";

const cases = [
  ["Lean organization", "They're cutting jobs.", 120],
  ["HR surprise", "You're in trouble.", 140],
  ["Leadership non-answer", "No.", 170],
  ["RTO contradiction", "The office rule is for you, not him.", 180],
  ["Exit interview", "He wanted out.", 120],
  ["Stay in touch", "You probably won't.", 80],
  ["Clear policy", "Office Tuesday through Thursday.", 110],
  ["Unsupported extreme allegation", "They aren't being clear.", 45],
] as const;

test("frozen translator regressions stay short, plain, and non-analytical", () => {
  for (const [, translation, sourceLength] of cases) assert.deepEqual(translationProblems(translation, sourceLength), []);
});

test("corporate and analyst prose triggers a rewrite", () => {
  assert.ok(translationProblems("The organization is restructuring to improve operational efficiency.", 150).length > 0);
  assert.ok(translationProblems("This may indicate future organizational changes.", 150).length > 0);
});
