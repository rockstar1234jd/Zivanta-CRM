package com.zivanta.crm.billing;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.zivanta.crm.audit.AuditService;
import com.zivanta.crm.billing.BillingDtos.CreateInvoiceDraftRequest;
import com.zivanta.crm.billing.BillingDtos.InvoiceAllocationSummary;
import com.zivanta.crm.billing.BillingDtos.InvoiceDto;
import com.zivanta.crm.billing.BillingDtos.InvoiceItemDto;
import com.zivanta.crm.billing.BillingDtos.InvoiceItemInput;
import com.zivanta.crm.billing.BillingDtos.UpdateInvoiceDraftRequest;
import com.zivanta.crm.billing.BillingDtos.VoidInvoiceRequest;
import com.zivanta.crm.client.ClientDtos.AddressDto;
import com.zivanta.crm.client.ClientDtos.ClientDto;
import com.zivanta.crm.client.ClientDtos.ContactDto;
import com.zivanta.crm.client.ClientEntity;
import com.zivanta.crm.client.ClientRepository;
import com.zivanta.crm.client.ClientService;
import com.zivanta.crm.common.ApiProblemException;
import com.zivanta.crm.common.DomainChangedEvent;
import com.zivanta.crm.common.PageResponse;
import com.zivanta.crm.company.CompanyEntity;
import com.zivanta.crm.company.CompanyRepository;
import com.zivanta.crm.company.CompanySettingsEntity;
import com.zivanta.crm.company.CompanySettingsRepository;
import com.zivanta.crm.payment.PaymentAllocationEntity;
import com.zivanta.crm.payment.PaymentAllocationRepository;
import com.zivanta.crm.payment.PaymentEntity;
import com.zivanta.crm.payment.PaymentRepository;
import com.zivanta.crm.payment.PaymentStatus;
import com.zivanta.crm.quotation.DocumentSequenceService;
import com.zivanta.crm.quotation.DocumentSequenceService.AllocatedNumber;
import com.zivanta.crm.quotation.DocumentType;
import com.zivanta.crm.quotation.MonetaryCalculator;
import com.zivanta.crm.quotation.MonetaryCalculator.ComputedDocument;
import com.zivanta.crm.quotation.MonetaryCalculator.ComputedLine;
import com.zivanta.crm.quotation.MonetaryCalculator.LineInput;
import com.zivanta.crm.quotation.TaxMode;
import com.zivanta.crm.workorder.WorkOrderEntity;
import com.zivanta.crm.workorder.WorkOrderItemEntity;
import com.zivanta.crm.workorder.WorkOrderItemRepository;
import com.zivanta.crm.workorder.WorkOrderRepository;
import com.zivanta.crm.workorder.WorkOrderStatus;
import jakarta.persistence.EntityManager;
import jakarta.persistence.criteria.Predicate;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Sort;
import org.springframework.data.jpa.domain.Specification;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.UUID;

@Service
public class BillingService {

    private static final ZoneId IST = ZoneId.of("Asia/Kolkata");

    private final InvoiceRepository invoiceRepository;
    private final InvoiceItemRepository itemRepository;
    private final WorkOrderRepository workOrderRepository;
    private final WorkOrderItemRepository workOrderItemRepository;
    private final ClientRepository clientRepository;
    private final ClientService clientService;
    private final CompanyRepository companyRepository;
    private final CompanySettingsRepository settingsRepository;
    private final PaymentAllocationRepository allocationRepository;
    private final PaymentRepository paymentRepository;
    private final DocumentSequenceService sequenceService;
    private final AuditService auditService;
    private final ApplicationEventPublisher eventPublisher;
    private final EntityManager entityManager;
    private final ObjectMapper objectMapper;

    public BillingService(
            InvoiceRepository invoiceRepository,
            InvoiceItemRepository itemRepository,
            WorkOrderRepository workOrderRepository,
            WorkOrderItemRepository workOrderItemRepository,
            ClientRepository clientRepository,
            ClientService clientService,
            CompanyRepository companyRepository,
            CompanySettingsRepository settingsRepository,
            PaymentAllocationRepository allocationRepository,
            PaymentRepository paymentRepository,
            DocumentSequenceService sequenceService,
            AuditService auditService,
            ApplicationEventPublisher eventPublisher,
            EntityManager entityManager,
            ObjectMapper objectMapper
    ) {
        this.invoiceRepository = invoiceRepository;
        this.itemRepository = itemRepository;
        this.workOrderRepository = workOrderRepository;
        this.workOrderItemRepository = workOrderItemRepository;
        this.clientRepository = clientRepository;
        this.clientService = clientService;
        this.companyRepository = companyRepository;
        this.settingsRepository = settingsRepository;
        this.allocationRepository = allocationRepository;
        this.paymentRepository = paymentRepository;
        this.sequenceService = sequenceService;
        this.auditService = auditService;
        this.eventPublisher = eventPublisher;
        this.entityManager = entityManager;
        this.objectMapper = objectMapper;
    }

