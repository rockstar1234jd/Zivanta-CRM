package com.zivanta.crm.expense;

import com.zivanta.crm.audit.AuditService;
import com.zivanta.crm.common.ApiProblemException;
import com.zivanta.crm.common.UploadValidationSupport;
import com.zivanta.crm.common.UploadValidationSupport.ValidatedUpload;
import com.zivanta.crm.company.CompanySettingsEntity;
import com.zivanta.crm.company.CompanySettingsRepository;
import com.zivanta.crm.expense.ExpenseDtos.ExpenseCreateRequest;
import com.zivanta.crm.expense.ExpenseDtos.ExpenseDto;
import com.zivanta.crm.expense.ExpenseDtos.ExpenseListResponse;
import com.zivanta.crm.expense.ExpenseDtos.ExpenseReceiptDownload;
import com.zivanta.crm.expense.ExpenseDtos.ExpenseSummaryDto;
import com.zivanta.crm.expense.ExpenseDtos.ExpenseUpdateRequest;
import com.zivanta.crm.quotation.DocumentSequenceService;
import com.zivanta.crm.quotation.DocumentType;
import jakarta.persistence.criteria.Predicate;
import org.springframework.data.domain.Sort;
import org.springframework.data.jpa.domain.Specification;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.multipart.MultipartFile;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Instant;
import java.time.LocalDate;
import java.time.YearMonth;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.UUID;

@Service
public class ExpenseService {

    private static final ZoneId IST = ZoneId.of("Asia/Kolkata");

    private final ExpenseRepository expenseRepository;
    private final ExpenseReceiptRepository receiptRepository;
    private final CompanySettingsRepository settingsRepository;
    private final DocumentSequenceService sequenceService;
    private final AuditService auditService;

    public ExpenseService(
            ExpenseRepository expenseRepository,
            ExpenseReceiptRepository receiptRepository,
            CompanySettingsRepository settingsRepository,
            DocumentSequenceService sequenceService,
            AuditService auditService
    ) {
        this.expenseRepository = expenseRepository;
        this.receiptRepository = receiptRepository;
        this.settingsRepository = settingsRepository;
        this.sequenceService = sequenceService;
        this.auditService = auditService;
    }

    @Transactional(readOnly = true)
    public ExpenseListResponse list(
            UUID companyId,
            String category,
            ExpenseStatus status,
            LocalDate from,
            LocalDate to,
            String search
    ) {
        List<ExpenseEntity> rows = expenseRepository.findAll(
                buildSpec(companyId, category, status, from, to, search),
                Sort.by(Sort.Order.desc("expenseDate"), Sort.Order.desc("createdAt"))
        );

        YearMonth currentMonth = YearMonth.now(IST);
        long withReceipt = 0;
        BigDecimal total = BigDecimal.ZERO;
        BigDecimal thisMonth = BigDecimal.ZERO;
        BigDecimal pendingReimb = BigDecimal.ZERO;
        BigDecimal unpaid = BigDecimal.ZERO;
        Map<String, BigDecimal> categoryTotals = new LinkedHashMap<>();

        List<ExpenseDto> items = new ArrayList<>(rows.size());
        for (ExpenseEntity e : rows) {
            total = total.add(e.getAmount());
            if (YearMonth.from(e.getExpenseDate()).equals(currentMonth)) {
                thisMonth = thisMonth.add(e.getAmount());
            }
            if (e.getStatus() == ExpenseStatus.REIMBURSEMENT_PENDING) {
                pendingReimb = pendingReimb.add(e.getAmount());
            } else if (e.getStatus() == ExpenseStatus.UNPAID) {
                unpaid = unpaid.add(e.getAmount());
            }
            if (e.getReceiptFileName() != null) {
                withReceipt++;
            }
            categoryTotals.merge(e.getCategory(), e.getAmount(), BigDecimal::add);
            items.add(toDto(e));
        }

        Map<String, BigDecimal> scaledCat = new LinkedHashMap<>();
        categoryTotals.entrySet().stream()
                .sorted((a, b) -> b.getValue().compareTo(a.getValue()))
                .forEach(en -> scaledCat.put(en.getKey(), en.getValue().setScale(2, RoundingMode.HALF_UP)));

        ExpenseSummaryDto summary = new ExpenseSummaryDto(
                rows.size(),
                withReceipt,
                total.setScale(2, RoundingMode.HALF_UP),
                thisMonth.setScale(2, RoundingMode.HALF_UP),
                pendingReimb.setScale(2, RoundingMode.HALF_UP),
                unpaid.setScale(2, RoundingMode.HALF_UP),
                scaledCat
        );
        return new ExpenseListResponse(summary, items);
    }

