import PDFDocument from 'pdfkit';

/**
 * The letter as a PDF: letterhead, reference and date, addressee, subject, body, signatory and,
 * when asked for, the salary breakup as an annexure. The accepted copy adds an acceptance page.
 *
 * The built-in PDF fonts have no rupee sign, so amounts print as "Rs. 4,80,000".
 */

export interface LetterPdfInput {
  companyName: string;
  address: string;
  footer: string;
  logo?: Buffer | null;
  refNo: string;
  date: Date;
  toName: string;
  toAddress?: string;
  subject: string;
  body: string;
  signatoryName: string;
  signatoryTitle: string;
  signature?: Buffer | null;
  salaryRows?: { name: string; annual: number; monthly: number }[];
  ctc?: number;
}

export interface AcceptanceInput {
  typedName: string;
  acceptedAt: Date;
  ip: string;
  phone: string;
  pdfHash: string;
  signature?: Buffer | null;
}

const INK = '#0f172a';
const MUTED = '#64748b';
const RULE = '#cbd5e1';
const ACCENT = '#1e3a8a';

export const rupees = (n: number) => 'Rs. ' + Math.round(Number(n) || 0).toLocaleString('en-IN');
const longDate = (d: Date) => new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Kolkata' });
const istStamp = (d: Date) => new Date(d).toLocaleString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Kolkata' }) + ' IST';

/** pdfkit reads PNG and JPEG only; anything else is skipped rather than failing the whole letter. */
const usableImage = (b?: Buffer | null) => !!b && b.length > 8 && (
  (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) || (b[0] === 0xff && b[1] === 0xd8)
);

function letterhead(doc: PDFKit.PDFDocument, p: LetterPdfInput) {
  const top = 40;
  let textX = 56;
  if (usableImage(p.logo)) {
    try { doc.image(p.logo as Buffer, 56, top, { fit: [110, 48] }); textX = 180; } catch { /* a broken logo never blocks a letter */ }
  }
  doc.fillColor(ACCENT).font('Helvetica-Bold').fontSize(15).text(p.companyName || '', textX, top + 2, { width: 539 - textX, align: textX > 56 ? 'right' : 'left' });
  if (p.address) doc.fillColor(MUTED).font('Helvetica').fontSize(8.5).text(p.address, textX, doc.y + 2, { width: 539 - textX, align: textX > 56 ? 'right' : 'left' });
  const lineY = Math.max(doc.y + 8, top + 58);
  doc.moveTo(56, lineY).lineTo(539, lineY).lineWidth(1.2).strokeColor(ACCENT).stroke();
  doc.y = lineY + 18;
  doc.x = 56;
}

function footer(doc: PDFKit.PDFDocument, p: LetterPdfInput) {
  const range = doc.bufferedPageRange();
  for (let i = range.start; i < range.start + range.count; i++) {
    doc.switchToPage(i);
    // Writing below the bottom margin would make pdfkit start a new page; lift it while we write.
    const bottom = doc.page.margins.bottom;
    doc.page.margins.bottom = 0;
    const y = doc.page.height - 44;
    doc.moveTo(56, y - 6).lineTo(539, y - 6).lineWidth(0.5).strokeColor(RULE).stroke();
    const left = [p.companyName, p.footer].filter(Boolean).join('  ·  ');
    doc.fillColor(MUTED).font('Helvetica').fontSize(7.5)
      .text(left, 56, y, { width: 380, lineBreak: false })
      .text(`${p.refNo ? p.refNo + '  ·  ' : ''}Page ${i - range.start + 1} of ${range.count}`, 380, y, { width: 159, align: 'right', lineBreak: false });
    doc.page.margins.bottom = bottom;
  }
}

/** Plain paragraphs; a line starting "- " or "• " becomes a bullet. Blank lines separate paragraphs. */
function body(doc: PDFKit.PDFDocument, text: string) {
  const blocks = String(text || '').replace(/\r/g, '').split(/\n{2,}/);
  for (const block of blocks) {
    const lines = block.split('\n').filter((l) => l.trim() !== '');
    if (!lines.length) continue;
    doc.fillColor(INK).font('Helvetica').fontSize(10.5);
    // Within a paragraph, runs of "- " lines are bullets and the other lines are ordinary text.
    let text: string[] = [];
    const flush = () => { if (text.length) { doc.text(text.join('\n'), 56, doc.y, { width: 483, align: 'justify', lineGap: 2.5 }); text = []; } };
    for (const l of lines) {
      if (/^\s*[-•]\s+/.test(l)) { flush(); doc.text('•   ' + l.replace(/^\s*[-•]\s+/, ''), 68, doc.y, { width: 471, lineGap: 2.5 }); }
      else text.push(l);
    }
    flush();
    doc.moveDown(0.7);
  }
}

function signatory(doc: PDFKit.PDFDocument, p: LetterPdfInput) {
  if (doc.y > doc.page.height - 190) doc.addPage();
  doc.moveDown(0.6);
  doc.fillColor(INK).font('Helvetica').fontSize(10.5).text(`For ${p.companyName}`, 56, doc.y);
  const sigTop = doc.y + 6;
  if (usableImage(p.signature)) {
    try { doc.image(p.signature as Buffer, 56, sigTop, { fit: [150, 52] }); } catch { /* skip */ }
  }
  doc.y = sigTop + 58;
  doc.font('Helvetica-Bold').fontSize(10.5).text(p.signatoryName || 'Authorised Signatory', 56, doc.y);
  if (p.signatoryTitle) doc.font('Helvetica').fillColor(MUTED).fontSize(9.5).text(p.signatoryTitle, 56, doc.y);
}