    @Transactional(readOnly = true)
    public PageResponse<InvoiceDto> list(UUID companyId, InvoiceStatus status, UUID clientId, String search, int page, int size) {
        String normalizedSearch = (search == null || search.isBlank()) ? null : search.trim().toLowerCase();
        Specification<InvoiceEntity> spec = (root, q, cb) -> {
            List<Predicate> p = new ArrayList<>();
            p.add(cb.equal(root.get("companyId"), companyId));
            if (status != null) p.add(cb.equal(root.get("status"), status));
            if (clientId != null) p.add(cb.equal(root.get("clientId"), clientId));
            if (normalizedSearch != null) {
                String pattern = "%" + normalizedSearch + "%";
                p.add(cb.or(
                        cb.like(cb.lower(root.get("invoiceNumber")), pattern),
                        cb.like(cb.lower(root.get("notes")), pattern)
                ));
            }
            return cb.and(p.toArray(Predicate[]::new));
        };
        Page<InvoiceEntity> p = invoiceRepository.findAll(
                spec, PageRequest.of(page, Math.min(size, 100), Sort.by(Sort.Direction.DESC, "createdAt")));
        return new PageResponse<>(
                p.getContent().stream().map(this::toDto).toList(),
                p.getNumber(), p.getSize(), p.getTotalElements(), p.getTotalPages()
        );
    }

    @Transactional(readOnly = true)
    public InvoiceDto get(UUID companyId, UUID id) {
        return toDto(findInvoice(companyId, id));
    }

    @Transactional(noRollbackFor = ApiProblemException.class)
    public InvoiceDto createDraft(UUID companyId, UUID actorUserId, CreateInvoiceDraftRequest req) {
        UUID invoiceId = req.id() != null ? req.id() : UUID.randomUUID();
        if (invoiceRepository.findByCompanyIdAndId(companyId, invoiceId).isPresent()) {
            throw new ApiProblemException(HttpStatus.CONFLICT, "INVOICE_ALREADY_EXISTS", "Invoice already exists");
        }

        WorkOrderEntity wo = workOrderRepository.findByCompanyIdAndId(companyId, req.workOrderId())
                .orElseThrow(() -> new ApiProblemException(HttpStatus.NOT_FOUND, "WORK_ORDER_NOT_FOUND", "Work order not found"));

        if (wo.getStatus() == WorkOrderStatus.CANCELLED) {
            throw new ApiProblemException(HttpStatus.CONFLICT, "WORK_ORDER_CANCELLED",
                    "Cannot create invoice for a cancelled work order");
        }

        if (invoiceRepository.findActiveByWorkOrder(companyId, wo.getId()).isPresent()) {
            throw new ApiProblemException(HttpStatus.CONFLICT, "ACTIVE_INVOICE_EXISTS",
                    "An active invoice already exists for this work order");
        }

        CompanySettingsEntity settings = loadSettings(companyId);
        List<InvoiceItemInput> itemInputs = resolveInitialItems(companyId, wo, req.items());
        if (itemInputs.isEmpty()) {
            throw new ApiProblemException(HttpStatus.BAD_REQUEST, "ITEMS_REQUIRED",
                    "Invoice requires at least one line item");
        }

        TaxMode taxMode = req.taxMode() != null ? req.taxMode() : resolveDefaultTaxMode(wo, companyId);
        boolean siteVisitTaxable = req.siteVisitTaxable() != null ? req.siteVisitTaxable() : settings.isSiteVisitTaxable();
        BigDecimal discountInput = resolveDiscountDefault(req.discountAmount(), wo);
        BigDecimal siteVisitInput = resolveSiteVisitDefault(req.siteVisitCharges(), wo);
        LocalDate invDate = req.invoiceDate() != null ? req.invoiceDate() : LocalDate.now(IST);
        LocalDate dueDate = req.dueDate() != null ? req.dueDate() : invDate.plusDays(15);

        ComputedDocument computed = MonetaryCalculator.calculate(
                toLineInputs(itemInputs),
                taxMode,
                discountInput,
                siteVisitInput,
                siteVisitTaxable,
                RoundingMode.valueOf(settings.getRoundingMode())
        );

        Instant now = Instant.now();
        InvoiceEntity inv = new InvoiceEntity();
        inv.setId(invoiceId);
        inv.setCompanyId(companyId);
        inv.setWorkOrderId(wo.getId());
        inv.setClientId(wo.getClientId());
        inv.setStatus(InvoiceStatus.DRAFT);
        inv.setInvoiceDate(invDate);
        inv.setDueDate(dueDate);
        inv.setTaxMode(taxMode);
        inv.setSiteVisitTaxable(siteVisitTaxable);
        inv.setNotes(blankToNull(req.notes()));
        applyComputedTotals(inv, computed);
        inv.setCreatedAt(now);
        inv.setUpdatedAt(now);

        entityManager.persist(inv);
        persistItems(companyId, inv.getId(), itemInputs, computed.lines());
        entityManager.flush();

        InvoiceDto dto = toDto(inv);
        auditService.record(companyId, actorUserId, "INVOICE_DRAFT_CREATED", "INVOICE", inv.getId(),
                Map.of("workOrderId", wo.getId().toString(), "totalAmount", inv.getTotalAmount().toPlainString()));
        eventPublisher.publishEvent(new DomainChangedEvent(
                companyId, "INVOICE", inv.getId(), "UPSERT", dto.version(), toMap(dto), false));
        return dto;
    }

