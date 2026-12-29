package com.zivanta.crm.billing;

import com.lowagie.text.Document;
import com.lowagie.text.Element;
import com.lowagie.text.Font;
import com.lowagie.text.Image;
import com.lowagie.text.PageSize;
import com.lowagie.text.Paragraph;
import com.lowagie.text.Phrase;
import com.lowagie.text.Rectangle;
import com.lowagie.text.pdf.BaseFont;
import com.lowagie.text.pdf.ColumnText;
import com.lowagie.text.pdf.PdfContentByte;
import com.lowagie.text.pdf.PdfPCell;
import com.lowagie.text.pdf.PdfPTable;
import com.lowagie.text.pdf.PdfPageEventHelper;
import com.lowagie.text.pdf.PdfWriter;
import com.zivanta.crm.billing.BillingDtos.InvoiceDto;
import com.zivanta.crm.billing.BillingDtos.InvoiceItemDto;
import com.zivanta.crm.client.ClientDtos.AddressDto;
import com.zivanta.crm.client.ClientDtos.ClientDto;
import com.zivanta.crm.client.ClientDtos.ContactDto;
import com.zivanta.crm.client.ClientService;
import com.zivanta.crm.common.PdfQrSupport;
import com.zivanta.crm.company.CompanyEntity;
import com.zivanta.crm.company.CompanyRepository;
import com.zivanta.crm.company.CompanySettingsEntity;
import com.zivanta.crm.company.CompanySettingsRepository;
import org.springframework.core.io.ClassPathResource;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.awt.Color;
import java.io.ByteArrayOutputStream;
import java.math.BigDecimal;
import java.util.List;
import java.util.Map;
import java.util.UUID;

@Service
public class InvoicePdfService {

    private static final Color NAVY = new Color(16, 28, 44);
    private static final Color GOLD = new Color(181, 138, 56);
    private static final Color IVORY = new Color(248, 247, 244);
    private static final Color MUTED = new Color(100, 116, 139);
    private static final Color BORDER = new Color(203, 213, 225);

    private final BillingService billingService;
    private final ClientService clientService;
    private final CompanyRepository companyRepository;
    private final CompanySettingsRepository settingsRepository;

    public InvoicePdfService(
            BillingService billingService,
            ClientService clientService,
            CompanyRepository companyRepository,
            CompanySettingsRepository settingsRepository
    ) {
        this.billingService = billingService;
        this.clientService = clientService;
        this.companyRepository = companyRepository;
        this.settingsRepository = settingsRepository;
    }

    @Transactional(readOnly = true)
    public byte[] renderPdf(UUID companyId, UUID invoiceId) {
        return renderPdf(companyId, invoiceId, true);
    }

