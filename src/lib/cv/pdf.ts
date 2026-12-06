"use client";
// PDF text extraction with pdf.js, in the browser: the CV never leaves the machine.
// Lines are rebuilt from text positions so facts can point at a line number.

type TextItem = { str: string; transform: number[]; hasEOL?: boolean; width?: number };

export async function pdfToText(file: File): Promise<string> {
  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url).toString();
  const task = pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) });
  const doc = await task.promise;
  const out: string[] = [];
  for (let p = 1; p <= Math.min(doc.numPages, 6); p++) {
    const page = await doc.getPage(p);
    const content = await page.getTextContent();
    const rows = new Map<number, { x: number; s: string }[]>();
    for (const raw of content.items as TextItem[]) {
      if (!("str" in raw) || !raw.str.trim()) continue;
      const y = Math.round(raw.transform[5] / 2) * 2; // merge items within 2pt vertically
      const x = raw.transform[4];
      const row = rows.get(y) ?? [];
      row.push({ x, s: raw.str });
      rows.set(y, row);
    }
    const ys = [...rows.keys()].sort((a, b) => b - a);
    for (const y of ys) {
      const parts = rows.get(y)!.sort((a, b) => a.x - b.x).map((r) => r.s);
      out.push(parts.join(" ").replace(/\s+/g, " ").trim());
    }
    out.push("");
  }
  await task.destroy();
  return out.join("\n").trim();
}