    @Transactional(noRollbackFor = ApiProblemException.class)
    public InvoiceDto updateDraft(UUID companyId, UUID actorUserId, UUID id, UpdateInvoiceDraftRequest req) {
        InvoiceEntity inv = findInvoice(companyId, id);
        if (inv.getStatus() != InvoiceStatus.DRAFT) {
            throw new ApiProblemException(HttpStatus.CONFLICT, "INVOICE_NOT_EDITABLE",
                    "Only DRAFT invoices can be edited");
        }
        if (!Objects.equals(inv.getVersion(), req.version())) {
            throw new ApiProblemException(HttpStatus.CONFLICT, "VERSION_CONFLICT",
                    "Invoice was modified on the server",
                    Map.of("serverVersion", inv.getVersion(), "serverEntity", toDto(inv)));
        }

        CompanySettingsEntity settings = loadSettings(companyId);
        TaxMode taxMode = req.taxMode() != null ? req.taxMode() : inv.getTaxMode();
        boolean siteVisitTaxable = req.siteVisitTaxable() != null ? req.siteVisitTaxable() : inv.isSiteVisitTaxable();
        BigDecimal discount = req.discountAmount() != null ? req.discountAmount() : BigDecimal.ZERO;
        BigDecimal siteVisit = req.siteVisitCharges() != null ? req.siteVisitCharges() : BigDecimal.ZERO;

        ComputedDocument computed = MonetaryCalculator.calculate(
                toLineInputs(req.items()),
                taxMode,
                discount,
                siteVisit,
                siteVisitTaxable,
                RoundingMode.valueOf(settings.getRoundingMode())
        );

        if (req.invoiceDate() != null) inv.setInvoiceDate(req.invoiceDate());
        if (req.dueDate() != null) inv.setDueDate(req.dueDate());
        inv.setTaxMode(taxMode);
        inv.setSiteVisitTaxable(siteVisitTaxable);
        if (req.notes() != null) inv.setNotes(blankToNull(req.notes()));
        applyComputedTotals(inv, computed);
        inv.setUpdatedAt(Instant.now());

        itemRepository.deleteByCompanyIdAndInvoiceId(companyId, id);
        entityManager.flush();
        persistItems(companyId, id, req.items(), computed.lines());
        entityManager.flush();

        InvoiceDto dto = toDto(inv);
        auditService.record(companyId, actorUserId, "INVOICE_DRAFT_UPDATED", "INVOICE", id,
                Map.of("version", dto.version(), "totalAmount", inv.getTotalAmount().toPlainString()));
        eventPublisher.publishEvent(new DomainChangedEvent(
                companyId, "INVOICE", id, "UPSERT", dto.version(), toMap(dto), false));
        return dto;
    }

