import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import type { ClientRecord, CompanySettings, QuotationRecord } from '../types/models';
import { generateUpiQrDataUrl } from './imageUtils';

async function loadFontBase64(url: string): Promise<string | null> {
  try {
    const res = await fetch(url);
    if (!res.ok) return null;
    const buf = await res.arrayBuffer();
    const bytes = new Uint8Array(buf);
    let binary = '';
    const chunk = 0x8000;
    for (let i = 0; i < bytes.length; i += chunk) {
      binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
    }
    return btoa(binary);
  } catch {
    return null;
  }
}

function imageFormatFromDataUrl(dataUrl: string): 'PNG' | 'JPEG' {
  return dataUrl.toLowerCase().includes('image/jpeg') ? 'JPEG' : 'PNG';
}

async function getImageDimensions(dataUrl: string): Promise<{ width: number; height: number } | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () =>
      resolve({ width: img.naturalWidth || 120, height: img.naturalHeight || 50 });
    img.onerror = () => resolve(null);
    img.src = dataUrl;
  });
}

export async function generateDraftQuotationPdf(params: {
  quotation: QuotationRecord;
  client?: ClientRecord | null;
  settings?: CompanySettings | null;
  companyName: string;
  includeSignatory?: boolean;
  paymentQrOverrideDataUrl?: string | null;
  signatoryOverrideDataUrl?: string | null;
}): Promise<Blob> {
  const {
    quotation,
    client,
    settings,
    companyName,
    includeSignatory = true,
    paymentQrOverrideDataUrl,
    signatoryOverrideDataUrl
  } = params;
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });

  const [regB64, boldB64] = await Promise.all([
    loadFontBase64('/fonts/NotoSans-Regular.ttf'),
    loadFontBase64('/fonts/NotoSans-Bold.ttf')
  ]);

  let fontFamily = 'helvetica';
  let currencyPrefix = 'INR ';
  if (regB64 && boldB64) {
    doc.addFileToVFS('NotoSans-Regular.ttf', regB64);
    doc.addFont('NotoSans-Regular.ttf', 'NotoSans', 'normal');
    doc.addFileToVFS('NotoSans-Bold.ttf', boldB64);
    doc.addFont('NotoSans-Bold.ttf', 'NotoSans', 'bold');
    fontFamily = 'NotoSans';
    currencyPrefix = '₹ ';
  }

  // Watermark for DRAFT
  if (quotation.status === 'DRAFT') {
    doc.saveGraphicsState();
    doc.setTextColor(225, 225, 225);
    doc.setFont(fontFamily, 'bold');
    doc.setFontSize(34);
    doc.text('DRAFT — NOT OFFICIALLY ISSUED', 297, 430, { align: 'center', angle: 35 });
    doc.restoreGraphicsState();
  }

  // Header
  doc.setFont(fontFamily, 'bold');
  doc.setFontSize(18);
  doc.setTextColor(181, 138, 56);
  doc.text('ZIVANTA', 40, 48);

  doc.setFontSize(8.5);
  doc.setTextColor(16, 28, 44);
  doc.text('TECHNICAL SOLUTION AND SERVICES', 40, 62);
  doc.setFont(fontFamily, 'normal');
  doc.setTextColor(100, 116, 139);
  doc.text('Accuracy Builds Trust', 40, 74);

  // Company Right Block
  doc.setFont(fontFamily, 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(16, 28, 44);
  doc.text(settings?.legalName || companyName, 555, 44, { align: 'right' });
  doc.setFont(fontFamily, 'normal');
  doc.setFontSize(8);
  doc.setTextColor(100, 116, 139);
  let ry = 56;
  if (settings?.addressLine) {
    const addrLines = doc.splitTextToSize(settings.addressLine, 240);
    doc.text(addrLines, 555, ry, { align: 'right' });
    ry += addrLines.length * 10;
  }
  if (settings?.gstin) {
    doc.text(`GSTIN: ${settings.gstin}`, 555, ry, { align: 'right' });
    ry += 11;
  }
  if (settings?.email) {
    doc.text(`Email: ${settings.email}`, 555, ry, { align: 'right' });
  }

  // Info boxes
  const boxTop = 98;
  doc.setFillColor(181, 138, 56);
  doc.rect(40, boxTop, 250, 20, 'F');
  doc.rect(305, boxTop, 250, 20, 'F');
  doc.setFont(fontFamily, 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(255, 255, 255);
  doc.text('Quotation for', 165, boxTop + 13, { align: 'center' });
  doc.text(quotation.serviceTitle, 430, boxTop + 13, { align: 'center' });

  doc.setDrawColor(181, 138, 56);
  doc.rect(40, boxTop + 20, 250, 78);
  doc.rect(305, boxTop + 20, 250, 78);

  doc.setTextColor(16, 28, 44);
  doc.setFont(fontFamily, 'bold');
  doc.setFontSize(9);
  doc.text(client?.name || quotation.clientName, 48, boxTop + 35);
  doc.setFont(fontFamily, 'normal');
  doc.setFontSize(8);
  const contact = client?.contacts?.[0];
  const addr = client?.addresses?.[0];
  if (addr?.line1) doc.text(`${addr.line1}${addr.city ? `, ${addr.city}` : ''}`, 48, boxTop + 48, { maxWidth: 234 });
  if (client?.gstin) doc.text(`GSTIN: ${client.gstin}`, 48, boxTop + 62);
  if (contact?.name) doc.text(`Contact: ${contact.name}`, 48, boxTop + 74);
  if (contact?.phone) doc.text(`Phone: ${contact.phone}`, 48, boxTop + 86);

  const label = quotation.quoteNumber || `DRAFT-${quotation.id.slice(0, 8).toUpperCase()}`;
  const metaRows = [
    ['Quotation No.:', label],
    ['Quotation Date:', quotation.quoteDate],
    ['Valid Till Date:', quotation.validTill],
    ['Reference ID:', quotation.referenceCode || 'PROVISIONAL'],
    ['Prepared By:', quotation.preparedByName || 'Zivanta Team']
  ];
  metaRows.forEach(([k, v], i) => {
    const y = boxTop + 35 + i * 13;
    doc.setFont(fontFamily, 'bold');
    doc.text(k, 313, y);
    doc.setFont(fontFamily, 'normal');
    doc.text(v, 405, y);
  });

  // Items Table
  autoTable(doc, {
    startY: boxTop + 110,
    head: [['Sr.', 'Description', 'GST', 'Qty', 'Rate', 'Amount', 'Total']],
    body: quotation.items.map((item) => [
      String(item.lineNo),
      item.description,
      `${item.gstRate}%`,
      Number(item.qty).toString(),
      `${currencyPrefix}${item.unitRate}`,
      `${currencyPrefix}${item.lineAmount}`,
      `${currencyPrefix}${item.lineTotal}`
    ]),
    styles: { font: fontFamily, fontSize: 8.5, textColor: [16, 28, 44] },
    headStyles: { fillColor: [248, 247, 244], textColor: [16, 28, 44], fontStyle: 'bold' },
    columnStyles: {
      2: { halign: 'right' },
      3: { halign: 'right' },
      4: { halign: 'right' },
      5: { halign: 'right' },
      6: { halign: 'right' }
    }
  });

  const finalY = (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY ?? 360;
  const sumY = finalY + 18;

  // Resolve Payment QR (uploaded image OR auto-generated UPI QR)
  const resolvedQrDataUrl =
    paymentQrOverrideDataUrl ||
    settings?.paymentQrDataUrl ||
    (await generateUpiQrDataUrl(
      settings?.upiId,
      settings?.legalName || companyName,
      quotation.advanceAmount
    ));

  // Left Payment Summary + QR
  doc.setDrawColor(181, 138, 56);
  doc.rect(40, sumY, 270, 96);
  doc.setFont(fontFamily, 'bold');
  doc.setFontSize(9);
  doc.text('Payment & Schedule Summary', 48, sumY + 16);
  doc.setFont(fontFamily, 'normal');
  doc.setFontSize(8);
  const payTextWidth = resolvedQrDataUrl ? 175 : 254;
  doc.text(`Advance Payable (70%): ${currencyPrefix}${quotation.advanceAmount}`, 48, sumY + 34, {
    maxWidth: payTextWidth
  });
  doc.text(
    `Balance on Completion (30%): ${currencyPrefix}${quotation.balanceAmount}`,
    48,
    sumY + 50,
    { maxWidth: payTextWidth }
  );
  if (settings?.upiId) {
    doc.text(`UPI ID: ${settings.upiId}`, 48, sumY + 66, { maxWidth: payTextWidth });
  }
  if (resolvedQrDataUrl) {
    try {
      doc.addImage(
        resolvedQrDataUrl,
        imageFormatFromDataUrl(resolvedQrDataUrl),
        232,
        sumY + 12,
        66,
        66
      );
      doc.setFont(fontFamily, 'bold');
      doc.setFontSize(7);
      doc.setTextColor(100, 116, 139);
      doc.text('Scan to Pay', 265, sumY + 87, { align: 'center' });
      doc.setTextColor(16, 28, 44);
    } catch {
      // Skip invalid QR image gracefully
    }
  }

  // Right Totals Box
  doc.setFillColor(248, 247, 244);
  doc.setDrawColor(203, 213, 225);
  doc.rect(325, sumY, 230, 102, 'FD');

  const totalRows: [string, string, boolean?][] = [
    ['Amount', `${currencyPrefix}${quotation.subtotalAmount}`],
    ...(quotation.taxMode === 'INTER_STATE'
      ? ([['IGST', `${currencyPrefix}${quotation.igstAmount}`]] as [string, string][])
      : ([
          ['CGST', `${currencyPrefix}${quotation.cgstAmount}`],
          ['SGST', `${currencyPrefix}${quotation.sgstAmount}`]
        ] as [string, string][])),
    ['Discount', `${currencyPrefix}${quotation.discountAmount}`],
    ['Site Visit Charges', `${currencyPrefix}${quotation.siteVisitCharges}`],
    ['Total (INR)', `${currencyPrefix}${quotation.totalAmount}`, true]
  ];
  totalRows.forEach(([k, v, bold], idx) => {
    const ry2 = sumY + 16 + idx * 15;
    doc.setFont(fontFamily, bold ? 'bold' : 'normal');
    doc.setFontSize(bold ? 9.5 : 8.5);
    doc.text(k, 335, ry2);
    doc.text(v, 545, ry2, { align: 'right' });
  });

  // Authorised Signatory (Image for Digital PDF; Blank space for Physical Print)
  const signatoryDataUrl = includeSignatory
    ? signatoryOverrideDataUrl || settings?.signatoryImageDataUrl || null
    : null;

  let termsY = sumY + 126;
  if (signatoryDataUrl) {
    const dims = await getImageDimensions(signatoryDataUrl);
    const maxW = 126;
    const maxH = 44;
    let drawW = maxW;
    let drawH = maxH;
    if (dims && dims.width > 0 && dims.height > 0) {
      const ratio = Math.min(maxW / dims.width, maxH / dims.height);
      drawW = Math.max(24, dims.width * ratio);
      drawH = Math.max(16, dims.height * ratio);
    }
    try {
      doc.addImage(
        signatoryDataUrl,
        imageFormatFromDataUrl(signatoryDataUrl),
        555 - drawW,
        termsY - drawH + 4,
        drawW,
        drawH
      );
    } catch {
      // Fall back to blank signatory area if decode fails
    }
    termsY += 16;
  } else {
    // Blank vertical space above Authorised Signatory for manual stamp/signature on printouts
    termsY += 34;
  }

  doc.setFont(fontFamily, 'bold');
  doc.setFontSize(9);
  doc.setTextColor(16, 28, 44);
  doc.text('Authorised Signatory', 555, termsY, { align: 'right' });
  termsY += 20;

  if (quotation.termsSnapshot) {
    if (termsY > 740) {
      doc.addPage();
      termsY = 48;
    }
    doc.setFont(fontFamily, 'bold');
    doc.setFontSize(9);
    doc.setTextColor(181, 138, 56);
    doc.text('Terms & Conditions', 40, termsY);
    termsY += 12;
    doc.setFont(fontFamily, 'normal');
    doc.setFontSize(7.8);
    doc.setTextColor(100, 116, 139);
    const lines = doc.splitTextToSize(quotation.termsSnapshot, 515) as string[];
    for (const line of lines) {
      if (termsY > 790) {
        doc.addPage();
        termsY = 48;
      }
      doc.text(line, 40, termsY);
      termsY += 10.5;
    }
    termsY += 8;
  }

  if (quotation.paymentTermsSnapshot) {
    if (termsY > 740) {
      doc.addPage();
      termsY = 48;
    }
    doc.setFont(fontFamily, 'bold');
    doc.setFontSize(9);
    doc.setTextColor(181, 138, 56);
    doc.text('Payment Terms', 40, termsY);
    termsY += 12;
    doc.setFont(fontFamily, 'normal');
    doc.setFontSize(7.8);
    doc.setTextColor(100, 116, 139);
    const lines = doc.splitTextToSize(quotation.paymentTermsSnapshot, 515) as string[];
    for (const line of lines) {
      if (termsY > 790) {
        doc.addPage();
        termsY = 48;
      }
      doc.text(line, 40, termsY);
      termsY += 10.5;
    }
  }

  return doc.output('blob');
}
