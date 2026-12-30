/**
 * Zero-dependency binary PDF 1.4 generator for "Our Scrapbook" (A4 & Square 210x210mm book).
 * Produces valid print-ready PDFs with cover page, month chapters, diary/memory entries,
 * unlocked letters, goals, and page numbers — strictly private and QR-free.
 */

export type ScrapbookPageSize = "a4" | "square";

export interface ScrapbookPdfEntry {
  dateLabel: string;
  kindLabel: string;
  title: string;
  caption: string;
  author: string;
  placeLabel?: string;
}

export interface ScrapbookPdfChapter {
  monthTitle: string;
  entries: ScrapbookPdfEntry[];
}

export interface ScrapbookPdfInput {
  spaceName: string;
  coupleLabel: string;
  daysHeadline: string;
  sinceLabel: string;
  dateRangeLabel: string;
  pageSize: ScrapbookPageSize;
  chapters: ScrapbookPdfChapter[];
}

function pdfEscape(text: string): string {
  // Normalize smart typography into clean ASCII / WinAnsi-safe print text
  const ascii = text
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, "-")
    .replace(/\u2026/g, "...")
    .replace(/♡/g, "<3")
    .replace(/[^\x20-\x7E]/g, " ");
  return ascii.replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)");
}

function wrapLine(text: string, maxChars: number): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const lines: string[] = [];
  let cur = "";
  for (const w of words) {
    if ((cur + " " + w).trim().length <= maxChars) {
      cur = (cur + " " + w).trim();
    } else {
      if (cur) lines.push(cur);
      cur = w.slice(0, maxChars);
    }
  }
  if (cur) lines.push(cur);
  return lines;
}