    @Transactional(readOnly = true)
    public byte[] renderPdf(UUID companyId, UUID invoiceId, boolean includeSignatory) {
        InvoiceDto inv = billingService.get(companyId, invoiceId);
        boolean isDraft = inv.status() == InvoiceStatus.DRAFT || inv.issuedSnapshot() == null;

        try (ByteArrayOutputStream out = new ByteArrayOutputStream()) {
            byte[] regularBytes = new ClassPathResource("fonts/NotoSans-Regular.ttf").getContentAsByteArray();
            byte[] boldBytes = new ClassPathResource("fonts/NotoSans-Bold.ttf").getContentAsByteArray();

            BaseFont baseRegular = BaseFont.createFont("NotoSans-Regular.ttf", BaseFont.IDENTITY_H, BaseFont.EMBEDDED, true, regularBytes, null);
            BaseFont baseBold = BaseFont.createFont("NotoSans-Bold.ttf", BaseFont.IDENTITY_H, BaseFont.EMBEDDED, true, boldBytes, null);

            Font fBrand = new Font(baseBold, 16, Font.NORMAL, GOLD);
            Font fSub = new Font(baseBold, 8.5f, Font.NORMAL, NAVY);
            Font fTitle = new Font(baseBold, 10, Font.NORMAL, Color.WHITE);
            Font fBold = new Font(baseBold, 9, Font.NORMAL, NAVY);
            Font fBody = new Font(baseRegular, 8.5f, Font.NORMAL, NAVY);
            Font fMuted = new Font(baseRegular, 8, Font.NORMAL, MUTED);

            Document doc = new Document(PageSize.A4, 34, 34, 32, 36);
            PdfWriter writer = PdfWriter.getInstance(doc, out);
            if (isDraft) {
                writer.setPageEvent(new WatermarkEvent(baseBold, "DRAFT — PROPOSED INVOICE"));
            } else if (inv.status() == InvoiceStatus.VOID) {
                writer.setPageEvent(new WatermarkEvent(baseBold, "VOID INVOICE"));
            }
            doc.open();

            RenderModel model = isDraft
                    ? buildFromLiveEntities(companyId, inv)
                    : buildFromSnapshot(companyId, inv.issuedSnapshot());

            // 1. Header
            PdfPTable header = new PdfPTable(new float[]{1.2f, 1.3f});
            header.setWidthPercentage(100);
            header.setSpacingAfter(10);

            PdfPCell leftHeader = new PdfPCell();
            leftHeader.setBorder(Rectangle.NO_BORDER);
            leftHeader.addElement(new Paragraph("ZIVANTA", fBrand));
            leftHeader.addElement(new Paragraph("TECHNICAL SOLUTION AND SERVICES", fSub));
            boolean isNonGst = "NON_GST".equals(model.taxMode);
            leftHeader.addElement(new Paragraph(
                    isNonGst ? "NON-GST INVOICE / BILL OF SUPPLY" : "PROPOSED TAX INVOICE (NON-FISCAL SYSTEM BILLING)",
                    fMuted));
            header.addCell(leftHeader);

            PdfPCell rightHeader = new PdfPCell();
            rightHeader.setBorder(Rectangle.NO_BORDER);
            rightHeader.setHorizontalAlignment(Element.ALIGN_RIGHT);
            addRightLine(rightHeader, model.companyName, fBold);
            if (hasText(model.companyAddress)) addRightLine(rightHeader, model.companyAddress, fMuted);
            if (hasText(model.companyGstin)) addRightLine(rightHeader, "GSTIN: " + model.companyGstin, fBody);
            if (hasText(model.companyEmail)) addRightLine(rightHeader, "Email: " + model.companyEmail, fBody);
            if (hasText(model.companyPhone)) addRightLine(rightHeader, "Phone: " + model.companyPhone, fBody);
            header.addCell(rightHeader);
            doc.add(header);

            // 2. Client + Invoice Metadata
            PdfPTable metaWrap = new PdfPTable(new float[]{1f, 0.06f, 1f});
            metaWrap.setWidthPercentage(100);
            metaWrap.setSpacingAfter(10);

            PdfPTable clientBox = new PdfPTable(1);
            clientBox.addCell(bannerCell("Bill To", fTitle));
            PdfPCell clientBody = new PdfPCell();
            clientBody.setBorderColor(GOLD);
            clientBody.setPadding(8);
            clientBody.addElement(new Paragraph(model.clientName, fBold));
            if (hasText(model.clientAddress)) clientBody.addElement(new Paragraph(model.clientAddress, fBody));
            if (hasText(model.clientGstin)) clientBody.addElement(new Paragraph("GSTIN: " + model.clientGstin, fBody));
            if (hasText(model.contactName)) clientBody.addElement(new Paragraph("Contact: " + model.contactName, fBody));
            if (hasText(model.contactPhone)) clientBody.addElement(new Paragraph("Phone: " + model.contactPhone, fBody));
            clientBox.addCell(clientBody);

            PdfPCell leftBox = new PdfPCell(clientBox);
            leftBox.setBorder(Rectangle.NO_BORDER);
            leftBox.setPadding(0);
            metaWrap.addCell(leftBox);

            PdfPCell spacer = new PdfPCell();
            spacer.setBorder(Rectangle.NO_BORDER);
            metaWrap.addCell(spacer);

            PdfPTable invBox = new PdfPTable(1);
            invBox.addCell(bannerCell(isNonGst ? "NON-GST BILL OF SUPPLY" : "PROPOSED TAX INVOICE", fTitle));
            PdfPTable kv = new PdfPTable(new float[]{1.05f, 1.25f});
            addKvRow(kv, "Invoice No.:", model.invoiceNumber, fBold, fBody);
            addKvRow(kv, "Invoice Date:", model.invoiceDate, fBold, fBody);
            addKvRow(kv, "Due Date:", model.dueDate, fBold, fBody);
            addKvRow(kv, "Work Order:", model.workOrderNumber, fBold, fBody);
            addKvRow(kv, "Payment Status:", inv.derivedPaymentStatus().name(), fBold, fBody);
            PdfPCell kvWrap = new PdfPCell(kv);
            kvWrap.setBorderColor(GOLD);
            kvWrap.setPadding(6);
            invBox.addCell(kvWrap);

            PdfPCell rightBox = new PdfPCell(invBox);
            rightBox.setBorder(Rectangle.NO_BORDER);
            rightBox.setPadding(0);
            metaWrap.addCell(rightBox);
            doc.add(metaWrap);

            // 3. Items Table
            PdfPTable itemsTable = new PdfPTable(new float[]{0.5f, 2.3f, 0.75f, 0.6f, 0.6f, 0.9f, 0.95f, 1.0f});
            itemsTable.setWidthPercentage(100);
            itemsTable.setHeaderRows(1);
            itemsTable.setSpacingAfter(10);

            for (String h : new String[]{"Sr.", "Description", "HSN/SAC", "GST", "Qty", "Rate", "Amount", "Total"}) {
                PdfPCell hc = new PdfPCell(new Phrase(h, fBold));
                hc.setBackgroundColor(IVORY);
                hc.setBorderColor(BORDER);
                hc.setPadding(5);
                hc.setHorizontalAlignment("Sr.".equals(h) || "Description".equals(h) || "HSN/SAC".equals(h) ? Element.ALIGN_LEFT : Element.ALIGN_RIGHT);
                itemsTable.addCell(hc);
            }

            for (RenderLine line : model.lines) {
                itemsTable.addCell(tableCell(String.valueOf(line.lineNo), fBody, Element.ALIGN_LEFT));
                itemsTable.addCell(tableCell(line.description, fBody, Element.ALIGN_LEFT));
                itemsTable.addCell(tableCell(line.hsnSac, fBody, Element.ALIGN_LEFT));
                itemsTable.addCell(tableCell(line.gstRate + "%", fBody, Element.ALIGN_RIGHT));
                itemsTable.addCell(tableCell(stripTrailingZeros(line.qty), fBody, Element.ALIGN_RIGHT));
                itemsTable.addCell(tableCell("₹ " + line.unitRate, fBody, Element.ALIGN_RIGHT));
                itemsTable.addCell(tableCell("₹ " + line.lineAmount, fBody, Element.ALIGN_RIGHT));
                itemsTable.addCell(tableCell("₹ " + line.lineTotal, fBody, Element.ALIGN_RIGHT));
            }
            doc.add(itemsTable);

            // 4. Lower Split: Bank/UPI + Summary Totals
            PdfPTable lower = new PdfPTable(new float[]{1.15f, 0.08f, 1.0f});
            lower.setWidthPercentage(100);
            lower.setSpacingAfter(12);

            PdfPCell payCell = new PdfPCell();
            payCell.setBorderColor(GOLD);
            payCell.setPadding(8);

            String customQr = model.bankDetails != null ? model.bankDetails.get(PdfQrSupport.KEY_PAYMENT_QR) : null;
            Image qrImage = PdfQrSupport.resolvePaymentQrImage(
                    customQr,
                    model.upiId,
                    model.companyName,
                    inv.balanceDue().toPlainString()
            );

            PdfPCell targetPayText = payCell;
            PdfPTable paySplit = null;
            if (qrImage != null) {
                qrImage.scaleToFit(64f, 64f);
                paySplit = new PdfPTable(new float[]{1.55f, 0.85f});
                paySplit.setWidthPercentage(100);
                targetPayText = new PdfPCell();
                targetPayText.setBorder(Rectangle.NO_BORDER);
                targetPayText.setPadding(0);
            }

            targetPayText.addElement(new Paragraph("Remittance Details (Non-E-Invoice Internal Draft/Bill)", fBold));
            if (hasText(model.upiId)) {
                targetPayText.addElement(new Paragraph("UPI ID: " + model.upiId, fBody));
            }
            if (model.bankDetails != null && !model.bankDetails.isEmpty()) {
                for (Map.Entry<String, String> entry : model.bankDetails.entrySet()) {
                    if (!PdfQrSupport.INTERNAL_BANK_KEYS.contains(entry.getKey())) {
                        targetPayText.addElement(new Paragraph(entry.getKey() + ": " + entry.getValue(), fBody));
                    }
                }
            }
            targetPayText.addElement(new Paragraph("Paid to date: ₹ " + inv.paidAmount().toPlainString(), fBody));
            targetPayText.addElement(new Paragraph("Balance due: ₹ " + inv.balanceDue().toPlainString(), fBold));

            if (qrImage != null && paySplit != null) {
                paySplit.addCell(targetPayText);
                PdfPCell qrCell = new PdfPCell();
                qrCell.setBorder(Rectangle.NO_BORDER);
                qrCell.setPadding(2);
                qrCell.setHorizontalAlignment(Element.ALIGN_CENTER);
                qrCell.setVerticalAlignment(Element.ALIGN_MIDDLE);
                qrImage.setAlignment(Element.ALIGN_CENTER);
                qrCell.addElement(qrImage);
                paySplit.addCell(qrCell);
                payCell.addElement(paySplit);
            }
            lower.addCell(payCell);

            PdfPCell gap = new PdfPCell();
            gap.setBorder(Rectangle.NO_BORDER);
            lower.addCell(gap);

            PdfPTable totals = new PdfPTable(new float[]{1.1f, 0.9f});
            addSummaryRow(totals, "Subtotal", "₹ " + model.subtotalAmount, fBody, false);
            if (!"0.00".equals(model.discountAmount)) {
                addSummaryRow(totals, "Discount", "- ₹ " + model.discountAmount, fBody, false);
            }
            if ("INTER_STATE".equals(model.taxMode)) {
                addSummaryRow(totals, "IGST", "₹ " + model.igstAmount, fBody, false);
            } else if ("NON_GST".equals(model.taxMode) || "EXEMPT".equals(model.taxMode)) {
                addSummaryRow(totals, "NON_GST".equals(model.taxMode) ? "Tax (Non-GST)" : "Tax (Exempt)", "₹ 0.00", fBody, false);
            } else {
                addSummaryRow(totals, "CGST", "₹ " + model.cgstAmount, fBody, false);
                addSummaryRow(totals, "SGST", "₹ " + model.sgstAmount, fBody, false);
            }
            if (!"0.00".equals(model.siteVisitCharges)) {
                addSummaryRow(totals, "Site Visit", "₹ " + model.siteVisitCharges, fBody, false);
            }
            addSummaryRow(totals, "Invoice Total", "₹ " + model.totalAmount, fTitle, true);
            PdfPCell totalsCell = new PdfPCell(totals);
            totalsCell.setBorderColor(GOLD);
            totalsCell.setPadding(0);
            lower.addCell(totalsCell);
            doc.add(lower);

            // Authorised Signatory (Image for Digital / WA / Mail PDF; blank gap for physical Print)
            PdfPTable sigTable = new PdfPTable(1);
            sigTable.setWidthPercentage(100);
            sigTable.setSpacingBefore(6);
            sigTable.setSpacingAfter(8);

            PdfPCell sigCell = new PdfPCell();
            sigCell.setBorder(Rectangle.NO_BORDER);
            sigCell.setHorizontalAlignment(Element.ALIGN_RIGHT);
            sigCell.setPadding(0);

            String sigDataUrl = model.bankDetails != null
                    ? model.bankDetails.get(PdfQrSupport.KEY_SIGNATORY_IMAGE)
                    : null;
            Image sigImage = includeSignatory ? PdfQrSupport.decodeImage(sigDataUrl) : null;
            if (sigImage != null) {
                sigImage.scaleToFit(126f, 44f);
                sigImage.setAlignment(Element.ALIGN_RIGHT);
                sigCell.addElement(sigImage);
            } else {
                Paragraph blankGap = new Paragraph(" ", fBody);
                blankGap.setSpacingBefore(34);
                sigCell.addElement(blankGap);
            }
            Paragraph sig = new Paragraph("Authorised Signatory", fBold);
            sig.setAlignment(Element.ALIGN_RIGHT);
            sig.setSpacingBefore(4);
            sigCell.addElement(sig);
            sigTable.addCell(sigCell);
            doc.add(sigTable);

            if (hasText(model.notes)) {
                Paragraph p = new Paragraph("Notes: " + model.notes, fMuted);
                p.setSpacingAfter(8);
                doc.add(p);
            }

            doc.add(new Paragraph("Note: This document is a Zivanta CRM Proposed Tax Invoice (system billing without government IRN/E-Invoice QR).", fMuted));
            doc.close();
            return out.toByteArray();
        } catch (Exception ex) {
            throw new IllegalStateException("Failed to generate invoice PDF", ex);
        }
    }