function salaryAnnexure(doc: PDFKit.PDFDocument, p: LetterPdfInput) {
  const rows = p.salaryRows || [];
  if (!rows.length) return;
  doc.addPage();
  letterhead(doc, p);
  doc.fillColor(INK).font('Helvetica-Bold').fontSize(12).text('Annexure A — Compensation structure', 56, doc.y);
  doc.moveDown(0.3);
  doc.fillColor(MUTED).font('Helvetica').fontSize(9).text('All amounts in Indian Rupees.', 56, doc.y);
  doc.moveDown(0.8);
  const col = [56, 330, 440];
  const head = doc.y;
  doc.rect(56, head - 4, 483, 22).fill('#eef2ff');
  doc.fillColor(ACCENT).font('Helvetica-Bold').fontSize(9.5)
    .text('Component', col[0] + 8, head + 2, { width: 260 })
    .text('Per month', col[1], head + 2, { width: 100, align: 'right' })
    .text('Per year', col[2], head + 2, { width: 91, align: 'right' });
  let y = head + 24;
  for (const r of rows) {
    doc.fillColor(INK).font('Helvetica').fontSize(10)
      .text(r.name, col[0] + 8, y, { width: 260 })
      .text(rupees(r.monthly), col[1], y, { width: 100, align: 'right' })
      .text(rupees(r.annual), col[2], y, { width: 91, align: 'right' });
    y += 20;
    doc.moveTo(56, y - 5).lineTo(539, y - 5).lineWidth(0.4).strokeColor(RULE).stroke();
  }
  const total = rows.reduce((n, r) => n + (Number(r.annual) || 0), 0);
  doc.rect(56, y - 2, 483, 22).fill('#f8fafc');
  doc.fillColor(INK).font('Helvetica-Bold').fontSize(10.5)
    .text('Total cost to company (CTC)', col[0] + 8, y + 4, { width: 260 })
    .text(rupees(total / 12), col[1], y + 4, { width: 100, align: 'right' })
    .text(rupees(total), col[2], y + 4, { width: 91, align: 'right' });
  doc.y = y + 40;
  doc.x = 56;
  doc.fillColor(MUTED).font('Helvetica').fontSize(8.5).text('Statutory deductions (professional tax, income tax, employee PF where applicable) are made as per law. The structure may be revised in line with company policy.', 56, doc.y, { width: 483 });
}

function render(p: LetterPdfInput, acceptance?: AcceptanceInput): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margins: { top: 40, bottom: 60, left: 56, right: 56 }, bufferPages: true, info: { Title: p.subject || 'Letter', Author: p.companyName } });
    const chunks: Buffer[] = [];
    doc.on('data', (c) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    letterhead(doc, p);
    doc.fillColor(INK).font('Helvetica').fontSize(10);
    const metaY = doc.y;
    if (p.refNo) doc.text(`Ref: ${p.refNo}`, 56, metaY);
    doc.text(`Date: ${longDate(p.date)}`, 340, metaY, { width: 199, align: 'right' });
    doc.y = metaY + 26; doc.x = 56;

    doc.font('Helvetica-Bold').fontSize(10.5).text('To,', 56, doc.y);
    doc.font('Helvetica').text(p.toName, 56, doc.y);
    if (p.toAddress) doc.fillColor(MUTED).fontSize(9.5).text(p.toAddress, 56, doc.y, { width: 300 });
    doc.moveDown(1);
    if (p.subject) {
      doc.fillColor(INK).font('Helvetica-Bold').fontSize(11).text(`Subject: ${p.subject}`, 56, doc.y, { width: 483 });
      doc.moveDown(0.8);
    }
    body(doc, p.body);
    signatory(doc, p);
    salaryAnnexure(doc, p);

    if (acceptance) {
      doc.addPage();
      letterhead(doc, p);
      doc.fillColor(INK).font('Helvetica-Bold').fontSize(12).text('Acceptance', 56, doc.y);
      doc.moveDown(0.6);
      doc.font('Helvetica').fontSize(10.5).text(`I, ${acceptance.typedName}, have read this letter and accept it on the terms set out above.`, 56, doc.y, { width: 483 });
      const sigTop = doc.y + 12;
      if (usableImage(acceptance.signature)) {
        try { doc.image(acceptance.signature as Buffer, 56, sigTop, { fit: [170, 60] }); } catch { /* skip */ }
        doc.y = sigTop + 66;
      } else doc.y = sigTop;
      doc.font('Helvetica-Bold').text(acceptance.typedName, 56, doc.y);
      doc.moveDown(1.2);
      doc.fillColor(MUTED).font('Helvetica').fontSize(8.5);
      const rows: [string, string][] = [
        ['Accepted on', istStamp(acceptance.acceptedAt)],
        ['Verified mobile', acceptance.phone ? acceptance.phone.replace(/\d(?=\d{4})/g, '•') : '—'],
        ['Verification', 'One-time code sent to the mobile above, entered by the signer'],
        ['IP address', acceptance.ip || '—'],
        ['Letter fingerprint (SHA-256)', acceptance.pdfHash || '—'],
      ];
      for (const [k, v] of rows) doc.text(`${k}: ${v}`, 56, doc.y, { width: 483 });
    }

    footer(doc, p);
    doc.end();
  });
}

export const letterPdf = (p: LetterPdfInput) => render(p);
export const acceptedLetterPdf = (p: LetterPdfInput, a: AcceptanceInput) => render(p, a);
