import { jsPDF } from 'jspdf';
import type { GraphInsights, StemGraphConfig } from '../types/graph';

export interface GraphDiagramSnapshot {
  dataUrl: string;
  width: number;
  height: number;
}

function cleanZero(n: number): number {
  if (!Number.isFinite(n)) return n;
  return Object.is(n, -0) || Math.abs(n) < 0.01 ? 0 : n;
}

function fmtNum(n: number): string {
  if (!Number.isFinite(n)) return '--';
  const cz = cleanZero(n);
  if (Math.abs(cz) >= 10000) {
    return Math.round(cz).toLocaleString('en-US');
  }
  const rounded = cleanZero(Number(cz.toFixed(2)));
  return rounded.toString();
}

/**
 * jsPDF's built-in Helvetica font uses WinAnsi (Latin-1).
 * Map Unicode math/directional symbols used in SonifyLab to clean ASCII/Latin-1 equivalents.
 */
function sanitizeForPdf(input: string): string {
  if (!input) return '';
  return input
    .replace(/→/g, '->')
    .replace(/←/g, '<-')
    .replace(/↑/g, '^')
    .replace(/↓/g, 'v')
    .replace(/↗/g, '[Up]')
    .replace(/↘/g, '[Down]')
    .replace(/▲/g, '[Peak]')
    .replace(/▼/g, '[Low]')
    .replace(/◆/g, '*')
    .replace(/◎/g, '*')
    .replace(/⑂/g, '[Fork]')
    .replace(/•/g, '-')
    .replace(/−/g, '-')
    .replace(/–/g, '-')
    .replace(/—/g, '--')
    .replace(/…/g, '...')
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/π/g, 'pi')
    .replace(/θ/g, 'theta')
    .replace(/∞/g, 'infinity')
    .replace(/≤/g, '<=')
    .replace(/≥/g, '>=')
    .replace(/≠/g, '!=')
    .replace(/≈/g, '~=')
    .replace(/²/g, '^2')
    .replace(/³/g, '^3')
    // Strip any remaining characters outside printable ASCII + Latin-1
    .replace(/[^\x20-\x7E\xA0-\xFF]/g, '');
}