    @Transactional(noRollbackFor = ApiProblemException.class)
    public InvoiceDto finalizeInvoice(UUID companyId, UUID actorUserId, UUID id) {
        InvoiceEntity inv = invoiceRepository.findByCompanyIdAndIdForUpdate(companyId, id)
                .orElseThrow(() -> new ApiProblemException(HttpStatus.NOT_FOUND, "INVOICE_NOT_FOUND", "Invoice not found"));

        if (inv.getStatus() != InvoiceStatus.DRAFT) {
            throw new ApiProblemException(HttpStatus.CONFLICT, "INVOICE_NOT_EDITABLE",
                    "Only DRAFT invoices can be finalized (current status: " + inv.getStatus() + ")");
        }

        List<InvoiceItemEntity> items = itemRepository.findByCompanyIdAndInvoiceIdOrderByLineNoAsc(companyId, id);
        if (items.isEmpty()) {
            throw new ApiProblemException(HttpStatus.BAD_REQUEST, "ITEMS_REQUIRED",
                    "Cannot issue an empty invoice");
        }

        CompanySettingsEntity settings = loadSettings(companyId);
        // Server recalculation check prior to issuance
        List<LineInput> lineInputs = items.stream()
                .map(it -> new LineInput(it.getDescription(), it.getHsnSac(), it.getQty(), it.getUnit(), it.getUnitRate(), it.getGstRate()))
                .toList();
        ComputedDocument computed = MonetaryCalculator.calculate(
                lineInputs,
                inv.getTaxMode(),
                inv.getDiscountAmount(),
                inv.getSiteVisitCharges(),
                inv.isSiteVisitTaxable(),
                RoundingMode.valueOf(settings.getRoundingMode())
        );
        applyComputedTotals(inv, computed);

        AllocatedNumber allocated = sequenceService.allocate(
                companyId, DocumentType.INVOICE, inv.getInvoiceDate(), settings.getFyStartMonth());
        Instant now = Instant.now();

        inv.setInvoiceNumber(allocated.documentNumber());
        inv.setStatus(InvoiceStatus.ISSUED);
        inv.setIssuedAt(now);
        inv.setIssuedBy(actorUserId);
        inv.setIssuedSnapshotJson(buildIssuedSnapshot(companyId, inv, items, settings));
        inv.setUpdatedAt(now);
        entityManager.flush();

        InvoiceDto dto = toDto(inv);
        auditService.record(companyId, actorUserId, "INVOICE_ISSUED", "INVOICE", id,
                Map.of("invoiceNumber", inv.getInvoiceNumber(), "totalAmount", inv.getTotalAmount().toPlainString()));
        eventPublisher.publishEvent(new DomainChangedEvent(
                companyId, "INVOICE", id, "UPSERT", dto.version(), toMap(dto), false));
        return dto;
    }

    @Transactional(noRollbackFor = ApiProblemException.class)
    public InvoiceDto voidInvoice(UUID companyId, UUID actorUserId, UUID id, VoidInvoiceRequest req) {
        InvoiceEntity inv = findInvoice(companyId, id);
        if (!Objects.equals(inv.getVersion(), req.version())) {
            throw new ApiProblemException(HttpStatus.CONFLICT, "VERSION_CONFLICT",
                    "Invoice was modified on the server",
                    Map.of("serverVersion", inv.getVersion(), "serverEntity", toDto(inv)));
        }
        if (inv.getStatus() == InvoiceStatus.VOID) {
            throw new ApiProblemException(HttpStatus.CONFLICT, "INVOICE_ALREADY_VOID", "Invoice is already void");
        }
        inv.setStatus(InvoiceStatus.VOID);
        inv.setVoidReason(req.reason().trim());
        inv.setUpdatedAt(Instant.now());
        entityManager.flush();

        InvoiceDto dto = toDto(inv);
        auditService.record(companyId, actorUserId, "INVOICE_VOIDED", "INVOICE", id,
                Map.of("reason", inv.getVoidReason()));
        eventPublisher.publishEvent(new DomainChangedEvent(
                companyId, "INVOICE", id, "UPSERT", dto.version(), toMap(dto), false));
        return dto;
    }

