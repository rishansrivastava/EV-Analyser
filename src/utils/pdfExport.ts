import type { CalculationResults, ChassisParameters, ComponentLoad } from '../types/chassis';

export interface PDFReportInput {
  projectName?: string | null;
  reportCode: string;
  title: string;
  preparedBy?: string | null;
  timestamp?: string;
  chassis: ChassisParameters;
  components: ComponentLoad[];
  results: CalculationResults;
}

const PAGE_WIDTH = 595; // A4 portrait width (pt)
const PAGE_HEIGHT = 842; // A4 portrait height (pt)
const MARGIN_X = 42;
const CONTENT_WIDTH = PAGE_WIDTH - MARGIN_X * 2;

function toAsciiSafe(input: string): string {
  return input
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/\u2211/g, 'Sum')
    .replace(/\u00B2/g, '^2')
    .replace(/[^\x20-\x7E]/g, ' ');
}

function pdfEscapeText(input: string): string {
  return toAsciiSafe(input)
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)');
}

function truncateText(input: string, maxChars: number): string {
  const safe = toAsciiSafe(input).trim();
  if (safe.length <= maxChars) return safe;
  return `${safe.slice(0, Math.max(1, maxChars - 3))}...`;
}

class PdfPageBuilder {
  private ops: string[] = [];
  y: number;

  constructor(startY: number) {
    this.y = startY;
  }

  fillRect(x: number, bottomY: number, w: number, h: number, r: number, g: number, b: number) {
    this.ops.push(`${r.toFixed(3)} ${g.toFixed(3)} ${b.toFixed(3)} rg`);
    this.ops.push(`${x.toFixed(2)} ${bottomY.toFixed(2)} ${w.toFixed(2)} ${h.toFixed(2)} re f`);
  }

  drawLine(x1: number, y1: number, x2: number, y2: number, r: number, g: number, b: number, width = 0.75) {
    this.ops.push(`${width.toFixed(2)} w`);
    this.ops.push(`${r.toFixed(3)} ${g.toFixed(3)} ${b.toFixed(3)} RG`);
    this.ops.push(`${x1.toFixed(2)} ${y1.toFixed(2)} m ${x2.toFixed(2)} ${y2.toFixed(2)} l S`);
  }

  text(
    x: number,
    y: number,
    value: string,
    options: {
      font?: 'F1' | 'F2' | 'F3';
      size?: number;
      rgb?: [number, number, number];
    } = {},
  ) {
    const font = options.font ?? 'F1';
    const size = options.size ?? 9;
    const [r, g, b] = options.rgb ?? [0.12, 0.16, 0.22];
    this.ops.push('BT');
    this.ops.push(`/${font} ${size} Tf`);
    this.ops.push(`${r.toFixed(3)} ${g.toFixed(3)} ${b.toFixed(3)} rg`);
    this.ops.push(`1 0 0 1 ${x.toFixed(2)} ${y.toFixed(2)} Tm`);
    this.ops.push(`(${pdfEscapeText(value)}) Tj`);
    this.ops.push('ET');
  }

  sectionHeading(title: string) {
    this.y -= 8;
    this.fillRect(MARGIN_X, this.y - 4, CONTENT_WIDTH, 18, 0.07, 0.14, 0.24);
    this.text(MARGIN_X + 8, this.y + 1, title, {
      font: 'F2',
      size: 9.5,
      rgb: [0.4, 0.92, 0.98],
    });
    this.y -= 20;
  }

  keyValueRow(label: string, value: string, unit = '', alt = false) {
    if (alt) {
      this.fillRect(MARGIN_X, this.y - 4, CONTENT_WIDTH, 14, 0.95, 0.97, 0.99);
    }
    this.text(MARGIN_X + 8, this.y, label, { font: 'F1', size: 8.5, rgb: [0.2, 0.25, 0.33] });
    this.text(MARGIN_X + 275, this.y, value, { font: 'F3', size: 8.5, rgb: [0.05, 0.1, 0.18] });
    if (unit) {
      this.text(MARGIN_X + 415, this.y, unit, { font: 'F1', size: 8, rgb: [0.38, 0.44, 0.52] });
    }
    this.y -= 14;
  }

  toContentStream(): string {
    return this.ops.join('\n');
  }
}

/**
 * Generates an ISO-32000-1 (`%PDF-1.4`) engineering CAE report binary directly
 * from the canonical chassis parameters, component matrix, and solver results.
 */