    @Transactional(readOnly = true)
    public ExpenseDto get(UUID companyId, UUID id) {
        return toDto(findOwned(companyId, id));
    }

    @Transactional
    public ExpenseDto create(UUID companyId, UUID actorUserId, ExpenseCreateRequest req) {
        CompanySettingsEntity settings = settingsRepository.findById(companyId)
                .orElseThrow(() -> new ApiProblemException(HttpStatus.NOT_FOUND, "SETTINGS_NOT_FOUND", "Company settings not found"));

        var allocated = sequenceService.allocate(companyId, DocumentType.EXPENSE, req.expenseDate(), settings.getFyStartMonth());
        Instant now = Instant.now();

        ExpenseEntity entity = new ExpenseEntity();
        entity.setId(UUID.randomUUID());
        entity.setCompanyId(companyId);
        entity.setExpenseNumber(allocated.documentNumber());
        entity.setCreatedBy(actorUserId);
        entity.setCreatedAt(now);
        applyFields(
                entity,
                resolveRoundingMode(settings.getRoundingMode()),
                req.expenseDate(),
                req.category(),
                req.title(),
                req.paidTo(),
                req.paidBy(),
                req.amount(),
                req.gstIncluded(),
                req.gstAmount(),
                req.paymentMethod(),
                req.paymentReference(),
                req.status(),
                req.notes(),
                now
        );

        ExpenseEntity saved = expenseRepository.saveAndFlush(entity);
        auditService.record(companyId, actorUserId, "EXPENSE_CREATED", "EXPENSE", saved.getId(),
                Map.of(
                        "expenseNumber", saved.getExpenseNumber(),
                        "category", saved.getCategory(),
                        "title", saved.getTitle(),
                        "amount", saved.getAmount().toPlainString()
                ));
        return toDto(saved);
    }

    @Transactional
    public ExpenseDto update(UUID companyId, UUID actorUserId, UUID id, ExpenseUpdateRequest req) {
        ExpenseEntity entity = findOwned(companyId, id);
        if (!Objects.equals(entity.getVersion(), req.version())) {
            throw new ApiProblemException(HttpStatus.CONFLICT, "VERSION_CONFLICT",
                    "Expense record was modified elsewhere; reload and retry.");
        }
        CompanySettingsEntity settings = settingsRepository.findById(companyId)
                .orElseThrow(() -> new ApiProblemException(HttpStatus.NOT_FOUND, "SETTINGS_NOT_FOUND", "Company settings not found"));

        applyFields(
                entity,
                resolveRoundingMode(settings.getRoundingMode()),
                req.expenseDate(),
                req.category(),
                req.title(),
                req.paidTo(),
                req.paidBy(),
                req.amount(),
                req.gstIncluded(),
                req.gstAmount(),
                req.paymentMethod(),
                req.paymentReference(),
                req.status(),
                req.notes(),
                Instant.now()
        );

        ExpenseEntity saved = expenseRepository.saveAndFlush(entity);
        auditService.record(companyId, actorUserId, "EXPENSE_UPDATED", "EXPENSE", saved.getId(),
                Map.of(
                        "expenseNumber", saved.getExpenseNumber(),
                        "amount", saved.getAmount().toPlainString(),
                        "status", saved.getStatus().name(),
                        "version", saved.getVersion()
                ));
        return toDto(saved);
    }