    private RenderModel buildFromLiveEntities(UUID companyId, InvoiceDto inv) {
        CompanyEntity company = companyRepository.findById(companyId).orElseThrow();
        CompanySettingsEntity settings = settingsRepository.findById(companyId).orElseThrow();
        ClientDto client = clientService.get(companyId, inv.clientId());

        AddressDto billingAddr = client.addresses().stream()
                .filter(AddressDto::isDefault)
                .findFirst()
                .orElse(client.addresses().isEmpty() ? null : client.addresses().get(0));
        ContactDto primaryContact = client.contacts().stream()
                .filter(ContactDto::isPrimary)
                .findFirst()
                .orElse(client.contacts().isEmpty() ? null : client.contacts().get(0));

        List<RenderLine> lines = inv.items().stream().map(this::fromItemDto).toList();
        return new RenderModel(
                company.getTradeName() != null && !company.getTradeName().isBlank() ? company.getTradeName() : company.getLegalName(),
                settings.getGstin(), settings.getAddressLine(),
                settings.getEmail(), settings.getPhone(), settings.getUpiId(), settings.getBankDetailsJson(),
                client.name(), client.gstin(),
                formatAddress(billingAddr),
                primaryContact == null ? "" : primaryContact.name(),
                primaryContact == null ? "" : primaryContact.phone(),
                inv.invoiceNumber() != null ? inv.invoiceNumber() : "DRAFT",
                inv.invoiceDate().toString(),
                inv.dueDate().toString(),
                inv.workOrderNumber(),
                inv.taxMode().name(),
                inv.subtotalAmount().toPlainString(),
                inv.discountAmount().toPlainString(),
                inv.cgstAmount().toPlainString(),
                inv.sgstAmount().toPlainString(),
                inv.igstAmount().toPlainString(),
                inv.siteVisitCharges().toPlainString(),
                inv.totalAmount().toPlainString(),
                inv.notes() == null ? "" : inv.notes(),
                lines
        );
    }

