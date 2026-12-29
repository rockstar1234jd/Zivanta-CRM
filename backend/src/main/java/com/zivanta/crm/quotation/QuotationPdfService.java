package com.zivanta.crm.quotation;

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
import com.zivanta.crm.client.ClientDtos.AddressDto;
import com.zivanta.crm.client.ClientDtos.ClientDto;
import com.zivanta.crm.client.ClientDtos.ContactDto;
import com.zivanta.crm.client.ClientService;
import com.zivanta.crm.common.PdfQrSupport;
import com.zivanta.crm.company.CompanyEntity;
import com.zivanta.crm.company.CompanyRepository;
import com.zivanta.crm.company.CompanySettingsEntity;
import com.zivanta.crm.quotation.QuotationDtos.QuotationDto;
import com.zivanta.crm.quotation.QuotationDtos.QuotationItemDto;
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
public class QuotationPdfService {

    private static final Color NAVY = new Color(16, 28, 44);
    private static final Color GOLD = new Color(181, 138, 56);
    private static final Color IVORY = new Color(248, 247, 244);
    private static final Color MUTED = new Color(100, 116, 139);
    private static final Color BORDER = new Color(203, 213, 225);

    private final QuotationService quotationService;
    private final ClientService clientService;
    private final CompanyRepository companyRepository;

    public QuotationPdfService(
            QuotationService quotationService,
            ClientService clientService,
            CompanyRepository companyRepository
    ) {
        this.quotationService = quotationService;
        this.clientService = clientService;
        this.companyRepository = companyRepository;
    }

    @Transactional(readOnly = true)
    public byte[] renderPdf(UUID companyId, UUID quotationId) {
        return renderPdf(companyId, quotationId, true);
    }

    @Transactional(readOnly = true)
    public byte[] renderPdf(UUID companyId, UUID quotationId, boolean includeSignatory) {
        QuotationDto q = quotationService.get(companyId, quotationId);
        boolean isDraft = q.status() == QuotationStatus.DRAFT || q.issuedSnapshot() == null;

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
                writer.setPageEvent(new DraftWatermarkEvent(baseBold));
            }
            doc.open();

            RenderModel model = isDraft
                    ? buildFromLiveEntities(companyId, q)
                    : buildFromSnapshot(companyId, q.issuedSnapshot());

            // 1. Brand Header
            PdfPTable header = new PdfPTable(new float[]{1.2f, 1.3f});
            header.setWidthPercentage(100);
            header.setSpacingAfter(10);

            PdfPCell leftHeader = new PdfPCell();
            leftHeader.setBorder(Rectangle.NO_BORDER);
            leftHeader.addElement(new Paragraph("ZIVANTA", fBrand));
            leftHeader.addElement(new Paragraph("TECHNICAL SOLUTION AND SERVICES", fSub));
            leftHeader.addElement(new Paragraph("Accuracy Builds Trust", fMuted));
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

            // 2. Client & Quotation Metadata Panels
            PdfPTable metaWrap = new PdfPTable(new float[]{1f, 0.06f, 1f});
            metaWrap.setWidthPercentage(100);
            metaWrap.setSpacingAfter(10);

            PdfPTable clientBox = new PdfPTable(1);
            clientBox.addCell(bannerCell("Quotation for", fTitle));
            PdfPCell clientBody = new PdfPCell();
            clientBody.setBorderColor(GOLD);
            clientBody.setPadding(8);
            clientBody.addElement(new Paragraph(model.clientName, fBold));
            if (hasText(model.clientAddress)) clientBody.addElement(new Paragraph(model.clientAddress, fBody));
            if (hasText(model.clientGstin)) clientBody.addElement(new Paragraph("GSTIN: " + model.clientGstin, fBody));
            if (hasText(model.contactName)) clientBody.addElement(new Paragraph("Contact: " + model.contactName, fBody));
            if (hasText(model.contactEmail)) clientBody.addElement(new Paragraph("Email: " + model.contactEmail, fBody));
            if (hasText(model.contactPhone)) clientBody.addElement(new Paragraph("Phone: " + model.contactPhone, fBody));
            clientBox.addCell(clientBody);

            PdfPCell leftBoxCell = new PdfPCell(clientBox);
            leftBoxCell.setBorder(Rectangle.NO_BORDER);
            leftBoxCell.setPadding(0);
            metaWrap.addCell(leftBoxCell);

            PdfPCell spacer = new PdfPCell();
            spacer.setBorder(Rectangle.NO_BORDER);
            metaWrap.addCell(spacer);

