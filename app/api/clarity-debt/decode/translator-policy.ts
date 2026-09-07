export const MAX_TRANSLATION_WORDS = 24;

const jargon = [
  "strategic", "stakeholder", "alignment", "align", "operating model", "transformation",
  "agility", "agile", "efficiency", "optimization", "optimize", "synergy", "synergies",
  "resource allocation", "rightsizing", "right-sizing", "realignment", "restructuring",
  "leverage", "streamline", "unlock value", "drive outcomes", "core values", "mission",
  "deliverables", "operational excellence", "new ways of working", "future state",
  "future priorities", "collaboration", "collaborative environment", "organizational changes",
  "areas of deficiency", "thriving", "cultivate", "lean organization",
];

const analystPhrases = [
  "may indicate", "could suggest", "potentially", "it appears that", "it is possible that",
  "reasonable to infer", "the organization is", "the communication suggests",
];

export function translationProblems(translation: string, sourceTextLength = 0): string[] {
  const compact = translation.trim();
  const normalized = compact.toLowerCase();
  const words = compact.match(/\S+/g)?.length ?? 0;
  const problems: string[] = [];
  if (!compact) problems.push("empty");
  if (words > MAX_TRANSLATION_WORDS || compact.length > 180) problems.push("too long");
  if (sourceTextLength >= 120 && words > 16) problems.push("not compressed");
  if (jargon.some((term) => normalized.includes(term))) problems.push("corporate jargon");
  if (analystPhrases.some((term) => normalized.includes(term))) problems.push("analyst hedging");
  return problems;
}

/** Safe, plain fallback when a model refuses to compress after one rewrite. */
export function fallbackTranslation(): string { return "They aren't being clear."; }