    @SuppressWarnings("unchecked")
    private RenderModel buildFromSnapshot(UUID companyId, Map<String, Object> snap) {
        List<Map<String, Object>> rawItems = (List<Map<String, Object>>) snap.getOrDefault("items", List.of());
        List<RenderLine> lines = rawItems.stream()
                .map(m -> new RenderLine(
                        ((Number) m.get("lineNo")).intValue(),
                        str(m.get("description")),
                        str(m.get("hsnSac")),
                        str(m.get("gstRate")),
                        str(m.get("qty")),
                        str(m.get("unitRate")),
                        str(m.get("lineAmount")),
                        str(m.get("lineTotal"))
                ))
                .toList();

        Map<String, String> bankDetails = new java.util.LinkedHashMap<>();
        if (snap.get("bankDetails") instanceof Map<?, ?> bm) {
            bm.forEach((k, v) -> {
                if (k != null && v != null) {
                    bankDetails.put(String.valueOf(k), String.valueOf(v));
                }
            });
        }

        // Backfill live Payment QR / Authorised Signatory / UPI ID if an older snapshot lacks them
        String upiId = str(snap.get("upiId"));
        CompanySettingsEntity liveSettings = settingsRepository.findById(companyId).orElse(null);
        if (liveSettings != null) {
            if (!hasText(upiId) && hasText(liveSettings.getUpiId())) {
                upiId = liveSettings.getUpiId();
            }
            Map<String, String> liveBank = liveSettings.getBankDetailsJson();
            if (liveBank != null) {
                if (!hasText(bankDetails.get(PdfQrSupport.KEY_PAYMENT_QR))
                        && hasText(liveBank.get(PdfQrSupport.KEY_PAYMENT_QR))) {
                    bankDetails.put(PdfQrSupport.KEY_PAYMENT_QR, liveBank.get(PdfQrSupport.KEY_PAYMENT_QR));
                }
                if (!hasText(bankDetails.get(PdfQrSupport.KEY_SIGNATORY_IMAGE))
                        && hasText(liveBank.get(PdfQrSupport.KEY_SIGNATORY_IMAGE))) {
                    bankDetails.put(PdfQrSupport.KEY_SIGNATORY_IMAGE, liveBank.get(PdfQrSupport.KEY_SIGNATORY_IMAGE));
                }
            }
        }

        return new RenderModel(
                str(snap.get("companyName")),
                str(snap.get("companyGstin")),
                str(snap.get("companyAddress")),
                str(snap.get("companyEmail")),
                str(snap.get("companyPhone")),
                upiId,
                bankDetails,
                str(snap.get("clientName")),
                str(snap.get("clientGstin")),
                str(snap.get("clientAddress")),
                str(snap.get("contactName")),
                str(snap.get("contactPhone")),
                str(snap.get("invoiceNumber")),
                str(snap.get("invoiceDate")),
                str(snap.get("dueDate")),
                str(snap.get("workOrderNumber")),
                str(snap.get("taxMode")),
                str(snap.get("subtotalAmount")),
                str(snap.get("discountAmount")),
                str(snap.get("cgstAmount")),
                str(snap.get("sgstAmount")),
                str(snap.get("igstAmount")),
                str(snap.get("siteVisitCharges")),
                str(snap.get("totalAmount")),
                str(snap.get("notes")),
                lines
        );
    }