            PdfPTable quoteBox = new PdfPTable(1);
            quoteBox.addCell(bannerCell(model.serviceTitle, fTitle));
            PdfPTable kv = new PdfPTable(new float[]{1.05f, 1.25f});
            addKvRow(kv, "Quotation No.:", model.quoteNumber, fBold, fBody);
            addKvRow(kv, "Quotation Date:", model.quoteDate, fBold, fBody);
            addKvRow(kv, "Valid Till Date:", model.validTill, fBold, fBody);
            addKvRow(kv, "Reference ID:", model.referenceCode, fBold, fBody);
            addKvRow(kv, "Prepared By:", model.preparedBy, fBold, fBody);
            PdfPCell kvWrapper = new PdfPCell(kv);
            kvWrapper.setBorderColor(GOLD);
            kvWrapper.setPadding(6);
            quoteBox.addCell(kvWrapper);

            PdfPCell rightBoxCell = new PdfPCell(quoteBox);
            rightBoxCell.setBorder(Rectangle.NO_BORDER);
            rightBoxCell.setPadding(0);
            metaWrap.addCell(rightBoxCell);
            doc.add(metaWrap);

            // 3. Line Items Table
            PdfPTable itemsTable = new PdfPTable(new float[]{0.55f, 2.5f, 0.7f, 0.65f, 0.95f, 1.0f, 1.05f});
            itemsTable.setWidthPercentage(100);
            itemsTable.setHeaderRows(1);
            itemsTable.setSpacingAfter(10);

            for (String h : new String[]{"Sr.", "Description", "GST", "Qty", "Rate", "Amount", "Total"}) {
                PdfPCell hc = new PdfPCell(new Phrase(h, fBold));
                hc.setBackgroundColor(IVORY);
                hc.setBorderColor(BORDER);
                hc.setPadding(6);
                hc.setHorizontalAlignment("Sr.".equals(h) || "Description".equals(h) ? Element.ALIGN_LEFT : Element.ALIGN_RIGHT);
                itemsTable.addCell(hc);
            }

            for (RenderLine line : model.lines) {
                itemsTable.addCell(tableCell(String.valueOf(line.lineNo), fBody, Element.ALIGN_LEFT));
                itemsTable.addCell(tableCell(line.description, fBody, Element.ALIGN_LEFT));
                itemsTable.addCell(tableCell(line.gstRate + "%", fBody, Element.ALIGN_RIGHT));
                itemsTable.addCell(tableCell(stripTrailingZeros(line.qty), fBody, Element.ALIGN_RIGHT));
                itemsTable.addCell(tableCell("₹ " + line.unitRate, fBody, Element.ALIGN_RIGHT));
                itemsTable.addCell(tableCell("₹ " + line.lineAmount, fBody, Element.ALIGN_RIGHT));
                itemsTable.addCell(tableCell("₹ " + line.lineTotal, fBody, Element.ALIGN_RIGHT));
            }
            doc.add(itemsTable);

            // 4. Lower Split: Payment Info + Summary Totals
            PdfPTable lower = new PdfPTable(new float[]{1.15f, 0.08f, 1.0f});
            lower.setWidthPercentage(100);
            lower.setSpacingAfter(14);

            PdfPCell payCell = new PdfPCell();
            payCell.setBorderColor(GOLD);
            payCell.setPadding(8);

            Image qrImage = PdfQrSupport.resolvePaymentQrImage(
                    model.paymentQrDataUrl,
                    model.upiId,
                    model.companyName,
                    model.advanceAmount
            );
            if (qrImage != null) {
                qrImage.scaleToFit(66f, 66f);
                PdfPTable paySplit = new PdfPTable(new float[]{1.55f, 0.85f});
                paySplit.setWidthPercentage(100);

                PdfPCell payText = new PdfPCell();
                payText.setBorder(Rectangle.NO_BORDER);
                payText.setPadding(0);
                payText.addElement(new Paragraph("Payment & Schedule Summary", fBold));
                if (hasText(model.upiId)) {
                    payText.addElement(new Paragraph("UPI ID: " + model.upiId, fBody));
                }
                payText.addElement(new Paragraph("Advance Payable (70%): ₹ " + model.advanceAmount, fBody));
                payText.addElement(new Paragraph("Balance on Completion (30%): ₹ " + model.balanceAmount, fBody));
                payText.addElement(new Paragraph("Currency: INR (All amounts authoritative on server)", fMuted));
                paySplit.addCell(payText);

                PdfPCell qrCell = new PdfPCell();
                qrCell.setBorder(Rectangle.NO_BORDER);
                qrCell.setPadding(2);
                qrCell.setHorizontalAlignment(Element.ALIGN_CENTER);
                qrCell.setVerticalAlignment(Element.ALIGN_MIDDLE);
                qrImage.setAlignment(Element.ALIGN_CENTER);
                qrCell.addElement(qrImage);
                Paragraph scanLbl = new Paragraph("Scan to Pay", new Font(baseBold, 7.2f, Font.NORMAL, MUTED));
                scanLbl.setAlignment(Element.ALIGN_CENTER);
                scanLbl.setSpacingBefore(2);
                qrCell.addElement(scanLbl);
                paySplit.addCell(qrCell);
                payCell.addElement(paySplit);
            } else {
                payCell.addElement(new Paragraph("Payment & Schedule Summary", fBold));
                if (hasText(model.upiId)) {
                    payCell.addElement(new Paragraph("UPI ID: " + model.upiId, fBody));
                }
                payCell.addElement(new Paragraph("Advance Payable (70%): ₹ " + model.advanceAmount, fBody));
                payCell.addElement(new Paragraph("Balance on Completion (30%): ₹ " + model.balanceAmount, fBody));
                payCell.addElement(new Paragraph("Currency: INR (All amounts authoritative on server)", fMuted));
            }
            lower.addCell(payCell);

