package com.zivanta.crm.purchase;

import com.zivanta.crm.audit.AuditService;
import com.zivanta.crm.common.ApiProblemException;
import com.zivanta.crm.company.CompanySettingsEntity;
import com.zivanta.crm.company.CompanySettingsRepository;
import com.zivanta.crm.purchase.PurchaseDtos.PurchaseBillDownload;
import com.zivanta.crm.purchase.PurchaseDtos.PurchaseCreateRequest;
import com.zivanta.crm.purchase.PurchaseDtos.PurchaseDto;
import com.zivanta.crm.purchase.PurchaseDtos.PurchaseListResponse;
import com.zivanta.crm.purchase.PurchaseDtos.PurchaseSummaryDto;
import com.zivanta.crm.purchase.PurchaseDtos.PurchaseUpdateRequest;
import com.zivanta.crm.quotation.DocumentSequenceService;
import com.zivanta.crm.quotation.DocumentType;
import com.zivanta.crm.quotation.TaxMode;
import jakarta.persistence.criteria.Predicate;
import org.springframework.data.domain.Sort;
import org.springframework.data.jpa.domain.Specification;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.multipart.MultipartFile;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.nio.charset.StandardCharsets;
import java.nio.file.Paths;
import java.security.MessageDigest;
import java.time.Instant;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.HexFormat;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;

@Service
public class PurchaseService {

    private static final long MAX_BILL_BYTES = 4L * 1024 * 1024;
    private static final Set<String> ALLOWED_BILL_MIME = Set.of(
            "application/pdf", "image/png", "image/jpeg", "image/webp"
    );

    private final PurchaseRepository purchaseRepository;
    private final PurchaseBillRepository billRepository;
    private final CompanySettingsRepository settingsRepository;
    private final DocumentSequenceService sequenceService;
    private final AuditService auditService;

    public PurchaseService(
            PurchaseRepository purchaseRepository,
            PurchaseBillRepository billRepository,
            CompanySettingsRepository settingsRepository,
            DocumentSequenceService sequenceService,
            AuditService auditService
    ) {
        this.purchaseRepository = purchaseRepository;
        this.billRepository = billRepository;
        this.settingsRepository = settingsRepository;
        this.sequenceService = sequenceService;
        this.auditService = auditService;
    }

    @Transactional(readOnly = true)
    public PurchaseListResponse list(
            UUID companyId,
            PurchaseBillType billType,
            PurchasePaymentStatus paymentStatus,
            LocalDate from,
            LocalDate to,
            String search
    ) {
        List<PurchaseEntity> rows = purchaseRepository.findAll(
                buildSpec(companyId, billType, paymentStatus, from, to, search),
                Sort.by(Sort.Order.desc("purchaseDate"), Sort.Order.desc("createdAt"))
        );

        long gstCount = 0;
        long nonGstCount = 0;
        long withBillCount = 0;
        BigDecimal totalSpend = BigDecimal.ZERO;
        BigDecimal gstSpend = BigDecimal.ZERO;
        BigDecimal nonGstSpend = BigDecimal.ZERO;
        BigDecimal inputGst = BigDecimal.ZERO;
        BigDecimal unpaid = BigDecimal.ZERO;

        List<PurchaseDto> items = new ArrayList<>(rows.size());
        for (PurchaseEntity p : rows) {
            totalSpend = totalSpend.add(p.getTotalAmount());
            if (p.getBillType() == PurchaseBillType.GST) {
                gstCount++;
                gstSpend = gstSpend.add(p.getTotalAmount());
                inputGst = inputGst.add(p.getCgstAmount()).add(p.getSgstAmount()).add(p.getIgstAmount());
            } else {
                nonGstCount++;
                nonGstSpend = nonGstSpend.add(p.getTotalAmount());
            }
            if (p.getBillFileName() != null) {
                withBillCount++;
            }
            if (p.getPaymentStatus() != PurchasePaymentStatus.PAID) {
                unpaid = unpaid.add(p.getTotalAmount());
            }
            items.add(toDto(p));
        }

        PurchaseSummaryDto summary = new PurchaseSummaryDto(
                rows.size(),
                gstCount,
                nonGstCount,
                withBillCount,
                totalSpend.setScale(2, RoundingMode.HALF_UP),
                gstSpend.setScale(2, RoundingMode.HALF_UP),
                nonGstSpend.setScale(2, RoundingMode.HALF_UP),
                inputGst.setScale(2, RoundingMode.HALF_UP),
                unpaid.setScale(2, RoundingMode.HALF_UP)
        );
        return new PurchaseListResponse(summary, items);
    }

