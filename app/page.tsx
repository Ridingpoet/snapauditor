"use client";

import { ChangeEvent, useEffect, useRef, useState } from "react";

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

const scores: Array<{
  key: keyof Pick<
    AuditReport,
    "clarity_score" | "trust_score" | "CTA_score" | "hierarchy_score"
  >;
  label: string;
}> = [
  { key: "clarity_score", label: "Clarity" },
  { key: "trust_score", label: "Trust" },
  { key: "CTA_score", label: "CTA" },
  { key: "hierarchy_score", label: "Hierarchy" },
];

const maxLongSide = 1600;
const maxFileSize = 8 * 1024 * 1024;
const lastReportKey = "screenshot-auditor:v4:last-report";
const cachePrefix = "screenshot-auditor:v4:report:";

type StoredReport = {
  imageHash: string;
  report: AuditReport;
  createdAt: number;
};

function reportText(report: AuditReport) {
  return [
    `Clarity: ${report.clarity_score}/10`,
    `Trust: ${report.trust_score}/10`,
    `CTA: ${report.CTA_score}/10`,
    `Hierarchy: ${report.hierarchy_score}/10`,
    "",
    `Summary: ${report.summary}`,
    "",
    "Top issues:",
    ...report.top_5_issues.map((issue, index) => `${index + 1}. ${issue}`),
    "",
    "Top fixes:",
    ...report.top_5_fixes.map((fix, index) => `${index + 1}. ${fix}`),
    "",
    `Suggested headline: ${report.improved_headline}`,
    `Suggested CTA: ${report.improved_CTA}`,
    `Expected impact: ${report.expected_impact}`,
  ].join("\n");
}

function blobToDataUrl(blob: Blob) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error("Could not read image."));
    reader.readAsDataURL(blob);
  });
}

function loadImage(file: File) {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const image = new Image();
    image.onload = () => {
      URL.revokeObjectURL(url);
      resolve(image);
    };
    image.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("Could not load image."));
    };
    image.src = url;
  });
}

async function compressScreenshot(file: File) {
  const image = await loadImage(file);
  const scale = Math.min(1, maxLongSide / Math.max(image.width, image.height));
  const width = Math.max(1, Math.round(image.width * scale));
  const height = Math.max(1, Math.round(image.height * scale));

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Could not process image.");

  context.imageSmoothingEnabled = true;
  context.imageSmoothingQuality = "high";
  context.drawImage(image, 0, 0, width, height);

  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (result) => {
        if (result) resolve(result);
        else reject(new Error("Could not compress image."));
      },
      "image/jpeg",
      0.86,
    );
  });

  return {
    image: await blobToDataUrl(blob),
    buffer: await blob.arrayBuffer(),
  };
}

