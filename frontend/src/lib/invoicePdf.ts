import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import type { ClientRecord, CompanySettings, InvoiceRecord } from '../types/models';
import { generateUpiQrDataUrl } from './imageUtils';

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

export async function generateDraftInvoicePdf(params: {
  invoice: InvoiceRecord;
  client?: ClientRecord | null;
  settings?: CompanySettings | null;
  companyName: string;
  includeSignatory?: boolean;
}): Promise<Blob> {
  const { invoice, client, settings, companyName, includeSignatory = true } = params;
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

  if (invoice.status === 'DRAFT') {
    doc.saveGraphicsState();
    doc.setTextColor(225, 225, 225);
    doc.setFont(fontFamily, 'bold');
    doc.setFontSize(30);
    doc.text('DRAFT — PROPOSED INVOICE', 297, 430, { align: 'center', angle: 35 });
    doc.restoreGraphicsState();
  }

  doc.setFont(fontFamily, 'bold');
  doc.setFontSize(18);
  doc.setTextColor(181, 138, 56);
  doc.text('ZIVANTA', 40, 46);

  const isNonGst = invoice.taxMode === 'NON_GST';
  doc.setFontSize(8.5);
  doc.setTextColor(16, 28, 44);
  doc.text('TECHNICAL SOLUTION AND SERVICES', 40, 60);
  doc.setFont(fontFamily, 'normal');
  doc.setTextColor(100, 116, 139);
  doc.text(
    isNonGst ? 'NON-GST INVOICE / BILL OF SUPPLY' : 'PROPOSED TAX INVOICE (NON-E-INVOICE SYSTEM BILL)',
    40,
    73
  );

  doc.setFont(fontFamily, 'bold');
  doc.setTextColor(16, 28, 44);
  doc.setFontSize(9.5);
  doc.text(companyName, 555, 44, { align: 'right' });
  doc.setFont(fontFamily, 'normal');
  doc.setFontSize(8);
  if (settings?.gstin) doc.text(`GSTIN: ${settings.gstin}`, 555, 58, { align: 'right' });
  if (settings?.email) doc.text(`Email: ${settings.email}`, 555, 70, { align: 'right' });
  if (settings?.phone) doc.text(`Phone: ${settings.phone}`, 555, 82, { align: 'right' });

  doc.setDrawColor(181, 138, 56);
  doc.rect(40, 96, 245, 78);
  doc.setFillColor(16, 28, 44);
  doc.rect(40, 96, 245, 20, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont(fontFamily, 'bold');
  doc.setFontSize(9);
  doc.text('Bill To', 48, 109);

  doc.setTextColor(16, 28, 44);
  doc.setFontSize(8.5);
  doc.text(client?.name ?? invoice.clientName, 48, 130);
  doc.setFont(fontFamily, 'normal');
  if (client?.gstin) doc.text(`GSTIN: ${client.gstin}`, 48, 144);
  const addr = client?.addresses.find((a) => a.isDefault) ?? client?.addresses[0];
  if (addr) doc.text(`${addr.line1}${addr.city ? `, ${addr.city}` : ''}`, 48, 158, { maxWidth: 230 });

  doc.rect(310, 96, 245, 78);
  doc.setFillColor(16, 28, 44);
  doc.rect(310, 96, 245, 20, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont(fontFamily, 'bold');
  doc.text(isNonGst ? 'NON-GST BILL OF SUPPLY' : 'PROPOSED TAX INVOICE', 318, 109);

  doc.setTextColor(16, 28, 44);
  doc.setFontSize(8);
  doc.text(`Invoice No.: ${invoice.invoiceNumber ?? 'DRAFT (UNNUMBERED)'}`, 318, 130);
  doc.text(`Invoice Date: ${invoice.invoiceDate}`, 318, 142);
  doc.text(`Due Date: ${invoice.dueDate}`, 318, 154);
  doc.text(`Work Order: ${invoice.workOrderNumber}`, 318, 166);

  autoTable(doc, {
    startY: 192,
    head: [['Sr.', 'Description', 'HSN/SAC', 'GST', 'Qty', 'Rate', 'Amount', 'Total']],
    body: invoice.items.map((it) => [
      String(it.lineNo),
      it.description,
      it.hsnSac ?? '',
      `${it.gstRate}%`,
      it.qty,
      `${currencyPrefix}${it.unitRate}`,
      `${currencyPrefix}${it.lineAmount}`,
      `${currencyPrefix}${it.lineTotal}`
    ]),
    styles: { font: fontFamily, fontSize: 8, textColor: [16, 28, 44] },
    headStyles: { fillColor: [248, 247, 244], textColor: [16, 28, 44], fontStyle: 'bold' },
    margin: { left: 40, right: 40 }
  });

  const afterY = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 320;
  doc.setFont(fontFamily, 'bold');
  doc.setFontSize(9);
  doc.text(`Subtotal: ${currencyPrefix}${invoice.subtotalAmount}`, 555, afterY + 24, { align: 'right' });
  if (invoice.taxMode === 'INTER_STATE') {
    doc.text(`IGST: ${currencyPrefix}${invoice.igstAmount}`, 555, afterY + 38, { align: 'right' });
  } else if (invoice.taxMode === 'NON_GST' || invoice.taxMode === 'EXEMPT') {
    doc.text(
      `${invoice.taxMode === 'NON_GST' ? 'Tax (Non-GST)' : 'Tax (Exempt)'}: ${currencyPrefix}0.00`,
      555,
      afterY + 38,
      { align: 'right' }
    );
  } else {
    doc.text(`CGST: ${currencyPrefix}${invoice.cgstAmount}`, 555, afterY + 38, { align: 'right' });
    doc.text(`SGST: ${currencyPrefix}${invoice.sgstAmount}`, 555, afterY + 52, { align: 'right' });
  }
  doc.text(`Site Visit: ${currencyPrefix}${invoice.siteVisitCharges}`, 555, afterY + 66, { align: 'right' });
  doc.setFontSize(11);
  doc.text(`Total: ${currencyPrefix}${invoice.totalAmount}`, 555, afterY + 84, { align: 'right' });

  if (settings?.upiId) {
    doc.setFont(fontFamily, 'normal');
    doc.setFontSize(8.5);
    doc.text(`UPI Remittance: ${settings.upiId}`, 40, afterY + 38);
  }
  doc.text(`Paid to date: ${currencyPrefix}${invoice.paidAmount}  |  Balance due: ${currencyPrefix}${invoice.balanceDue}`, 40, afterY + 54);

  const resolvedQrDataUrl =
    settings?.paymentQrDataUrl ||
    (await generateUpiQrDataUrl(
      settings?.upiId,
      settings?.legalName || companyName,
      invoice.balanceDue
    ));
  if (resolvedQrDataUrl) {
    try {
      doc.addImage(
        resolvedQrDataUrl,
        imageFormatFromDataUrl(resolvedQrDataUrl),
        40,
        afterY + 64,
        60,
        60
      );
      doc.setFont(fontFamily, 'bold');
      doc.setFontSize(7);
      doc.setTextColor(100, 116, 139);
      doc.text('Scan to Pay', 70, afterY + 132, { align: 'center' });
      doc.setTextColor(16, 28, 44);
    } catch {
      // Skip invalid QR image gracefully
    }
  }

  // Authorised Signatory (Image for Digital / WA / Mail; Blank space for Physical Print)
  const signatoryDataUrl = includeSignatory ? settings?.signatoryImageDataUrl || null : null;
  let sigLabelY = afterY + 136;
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
        sigLabelY - drawH - 4,
        drawW,
        drawH
      );
    } catch {
      // Fall back to blank signatory area
    }
  }
  doc.setFont(fontFamily, 'bold');
  doc.setFontSize(9);
  doc.setTextColor(16, 28, 44);
  doc.text('Authorised Signatory', 555, sigLabelY, { align: 'right' });

  return doc.output('blob');
}