    private RenderLine fromItemDto(InvoiceItemDto it) {
        return new RenderLine(
                it.lineNo(),
                it.description(),
                it.hsnSac() == null ? "" : it.hsnSac(),
                it.gstRate().toPlainString(),
                it.qty().toPlainString(),
                it.unitRate().toPlainString(),
                it.lineAmount().toPlainString(),
                it.lineTotal().toPlainString()
        );
    }

    private PdfPCell bannerCell(String text, Font font) {
        PdfPCell cell = new PdfPCell(new Phrase(text, font));
        cell.setBackgroundColor(NAVY);
        cell.setBorderColor(GOLD);
        cell.setPadding(6);
        return cell;
    }

    private PdfPCell tableCell(String text, Font font, int align) {
        PdfPCell c = new PdfPCell(new Phrase(text, font));
        c.setBorderColor(BORDER);
        c.setPadding(5);
        c.setHorizontalAlignment(align);
        return c;
    }

    private void addKvRow(PdfPTable table, String key, String val, Font fk, Font fv) {
        PdfPCell c1 = new PdfPCell(new Phrase(key, fk));
        c1.setBorder(Rectangle.NO_BORDER);
        c1.setPadding(3);
        PdfPCell c2 = new PdfPCell(new Phrase(val == null ? "-" : val, fv));
        c2.setBorder(Rectangle.NO_BORDER);
        c2.setPadding(3);
        table.addCell(c1);
        table.addCell(c2);
    }