            PdfPCell gap = new PdfPCell();
            gap.setBorder(Rectangle.NO_BORDER);
            lower.addCell(gap);

            PdfPTable totals = new PdfPTable(new float[]{1.25f, 1f});
            addKvRow(totals, "Amount", "₹ " + model.subtotal, fBody, fBody, true);
            if ("INTER_STATE".equals(model.taxMode)) {
                addKvRow(totals, "IGST", "₹ " + model.igst, fBody, fBody, true);
            } else if ("NON_GST".equals(model.taxMode) || "EXEMPT".equals(model.taxMode)) {
                addKvRow(totals, "NON_GST".equals(model.taxMode) ? "Tax (Non-GST)" : "Tax (Exempt)", "₹ 0.00", fBody, fBody, true);
            } else {
                addKvRow(totals, "CGST", "₹ " + model.cgst, fBody, fBody, true);
                addKvRow(totals, "SGST", "₹ " + model.sgst, fBody, fBody, true);
            }
            addKvRow(totals, "Discount", "₹ " + model.discount, fBody, fBody, true);
            addKvRow(totals, "Site Visit Charges", "₹ " + model.siteVisit, fBody, fBody, true);
            addKvRow(totals, "Total (INR)", "₹ " + model.total, fBold, fBold, true);
            PdfPCell totalsWrap = new PdfPCell(totals);
            totalsWrap.setBorderColor(BORDER);
            totalsWrap.setBackgroundColor(IVORY);
            totalsWrap.setPadding(8);
            lower.addCell(totalsWrap);
            doc.add(lower);

            // 5. Signatory & Terms
            PdfPTable sigTable = new PdfPTable(1);
            sigTable.setWidthPercentage(100);
            sigTable.setSpacingBefore(6);
            sigTable.setSpacingAfter(10);

            PdfPCell sigCell = new PdfPCell();
            sigCell.setBorder(Rectangle.NO_BORDER);
            sigCell.setHorizontalAlignment(Element.ALIGN_RIGHT);
            sigCell.setPadding(0);

            Image sigImage = includeSignatory ? PdfQrSupport.decodeImage(model.signatoryImageDataUrl) : null;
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

            if (hasText(model.terms)) {
                doc.add(new Paragraph("Terms & Conditions", new Font(baseBold, 9, Font.NORMAL, GOLD)));
                doc.add(new Paragraph(model.terms, fMuted));
            }
            if (hasText(model.paymentTerms)) {
                Paragraph pt = new Paragraph("Payment Terms", new Font(baseBold, 9, Font.NORMAL, GOLD));
                pt.setSpacingBefore(6);
                doc.add(pt);
                doc.add(new Paragraph(model.paymentTerms, fMuted));
            }