    public DerivedPaymentStatus derivePaymentStatus(InvoiceEntity inv, BigDecimal paidAmount) {
        if (inv.getStatus() == InvoiceStatus.VOID) {
            return DerivedPaymentStatus.VOID;
        }
        if (paidAmount.compareTo(inv.getTotalAmount()) >= 0
                && (inv.getTotalAmount().compareTo(BigDecimal.ZERO) > 0 || inv.getStatus() == InvoiceStatus.ISSUED)) {
            return DerivedPaymentStatus.PAID;
        }
        if (inv.getStatus() == InvoiceStatus.ISSUED && inv.getDueDate().isBefore(LocalDate.now(IST))) {
            return DerivedPaymentStatus.OVERDUE;
        }
        if (paidAmount.compareTo(BigDecimal.ZERO) > 0) {
            return DerivedPaymentStatus.PARTIAL;
        }
        return DerivedPaymentStatus.UNPAID;
    }

    public InvoiceEntity findInvoice(UUID companyId, UUID id) {
        return invoiceRepository.findByCompanyIdAndId(companyId, id)
                .orElseThrow(() -> new ApiProblemException(HttpStatus.NOT_FOUND, "INVOICE_NOT_FOUND", "Invoice not found"));
    }

    public InvoiceDto toDto(InvoiceEntity inv) {
        String woNumber = workOrderRepository.findByCompanyIdAndId(inv.getCompanyId(), inv.getWorkOrderId())
                .map(WorkOrderEntity::getOrderNumber).orElse("WO");
        String clientName = clientRepository.findByCompanyIdAndId(inv.getCompanyId(), inv.getClientId())
                .map(ClientEntity::getName).orElse("Client");

        List<InvoiceItemDto> items = itemRepository.findByCompanyIdAndInvoiceIdOrderByLineNoAsc(inv.getCompanyId(), inv.getId())
                .stream()
                .map(i -> new InvoiceItemDto(
                        i.getId(), i.getLineNo(), i.getDescription(), i.getHsnSac(),
                        i.getQty(), i.getUnit(), i.getUnitRate(), i.getGstRate(),
                        i.getLineAmount(), i.getTaxAmount(), i.getLineTotal()))
                .toList();

        List<PaymentAllocationEntity> rawAllocations = allocationRepository
                .findByCompanyIdAndInvoiceIdOrderByAllocatedAtDesc(inv.getCompanyId(), inv.getId());
        List<InvoiceAllocationSummary> allocs = new ArrayList<>();
        BigDecimal paid = BigDecimal.ZERO;
        for (PaymentAllocationEntity pa : rawAllocations) {
            PaymentEntity p = paymentRepository.findByCompanyIdAndId(inv.getCompanyId(), pa.getPaymentId()).orElse(null);
            if (p != null && p.getStatus() == PaymentStatus.RECORDED) {
                paid = paid.add(pa.getAllocatedAmount());
                allocs.add(new InvoiceAllocationSummary(
                        pa.getId(), p.getId(), p.getReferenceNo(), p.getPaymentDate(),
                        p.getMethod(), p.isAdvance(), pa.getAllocatedAmount()));
            }
        }
        BigDecimal balanceDue = inv.getTotalAmount().subtract(paid).max(BigDecimal.ZERO);
        DerivedPaymentStatus derived = derivePaymentStatus(inv, paid);

        return new InvoiceDto(
                inv.getId(), inv.getCompanyId(), inv.getWorkOrderId(), woNumber,
                inv.getClientId(), clientName, inv.getInvoiceNumber(), inv.getStatus(),
                derived, inv.getInvoiceDate(), inv.getDueDate(), inv.getTaxMode(), inv.isSiteVisitTaxable(),
                inv.getSubtotalAmount(), inv.getCgstAmount(), inv.getSgstAmount(), inv.getIgstAmount(),
                inv.getDiscountAmount(), inv.getSiteVisitCharges(), inv.getTotalAmount(),
                paid, balanceDue, inv.getNotes(), inv.getIssuedSnapshotJson(),
                inv.getIssuedAt(), inv.getIssuedBy(), inv.getVoidReason(),
                inv.getVersion() == null ? 0L : inv.getVersion(),
                inv.getCreatedAt(), inv.getUpdatedAt(), items, allocs
        );
    }

    public Map<String, Object> toMap(InvoiceDto dto) {
        return objectMapper.convertValue(dto, new TypeReference<>() {});
    }