    private void addSummaryRow(PdfPTable table, String label, String val, Font f, boolean highlight) {
        PdfPCell c1 = new PdfPCell(new Phrase(label, f));
        PdfPCell c2 = new PdfPCell(new Phrase(val, f));
        c1.setPadding(5);
        c2.setPadding(5);
        c2.setHorizontalAlignment(Element.ALIGN_RIGHT);
        c1.setBorderColor(BORDER);
        c2.setBorderColor(BORDER);
        if (highlight) {
            c1.setBackgroundColor(NAVY);
            c2.setBackgroundColor(NAVY);
        }
        table.addCell(c1);
        table.addCell(c2);
    }

    private void addRightLine(PdfPCell cell, String text, Font font) {
        Paragraph p = new Paragraph(text, font);
        p.setAlignment(Element.ALIGN_RIGHT);
        cell.addElement(p);
    }

    private String stripTrailingZeros(String qty) {
        return new BigDecimal(qty).stripTrailingZeros().toPlainString();
    }

    private String formatAddress(AddressDto a) {
        if (a == null) return "";
        StringBuilder sb = new StringBuilder();
        if (hasText(a.line1())) sb.append(a.line1().trim());
        if (hasText(a.line2())) sb.append(", ").append(a.line2().trim());
        if (hasText(a.city())) sb.append(", ").append(a.city().trim());
        if (hasText(a.state())) sb.append(", ").append(a.state().trim());
        if (hasText(a.pincode())) sb.append(" - ").append(a.pincode().trim());
        return sb.toString();
    }