            doc.close();
            return out.toByteArray();
        } catch (Exception ex) {
            throw new IllegalStateException("Failed to generate quotation PDF", ex);
        }
    }

    private RenderModel buildFromLiveEntities(UUID companyId, QuotationDto q) {
        CompanyEntity company = companyRepository.findById(companyId).orElseThrow();
        CompanySettingsEntity settings = quotationService.loadSettings(companyId);
        ClientDto client = clientService.get(companyId, q.clientId());

        ContactDto contact = client.contacts().isEmpty() ? null : client.contacts().get(0);
        AddressDto addr = client.addresses().isEmpty() ? null : client.addresses().get(0);
        String clientAddr = addr == null ? "" : joinParts(addr.line1(), addr.city(), addr.state(), addr.pincode());

        List<RenderLine> lines = q.items().stream()
                .map(i -> new RenderLine(
                        i.lineNo(), i.description(), i.gstRate().toPlainString(),
                        i.qty().toPlainString(), i.unitRate().toPlainString(),
                        i.lineAmount().toPlainString(), i.lineTotal().toPlainString()))
                .toList();

        Map<String, String> bankDetails = settings.getBankDetailsJson() != null ? settings.getBankDetailsJson() : Map.of();

        return new RenderModel(
                company.getLegalName(), settings.getAddressLine(), settings.getGstin(),
                settings.getEmail(), settings.getPhone(), settings.getUpiId(),
                bankDetails.get(PdfQrSupport.KEY_PAYMENT_QR),
                bankDetails.get(PdfQrSupport.KEY_SIGNATORY_IMAGE),
                client.name(), clientAddr, client.gstin(),
                contact != null ? contact.name() : "", contact != null ? contact.email() : "", contact != null ? contact.phone() : "",
                q.serviceTitle(),
                q.quoteNumber() != null ? q.quoteNumber() : "DRAFT-" + q.id().toString().substring(0, 8).toUpperCase(),
                q.quoteDate().toString(), q.validTill().toString(),
                q.referenceCode() != null ? q.referenceCode() : "PROVISIONAL",
                q.preparedByName() != null ? q.preparedByName() : "Zivanta Team",
                q.taxMode().name(),
                q.subtotalAmount().toPlainString(), q.cgstAmount().toPlainString(), q.sgstAmount().toPlainString(),
                q.igstAmount().toPlainString(), q.discountAmount().toPlainString(), q.siteVisitCharges().toPlainString(),
                q.totalAmount().toPlainString(), q.advanceAmount().toPlainString(), q.balanceAmount().toPlainString(),
                q.termsSnapshot(), q.paymentTermsSnapshot(), lines
        );
    }

    @SuppressWarnings("unchecked")
    private RenderModel buildFromSnapshot(UUID companyId, Map<String, Object> snap) {
        Map<String, Object> company = (Map<String, Object>) snap.getOrDefault("company", Map.of());
        CompanySettingsEntity liveSettings = quotationService.loadSettings(companyId);
        Map<String, String> liveBank = liveSettings.getBankDetailsJson() != null ? liveSettings.getBankDetailsJson() : Map.of();
        String paymentQrDataUrl = str(company.get("paymentQrDataUrl"));
        if (!hasText(paymentQrDataUrl)) {
            paymentQrDataUrl = liveBank.getOrDefault(PdfQrSupport.KEY_PAYMENT_QR, "");
        }
        String signatoryImageDataUrl = str(company.get("signatoryImageDataUrl"));
        if (!hasText(signatoryImageDataUrl)) {
            signatoryImageDataUrl = liveBank.getOrDefault(PdfQrSupport.KEY_SIGNATORY_IMAGE, "");
        }
        String upiId = str(company.get("upiId"));
        if (!hasText(upiId) && hasText(liveSettings.getUpiId())) {
            upiId = liveSettings.getUpiId();
        }
        Map<String, Object> client = (Map<String, Object>) snap.getOrDefault("client", Map.of());
        List<Map<String, Object>> contacts = (List<Map<String, Object>>) client.getOrDefault("contacts", List.of());
        List<Map<String, Object>> addresses = (List<Map<String, Object>>) client.getOrDefault("addresses", List.of());
        Map<String, Object> contact = contacts.isEmpty() ? Map.of() : contacts.get(0);
        Map<String, Object> addr = addresses.isEmpty() ? Map.of() : addresses.get(0);
        String clientAddr = joinParts(str(addr.get("line1")), str(addr.get("city")), str(addr.get("state")), str(addr.get("pincode")));

        List<Map<String, Object>> rawItems = (List<Map<String, Object>>) snap.getOrDefault("items", List.of());
        List<RenderLine> lines = rawItems.stream()
                .map(m -> new RenderLine(
                        ((Number) m.get("lineNo")).intValue(),
                        str(m.get("description")), str(m.get("gstRate")),
                        str(m.get("qty")), str(m.get("unitRate")),
                        str(m.get("lineAmount")), str(m.get("lineTotal"))))
                .toList();

        return new RenderModel(
                str(company.get("legalName")), str(company.get("addressLine")), str(company.get("gstin")),
                str(company.get("email")), str(company.get("phone")), upiId,
                paymentQrDataUrl, signatoryImageDataUrl,
                str(client.get("name")), clientAddr, str(client.get("gstin")),
                str(contact.get("name")), str(contact.get("email")), str(contact.get("phone")),
                str(snap.get("serviceTitle")), str(snap.get("quoteNumber")),
                str(snap.get("quoteDate")), str(snap.get("validTill")),
                str(snap.get("referenceCode")), str(snap.get("preparedByName")),
                str(snap.get("taxMode")),
                str(snap.get("subtotalAmount")), str(snap.get("cgstAmount")), str(snap.get("sgstAmount")),
                str(snap.get("igstAmount")), str(snap.get("discountAmount")), str(snap.get("siteVisitCharges")),
                str(snap.get("totalAmount")), str(snap.get("advanceAmount")), str(snap.get("balanceAmount")),
                str(snap.get("termsSnapshot")), str(snap.get("paymentTermsSnapshot")), lines
        );
    }

    private PdfPCell bannerCell(String text, Font font) {
        PdfPCell cell = new PdfPCell(new Phrase(text, font));
        cell.setBackgroundColor(GOLD);
        cell.setBorderColor(GOLD);
        cell.setPadding(6);
        cell.setHorizontalAlignment(Element.ALIGN_CENTER);
        return cell;
    }

    private PdfPCell tableCell(String text, Font font, int align) {
        PdfPCell cell = new PdfPCell(new Phrase(text, font));
        cell.setBorderColor(BORDER);
        cell.setPadding(5.5f);
        cell.setHorizontalAlignment(align);
        return cell;
    }

    private void addRightLine(PdfPCell cell, String text, Font font) {
        Paragraph p = new Paragraph(text, font);
        p.setAlignment(Element.ALIGN_RIGHT);
        cell.addElement(p);
    }

    private void addKvRow(PdfPTable table, String k, String v, Font kf, Font vf) {
        addKvRow(table, k, v, kf, vf, false);
    }

    private void addKvRow(PdfPTable table, String k, String v, Font kf, Font vf, boolean rightAlignVal) {
        PdfPCell kc = new PdfPCell(new Phrase(k, kf));
        kc.setBorder(Rectangle.NO_BORDER);
        kc.setPadding(2.5f);
        table.addCell(kc);

        PdfPCell vc = new PdfPCell(new Phrase(v == null ? "" : v, vf));
        vc.setBorder(Rectangle.NO_BORDER);
        vc.setPadding(2.5f);
        if (rightAlignVal) vc.setHorizontalAlignment(Element.ALIGN_RIGHT);
        table.addCell(vc);
    }

    private String stripTrailingZeros(String qty) {
        try {
            return new BigDecimal(qty).stripTrailingZeros().toPlainString();
        } catch (Exception e) {
            return qty;
        }
    }

    private String joinParts(String... parts) {
        StringBuilder sb = new StringBuilder();
        for (String p : parts) {
            if (hasText(p)) {
                if (!sb.isEmpty()) sb.append(", ");
                sb.append(p.trim());
            }
        }
        return sb.toString();
    }

    private boolean hasText(String s) {
        return s != null && !s.trim().isEmpty();
    }

    private String str(Object o) {
        return o == null ? "" : String.valueOf(o);
    }

    private record RenderLine(int lineNo, String description, String gstRate, String qty, String unitRate, String lineAmount, String lineTotal) {}

    private record RenderModel(
            String companyName, String companyAddress, String companyGstin, String companyEmail, String companyPhone, String upiId,
            String paymentQrDataUrl, String signatoryImageDataUrl,
            String clientName, String clientAddress, String clientGstin, String contactName, String contactEmail, String contactPhone,
            String serviceTitle, String quoteNumber, String quoteDate, String validTill, String referenceCode, String preparedBy,
            String taxMode, String subtotal, String cgst, String sgst, String igst, String discount, String siteVisit,
            String total, String advanceAmount, String balanceAmount, String terms, String paymentTerms, List<RenderLine> lines
    ) {}

    private static final class DraftWatermarkEvent extends PdfPageEventHelper {
        private final BaseFont font;

        DraftWatermarkEvent(BaseFont font) {
            this.font = font;
        }

        @Override
        public void onEndPage(PdfWriter writer, Document document) {
            PdfContentByte canvas = writer.getDirectContentUnder();
            canvas.saveState();
            canvas.setColorFill(new Color(220, 220, 220));
            ColumnText.showTextAligned(canvas, Element.ALIGN_CENTER,
                    new Phrase("DRAFT — NOT OFFICIALLY ISSUED", new Font(font, 36, Font.BOLD, new Color(220, 220, 220))),
                    document.getPageSize().getWidth() / 2,
                    document.getPageSize().getHeight() / 2,
                    38);
            canvas.restoreState();
        }
    }
}