    @Transactional
    public ExpenseDto uploadReceipt(UUID companyId, UUID actorUserId, UUID expenseId, MultipartFile file) {
        ExpenseEntity entity = findOwned(companyId, expenseId);
        ValidatedUpload validated = UploadValidationSupport.validateDocumentUpload(
                file, UploadValidationSupport.MAX_DOCUMENT_BYTES);

        Instant now = Instant.now();
        ExpenseReceiptEntity receipt = receiptRepository.findByCompanyIdAndExpenseId(companyId, expenseId)
                .orElseGet(ExpenseReceiptEntity::new);
        receipt.setExpenseId(expenseId);
        receipt.setCompanyId(companyId);
        receipt.setFileData(validated.bytes());
        receipt.setSha256(validated.sha256());
        receipt.setUploadedBy(actorUserId);
        receipt.setCreatedAt(now);
        receiptRepository.save(receipt);

        entity.setReceiptFileName(validated.safeFilename());
        entity.setReceiptMimeType(validated.mimeType());
        entity.setReceiptSizeBytes((long) validated.bytes().length);
        entity.setUpdatedAt(now);
        ExpenseEntity saved = expenseRepository.saveAndFlush(entity);

        auditService.record(companyId, actorUserId, "EXPENSE_RECEIPT_UPLOADED", "EXPENSE", expenseId,
                Map.of(
                        "expenseNumber", saved.getExpenseNumber(),
                        "filename", validated.safeFilename(),
                        "sizeBytes", validated.bytes().length
                ));
        return toDto(saved);
    }

    @Transactional(readOnly = true)
    public ExpenseReceiptDownload loadReceipt(UUID companyId, UUID expenseId) {
        ExpenseEntity expense = findOwned(companyId, expenseId);
        ExpenseReceiptEntity receipt = receiptRepository.findByCompanyIdAndExpenseId(companyId, expenseId)
                .orElseThrow(() -> new ApiProblemException(HttpStatus.NOT_FOUND, "RECEIPT_NOT_UPLOADED",
                        "No receipt has been uploaded for this expense."));
        return new ExpenseReceiptDownload(
                expense.getReceiptFileName() != null ? expense.getReceiptFileName() : "expense-receipt",
                expense.getReceiptMimeType() != null ? expense.getReceiptMimeType() : "application/octet-stream",
                receipt.getFileData()
        );
    }

    @Transactional
    public void delete(UUID companyId, UUID actorUserId, UUID expenseId) {
        ExpenseEntity entity = findOwned(companyId, expenseId);
        String expNo = entity.getExpenseNumber();
        String title = entity.getTitle();
        expenseRepository.delete(entity);
        auditService.record(companyId, actorUserId, "EXPENSE_DELETED", "EXPENSE", expenseId,
                Map.of("expenseNumber", expNo, "title", title));
    }

    @Transactional(readOnly = true)
    public String exportCsv(
            UUID companyId,
            String category,
            ExpenseStatus status,
            LocalDate from,
            LocalDate to,
            String search
    ) {
        List<ExpenseDto> items = list(companyId, category, status, from, to, search).items();
        StringBuilder sb = new StringBuilder();
        sb.append("Expense No,Date,Category,Title,Paid To,Paid By,Amount INR,GST Included,GST Amount INR,Payment Mode,Reference,Status,Receipt\n");
        for (ExpenseDto e : items) {
            sb.append(UploadValidationSupport.csvCell(e.expenseNumber())).append(',')
              .append(UploadValidationSupport.csvCell(e.expenseDate().toString())).append(',')
              .append(UploadValidationSupport.csvCell(e.category())).append(',')
              .append(UploadValidationSupport.csvCell(e.title())).append(',')
              .append(UploadValidationSupport.csvCell(e.paidTo())).append(',')
              .append(UploadValidationSupport.csvCell(e.paidBy())).append(',')
              .append(e.amount().toPlainString()).append(',')
              .append(e.gstIncluded() ? "YES" : "NO").append(',')
              .append(e.gstAmount().toPlainString()).append(',')
              .append(UploadValidationSupport.csvCell(e.paymentMethod())).append(',')
              .append(UploadValidationSupport.csvCell(e.paymentReference())).append(',')
              .append(UploadValidationSupport.csvCell(e.status().name())).append(',')
              .append(UploadValidationSupport.csvCell(e.hasReceiptFile() ? e.receiptFileName() : "None"))
              .append('\n');
        }
        return sb.toString();
    }