async function hashBuffer(buffer: ArrayBuffer) {
  const digest = await crypto.subtle.digest("SHA-256", buffer);
  return Array.from(new Uint8Array(digest))
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

function readStoredReport(key: string): StoredReport | null {
  try {
    const stored = window.localStorage.getItem(key);
    return stored ? (JSON.parse(stored) as StoredReport) : null;
  } catch {
    return null;
  }
}

function saveStoredReport(value: StoredReport) {
  try {
    const serialized = JSON.stringify(value);
    window.localStorage.setItem(lastReportKey, serialized);
    window.localStorage.setItem(`${cachePrefix}${value.imageHash}`, serialized);
  } catch {
    // Ignore storage failures; the audit flow should still complete.
  }
}

export default function Home() {
  const inputRef = useRef<HTMLInputElement>(null);
  const inFlightRef = useRef(false);
  const [report, setReport] = useState<AuditReport | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    const stored = readStoredReport(lastReportKey);
    if (stored?.report) setReport(stored.report);
  }, []);

  async function analyze(event: ChangeEvent<HTMLInputElement>) {
    if (inFlightRef.current) return;

    const file = event.target.files?.[0];
    if (!file) return;

    inFlightRef.current = true;
    setReport(null);
    setError("");
    setCopied(false);
    setLoading(true);

    if (!["image/png", "image/jpeg"].includes(file.type)) {
      setError("Upload a PNG or JPG screenshot.");
      setLoading(false);
      inFlightRef.current = false;
      return;
    }

    if (file.size > maxFileSize) {
      setError("Use an image under 8MB.");
      setLoading(false);
      inFlightRef.current = false;
      return;
    }

    try {
      const compressed = await compressScreenshot(file);
      const imageHash = await hashBuffer(compressed.buffer);
      const cached = readStoredReport(`${cachePrefix}${imageHash}`);

      if (cached?.report) {
        setReport(cached.report);
        saveStoredReport(cached);
        return;
      }

      const response = await fetch("/api/audit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ image: compressed.image }),
      });
      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || "Audit failed.");
      }

      setReport(data.report);
      saveStoredReport({
        imageHash,
        report: data.report,
        createdAt: Date.now(),
      });
    } catch (reason) {
      setError(
        reason instanceof Error ? reason.message : "Could not analyze image.",
      );
    } finally {
      setLoading(false);
      inFlightRef.current = false;
      if (inputRef.current) inputRef.current.value = "";
    }
  }

  async function copyReport() {
    if (!report) return;
    await navigator.clipboard.writeText(reportText(report));
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1600);
  }

  function reset() {
    if (inFlightRef.current) return;
    setReport(null);
    setError("");
    setCopied(false);
    inputRef.current?.click();
  }

  return (
    <main className="min-h-screen px-5 py-8 sm:px-8">
      <section className="mx-auto flex min-h-[calc(100vh-4rem)] w-full max-w-5xl flex-col justify-center">
        {!report ? (
          <div className="max-w-3xl">
            <p className="mb-4 text-sm font-semibold uppercase tracking-[0.18em] text-green">
              Screenshot Auditor
            </p>
            <h1 className="max-w-2xl text-5xl font-semibold leading-[1.02] text-ink sm:text-7xl">
              Upload a screenshot. Get conversion fixes.
            </h1>
            <div className="mt-10 flex flex-wrap items-center gap-4">
              <input
                ref={inputRef}
                className="hidden"
                type="file"
                accept="image/png,image/jpeg"
                disabled={loading}
                onChange={analyze}
              />
              <button
                className="h-12 rounded-md bg-ink px-7 font-semibold text-white transition hover:bg-black disabled:cursor-not-allowed disabled:opacity-60"
                disabled={loading}
                onClick={() => inputRef.current?.click()}
              >
                {loading ? "Analyzing..." : "Upload"}
              </button>
              {loading ? (
                <span className="text-sm text-neutral-600">
                  Reading the screenshot and generating the report.
                </span>
              ) : null}
            </div>
            {error ? (
              <p className="mt-6 max-w-xl rounded-md border border-red/30 bg-white px-4 py-3 text-sm text-red">
                {error}
              </p>
            ) : null}
          </div>
        ) : (
          <div>
            <div className="mb-7 flex flex-col gap-4 border-b border-line pb-6 sm:flex-row sm:items-end sm:justify-between">
              <div>
                <p className="mb-2 text-sm font-semibold uppercase tracking-[0.18em] text-green">
                  Audit report
                </p>
                <h1 className="text-4xl font-semibold leading-tight text-ink sm:text-5xl">
                  Conversion fixes
                </h1>
              </div>
              <div className="flex flex-wrap gap-3">
                <button
                  className="h-11 rounded-md border border-ink px-5 font-semibold text-ink transition hover:bg-white"
                  disabled={loading}
                  onClick={reset}
                >
                  Analyze another
                </button>
                <button
                  className="h-11 rounded-md bg-ink px-5 font-semibold text-white transition hover:bg-black"
                  onClick={copyReport}
                >
                  {copied ? "Copied" : "Copy report"}
                </button>
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-4">
              {scores.map((item) => (
                <div
                  key={item.key}
                  className="rounded-md border border-line bg-white p-4"
                >
                  <p className="text-sm text-neutral-600">{item.label}</p>
                  <p className="mt-2 text-4xl font-semibold">
                    {report[item.key]}
                    <span className="text-lg text-neutral-500">/10</span>
                  </p>
                </div>
              ))}
            </div>

            <div className="mt-6 grid gap-6 lg:grid-cols-[1fr_1fr]">
              <section className="rounded-md border border-line bg-white p-5">
                <h2 className="text-lg font-semibold">Summary</h2>
                <p className="mt-3 text-neutral-700">{report.summary}</p>
                <dl className="mt-6 space-y-4">
                  <div>
                    <dt className="text-sm font-semibold text-neutral-500">
                      Suggested headline
                    </dt>
                    <dd className="mt-1 text-xl font-semibold">
                      {report.improved_headline}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-sm font-semibold text-neutral-500">
                      Suggested CTA
                    </dt>
                    <dd className="mt-1 text-xl font-semibold">
                      {report.improved_CTA}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-sm font-semibold text-neutral-500">
                      Expected impact
                    </dt>
                    <dd className="mt-1 text-neutral-700">
                      {report.expected_impact}
                    </dd>
                  </div>
                </dl>
              </section>

              <section className="grid gap-6">
                <div className="rounded-md border border-line bg-white p-5">
                  <h2 className="text-lg font-semibold">Top issues</h2>
                  <ol className="mt-4 space-y-3">
                    {report.top_5_issues.map((issue) => (
                      <li
                        key={issue}
                        className="border-b border-line pb-3 last:border-0 last:pb-0"
                      >
                        {issue}
                      </li>
                    ))}
                  </ol>
                </div>
                <div className="rounded-md border border-line bg-white p-5">
                  <h2 className="text-lg font-semibold">Top fixes</h2>
                  <ol className="mt-4 space-y-3">
                    {report.top_5_fixes.map((fix) => (
                      <li
                        key={fix}
                        className="border-b border-line pb-3 last:border-0 last:pb-0"
                      >
                        {fix}
                      </li>
                    ))}
                  </ol>
                </div>
              </section>
            </div>
          </div>
        )}
      </section>
    </main>
  );
}
