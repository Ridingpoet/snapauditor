import { NextResponse } from "next/server";

export const runtime = "nodejs";
export const maxDuration = 60;

type AuditReport = {
  clarity_score: number;
  trust_score: number;
  CTA_score: number;
  hierarchy_score: number;
  summary: string;
  top_5_issues: string[];
  top_5_fixes: string[];
  improved_headline: string;
  improved_CTA: string;
  expected_impact: string;
};

const requiredKeys = [
  "clarity_score",
  "trust_score",
  "CTA_score",
  "hierarchy_score",
  "summary",
  "top_5_issues",
  "top_5_fixes",
  "improved_headline",
  "improved_CTA",
  "expected_impact",
] as const;

const schema = {
  type: "object",
  additionalProperties: false,
  required: requiredKeys,
  properties: {
    clarity_score: { type: "integer", minimum: 1, maximum: 10 },
    trust_score: { type: "integer", minimum: 1, maximum: 10 },
    CTA_score: { type: "integer", minimum: 1, maximum: 10 },
    hierarchy_score: { type: "integer", minimum: 1, maximum: 10 },
    summary: { type: "string" },
    top_5_issues: {
      type: "array",
      minItems: 5,
      maxItems: 5,
      items: { type: "string" },
    },
    top_5_fixes: {
      type: "array",
      minItems: 5,
      maxItems: 5,
      items: { type: "string" },
    },
    improved_headline: { type: "string" },
    improved_CTA: { type: "string" },
    expected_impact: { type: "string" },
  },
};

const fallbackAuditPrompt =
  "Audit this screenshot for conversion. Return only strict JSON matching the schema. Cite visible UI evidence, explain why issues may affect conversion, and keep recommendations concise and specific. No markdown.";

function findText(value: unknown): string | null {
  if (!value || typeof value !== "object") return null;
  if ("output_text" in value && typeof value.output_text === "string") {
    return value.output_text;
  }

  const record = value as Record<string, unknown>;
  if (
    (record.type === "output_text" || record.type === "text") &&
    typeof record.text === "string"
  ) {
    return record.text;
  }

  for (const nested of Object.values(record)) {
    if (Array.isArray(nested)) {
      for (const item of nested) {
        const text = findText(item);
        if (text) return text;
      }
    } else if (nested && typeof nested === "object") {
      const text = findText(nested);
      if (text) return text;
    }
  }

  return null;
}

function score(value: unknown): number {
  const number = Number(value);
  if (!Number.isFinite(number)) return 1;
  return Math.min(10, Math.max(1, Math.round(number)));
}

function list(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .map((item) => String(item).trim())
    .filter(Boolean)
    .slice(0, 5);
}

function normalizeReport(value: unknown): AuditReport {
  const report = value as Partial<AuditReport>;
  const normalized = {
    clarity_score: score(report.clarity_score),
    trust_score: score(report.trust_score),
    CTA_score: score(report.CTA_score),
    hierarchy_score: score(report.hierarchy_score),
    summary: String(report.summary ?? "").trim(),
    top_5_issues: list(report.top_5_issues),
    top_5_fixes: list(report.top_5_fixes),
    improved_headline: String(report.improved_headline ?? "").trim(),
    improved_CTA: String(report.improved_CTA ?? "").trim(),
    expected_impact: String(report.expected_impact ?? "").trim(),
  };

  for (const key of requiredKeys) {
    if (Array.isArray(normalized[key])) {
      if ((normalized[key] as string[]).length === 0) {
        throw new Error(`Missing ${key}`);
      }
    } else if (!normalized[key]) {
      throw new Error(`Missing ${key}`);
    }
  }

  return normalized;
}

export async function POST(request: Request) {
  if (!process.env.OPENAI_API_KEY) {
    return NextResponse.json(
      { error: "OPENAI_API_KEY is not configured." },
      { status: 500 },
    );
  }

  const body = (await request.json().catch(() => null)) as {
    image?: string;
  } | null;

  if (!body?.image || !body.image.startsWith("data:image/")) {
    return NextResponse.json(
      { error: "Upload a PNG or JPG screenshot." },
      { status: 400 },
    );
  }

  const response = await fetch("https://api.openai.com/v1/responses", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${process.env.OPENAI_API_KEY}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model: process.env.OPENAI_MODEL || "gpt-4.1-mini",
      input: [
        {
          role: "user",
          content: [
            {
              type: "input_text",
              text: process.env.AUDIT_SYSTEM_PROMPT || fallbackAuditPrompt,
            },
            {
              type: "input_image",
              image_url: body.image,
              detail: "high",
            },
          ],
        },
      ],
      text: {
        format: {
          type: "json_schema",
          name: "screenshot_conversion_audit",
          strict: true,
          schema,
        },
      },
      temperature: 0.2,
      max_output_tokens: 700,
    }),
  });

  const data = await response.json().catch(() => null);
  if (!response.ok) {
    return NextResponse.json(
      {
        error:
          data?.error?.message ||
          "OpenAI could not analyze the screenshot. Try a smaller image.",
      },
      { status: response.status },
    );
  }

  const text = findText(data);
  if (!text) {
    return NextResponse.json(
      { error: "OpenAI returned an empty report." },
      { status: 502 },
    );
  }

  try {
    return NextResponse.json({ report: normalizeReport(JSON.parse(text)) });
  } catch {
    return NextResponse.json(
      { error: "OpenAI returned invalid JSON. Try again." },
      { status: 502 },
    );
  }
}