    private List<InvoiceItemInput> resolveInitialItems(UUID companyId, WorkOrderEntity wo, List<InvoiceItemInput> provided) {
        if (provided != null && !provided.isEmpty()) {
            return provided;
        }
        List<WorkOrderItemEntity> woItems = workOrderItemRepository.findByCompanyIdAndWorkOrderIdOrderByLineNoAsc(companyId, wo.getId());
        return woItems.stream()
                .map(w -> new InvoiceItemInput(
                        w.getDescription(),
                        "998739",
                        w.getOrderedQty(),
                        w.getUnit(),
                        w.getUnitRate(),
                        w.getGstRate()
                ))
                .toList();
    }

    private TaxMode resolveDefaultTaxMode(WorkOrderEntity wo, UUID companyId) {
        if (wo.getQuotationSnapshotJson() != null && wo.getQuotationSnapshotJson().get("taxMode") instanceof String tm) {
            try {
                return TaxMode.valueOf(tm);
            } catch (IllegalArgumentException ignored) {}
        }
        ClientEntity client = clientRepository.findByCompanyIdAndId(companyId, wo.getClientId()).orElse(null);
        CompanySettingsEntity settings = loadSettings(companyId);
        if (client != null && client.getStateCode() != null && settings.getStateCode() != null
                && !client.getStateCode().equalsIgnoreCase(settings.getStateCode())) {
            return TaxMode.INTER_STATE;
        }
        return TaxMode.INTRA_STATE;
    }

    private BigDecimal resolveDiscountDefault(BigDecimal provided, WorkOrderEntity wo) {
        if (provided != null) return provided;
        if (wo.getQuotationSnapshotJson() != null && wo.getQuotationSnapshotJson().get("discountAmount") != null) {
            return new BigDecimal(String.valueOf(wo.getQuotationSnapshotJson().get("discountAmount")));
        }
        return BigDecimal.ZERO;
    }

    private BigDecimal resolveSiteVisitDefault(BigDecimal provided, WorkOrderEntity wo) {
        if (provided != null) return provided;
        if (wo.getQuotationSnapshotJson() != null && wo.getQuotationSnapshotJson().get("siteVisitCharges") != null) {
            return new BigDecimal(String.valueOf(wo.getQuotationSnapshotJson().get("siteVisitCharges")));
        }
        return BigDecimal.ZERO;
    }

    private List<LineInput> toLineInputs(List<InvoiceItemInput> inputs) {
        return inputs.stream()
                .map(i -> new LineInput(
                        i.description().trim(),
                        blankToNull(i.hsnSac()),
                        i.qty(),
                        (i.unit() == null || i.unit().isBlank()) ? "NOS" : i.unit().trim(),
                        i.unitRate(),
                        i.gstRate()))
                .toList();
    }

    private void applyComputedTotals(InvoiceEntity inv, ComputedDocument computed) {
        inv.setSubtotalAmount(computed.subtotalAmount());
        inv.setDiscountAmount(computed.discountAmount());
        inv.setCgstAmount(computed.cgstAmount());
        inv.setSgstAmount(computed.sgstAmount());
        inv.setIgstAmount(computed.igstAmount());
        inv.setSiteVisitCharges(computed.siteVisitCharges());
        inv.setTotalAmount(computed.totalAmount());
    }

    private void persistItems(UUID companyId, UUID invoiceId, List<InvoiceItemInput> inputs, List<ComputedLine> computed) {
        for (int i = 0; i < inputs.size(); i++) {
            InvoiceItemInput raw = inputs.get(i);
            ComputedLine calc = computed.get(i);
            InvoiceItemEntity entity = new InvoiceItemEntity();
            entity.setId(UUID.randomUUID());
            entity.setCompanyId(companyId);
            entity.setInvoiceId(invoiceId);
            entity.setLineNo(calc.lineNo());
            entity.setDescription(calc.description());
            entity.setHsnSac(blankToNull(raw.hsnSac()));
            entity.setQty(calc.qty());
            entity.setUnit(calc.unit());
            entity.setUnitRate(calc.unitRate());
            entity.setGstRate(calc.gstRate());
            entity.setLineAmount(calc.lineAmount());
            entity.setTaxAmount(calc.taxAmount());
            entity.setLineTotal(calc.lineTotal());
            entityManager.persist(entity);
        }
    }