    @Transactional(readOnly = true)
    public PurchaseDto get(UUID companyId, UUID id) {
        return toDto(findOwned(companyId, id));
    }

    @Transactional
    public PurchaseDto create(UUID companyId, UUID actorUserId, PurchaseCreateRequest req) {
        CompanySettingsEntity settings = settingsRepository.findById(companyId)
                .orElseThrow(() -> new ApiProblemException(HttpStatus.NOT_FOUND, "SETTINGS_NOT_FOUND", "Company settings not found"));

        var allocated = sequenceService.allocate(companyId, DocumentType.PURCHASE, req.purchaseDate(), settings.getFyStartMonth());
        Instant now = Instant.now();

        PurchaseEntity entity = new PurchaseEntity();
        entity.setId(UUID.randomUUID());
        entity.setCompanyId(companyId);
        entity.setPurchaseNumber(allocated.documentNumber());
        entity.setCreatedBy(actorUserId);
        entity.setCreatedAt(now);
        applyFields(
                entity,
                resolveRoundingMode(settings.getRoundingMode()),
                req.billType(),
                req.vendorName(),
                req.vendorGstin(),
                req.billNumber(),
                req.purchaseDate(),
                req.category(),
                req.description(),
                req.hsnSac(),
                req.taxMode(),
                req.taxableAmount(),
                req.gstRate(),
                req.paymentStatus(),
                req.paymentMethod(),
                req.paymentReference(),
                req.notes(),
                now
        );

        PurchaseEntity saved = purchaseRepository.saveAndFlush(entity);
        auditService.record(companyId, actorUserId, "PURCHASE_CREATED", "PURCHASE", saved.getId(),
                Map.of(
                        "purchaseNumber", saved.getPurchaseNumber(),
                        "billType", saved.getBillType().name(),
                        "vendorName", saved.getVendorName(),
                        "totalAmount", saved.getTotalAmount().toPlainString()
                ));
        return toDto(saved);
    }

    @Transactional
    public PurchaseDto update(UUID companyId, UUID actorUserId, UUID id, PurchaseUpdateRequest req) {
        PurchaseEntity entity = findOwned(companyId, id);
        if (!Objects.equals(entity.getVersion(), req.version())) {
            throw new ApiProblemException(HttpStatus.CONFLICT, "VERSION_CONFLICT",
                    "Purchase record was modified elsewhere; reload and retry.");
        }
        CompanySettingsEntity settings = settingsRepository.findById(companyId)
                .orElseThrow(() -> new ApiProblemException(HttpStatus.NOT_FOUND, "SETTINGS_NOT_FOUND", "Company settings not found"));

        applyFields(
                entity,
                resolveRoundingMode(settings.getRoundingMode()),
                req.billType(),
                req.vendorName(),
                req.vendorGstin(),
                req.billNumber(),
                req.purchaseDate(),
                req.category(),
                req.description(),
                req.hsnSac(),
                req.taxMode(),
                req.taxableAmount(),
                req.gstRate(),
                req.paymentStatus(),
                req.paymentMethod(),
                req.paymentReference(),
                req.notes(),
                Instant.now()
        );

        PurchaseEntity saved = purchaseRepository.saveAndFlush(entity);
        auditService.record(companyId, actorUserId, "PURCHASE_UPDATED", "PURCHASE", saved.getId(),
                Map.of(
                        "purchaseNumber", saved.getPurchaseNumber(),
                        "billType", saved.getBillType().name(),
                        "totalAmount", saved.getTotalAmount().toPlainString(),
                        "version", saved.getVersion()
                ));
        return toDto(saved);
    }

    @Transactional
    public PurchaseDto uploadBill(UUID companyId, UUID actorUserId, UUID purchaseId, MultipartFile file) {
        PurchaseEntity entity = findOwned(companyId, purchaseId);
        if (file == null || file.isEmpty()) {
            throw new ApiProblemException(HttpStatus.BAD_REQUEST, "EMPTY_FILE", "Please select a bill file to upload.");
        }
        if (file.getSize() > MAX_BILL_BYTES) {
            throw new ApiProblemException(HttpStatus.BAD_REQUEST, "FILE_TOO_LARGE",
                    "Bill file must be 4 MB or smaller.");
        }

        String mimeType = file.getContentType() == null
                ? "application/octet-stream"
                : file.getContentType().toLowerCase();
        if (!ALLOWED_BILL_MIME.contains(mimeType)) {
            throw new ApiProblemException(HttpStatus.BAD_REQUEST, "UNSUPPORTED_FILE_TYPE",
                    "Allowed bill formats: PDF, PNG, JPEG, WEBP.");
        }

        byte[] bytes;
        String sha256;
        try {
            bytes = file.getBytes();
            verifyMagicHeader(mimeType, bytes);
            sha256 = HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(bytes));
        } catch (ApiProblemException ex) {
            throw ex;
        } catch (Exception ex) {
            throw new IllegalStateException("Failed to inspect uploaded bill file", ex);
        }