    private boolean hasText(String s) {
        return s != null && !s.isBlank();
    }

    private String str(Object o) {
        return o == null ? "" : String.valueOf(o);
    }

    private record RenderLine(
            int lineNo,
            String description,
            String hsnSac,
            String gstRate,
            String qty,
            String unitRate,
            String lineAmount,
            String lineTotal
    ) {}

    private record RenderModel(
            String companyName,
            String companyGstin,
            String companyAddress,
            String companyEmail,
            String companyPhone,
            String upiId,
            Map<String, String> bankDetails,
            String clientName,
            String clientGstin,
            String clientAddress,
            String contactName,
            String contactPhone,
            String invoiceNumber,
            String invoiceDate,
            String dueDate,
            String workOrderNumber,
            String taxMode,
            String subtotalAmount,
            String discountAmount,
            String cgstAmount,
            String sgstAmount,
            String igstAmount,
            String siteVisitCharges,
            String totalAmount,
            String notes,
            List<RenderLine> lines
    ) {}

    private static class WatermarkEvent extends PdfPageEventHelper {
        private final Font watermarkFont;
        private final String label;

        WatermarkEvent(BaseFont baseBold, String label) {
            this.watermarkFont = new Font(baseBold, 34, Font.BOLD, new Color(210, 214, 220));
            this.label = label;
        }

        @Override
        public void onEndPage(PdfWriter writer, Document document) {
            PdfContentByte under = writer.getDirectContentUnder();
            ColumnText.showTextAligned(under, Element.ALIGN_CENTER,
                    new Phrase(label, watermarkFont),
                    297.5f, 421f, 38f);
        }
    }
}