    private void applyFields(
            ExpenseEntity entity,
            RoundingMode rm,
            LocalDate expenseDate,
            String category,
            String title,
            String paidTo,
            String paidBy,
            BigDecimal amountInput,
            boolean gstIncluded,
            BigDecimal gstAmountInput,
            String paymentMethod,
            String paymentReference,
            ExpenseStatus status,
            String notes,
            Instant now
    ) {
        BigDecimal amt = amountInput.setScale(2, rm);
        BigDecimal gst = gstIncluded && gstAmountInput != null
                ? gstAmountInput.setScale(2, rm)
                : BigDecimal.ZERO.setScale(2, rm);

        entity.setExpenseDate(expenseDate);
        entity.setCategory(category.trim().toUpperCase());
        entity.setTitle(title.trim());
        entity.setPaidTo(blankToNull(paidTo));
        entity.setPaidBy(blankToNull(paidBy));
        entity.setAmount(amt);
        entity.setGstIncluded(gstIncluded);
        entity.setGstAmount(gst);
        entity.setPaymentMethod((paymentMethod == null || paymentMethod.isBlank()) ? "UPI" : paymentMethod.trim().toUpperCase());
        entity.setPaymentReference(blankToNull(paymentReference));
        entity.setStatus(status);
        entity.setNotes(blankToNull(notes));
        entity.setUpdatedAt(now);
    }

    private Specification<ExpenseEntity> buildSpec(
            UUID companyId,
            String category,
            ExpenseStatus status,
            LocalDate from,
            LocalDate to,
            String search
    ) {
        String normCat = blankToNull(category);
        String normSearch = blankToNull(search);
        return (root, query, cb) -> {
            List<Predicate> p = new ArrayList<>();
            p.add(cb.equal(root.get("companyId"), companyId));
            if (normCat != null) {
                p.add(cb.equal(root.get("category"), normCat.toUpperCase()));
            }
            if (status != null) {
                p.add(cb.equal(root.get("status"), status));
            }
            if (from != null) {
                p.add(cb.greaterThanOrEqualTo(root.get("expenseDate"), from));
            }
            if (to != null) {
                p.add(cb.lessThanOrEqualTo(root.get("expenseDate"), to));
            }
            if (normSearch != null) {
                String pat = "%" + normSearch.toLowerCase() + "%";
                p.add(cb.or(
                        cb.like(cb.lower(root.get("expenseNumber")), pat),
                        cb.like(cb.lower(root.get("title")), pat),
                        cb.like(cb.lower(cb.coalesce(root.get("paidTo"), "")), pat),
                        cb.like(cb.lower(cb.coalesce(root.get("paidBy"), "")), pat),
                        cb.like(cb.lower(cb.coalesce(root.get("notes"), "")), pat)
                ));
            }
            return cb.and(p.toArray(Predicate[]::new));
        };
    }

    private ExpenseEntity findOwned(UUID companyId, UUID id) {
        return expenseRepository.findByCompanyIdAndId(companyId, id)
                .orElseThrow(() -> new ApiProblemException(HttpStatus.NOT_FOUND, "EXPENSE_NOT_FOUND", "Company expense not found"));
    }

    private RoundingMode resolveRoundingMode(String mode) {
        return "HALF_EVEN".equalsIgnoreCase(mode) ? RoundingMode.HALF_EVEN : RoundingMode.HALF_UP;
    }

    private String blankToNull(String val) {
        if (val == null) return null;
        String trimmed = val.trim();
        return trimmed.isEmpty() ? null : trimmed;
    }

    private ExpenseDto toDto(ExpenseEntity e) {
        return new ExpenseDto(
                e.getId(),
                e.getExpenseNumber(),
                e.getExpenseDate(),
                e.getCategory(),
                e.getTitle(),
                e.getPaidTo(),
                e.getPaidBy(),
                e.getAmount(),
                e.isGstIncluded(),
                e.getGstAmount(),
                e.getPaymentMethod(),
                e.getPaymentReference(),
                e.getStatus(),
                e.getNotes(),
                e.getReceiptFileName() != null,
                e.getReceiptFileName(),
                e.getReceiptMimeType(),
                e.getReceiptSizeBytes(),
                e.getVersion() == null ? 0L : e.getVersion(),
                e.getCreatedAt(),
                e.getUpdatedAt()
        );
    }
}