        Instant now = Instant.now();
        PurchaseBillEntity bill = billRepository.findByCompanyIdAndPurchaseId(companyId, purchaseId)
                .orElseGet(PurchaseBillEntity::new);
        bill.setPurchaseId(purchaseId);
        bill.setCompanyId(companyId);
        bill.setFileData(bytes);
        bill.setSha256(sha256);
        bill.setUploadedBy(actorUserId);
        bill.setCreatedAt(now);
        billRepository.save(bill);

        String safeName = sanitizeFilename(file.getOriginalFilename());
        entity.setBillFileName(safeName);
        entity.setBillMimeType(mimeType);
        entity.setBillSizeBytes((long) bytes.length);
        entity.setUpdatedAt(now);
        PurchaseEntity saved = purchaseRepository.saveAndFlush(entity);

        auditService.record(companyId, actorUserId, "PURCHASE_BILL_UPLOADED", "PURCHASE", purchaseId,
                Map.of(
                        "purchaseNumber", saved.getPurchaseNumber(),
                        "billType", saved.getBillType().name(),
                        "filename", safeName,
                        "sizeBytes", bytes.length
                ));
        return toDto(saved);
    }

    @Transactional(readOnly = true)
    public PurchaseBillDownload loadBill(UUID companyId, UUID purchaseId) {
        PurchaseEntity purchase = findOwned(companyId, purchaseId);
        PurchaseBillEntity bill = billRepository.findByCompanyIdAndPurchaseId(companyId, purchaseId)
                .orElseThrow(() -> new ApiProblemException(HttpStatus.NOT_FOUND, "BILL_NOT_UPLOADED",
                        "No bill document has been uploaded for this purchase."));
        return new PurchaseBillDownload(
                purchase.getBillFileName() != null ? purchase.getBillFileName() : "purchase-bill",
                purchase.getBillMimeType() != null ? purchase.getBillMimeType() : "application/octet-stream",
                bill.getFileData()
        );
    }

    @Transactional
    public void delete(UUID companyId, UUID actorUserId, UUID purchaseId) {
        PurchaseEntity entity = findOwned(companyId, purchaseId);
        String purchaseNumber = entity.getPurchaseNumber();
        String vendorName = entity.getVendorName();
        purchaseRepository.delete(entity);
        auditService.record(companyId, actorUserId, "PURCHASE_DELETED", "PURCHASE", purchaseId,
                Map.of("purchaseNumber", purchaseNumber, "vendorName", vendorName));
    }

    @Transactional(readOnly = true)
    public String exportCsv(
            UUID companyId,
            PurchaseBillType billType,
            PurchasePaymentStatus paymentStatus,
            LocalDate from,
            LocalDate to,
            String search
    ) {
        List<PurchaseDto> items = list(companyId, billType, paymentStatus, from, to, search).items();
        StringBuilder sb = new StringBuilder();
        sb.append("Purchase No,Date,Bill Type,Vendor,Vendor GSTIN,Bill No,Category,Description,Tax Mode,Taxable INR,GST %,CGST INR,SGST INR,IGST INR,Total INR,Payment Status,Payment Method,Uploaded Bill\n");
        for (PurchaseDto p : items) {
            sb.append(csvCell(p.purchaseNumber())).append(',')
              .append(csvCell(p.purchaseDate().toString())).append(',')
              .append(csvCell(p.billType().name())).append(',')
              .append(csvCell(p.vendorName())).append(',')
              .append(csvCell(p.vendorGstin())).append(',')
              .append(csvCell(p.billNumber())).append(',')
              .append(csvCell(p.category())).append(',')
              .append(csvCell(p.description())).append(',')
              .append(csvCell(p.taxMode().name())).append(',')
              .append(p.taxableAmount().toPlainString()).append(',')
              .append(p.gstRate().toPlainString()).append(',')
              .append(p.cgstAmount().toPlainString()).append(',')
              .append(p.sgstAmount().toPlainString()).append(',')
              .append(p.igstAmount().toPlainString()).append(',')
              .append(p.totalAmount().toPlainString()).append(',')
              .append(csvCell(p.paymentStatus().name())).append(',')
              .append(csvCell(p.paymentMethod())).append(',')
              .append(csvCell(p.hasBillFile() ? p.billFileName() : "Not Uploaded"))
              .append('\n');
        }
        return sb.toString();
    }

    private void applyFields(
            PurchaseEntity entity,
            RoundingMode rm,
            PurchaseBillType billType,
            String vendorName,
            String vendorGstin,
            String billNumber,
            LocalDate purchaseDate,
            String category,
            String description,
            String hsnSac,
            TaxMode requestedTaxMode,
            BigDecimal taxableInput,
            BigDecimal gstRateInput,
            PurchasePaymentStatus paymentStatus,
            String paymentMethod,
            String paymentReference,
            String notes,
            Instant now
    ) {
        BigDecimal taxable = taxableInput.setScale(2, rm);
        BigDecimal gstRate;
        TaxMode taxMode;
        BigDecimal cgst = BigDecimal.ZERO.setScale(2, rm);
        BigDecimal sgst = BigDecimal.ZERO.setScale(2, rm);
        BigDecimal igst = BigDecimal.ZERO.setScale(2, rm);

        if (billType == PurchaseBillType.NON_GST) {
            taxMode = TaxMode.NON_GST;
            gstRate = BigDecimal.ZERO.setScale(2, rm);
        } else {
            taxMode = (requestedTaxMode == TaxMode.INTER_STATE) ? TaxMode.INTER_STATE : TaxMode.INTRA_STATE;
            gstRate = gstRateInput.setScale(2, rm);
            BigDecimal totalTax = taxable
                    .multiply(gstRate)
                    .divide(new BigDecimal("100"), 2, rm);
            if (taxMode == TaxMode.INTER_STATE) {
                igst = totalTax;
            } else {
                cgst = totalTax.divide(new BigDecimal("2"), 2, rm);
                sgst = totalTax.subtract(cgst);
            }
        }

        BigDecimal total = taxable.add(cgst).add(sgst).add(igst).setScale(2, rm);

        entity.setBillType(billType);
        entity.setVendorName(vendorName.trim());
        entity.setVendorGstin(billType == PurchaseBillType.GST ? upperOrNull(vendorGstin) : null);
        entity.setBillNumber(billNumber.trim());
        entity.setPurchaseDate(purchaseDate);
        entity.setCategory((category == null || category.isBlank()) ? "GENERAL" : category.trim().toUpperCase());
        entity.setDescription(description.trim());
        entity.setHsnSac(billType == PurchaseBillType.GST ? blankToNull(hsnSac) : null);
        entity.setTaxMode(taxMode);
        entity.setTaxableAmount(taxable);
        entity.setGstRate(gstRate);
        entity.setCgstAmount(cgst);
        entity.setSgstAmount(sgst);
        entity.setIgstAmount(igst);
        entity.setTotalAmount(total);
        entity.setPaymentStatus(paymentStatus);
        entity.setPaymentMethod(blankToNull(paymentMethod));
        entity.setPaymentReference(blankToNull(paymentReference));
        entity.setNotes(blankToNull(notes));
        entity.setUpdatedAt(now);
    }

    private Specification<PurchaseEntity> buildSpec(
            UUID companyId,
            PurchaseBillType billType,
            PurchasePaymentStatus paymentStatus,
            LocalDate from,
            LocalDate to,
            String search
    ) {
        String norm = blankToNull(search);
        return (root, query, cb) -> {
            List<Predicate> p = new ArrayList<>();
            p.add(cb.equal(root.get("companyId"), companyId));
            if (billType != null) {
                p.add(cb.equal(root.get("billType"), billType));
            }
            if (paymentStatus != null) {
                p.add(cb.equal(root.get("paymentStatus"), paymentStatus));
            }
            if (from != null) {
                p.add(cb.greaterThanOrEqualTo(root.get("purchaseDate"), from));
            }
            if (to != null) {
                p.add(cb.lessThanOrEqualTo(root.get("purchaseDate"), to));
            }
            if (norm != null) {
                String pat = "%" + norm.toLowerCase() + "%";
                p.add(cb.or(
                        cb.like(cb.lower(root.get("purchaseNumber")), pat),
                        cb.like(cb.lower(root.get("vendorName")), pat),
                        cb.like(cb.lower(root.get("billNumber")), pat),
                        cb.like(cb.lower(root.get("description")), pat),
                        cb.like(cb.lower(cb.coalesce(root.get("vendorGstin"), "")), pat)
                ));
            }
            return cb.and(p.toArray(Predicate[]::new));
        };
    }

    private PurchaseEntity findOwned(UUID companyId, UUID id) {
        return purchaseRepository.findByCompanyIdAndId(companyId, id)
                .orElseThrow(() -> new ApiProblemException(HttpStatus.NOT_FOUND, "PURCHASE_NOT_FOUND", "Purchase record not found"));
    }

    private RoundingMode resolveRoundingMode(String mode) {
        return "HALF_EVEN".equalsIgnoreCase(mode) ? RoundingMode.HALF_EVEN : RoundingMode.HALF_UP;
    }

    private void verifyMagicHeader(String mime, byte[] bytes) {
        if ("application/pdf".equals(mime)) {
            if (bytes.length < 4 || bytes[0] != '%' || bytes[1] != 'P' || bytes[2] != 'D' || bytes[3] != 'F') {
                throw new ApiProblemException(HttpStatus.BAD_REQUEST, "INVALID_FILE_CONTENT", "File content is not a valid PDF.");
            }
        } else if ("image/png".equals(mime)) {
            if (bytes.length < 4 || bytes[0] != (byte) 0x89 || bytes[1] != 'P' || bytes[2] != 'N' || bytes[3] != 'G') {
                throw new ApiProblemException(HttpStatus.BAD_REQUEST, "INVALID_FILE_CONTENT", "File content is not a valid PNG.");
            }
        } else if ("image/jpeg".equals(mime)) {
            if (bytes.length < 3 || bytes[0] != (byte) 0xFF || bytes[1] != (byte) 0xD8) {
                throw new ApiProblemException(HttpStatus.BAD_REQUEST, "INVALID_FILE_CONTENT", "File content is not a valid JPEG.");
            }
        } else if ("image/webp".equals(mime)) {
            if (bytes.length < 12
                    || !"RIFF".equals(new String(bytes, 0, 4, StandardCharsets.US_ASCII))
                    || !"WEBP".equals(new String(bytes, 8, 4, StandardCharsets.US_ASCII))) {
                throw new ApiProblemException(HttpStatus.BAD_REQUEST, "INVALID_FILE_CONTENT", "File content is not a valid WEBP image.");
            }
        }
    }

    private String sanitizeFilename(String raw) {
        String base = (raw == null || raw.isBlank()) ? "bill.pdf" : Paths.get(raw).getFileName().toString();
        String cleaned = base.replaceAll("[^a-zA-Z0-9._-]", "_");
        return cleaned.length() > 120 ? cleaned.substring(cleaned.length() - 120) : cleaned;
    }

    private String csvCell(String val) {
        if (val == null) return "\"\"";
        String s = val.replace("\r", " ").replace("\n", " ");
        if (!s.isEmpty() && Set.of('=', '+', '-', '@', '\t').contains(s.charAt(0))) {
            s = "'" + s;
        }
        return "\"" + s.replace("\"", "\"\"") + "\"";
    }

    private String blankToNull(String val) {
        if (val == null) return null;
        String trimmed = val.trim();
        return trimmed.isEmpty() ? null : trimmed;
    }

    private String upperOrNull(String val) {
        String trimmed = blankToNull(val);
        return trimmed == null ? null : trimmed.toUpperCase();
    }

    private PurchaseDto toDto(PurchaseEntity p) {
        return new PurchaseDto(
                p.getId(),
                p.getPurchaseNumber(),
                p.getBillType(),
                p.getVendorName(),
                p.getVendorGstin(),
                p.getBillNumber(),
                p.getPurchaseDate(),
                p.getCategory(),
                p.getDescription(),
                p.getHsnSac(),
                p.getTaxMode(),
                p.getTaxableAmount(),
                p.getGstRate(),
                p.getCgstAmount(),
                p.getSgstAmount(),
                p.getIgstAmount(),
                p.getTotalAmount(),
                p.getPaymentStatus(),
                p.getPaymentMethod(),
                p.getPaymentReference(),
                p.getNotes(),
                p.getBillFileName() != null,
                p.getBillFileName(),
                p.getBillMimeType(),
                p.getBillSizeBytes(),
                p.getVersion() == null ? 0L : p.getVersion(),
                p.getCreatedAt(),
                p.getUpdatedAt()
        );
    }
}
