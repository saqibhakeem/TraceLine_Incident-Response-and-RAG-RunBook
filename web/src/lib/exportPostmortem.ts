export interface PostmortemExportMeta {
  incidentId: string;
  title?: string;
  serviceName?: string;
  mttrMinutes?: number | null;
  slaBreached?: boolean | null;
}

export function downloadPostmortemMarkdown(markdown: string, incidentId: string): void {
  const blob = new Blob([markdown], { type: "text/markdown;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `postmortem-${incidentId.slice(0, 8)}.md`;
  link.click();
  URL.revokeObjectURL(url);
}

/** Normalize non-ASCII punctuation so jsPDF built-in fonts render cleanly without spacing glitches. */
function sanitizeForPdf(input: string): string {
  return input
    .replace(/[\u2013\u2014\u2011\u2010\u2212]/g, "-")
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/\u2026/g, "...")
    .replace(/\u2248/g, "~")
    .replace(/\u2265/g, ">=")
    .replace(/\u2264/g, "<=")
    .replace(/\u2022/g, "-")
    .replace(/\u00A0/g, " ")
    .replace(/[^\x20-\x7E\n]/g, "");
}

function stripInlineMarkdown(input: string): string {
  return sanitizeForPdf(input)
    .replace(/\*\*(.*?)\*\*/g, "$1")
    .replace(/\*(.*?)\*/g, "$1")
    .replace(/`([^`]+)`/g, "$1")
    .trim();
}

function isTableRow(line: string): boolean {
  return line.includes("|") && !line.startsWith(">");
}

function isTableSeparator(line: string): boolean {
  const cleaned = line.replace(/\|/g, "").trim();
  return cleaned.length > 0 && /^[\s:-]+$/.test(cleaned);
}

function parseTableCells(line: string): string[] {
  let s = line.trim();
  if (s.startsWith("|")) s = s.slice(1);
  if (s.endsWith("|")) s = s.slice(0, -1);
  return s.split("|").map((cell) => stripInlineMarkdown(cell));
}

export async function downloadPostmortemPdf(markdown: string, meta: PostmortemExportMeta): Promise<void> {
  const [{ jsPDF }, { default: autoTable }] = await Promise.all([
    import("jspdf"),
    import("jspdf-autotable"),
  ]);
  const doc = new jsPDF({ unit: "pt", format: "a4" });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 42;
  const maxWidth = pageWidth - margin * 2;
  let y = margin;

  const ensureSpace = (needed: number) => {
    if (y + needed > pageHeight - margin - 20) {
      doc.addPage();
      y = margin;
    }
  };

  // Top dark accent bar
  doc.setFillColor(24, 24, 27);
  doc.rect(0, 0, pageWidth, 6, "F");

  // Brand + Title header
  y = 36;
  doc.setFont("helvetica", "bold");
  doc.setFontSize(9);
  doc.setTextColor(100, 116, 139);
  doc.text("TRACELINE  /  INCIDENT POST-MORTEM REPORT", margin, y);
  y += 18;

  doc.setFont("helvetica", "bold");
  doc.setFontSize(17);
  doc.setTextColor(15, 23, 42);
  const titleText = sanitizeForPdf(meta.title || "Incident Post-Mortem");
  const titleLines = doc.splitTextToSize(titleText, maxWidth);
  doc.text(titleLines, margin, y);
  y += titleLines.length * 21 + 6;

  // Metadata summary box
  const metaItems: string[] = [];
  if (meta.serviceName) metaItems.push(`Service: ${sanitizeForPdf(meta.serviceName)}`);
  if (meta.mttrMinutes !== null && meta.mttrMinutes !== undefined) {
    metaItems.push(`MTTR: ${meta.mttrMinutes} min`);
  }
  if (meta.slaBreached !== null && meta.slaBreached !== undefined) {
    metaItems.push(`SLA: ${meta.slaBreached ? "BREACHED" : "PASSED"}`);
  }
  metaItems.push(`ID: ${meta.incidentId.slice(0, 8)}`);

  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(226, 232, 240);
  doc.roundedRect(margin, y, maxWidth, 26, 4, 4, "FD");
  doc.setFont("courier", "bold");
  doc.setFontSize(9);
  doc.setTextColor(51, 65, 85);
  doc.text(metaItems.join("   |   "), margin + 10, y + 16);
  y += 40;

  const lines = markdown.replace(/\r\n/g, "\n").split("\n");
  let i = 0;

  while (i < lines.length) {
    const rawLine = lines[i];
    const trimmed = rawLine.trim();

    // 1. Fenced code block
    if (trimmed.startsWith("```")) {
      const codeLines: string[] = [];
      i++;
      while (i < lines.length && !lines[i].trim().startsWith("```")) {
        codeLines.push(sanitizeForPdf(lines[i]));
        i++;
      }
      i++; // skip closing ```

      if (codeLines.length > 0) {
        doc.setFont("courier", "normal");
        doc.setFontSize(8.5);
        const wrappedCode: string[] = [];
        for (const cl of codeLines) {
          const split = doc.splitTextToSize(cl || " ", maxWidth - 20);
          wrappedCode.push(...split);
        }
        const blockHeight = wrappedCode.length * 12 + 16;
        ensureSpace(Math.min(blockHeight, 120));

        doc.setFillColor(24, 24, 27);
        doc.roundedRect(margin, y, maxWidth, blockHeight, 4, 4, "F");
        doc.setTextColor(248, 250, 252);
        let cy = y + 13;
        for (const wl of wrappedCode) {
          if (cy > pageHeight - margin - 20) {
            doc.addPage();
            cy = margin + 13;
          }
          doc.text(wl, margin + 10, cy);
          cy += 12;
        }
        y = cy + 6;
      }
      continue;
    }

    // 2. Markdown table block
    if (
      isTableRow(trimmed) &&
      i + 1 < lines.length &&
      isTableSeparator(lines[i + 1].trim())
    ) {
      const head = [parseTableCells(trimmed)];
      i += 2; // skip header + separator
      const body: string[][] = [];
      while (i < lines.length && isTableRow(lines[i].trim())) {
        body.push(parseTableCells(lines[i].trim()));
        i++;
      }

      ensureSpace(60);
      autoTable(doc, {
        startY: y,
        head,
        body,
        margin: { left: margin, right: margin },
        theme: "grid",
        styles: {
          font: "helvetica",
          fontSize: 8.5,
          cellPadding: 6,
          textColor: [51, 65, 85],
          lineColor: [226, 232, 240],
          lineWidth: 0.5,
          overflow: "linebreak",
        },
        headStyles: {
          fillColor: [241, 245, 249],
          textColor: [15, 23, 42],
          fontStyle: "bold",
        },
        alternateRowStyles: {
          fillColor: [248, 250, 252],
        },
      });
      const finalY = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY;
      y = (finalY ?? y) + 14;
      continue;
    }

    // 3. Horizontal rule
    if (/^(-{3,}|\*{3,}|_{3,})$/.test(trimmed)) {
      ensureSpace(14);
      doc.setDrawColor(226, 232, 240);
      doc.line(margin, y, pageWidth - margin, y);
      y += 14;
      i++;
      continue;
    }

    // 4. Empty line
    if (!trimmed) {
      y += 6;
      i++;
      continue;
    }

    // 5. Headings
    if (trimmed.startsWith("# ") || trimmed.startsWith("## ") || trimmed.startsWith("### ")) {
      const level = trimmed.startsWith("### ") ? 3 : trimmed.startsWith("## ") ? 2 : 1;
      const text = stripInlineMarkdown(trimmed.slice(level + 1));
      const fontSize = level === 1 ? 14 : level === 2 ? 12 : 10.5;
      const lineHeight = level === 1 ? 18 : level === 2 ? 16 : 14;

      ensureSpace(lineHeight + 14);
      y += level === 2 ? 6 : 4;
      doc.setFont("helvetica", "bold");
      doc.setFontSize(fontSize);
      doc.setTextColor(15, 23, 42);
      const wrapped = doc.splitTextToSize(text, maxWidth);
      doc.text(wrapped, margin, y);
      y += wrapped.length * lineHeight;

      if (level === 2) {
        doc.setDrawColor(226, 232, 240);
        doc.line(margin, y - 2, pageWidth - margin, y - 2);
        y += 8;
      } else {
        y += 4;
      }
      i++;
      continue;
    }

    // 6. Standard paragraph or list item
    const clean = stripInlineMarkdown(trimmed);
    const isBullet = clean.startsWith("- ") || clean.startsWith("* ");
    const indent = isBullet ? 10 : 0;

    doc.setFont("helvetica", "normal");
    doc.setFontSize(9.5);
    doc.setTextColor(51, 65, 85);
    const wrapped = doc.splitTextToSize(clean, maxWidth - indent);
    for (const w of wrapped) {
      ensureSpace(14);
      doc.text(w, margin + indent, y);
      y += 13.5;
    }
    i++;
  }

  // Page footer
  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8);
    doc.setTextColor(148, 163, 184);
    doc.text(
      `TraceLine Operational Console  |  Page ${p} of ${totalPages}`,
      margin,
      pageHeight - 20
    );
  }

  doc.save(`postmortem-${meta.incidentId.slice(0, 8)}.pdf`);
}