export function generateChassisReportPDFBytes(input: PDFReportInput): Uint8Array {
  const {
    projectName,
    reportCode,
    title,
    preparedBy,
    timestamp = new Date().toISOString(),
    chassis,
    components,
    results,
  } = input;

  const pages: PdfPageBuilder[] = [];

  const startNewPage = (continuation = false): PdfPageBuilder => {
    const page = new PdfPageBuilder(PAGE_HEIGHT - 44);
    if (!continuation) {
      // Dark navy CAE banner
      page.fillRect(MARGIN_X, page.y - 44, CONTENT_WIDTH, 58, 0.04, 0.08, 0.15);
      page.fillRect(MARGIN_X, page.y - 44, CONTENT_WIDTH, 3, 0.0, 0.85, 0.96);
      page.text(MARGIN_X + 12, page.y - 5, 'E-MOTION CAE ENGINEERING REPORT', {
        font: 'F2',
        size: 13,
        rgb: [0.95, 0.98, 1.0],
      });
      page.text(MARGIN_X + 12, page.y - 21, truncateText(title, 76), {
        font: 'F1',
        size: 9,
        rgb: [0.68, 0.86, 0.96],
      });
      page.text(
        MARGIN_X + 12,
        page.y - 34,
        `Project: ${truncateText(projectName || 'EV Chassis', 32)}  |  Report ID: ${truncateText(reportCode, 24)}`,
        {
          font: 'F3',
          size: 8,
          rgb: [0.55, 0.72, 0.84],
        },
      );
      page.y -= 58;

      const eqText = results.equilibrium.isValid
        ? 'EQUILIBRIUM STATUS: VERIFIED & COMPLIANT'
        : 'EQUILIBRIUM STATUS: WARNING / UNVERIFIED';
      const eqColor: [number, number, number] = results.equilibrium.isValid
        ? [0.06, 0.48, 0.28]
        : [0.72, 0.12, 0.16];
      page.text(MARGIN_X + 4, page.y, eqText, { font: 'F2', size: 8.5, rgb: eqColor });
      page.text(
        MARGIN_X + 275,
        page.y,
        `Prepared By: ${truncateText(preparedBy || 'CAE Engineer', 24)}  |  Date: ${timestamp.slice(0, 10)}`,
        { font: 'F1', size: 8, rgb: [0.35, 0.4, 0.48] },
      );
      page.y -= 16;
    } else {
      page.text(
        MARGIN_X,
        page.y,
        `E-MOTION CAE Report (${truncateText(reportCode, 26)}) -- Continuation`,
        { font: 'F2', size: 10, rgb: [0.1, 0.18, 0.28] },
      );
      page.drawLine(MARGIN_X, page.y - 6, MARGIN_X + CONTENT_WIDTH, page.y - 6, 0.75, 0.8, 0.86);
      page.y -= 24;
    }
    pages.push(page);
    return page;
  };

  let page = startNewPage(false);

  // 1. Chassis Geometry
  page.sectionHeading('1. CHASSIS GEOMETRY PARAMETERS');
  page.keyValueRow('Overall Length', chassis.length.toFixed(1), 'mm', false);
  page.keyValueRow('Overall Width', chassis.width.toFixed(1), 'mm', true);
  page.keyValueRow('Wheelbase (L)', chassis.wheelbase.toFixed(1), 'mm', false);
  page.keyValueRow('Front / Rear Track (Wf / Wr)', `${chassis.trackF.toFixed(1)} / ${chassis.trackR.toFixed(1)}`, 'mm', true);
  page.keyValueRow('Front / Rear Overhang (ohF / ohR)', `${chassis.ohF.toFixed(1)} / ${chassis.ohR.toFixed(1)}`, 'mm', false);

  // 2. Center of Gravity & Axle Distribution
  page.sectionHeading('2. CENTER OF GRAVITY & AXLE LOAD DISTRIBUTION');
  page.keyValueRow('Total Vehicle Mass', results.totalMassKg.toFixed(2), 'kg', false);
  page.keyValueRow('Total Gravitational Weight', `${results.totalWeightN.toFixed(1)} (${(results.totalWeightN / 1000).toFixed(3)} kN)`, 'N', true);
  page.keyValueRow('Longitudinal CG (X from Front Axle)', results.cg.x.toFixed(2), 'mm', false);
  page.keyValueRow('Lateral CG (Y from Centerline)', results.cg.y.toFixed(2), 'mm', true);
  page.keyValueRow(
    'Front Axle Reaction',
    `${results.axleReactions.frontForce.toFixed(1)} N  (${results.axleReactions.frontPct.toFixed(2)}%)`,
    'Fz_F',
    false,
  );
  page.keyValueRow(
    'Rear Axle Reaction',
    `${results.axleReactions.rearForce.toFixed(1)} N  (${results.axleReactions.rearPct.toFixed(2)}%)`,
    'Fz_R',
    true,
  );

  // 3. Individual Wheel Normal Reactions
  page.sectionHeading('3. FOUR-CORNER WHEEL NORMAL REACTIONS & CORNER BALANCE');
  const totalWeightKn = results.totalWeightN / 1000;
  const leftForceN = results.wheelLoads.fl + results.wheelLoads.rl;
  const rightForceN = results.wheelLoads.fr + results.wheelLoads.rr;
  const diagFlRrN = results.wheelLoads.fl + results.wheelLoads.rr;
  const diagFrRlN = results.wheelLoads.fr + results.wheelLoads.rl;
  const leftPct = results.totalWeightN > 0 ? (leftForceN / results.totalWeightN) * 100 : 0;
  const rightPct = results.totalWeightN > 0 ? (rightForceN / results.totalWeightN) * 100 : 0;
  const diag1Pct = results.totalWeightN > 0 ? (diagFlRrN / results.totalWeightN) * 100 : 0;

  page.keyValueRow('Front-Left (FL)', `${results.wheelLoads.fl.toFixed(1)} N (${(results.wheelLoads.fl / 1000).toFixed(3)} kN)`, `${results.wheelLoads.flPct.toFixed(2)}%`, false);
  page.keyValueRow('Front-Right (FR)', `${results.wheelLoads.fr.toFixed(1)} N (${(results.wheelLoads.fr / 1000).toFixed(3)} kN)`, `${results.wheelLoads.frPct.toFixed(2)}%`, true);
  page.keyValueRow('Rear-Left (RL)', `${results.wheelLoads.rl.toFixed(1)} N (${(results.wheelLoads.rl / 1000).toFixed(3)} kN)`, `${results.wheelLoads.rlPct.toFixed(2)}%`, false);
  page.keyValueRow('Rear-Right (RR)', `${results.wheelLoads.rr.toFixed(1)} N (${(results.wheelLoads.rr / 1000).toFixed(3)} kN)`, `${results.wheelLoads.rrPct.toFixed(2)}%`, true);
  page.keyValueRow('Left / Right Track Balance', `${leftPct.toFixed(2)}% / ${rightPct.toFixed(2)}%`, `${totalWeightKn.toFixed(3)} kN total`, false);
  page.keyValueRow('Diagonal Cross-Weight (FL+RR / FR+RL)', `${diag1Pct.toFixed(2)}% / ${(100 - diag1Pct).toFixed(2)}%`, `${(diagFlRrN / 1000).toFixed(2)} / ${(diagFrRlN / 1000).toFixed(2)} kN`, true);

  // 4. Component Matrix
  const ensureSpace = (minY: number) => {
    if (page.y < minY) {
      page = startNewPage(true);
    }
  };

  ensureSpace(160);
  page.sectionHeading(`4. APPLIED COMPONENT LOAD MATRIX (${components.length} COMPONENTS)`);
  const renderMatrixHeader = () => {
    page.fillRect(MARGIN_X, page.y - 4, CONTENT_WIDTH, 14, 0.9, 0.93, 0.96);
    page.text(MARGIN_X + 6, page.y, 'Component', { font: 'F2', size: 8 });
    page.text(MARGIN_X + 215, page.y, 'Mass (kg)', { font: 'F2', size: 8 });
    page.text(MARGIN_X + 290, page.y, 'X (mm)', { font: 'F2', size: 8 });
    page.text(MARGIN_X + 365, page.y, 'Y (mm)', { font: 'F2', size: 8 });
    page.text(MARGIN_X + 445, page.y, 'Share (%)', { font: 'F2', size: 8 });
    page.y -= 15;
  };
  renderMatrixHeader();

  components.forEach((comp, idx) => {
    if (page.y < 85) {
      page = startNewPage(true);
      page.sectionHeading('4. APPLIED COMPONENT LOAD MATRIX (CONT.)');
      renderMatrixHeader();
    }
    if (idx % 2 === 1) {
      page.fillRect(MARGIN_X, page.y - 4, CONTENT_WIDTH, 14, 0.96, 0.98, 0.99);
    }
    const sharePct = results.totalMassKg > 0 ? (comp.mass / results.totalMassKg) * 100 : 0;
    page.text(MARGIN_X + 6, page.y, truncateText(comp.name, 34), { font: 'F1', size: 8.2 });
    page.text(MARGIN_X + 215, page.y, comp.mass.toFixed(2), { font: 'F3', size: 8.2 });
    page.text(MARGIN_X + 290, page.y, comp.x.toFixed(0), { font: 'F3', size: 8.2 });
    page.text(MARGIN_X + 365, page.y, comp.y.toFixed(0), { font: 'F3', size: 8.2 });
    page.text(MARGIN_X + 445, page.y, `${sharePct.toFixed(2)}%`, { font: 'F3', size: 8.2 });
    page.y -= 14;
  });

  // 5. Equilibrium & Engineering Scope
  ensureSpace(125);
  page.sectionHeading('5. STATIC EQUILIBRIUM VERIFICATION & ENGINEERING ASSUMPTIONS');
  page.keyValueRow(
    'Equilibrium Residual Error',
    `${results.equilibrium.errorForceN.toFixed(4)} N (${results.equilibrium.errorPct.toFixed(4)}%)`,
    results.equilibrium.isValid ? 'PASS' : 'WARNING',
    false,
  );
  if (results.equilibrium.warningMessage) {
    page.text(MARGIN_X + 8, page.y, truncateText(`Notice: ${results.equilibrium.warningMessage}`, 88), {
      font: 'F2',
      size: 8,
      rgb: [0.72, 0.12, 0.16],
    });
    page.y -= 13;
  }
  page.text(
    MARGIN_X + 8,
    page.y,
    'Assumptions: Rigid chassis, static 1G gravity (g = 9.81 m/s^2), zero accel/braking/cornering.',
    { font: 'F1', size: 7.8, rgb: [0.35, 0.4, 0.48] },
  );

  // Add footers on all pages
  const totalPages = pages.length;
  pages.forEach((pg, index) => {
    pg.drawLine(MARGIN_X, 34, MARGIN_X + CONTENT_WIDTH, 34, 0.82, 0.86, 0.9);
    pg.text(
      MARGIN_X,
      22,
      `E-MOTION Static CAE Analyzer  |  ${truncateText(reportCode, 28)}  |  Generated ${timestamp}`,
      { font: 'F1', size: 7.5, rgb: [0.45, 0.5, 0.56] },
    );
    pg.text(MARGIN_X + CONTENT_WIDTH - 52, 22, `Page ${index + 1} of ${totalPages}`, {
      font: 'F1',
      size: 7.5,
      rgb: [0.45, 0.5, 0.56],
    });
  });

  // Assemble PDF binary objects
  // 1: Catalog, 2: Pages, 3: Font Helvetica, 4: Font Helvetica-Bold, 5: Font Courier
  // Subsequent pairs for each page: (pageObjId, contentStreamObjId)
  const pageEntries: Array<{ pageObjId: number; contentObjId: number; stream: string }> = [];
  let nextId = 6;
  for (const pg of pages) {
    const pageObjId = nextId++;
    const contentObjId = nextId++;
    pageEntries.push({
      pageObjId,
      contentObjId,
      stream: pg.toContentStream(),
    });
  }

  const encoder = new TextEncoder();
  const kidsList = pageEntries.map((p) => `${p.pageObjId} 0 R`).join(' ');
  const objects: string[] = [
    '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n',
    `2 0 obj\n<< /Type /Pages /Kids [${kidsList}] /Count ${pageEntries.length} >>\nendobj\n`,
    '3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n',
    '4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>\nendobj\n',
    '5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Courier >>\nendobj\n',
  ];

  for (const entry of pageEntries) {
    const streamBytesLength = encoder.encode(entry.stream).byteLength;
    objects.push(
      `${entry.pageObjId} 0 obj\n` +
        `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PAGE_WIDTH} ${PAGE_HEIGHT}] ` +
        `/Resources << /Font << /F1 3 0 R /F2 4 0 R /F3 5 0 R >> >> /Contents ${entry.contentObjId} 0 R >>\n` +
        'endobj\n',
    );
    objects.push(
      `${entry.contentObjId} 0 obj\n<< /Length ${streamBytesLength} >>\nstream\n${entry.stream}\nendstream\nendobj\n`,
    );
  }

  const header = '%PDF-1.4\n';
  let body = header;
  const offsets: number[] = [0]; // object 0 free entry

  for (const obj of objects) {
    offsets.push(encoder.encode(body).byteLength);
    body += obj;
  }

  const xrefStart = encoder.encode(body).byteLength;
  const totalObjects = objects.length + 1;
  let xref = `xref\n0 ${totalObjects}\n0000000000 65535 f \n`;
  for (let i = 1; i < offsets.length; i += 1) {
    xref += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  const trailer = `trailer\n<< /Size ${totalObjects} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF\n`;

  return encoder.encode(body + xref + trailer);
}

/**
 * Generates an `application/pdf` Blob using canonical E-MOTION report telemetry.
 */
export function createChassisReportPDFBlob(input: PDFReportInput): Blob {
  const bytes = generateChassisReportPDFBytes(input);
  return new Blob([bytes.buffer as ArrayBuffer], { type: 'application/pdf' });
}