function buildFilename(title: string): string {
  const words = sanitizeForPdf(title)
    .trim()
    .replace(/[^a-zA-Z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return `${words || 'SonifyLab'}-Study-Packet.pdf`;
}

export function exportStudyPacketPdf(options: {
  config: StemGraphConfig;
  insights: GraphInsights;
  diagram?: GraphDiagramSnapshot;
}): void {
  const { config, insights, diagram } = options;
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'pt',
    format: 'letter',
    compress: true,
  });

  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const marginX = 48;
  const topY = 46;
  const bottomLimit = pageH - 54;
  const contentW = pageW - marginX * 2;
  let y = topY;

  const ensureSpace = (needed: number) => {
    if (y + needed > bottomLimit) {
      doc.addPage();
      y = topY;
    }
  };

  const drawSectionHeading = (title: string) => {
    ensureSpace(34);
    doc.setFillColor(2, 132, 199); // Sky 600
    doc.rect(marginX, y - 10, 3.5, 14, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    doc.setTextColor(15, 23, 42); // Slate 900
    doc.text(sanitizeForPdf(title), marginX + 10, y);
    y += 16;
  };

  const drawParagraph = (
    text: string,
    opts?: {
      fontSize?: number;
      fontStyle?: 'normal' | 'bold' | 'italic';
      color?: [number, number, number];
      indent?: number;
      gapAfter?: number;
      lineH?: number;
    },
  ) => {
    const fontSize = opts?.fontSize ?? 10;
    const fontStyle = opts?.fontStyle ?? 'normal';
    const color = opts?.color ?? [30, 41, 59];
    const indent = opts?.indent ?? 0;
    const gapAfter = opts?.gapAfter ?? 8;
    const lineH = opts?.lineH ?? fontSize * 1.42;

    const clean = sanitizeForPdf(text);
    if (!clean) return;

    doc.setFont('helvetica', fontStyle);
    doc.setFontSize(fontSize);
    doc.setTextColor(color[0], color[1], color[2]);

    const lines = doc.splitTextToSize(clean, contentW - indent) as string[];
    for (const line of lines) {
      ensureSpace(lineH + 2);
      doc.text(line, marginX + indent, y);
      y += lineH;
    }
    y += gapAfter;
  };

  // 1. Header
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(2, 132, 199);
  doc.text('SONIFYLAB STUDY PACKET', marginX, y);
  y += 18;

  drawParagraph(config.title, {
    fontSize: 18,
    fontStyle: 'bold',
    color: [15, 23, 42],
    gapAfter: 4,
    lineH: 22,
  });

  const subtitleParts = [config.subject, config.subtitle].filter(Boolean).join(' - ');
  if (subtitleParts) {
    drawParagraph(subtitleParts, {
      fontSize: 10.5,
      color: [71, 85, 105],
      gapAfter: 6,
      lineH: 14,
    });
  }

  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.75);
  doc.line(marginX, y, pageW - marginX, y);
  y += 14;

  // 2. Graph Diagram (White background, high contrast)
  if (diagram && diagram.dataUrl && diagram.width > 0 && diagram.height > 0) {
    const aspect = diagram.height / diagram.width;
    const maxDiagramH = 265;
    let imgW = contentW;
    let imgH = imgW * aspect;
    if (imgH > maxDiagramH) {
      imgH = maxDiagramH;
      imgW = imgH / aspect;
    }
    ensureSpace(imgH + 24);
    const imgX = marginX + (contentW - imgW) / 2;

    doc.setFillColor(255, 255, 255);
    doc.setDrawColor(203, 213, 225);
    doc.setLineWidth(1);
    doc.rect(imgX, y, imgW, imgH, 'FD');
    doc.addImage(diagram.dataUrl, 'PNG', imgX, y, imgW, imgH, undefined, 'FAST');
    y += imgH + 12;

    doc.setFont('helvetica', 'italic');
    doc.setFontSize(8.5);
    doc.setTextColor(100, 116, 139);
    doc.text(
      'High-contrast graph snapshot with axis labels and key spot markers.',
      marginX,
      y,
    );
    y += 18;
  }

  // 3. Plain-English Guide
  drawSectionHeading('Understand This Graph');

  const xAxisTitle = `Left-to-Right (X-Axis): ${config.xLabel}${config.xUnit ? ` (${config.xUnit})` : ''}`;
  const xAxisDesc =
    config.xDefinition || `Counts ${config.xLabel} moving from left to right.`;
  drawParagraph(xAxisTitle, {
    fontSize: 10,
    fontStyle: 'bold',
    color: [3, 105, 161],
    indent: 6,
    gapAfter: 2,
    lineH: 13,
  });
  drawParagraph(xAxisDesc, {
    fontSize: 10,
    color: [30, 41, 59],
    indent: 6,
    gapAfter: 8,
  });

  const yAxisTitle = `Up-and-Down (Y-Axis): ${config.yLabel}${config.yUnit ? ` (${config.yUnit})` : ''}`;
  const yAxisDesc =
    config.yDefinition || `Shows how high or low ${config.yLabel} goes.`;
  drawParagraph(yAxisTitle, {
    fontSize: 10,
    fontStyle: 'bold',
    color: [180, 83, 9],
    indent: 6,
    gapAfter: 2,
    lineH: 13,
  });
  drawParagraph(yAxisDesc, {
    fontSize: 10,
    color: [30, 41, 59],
    indent: 6,
    gapAfter: 8,
  });

  const measuresTitle = 'What This Graph Shows:';
  const measuresDesc = config.measuresSummary || config.subtitle;
  drawParagraph(measuresTitle, {
    fontSize: 10,
    fontStyle: 'bold',
    color: [4, 120, 87],
    indent: 6,
    gapAfter: 2,
    lineH: 13,
  });
  drawParagraph(measuresDesc, {
    fontSize: 10,
    color: [30, 41, 59],
    indent: 6,
    gapAfter: 12,
  });

  // 4. The Story of This Graph
  drawSectionHeading('The Story of This Graph');

  if (insights.variationHeadline) {
    drawParagraph(insights.variationHeadline, {
      fontSize: 10,
      fontStyle: 'bold',
      color: [15, 23, 42],
      indent: 6,
      gapAfter: 6,
    });
  }

  if (insights.domainInterpretation && insights.domainInterpretation.trim().length > 0) {
    drawParagraph(insights.domainInterpretation, {
      fontSize: 10,
      color: [30, 41, 59],
      indent: 6,
      gapAfter: 8,
    });
  }

  if (insights.phases.length > 0) {
    drawParagraph('Trend Breakdown Across the Graph:', {
      fontSize: 9.5,
      fontStyle: 'bold',
      color: [71, 85, 105],
      indent: 6,
      gapAfter: 4,
      lineH: 13,
    });

    for (const phase of insights.phases) {
      const dirLabel =
        phase.direction === 'rising'
          ? '[Up] Goes up'
          : phase.direction === 'falling'
            ? '[Down] Goes down'
            : '[Flat] Stays flat';
      const xRange = `${fmtNum(phase.startX)} to ${fmtNum(phase.endX)}${
        config.xUnit ? ` ${config.xUnit}` : ''
      }`;
      const yRange = `${fmtNum(phase.startY)} -> ${fmtNum(phase.endY)}${
        config.yUnit ? ` ${config.yUnit}` : ''
      }`;
      drawParagraph(`${dirLabel} (${xRange}) | ${config.yLabel}: ${yRange}`, {
        fontSize: 9.5,
        color: [30, 41, 59],
        indent: 14,
        gapAfter: 3,
        lineH: 13,
      });
    }
    y += 8;
  }

  // 5. Key Spots Reference List
  drawSectionHeading(`Key Spots Reference List (${insights.landmarks.length})`);

  if (insights.landmarks.length === 0) {
    drawParagraph('No distinct key spots detected in the current view.', {
      fontSize: 10,
      color: [71, 85, 105],
      indent: 6,
      gapAfter: 8,
    });
  } else {
    for (const lm of insights.landmarks) {
      const coordText = `${config.xLabel} = ${fmtNum(lm.x)}${
        config.xUnit ? ` ${config.xUnit}` : ''
      }, ${config.yLabel} = ${fmtNum(lm.y)}${config.yUnit ? ` ${config.yUnit}` : ''}`;
      const headerLine = `${lm.symbol || '*'} ${lm.label} (${coordText})`;

      const detailClean = sanitizeForPdf(lm.detail);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9.5);
      const detailLines = doc.splitTextToSize(detailClean, contentW - 14) as string[];
      const blockHeight = 14 + detailLines.length * 13 + 8;
      ensureSpace(blockHeight);

      drawParagraph(headerLine, {
        fontSize: 10,
        fontStyle: 'bold',
        color: [15, 23, 42],
        indent: 6,
        gapAfter: 2,
        lineH: 13,
      });
      drawParagraph(lm.detail, {
        fontSize: 9.5,
        color: [51, 65, 85],
        indent: 14,
        gapAfter: 6,
        lineH: 13,
      });
    }
  }

  // 6. Page Footers
  const totalPages = doc.getNumberOfPages();
  for (let i = 1; i <= totalPages; i++) {
    doc.setPage(i);
    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.5);
    doc.line(marginX, pageH - 36, pageW - marginX, pageH - 36);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(100, 116, 139);
    doc.text('SonifyLab - Offline Accessible Study Packet', marginX, pageH - 22);
    doc.text(`Page ${i} of ${totalPages}`, pageW - marginX, pageH - 22, { align: 'right' });
  }

  const pdfBlob = doc.output('blob');
  const url = URL.createObjectURL(pdfBlob);
  const a = document.createElement('a');
  a.href = url;
  a.download = buildFilename(config.title);
  a.click();
  URL.revokeObjectURL(url);
}