    private Map<String, Object> buildIssuedSnapshot(
            UUID companyId,
            InvoiceEntity inv,
            List<InvoiceItemEntity> items,
            CompanySettingsEntity settings
    ) {
        CompanyEntity company = companyRepository.findById(companyId).orElseThrow();
        ClientDto client = clientService.get(companyId, inv.getClientId());
        String woNumber = workOrderRepository.findByCompanyIdAndId(companyId, inv.getWorkOrderId())
                .map(WorkOrderEntity::getOrderNumber).orElse("WO");

        AddressDto billingAddr = client.addresses().stream()
                .filter(AddressDto::isDefault)
                .findFirst()
                .orElse(client.addresses().isEmpty() ? null : client.addresses().get(0));
        ContactDto primaryContact = client.contacts().stream()
                .filter(ContactDto::isPrimary)
                .findFirst()
                .orElse(client.contacts().isEmpty() ? null : client.contacts().get(0));

        Map<String, Object> snap = new LinkedHashMap<>();
        snap.put("invoiceNumber", inv.getInvoiceNumber());
        snap.put("invoiceDate", inv.getInvoiceDate().toString());
        snap.put("dueDate", inv.getDueDate().toString());
        snap.put("workOrderNumber", woNumber);
        snap.put("taxMode", inv.getTaxMode().name());
        snap.put("companyName", company.getTradeName() != null && !company.getTradeName().isBlank()
                ? company.getTradeName()
                : company.getLegalName());
        snap.put("companyGstin", settings.getGstin());
        snap.put("companyAddress", settings.getAddressLine());
        snap.put("companyEmail", settings.getEmail());
        snap.put("companyPhone", settings.getPhone());
        snap.put("upiId", settings.getUpiId());
        snap.put("bankDetails", settings.getBankDetailsJson());
        snap.put("clientName", client.name());
        snap.put("clientGstin", client.gstin());
        snap.put("clientAddress", formatAddress(billingAddr));
        snap.put("contactName", primaryContact == null ? null : primaryContact.name());
        snap.put("contactEmail", primaryContact == null ? null : primaryContact.email());
        snap.put("contactPhone", primaryContact == null ? null : primaryContact.phone());
        snap.put("subtotalAmount", inv.getSubtotalAmount().toPlainString());
        snap.put("discountAmount", inv.getDiscountAmount().toPlainString());
        snap.put("cgstAmount", inv.getCgstAmount().toPlainString());
        snap.put("sgstAmount", inv.getSgstAmount().toPlainString());
        snap.put("igstAmount", inv.getIgstAmount().toPlainString());
        snap.put("siteVisitCharges", inv.getSiteVisitCharges().toPlainString());
        snap.put("totalAmount", inv.getTotalAmount().toPlainString());
        snap.put("notes", inv.getNotes());
        snap.put("items", items.stream().map(i -> Map.of(
                "lineNo", i.getLineNo(),
                "description", i.getDescription(),
                "hsnSac", i.getHsnSac() == null ? "" : i.getHsnSac(),
                "qty", i.getQty().toPlainString(),
                "unit", i.getUnit(),
                "unitRate", i.getUnitRate().toPlainString(),
                "gstRate", i.getGstRate().toPlainString(),
                "lineAmount", i.getLineAmount().toPlainString(),
                "taxAmount", i.getTaxAmount().toPlainString(),
                "lineTotal", i.getLineTotal().toPlainString()
        )).toList());
        return snap;
    }

    private CompanySettingsEntity loadSettings(UUID companyId) {
        return settingsRepository.findById(companyId)
                .orElseThrow(() -> new IllegalStateException("Company settings missing for " + companyId));
    }

    private String formatAddress(AddressDto a) {
        if (a == null) return null;
        StringBuilder sb = new StringBuilder();
        if (a.line1() != null && !a.line1().isBlank()) sb.append(a.line1().trim());
        if (a.line2() != null && !a.line2().isBlank()) sb.append(", ").append(a.line2().trim());
        if (a.city() != null && !a.city().isBlank()) sb.append(", ").append(a.city().trim());
        if (a.state() != null && !a.state().isBlank()) sb.append(", ").append(a.state().trim());
        if (a.pincode() != null && !a.pincode().isBlank()) sb.append(" - ").append(a.pincode().trim());
        return sb.toString();
    }

    private String blankToNull(String s) {
        if (s == null) return null;
        String t = s.trim();
        return t.isEmpty() ? null : t;
    }
}