export function generateScrapbookPdfBytes(input: ScrapbookPdfInput): Uint8Array {
  // Points (72 dpi): A4 = 595 x 842, Square 210mm = 595 x 595
  const pageW = 595;
  const pageH = input.pageSize === "square" ? 595 : 842;
  const margin = 52;
  const maxChars = 70;

  const pageStreams: string[] = [];

  // 1. Cover Page
  const coverCmds: string[] = [
    // Soft ivory background wash
    "0.996 0.973 0.941 rg",
    `0 0 ${pageW} ${pageH} re f`,
    // Rose accent bar
    "0.910 0.416 0.573 rg",
    `${margin} ${pageH - margin - 6} ${pageW - margin * 2} 3 re f`,
    // Cover Title
    "0.239 0.118 0.227 rg",
    `BT /F2 34 Tf ${margin} ${pageH - 150} Td (${pdfEscape(input.spaceName || "US")} - Our Scrapbook) Tj ET`,
    "0.604 0.451 0.529 rg",
    `BT /F1 13 Tf ${margin} ${pageH - 184} Td (${pdfEscape(input.coupleLabel)}) Tj ET`,
    `BT /F1 12 Tf ${margin} ${pageH - 220} Td (${pdfEscape(input.daysHeadline)} | ${pdfEscape(input.sinceLabel)}) Tj ET`,
    `BT /F1 11 Tf ${margin} ${pageH - 246} Td (Selected Range: ${pdfEscape(input.dateRangeLabel)}) Tj ET`,
    `BT /F1 10 Tf ${margin} ${margin + 18} Td (Made by Manthan. Only for us. Private print edition - no QR links.) Tj ET`,
  ];
  pageStreams.push(coverCmds.join("\n"));

  // 2. Chapter Pages
  const chapters = input.chapters.length > 0
    ? input.chapters
    : [{
        monthTitle: "Our Story So Far",
        entries: [
          {
            dateLabel: input.sinceLabel,
            kindLabel: "KEEPSAKE",
            title: "First page of our diary",
            caption: "Every uploaded photo, clip, letter, doodle, and memory gathers here automatically.",
            author: "Us",
          },
        ],
      }];

  for (const ch of chapters) {
    let cmds: string[] = [
      "0.996 0.973 0.941 rg",
      `0 0 ${pageW} ${pageH} re f`,
      "0.239 0.118 0.227 rg",
      `BT /F2 22 Tf ${margin} ${pageH - margin - 20} Td (${pdfEscape(ch.monthTitle)}) Tj ET`,
      "0.910 0.416 0.573 rg",
      `${margin} ${pageH - margin - 32} ${pageW - margin * 2} 1.5 re f`,
    ];
    let y = pageH - margin - 64;

    const flushPage = (continuationTitle: string) => {
      pageStreams.push(cmds.join("\n"));
      cmds = [
        "0.996 0.973 0.941 rg",
        `0 0 ${pageW} ${pageH} re f`,
        "0.604 0.451 0.529 rg",
        `BT /F1 10 Tf ${margin} ${pageH - margin - 14} Td (${pdfEscape(continuationTitle)} (continued)) Tj ET`,
      ];
      y = pageH - margin - 46;
    };

    for (const entry of ch.entries) {
      const capLines = wrapLine(entry.caption || "", maxChars).slice(0, 6);
      const blockHeight = 52 + capLines.length * 14;
      if (y - blockHeight < margin + 30) {
        flushPage(ch.monthTitle);
      }

      const metaLine = `${entry.dateLabel} | ${entry.kindLabel.toUpperCase()} | by ${entry.author}${entry.placeLabel ? ` | ${entry.placeLabel}` : ""}`;
      cmds.push("0.604 0.451 0.529 rg");
      cmds.push(`BT /F1 9.5 Tf ${margin} ${y} Td (${pdfEscape(metaLine)}) Tj ET`);
      y -= 16;

      cmds.push("0.239 0.118 0.227 rg");
      cmds.push(`BT /F2 13 Tf ${margin} ${y} Td (${pdfEscape(entry.title.slice(0, 74))}) Tj ET`);
      y -= 16;

      for (const line of capLines) {
        cmds.push("0.28 0.18 0.26 rg");
        cmds.push(`BT /F1 10.5 Tf ${margin} ${y} Td (${pdfEscape(line)}) Tj ET`);
        y -= 14;
      }

      cmds.push("0.90 0.84 0.86 rg");
      cmds.push(`${margin} ${y - 4} ${pageW - margin * 2} 0.75 re f`);
      y -= 22;
    }

    pageStreams.push(cmds.join("\n"));
  }

  // Stamp page numbers cleanly at bottom of every page
  const totalPages = pageStreams.length;
  const finalizedStreams = pageStreams.map(
    (s, i) =>
      `${s}\n0.604 0.451 0.529 rg\nBT /F1 9 Tf ${pageW - margin - 54} ${margin - 18} Td (Page ${i + 1} of ${totalPages}) Tj ET`,
  );

  // Assemble PDF 1.4 objects
  const objects: string[] = [];
  // 1: Catalog, 2: Pages, 3: Helvetica (F1), 4: Times-Bold (F2)
  const pageObjIds: number[] = [];
  const nextObjStart = 5;

  finalizedStreams.forEach((_, idx) => {
    pageObjIds.push(nextObjStart + idx * 2);
  });

  objects.push("1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj");
  objects.push(`2 0 obj\n<< /Type /Pages /Kids [${pageObjIds.map((id) => `${id} 0 R`).join(" ")}] /Count ${pageObjIds.length} >>\nendobj`);
  objects.push("3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj");
  objects.push("4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Times-Bold >>\nendobj");

  finalizedStreams.forEach((streamText, idx) => {
    const pageId = nextObjStart + idx * 2;
    const contentId = pageId + 1;
    objects.push(
      `${pageId} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageW} ${pageH}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${contentId} 0 R >>\nendobj`,
    );
    objects.push(
      `${contentId} 0 obj\n<< /Length ${streamText.length} >>\nstream\n${streamText}\nendstream\nendobj`,
    );
  });

  let pdf = "%PDF-1.4\n";
  const offsets: number[] = [];
  for (const obj of objects) {
    offsets.push(pdf.length);
    pdf += obj + "\n";
  }

  const xrefStart = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n`;
  pdf += "0000000000 65535 f \n";
  for (const off of offsets) {
    pdf += `${String(off).padStart(10, "0")} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF\n`;

  const bytes = new Uint8Array(pdf.length);
  for (let i = 0; i < pdf.length; i++) {
    bytes[i] = pdf.charCodeAt(i) & 0xff;
  }
  return bytes;
}
