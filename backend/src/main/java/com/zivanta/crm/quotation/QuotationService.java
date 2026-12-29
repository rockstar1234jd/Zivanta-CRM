package com.zivanta.crm.quotation;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.zivanta.crm.audit.AuditService;
import com.zivanta.crm.client.ClientDtos.ClientDto;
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
import com.zivanta.crm.quotation.DocumentSequenceService.AllocatedNumber;
import com.zivanta.crm.quotation.MonetaryCalculator.ComputedDocument;
import com.zivanta.crm.quotation.MonetaryCalculator.ComputedLine;
import com.zivanta.crm.quotation.MonetaryCalculator.LineInput;
import com.zivanta.crm.quotation.MonetaryCalculator.PaymentSplit;
import com.zivanta.crm.quotation.QuotationDtos.QuotationDraftRequest;
import com.zivanta.crm.quotation.QuotationDtos.QuotationDto;
import com.zivanta.crm.quotation.QuotationDtos.QuotationItemDto;
import com.zivanta.crm.quotation.QuotationDtos.QuotationItemInput;
import com.zivanta.crm.quotation.QuotationDtos.QuotationUpdateRequest;
import jakarta.persistence.EntityManager;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Sort;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Instant;
import java.time.LocalDate;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.UUID;

@Service
public class QuotationService {

    private static final String DEFAULT_TERMS = """
            1. This quotation is valid for 30 days from the date of issue, unless otherwise specified.
            2. Instruments shall be calibrated as per the agreed parameters and ranges.
            3. Instruments must be in proper working condition for calibration.
            4. Calibration certificates shall be provided after successful completion of calibration.
            5. Transportation and courier charges shall be extra unless specified.""";

    private static final String DEFAULT_PAYMENT_TERMS = """
            1. 70% Advance payment against Quotation.
            2. 30% payment after site completion.
            3. Any additional modifications or revisions beyond the agreed scope will be charged separately.
            4. Any additional site visit charges arising from client-side delays shall be borne by the client.""";

    private final QuotationRepository quotationRepository;
    private final QuotationItemRepository itemRepository;
    private final QuotationRevisionRepository revisionRepository;
    private final ClientRepository clientRepository;
    private final ClientService clientService;
    private final CompanyRepository companyRepository;
    private final CompanySettingsRepository settingsRepository;
    private final DocumentSequenceService sequenceService;
    private final AuditService auditService;
    private final ApplicationEventPublisher eventPublisher;
    private final EntityManager entityManager;
    private final ObjectMapper objectMapper;

    public QuotationService(
            QuotationRepository quotationRepository,
            QuotationItemRepository itemRepository,
            QuotationRevisionRepository revisionRepository,
            ClientRepository clientRepository,
            ClientService clientService,
            CompanyRepository companyRepository,
            CompanySettingsRepository settingsRepository,
            DocumentSequenceService sequenceService,
            AuditService auditService,
            ApplicationEventPublisher eventPublisher,
            EntityManager entityManager,
            ObjectMapper objectMapper
    ) {
        this.quotationRepository = quotationRepository;
        this.itemRepository = itemRepository;
        this.revisionRepository = revisionRepository;
        this.clientRepository = clientRepository;
        this.clientService = clientService;
        this.companyRepository = companyRepository;
        this.settingsRepository = settingsRepository;
        this.sequenceService = sequenceService;
        this.auditService = auditService;
        this.eventPublisher = eventPublisher;
        this.entityManager = entityManager;
        this.objectMapper = objectMapper;
    }

    @Transactional(readOnly = true)
    public PageResponse<QuotationDto> list(UUID companyId, QuotationStatus status, UUID clientId, String search, int page, int size) {
        String normalizedSearch = (search == null || search.isBlank()) ? null : search.trim().toLowerCase();
        org.springframework.data.jpa.domain.Specification<QuotationEntity> spec = (root, query, cb) -> {
            List<jakarta.persistence.criteria.Predicate> predicates = new java.util.ArrayList<>();
            predicates.add(cb.equal(root.get("companyId"), companyId));
            if (status != null) {
                predicates.add(cb.equal(root.get("status"), status));
            }
            if (clientId != null) {
                predicates.add(cb.equal(root.get("clientId"), clientId));
            }
            if (normalizedSearch != null) {
                String pattern = "%" + normalizedSearch + "%";
                predicates.add(cb.or(
                        cb.like(cb.lower(cb.coalesce(root.get("quoteNumber"), "")), pattern),
                        cb.like(cb.lower(root.get("serviceTitle")), pattern)
                ));
            }
            return cb.and(predicates.toArray(jakarta.persistence.criteria.Predicate[]::new));
        };
        Page<QuotationEntity> result = quotationRepository.findAll(
                spec,
                PageRequest.of(Math.max(page, 0), Math.min(Math.max(size, 1), 100), Sort.by(Sort.Direction.DESC, "createdAt"))
        );
        CompanySettingsEntity settings = loadSettings(companyId);
        return PageResponse.from(result.map(q -> toDto(q, settings)));
    }

    @Transactional(readOnly = true)
    public QuotationDto get(UUID companyId, UUID id) {
        QuotationEntity q = findQuotation(companyId, id);
        return toDto(q, loadSettings(companyId));
    }

    @Transactional(noRollbackFor = ApiProblemException.class)
    public QuotationDto createDraft(UUID companyId, UUID actorUserId, QuotationDraftRequest req) {
        UUID quotationId = req.id() != null ? req.id() : UUID.randomUUID();
        if (quotationRepository.findByCompanyIdAndId(companyId, quotationId).isPresent()) {
            throw new ApiProblemException(HttpStatus.CONFLICT, "QUOTATION_ALREADY_EXISTS",
                    "Quotation with this ID already exists");
        }
        clientRepository.findByCompanyIdAndId(companyId, req.clientId())
                .orElseThrow(() -> new ApiProblemException(HttpStatus.BAD_REQUEST, "CLIENT_NOT_FOUND",
                        "Selected client does not exist in this company"));

        CompanySettingsEntity settings = loadSettings(companyId);
        RoundingMode rm = resolveRoundingMode(settings.getRoundingMode());
        boolean svTaxable = req.siteVisitTaxable() != null ? req.siteVisitTaxable() : settings.isSiteVisitTaxable();

        ComputedDocument computed = calculateAndVerify(req.items(), req.taxMode(), req.discountAmount(),
                req.siteVisitCharges(), svTaxable, rm, req.expectedTotal());

        Instant now = Instant.now();
        QuotationEntity q = new QuotationEntity();
        q.setId(quotationId);
        q.setCompanyId(companyId);
        q.setClientId(req.clientId());
        q.setServiceTitle(req.serviceTitle().trim());
        q.setStatus(QuotationStatus.DRAFT);
        q.setQuoteDate(req.quoteDate());
        q.setValidTill(req.validTill() != null ? req.validTill() : req.quoteDate().plusDays(settings.getQuoteValidityDays()));
        q.setTaxMode(req.taxMode());
        q.setSiteVisitTaxable(svTaxable);
        applyComputedTotals(q, computed);
        q.setPreparedByName(blankToNull(req.preparedByName()));
        q.setCreatedBy(actorUserId);
        q.setTermsSnapshot(hasText(req.termsSnapshot()) ? req.termsSnapshot().trim() : defaultTerms(settings));
        q.setPaymentTermsSnapshot(hasText(req.paymentTermsSnapshot()) ? req.paymentTermsSnapshot().trim() : defaultPaymentTerms(settings));
        q.setNotes(blankToNull(req.notes()));
        q.setRevisionNo(1);
        q.setCreatedAt(now);
        q.setUpdatedAt(now);

        entityManager.persist(q);
        persistItems(companyId, quotationId, computed.lines());
        entityManager.flush();

        QuotationDto dto = toDto(q, settings);
        auditService.record(companyId, actorUserId, "QUOTATION_DRAFT_CREATED", "QUOTATION", quotationId,
                Map.of("clientId", req.clientId().toString(), "totalAmount", dto.totalAmount().toPlainString()));
        eventPublisher.publishEvent(new DomainChangedEvent(
                companyId, "QUOTATION", quotationId, "UPSERT", dto.version(), toMap(dto), false));
        return dto;
    }

    @Transactional(noRollbackFor = ApiProblemException.class)
    public QuotationDto updateDraft(UUID companyId, UUID actorUserId, UUID id, QuotationUpdateRequest req) {
        QuotationEntity q = findQuotation(companyId, id);
        if (q.getStatus() != QuotationStatus.DRAFT) {
            throw new ApiProblemException(HttpStatus.CONFLICT, "QUOTATION_NOT_EDITABLE",
                    "Only DRAFT quotations can be edited. Create a revision instead.");
        }
        if (!Objects.equals(q.getVersion(), req.version())) {
            CompanySettingsEntity settings = loadSettings(companyId);
            throw new ApiProblemException(HttpStatus.CONFLICT, "VERSION_CONFLICT",
                    "Quotation was modified on the server",
                    Map.of("serverVersion", q.getVersion(), "serverEntity", toDto(q, settings)));
        }
        clientRepository.findByCompanyIdAndId(companyId, req.clientId())
                .orElseThrow(() -> new ApiProblemException(HttpStatus.BAD_REQUEST, "CLIENT_NOT_FOUND",
                        "Selected client does not exist in this company"));

        CompanySettingsEntity settings = loadSettings(companyId);
        RoundingMode rm = resolveRoundingMode(settings.getRoundingMode());
        boolean svTaxable = req.siteVisitTaxable() != null ? req.siteVisitTaxable() : q.isSiteVisitTaxable();

        ComputedDocument computed = calculateAndVerify(req.items(), req.taxMode(), req.discountAmount(),
                req.siteVisitCharges(), svTaxable, rm, req.expectedTotal());

        q.setClientId(req.clientId());
        q.setServiceTitle(req.serviceTitle().trim());
        q.setQuoteDate(req.quoteDate());
        q.setValidTill(req.validTill() != null ? req.validTill() : req.quoteDate().plusDays(settings.getQuoteValidityDays()));
        q.setTaxMode(req.taxMode());
        q.setSiteVisitTaxable(svTaxable);
        applyComputedTotals(q, computed);
        q.setPreparedByName(blankToNull(req.preparedByName()));
        if (req.termsSnapshot() != null) {
            q.setTermsSnapshot(blankToNull(req.termsSnapshot()));
        }
        if (req.paymentTermsSnapshot() != null) {
            q.setPaymentTermsSnapshot(blankToNull(req.paymentTermsSnapshot()));
        }
        q.setNotes(blankToNull(req.notes()));
        q.setUpdatedAt(Instant.now());

        itemRepository.deleteByCompanyIdAndQuotationId(companyId, id);
        entityManager.flush();
        persistItems(companyId, id, computed.lines());
        entityManager.flush();

        QuotationDto dto = toDto(q, settings);
        auditService.record(companyId, actorUserId, "QUOTATION_DRAFT_UPDATED", "QUOTATION", id,
                Map.of("version", dto.version(), "totalAmount", dto.totalAmount().toPlainString()));
        eventPublisher.publishEvent(new DomainChangedEvent(
                companyId, "QUOTATION", id, "UPSERT", dto.version(), toMap(dto), false));
        return dto;
    }

    @Transactional
    public QuotationDto issue(UUID companyId, UUID actorUserId, UUID id) {
        QuotationEntity q = findQuotation(companyId, id);
        CompanySettingsEntity settings = loadSettings(companyId);

        if (q.getStatus() == QuotationStatus.SENT) {
            return toDto(q, settings);
        }
        if (q.getStatus() != QuotationStatus.DRAFT) {
            throw new ApiProblemException(HttpStatus.CONFLICT, "INVALID_TRANSITION",
                    "Only DRAFT quotations can be issued");
        }

        AllocatedNumber allocated = sequenceService.allocate(
                companyId, DocumentType.QUOTATION, q.getQuoteDate(), settings.getFyStartMonth());
        q.setQuoteNumber(allocated.documentNumber());
        q.setReferenceCode(allocated.referenceCode());
        q.setStatus(QuotationStatus.SENT);
        Instant now = Instant.now();
        q.setIssuedAt(now);
        q.setUpdatedAt(now);

        Map<String, Object> snapshot = buildImmutableSnapshot(q, settings);
        q.setIssuedSnapshotJson(snapshot);
        entityManager.flush();

        QuotationRevisionEntity rev = new QuotationRevisionEntity();
        rev.setId(UUID.randomUUID());
        rev.setCompanyId(companyId);
        rev.setQuotationId(id);
        rev.setRevisionNo(q.getRevisionNo());
        rev.setSnapshotJson(snapshot);
        rev.setCreatedBy(actorUserId);
        rev.setCreatedAt(now);
        revisionRepository.save(rev);

        QuotationDto dto = toDto(q, settings);
        auditService.record(companyId, actorUserId, "QUOTATION_ISSUED", "QUOTATION", id,
                Map.of("quoteNumber", q.getQuoteNumber(), "totalAmount", q.getTotalAmount().toPlainString()));
        eventPublisher.publishEvent(new DomainChangedEvent(
                companyId, "QUOTATION", id, "UPSERT", dto.version(), toMap(dto), false));
        return dto;
    }

    @Transactional
    public QuotationDto accept(UUID companyId, UUID actorUserId, UUID id) {
        QuotationEntity q = findQuotation(companyId, id);
        CompanySettingsEntity settings = loadSettings(companyId);
        if (q.getStatus() == QuotationStatus.ACCEPTED) {
            return toDto(q, settings);
        }
        if (q.getStatus() != QuotationStatus.SENT) {
            throw new ApiProblemException(HttpStatus.CONFLICT, "INVALID_TRANSITION",
                    "Only SENT quotations can be accepted");
        }
        Instant now = Instant.now();
        q.setStatus(QuotationStatus.ACCEPTED);
        q.setAcceptedAt(now);
        q.setUpdatedAt(now);
        entityManager.flush();

        QuotationDto dto = toDto(q, settings);
        auditService.record(companyId, actorUserId, "QUOTATION_ACCEPTED", "QUOTATION", id,
                Map.of("quoteNumber", String.valueOf(q.getQuoteNumber())));
        eventPublisher.publishEvent(new DomainChangedEvent(
                companyId, "QUOTATION", id, "UPSERT", dto.version(), toMap(dto), false));
        return dto;
    }

    @Transactional
    public QuotationDto reject(UUID companyId, UUID actorUserId, UUID id, String reason) {
        QuotationEntity q = findQuotation(companyId, id);
        CompanySettingsEntity settings = loadSettings(companyId);
        if (q.getStatus() != QuotationStatus.SENT) {
            throw new ApiProblemException(HttpStatus.CONFLICT, "INVALID_TRANSITION",
                    "Only SENT quotations can be rejected");
        }
        q.setStatus(QuotationStatus.REJECTED);
        q.setRejectionReason(blankToNull(reason));
        q.setUpdatedAt(Instant.now());
        entityManager.flush();

        QuotationDto dto = toDto(q, settings);
        auditService.record(companyId, actorUserId, "QUOTATION_REJECTED", "QUOTATION", id,
                Map.of("quoteNumber", String.valueOf(q.getQuoteNumber())));
        eventPublisher.publishEvent(new DomainChangedEvent(
                companyId, "QUOTATION", id, "UPSERT", dto.version(), toMap(dto), false));
        return dto;
    }

    @Transactional
    public QuotationDto revise(UUID companyId, UUID actorUserId, UUID id) {
        QuotationEntity oldQ = findQuotation(companyId, id);
        if (oldQ.getStatus() != QuotationStatus.SENT
                && oldQ.getStatus() != QuotationStatus.REJECTED
                && oldQ.getStatus() != QuotationStatus.EXPIRED) {
            throw new ApiProblemException(HttpStatus.CONFLICT, "INVALID_TRANSITION",
                    "Only SENT, REJECTED, or EXPIRED quotations can be revised");
        }

        CompanySettingsEntity settings = loadSettings(companyId);
        List<QuotationItemEntity> oldItems = itemRepository.findByCompanyIdAndQuotationIdOrderByLineNoAsc(companyId, id);
        Instant now = Instant.now();

        oldQ.setStatus(QuotationStatus.SUPERSEDED);
        oldQ.setUpdatedAt(now);
        entityManager.flush();

        UUID newId = UUID.randomUUID();
        QuotationEntity revQ = new QuotationEntity();
        revQ.setId(newId);
        revQ.setCompanyId(companyId);
        revQ.setClientId(oldQ.getClientId());
        revQ.setServiceTitle(oldQ.getServiceTitle());
        revQ.setStatus(QuotationStatus.DRAFT);
        revQ.setQuoteDate(LocalDate.now());
        revQ.setValidTill(LocalDate.now().plusDays(settings.getQuoteValidityDays()));
        revQ.setTaxMode(oldQ.getTaxMode());
        revQ.setSiteVisitTaxable(oldQ.isSiteVisitTaxable());
        revQ.setSubtotalAmount(oldQ.getSubtotalAmount());
        revQ.setCgstAmount(oldQ.getCgstAmount());
        revQ.setSgstAmount(oldQ.getSgstAmount());
        revQ.setIgstAmount(oldQ.getIgstAmount());
        revQ.setDiscountAmount(oldQ.getDiscountAmount());
        revQ.setSiteVisitCharges(oldQ.getSiteVisitCharges());
        revQ.setTotalAmount(oldQ.getTotalAmount());
        revQ.setPreparedByName(oldQ.getPreparedByName());
        revQ.setCreatedBy(actorUserId);
        revQ.setTermsSnapshot(oldQ.getTermsSnapshot());
        revQ.setPaymentTermsSnapshot(oldQ.getPaymentTermsSnapshot());
        revQ.setNotes(oldQ.getNotes());
        revQ.setParentQuotationId(oldQ.getId());
        revQ.setRevisionNo(oldQ.getRevisionNo() + 1);
        revQ.setCreatedAt(now);
        revQ.setUpdatedAt(now);
        entityManager.persist(revQ);

        for (QuotationItemEntity oldItem : oldItems) {
            QuotationItemEntity ni = new QuotationItemEntity();
            ni.setId(UUID.randomUUID());
            ni.setCompanyId(companyId);
            ni.setQuotationId(newId);
            ni.setLineNo(oldItem.getLineNo());
            ni.setDescription(oldItem.getDescription());
            ni.setHsnSac(oldItem.getHsnSac());
            ni.setQty(oldItem.getQty());
            ni.setUnit(oldItem.getUnit());
            ni.setUnitRate(oldItem.getUnitRate());
            ni.setGstRate(oldItem.getGstRate());
            ni.setLineAmount(oldItem.getLineAmount());
            ni.setTaxAmount(oldItem.getTaxAmount());
            ni.setLineTotal(oldItem.getLineTotal());
            entityManager.persist(ni);
        }
        entityManager.flush();

        QuotationDto oldDto = toDto(oldQ, settings);
        QuotationDto newDto = toDto(revQ, settings);
        auditService.record(companyId, actorUserId, "QUOTATION_REVISED", "QUOTATION", newId,
                Map.of("parentQuotationId", id.toString(), "revisionNo", revQ.getRevisionNo()));
        eventPublisher.publishEvent(new DomainChangedEvent(
                companyId, "QUOTATION", id, "UPSERT", oldDto.version(), toMap(oldDto), false));
        eventPublisher.publishEvent(new DomainChangedEvent(
                companyId, "QUOTATION", newId, "UPSERT", newDto.version(), toMap(newDto), false));
        return newDto;
    }

    private ComputedDocument calculateAndVerify(
            List<QuotationItemInput> items,
            TaxMode taxMode,
            BigDecimal discountAmount,
            BigDecimal siteVisitCharges,
            boolean siteVisitTaxable,
            RoundingMode rm,
            BigDecimal expectedTotal
    ) {
        List<LineInput> inputs = items.stream()
                .map(i -> new LineInput(i.description(), blankToNull(i.hsnSac()), i.qty(), i.unit(), i.unitRate(), i.gstRate()))
                .toList();
        ComputedDocument computed = MonetaryCalculator.calculate(
                inputs, taxMode, discountAmount, siteVisitCharges, siteVisitTaxable, rm);
        if (expectedTotal != null && computed.totalAmount().compareTo(expectedTotal.setScale(2, rm)) != 0) {
            throw new ApiProblemException(HttpStatus.BAD_REQUEST, "TOTAL_MISMATCH",
                    "Submitted total (" + expectedTotal + ") does not match authoritative calculation (" + computed.totalAmount() + ")");
        }
        return computed;
    }

    private void applyComputedTotals(QuotationEntity q, ComputedDocument c) {
        q.setSubtotalAmount(c.subtotalAmount());
        q.setDiscountAmount(c.discountAmount());
        q.setCgstAmount(c.cgstAmount());
        q.setSgstAmount(c.sgstAmount());
        q.setIgstAmount(c.igstAmount());
        q.setSiteVisitCharges(c.siteVisitCharges());
        q.setTotalAmount(c.totalAmount());
    }

    private void persistItems(UUID companyId, UUID quotationId, List<ComputedLine> lines) {
        for (ComputedLine l : lines) {
            QuotationItemEntity item = new QuotationItemEntity();
            item.setId(UUID.randomUUID());
            item.setCompanyId(companyId);
            item.setQuotationId(quotationId);
            item.setLineNo(l.lineNo());
            item.setDescription(l.description());
            item.setHsnSac(l.hsnSac());
            item.setQty(l.qty());
            item.setUnit(l.unit());
            item.setUnitRate(l.unitRate());
            item.setGstRate(l.gstRate());
            item.setLineAmount(l.lineAmount());
            item.setTaxAmount(l.taxAmount());
            item.setLineTotal(l.lineTotal());
            entityManager.persist(item);
        }
    }

    private Map<String, Object> buildImmutableSnapshot(QuotationEntity q, CompanySettingsEntity settings) {
        CompanyEntity company = companyRepository.findById(q.getCompanyId()).orElseThrow();
        ClientDto client = clientService.get(q.getCompanyId(), q.getClientId());
        List<QuotationItemEntity> items = itemRepository.findByCompanyIdAndQuotationIdOrderByLineNoAsc(q.getCompanyId(), q.getId());
        RoundingMode rm = resolveRoundingMode(settings.getRoundingMode());
        PaymentSplit split = MonetaryCalculator.splitPayment(q.getTotalAmount(), settings.getAdvancePct(), rm);

        Map<String, Object> companySnap = new LinkedHashMap<>();
        companySnap.put("legalName", company.getLegalName());
        companySnap.put("tradeName", company.getTradeName());
        companySnap.put("gstin", settings.getGstin());
        companySnap.put("stateCode", settings.getStateCode());
        companySnap.put("addressLine", settings.getAddressLine());
        companySnap.put("email", settings.getEmail());
        companySnap.put("phone", settings.getPhone());
        companySnap.put("upiId", settings.getUpiId());
        Map<String, String> bankDetails = settings.getBankDetailsJson() != null ? settings.getBankDetailsJson() : Map.of();
        companySnap.put("paymentQrDataUrl", bankDetails.get("paymentQrDataUrl"));
        companySnap.put("signatoryImageDataUrl", bankDetails.get("signatoryImageDataUrl"));
        companySnap.put("bankDetails", bankDetails);

        Map<String, Object> clientSnap = new LinkedHashMap<>();
        clientSnap.put("id", client.id().toString());
        clientSnap.put("name", client.name());
        clientSnap.put("gstin", client.gstin());
        clientSnap.put("stateCode", client.stateCode());
        clientSnap.put("contacts", client.contacts());
        clientSnap.put("addresses", client.addresses());

        List<Map<String, Object>> itemSnaps = items.stream().map(i -> {
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("lineNo", i.getLineNo());
            m.put("description", i.getDescription());
            m.put("hsnSac", i.getHsnSac());
            m.put("qty", i.getQty().toPlainString());
            m.put("unit", i.getUnit());
            m.put("unitRate", i.getUnitRate().toPlainString());
            m.put("gstRate", i.getGstRate().toPlainString());
            m.put("lineAmount", i.getLineAmount().toPlainString());
            m.put("taxAmount", i.getTaxAmount().toPlainString());
            m.put("lineTotal", i.getLineTotal().toPlainString());
            return m;
        }).toList();

        Map<String, Object> snap = new LinkedHashMap<>();
        snap.put("quoteNumber", q.getQuoteNumber());
        snap.put("referenceCode", q.getReferenceCode());
        snap.put("serviceTitle", q.getServiceTitle());
        snap.put("quoteDate", q.getQuoteDate().toString());
        snap.put("validTill", q.getValidTill().toString());
        snap.put("taxMode", q.getTaxMode().name());
        snap.put("subtotalAmount", q.getSubtotalAmount().toPlainString());
        snap.put("cgstAmount", q.getCgstAmount().toPlainString());
        snap.put("sgstAmount", q.getSgstAmount().toPlainString());
        snap.put("igstAmount", q.getIgstAmount().toPlainString());
        snap.put("discountAmount", q.getDiscountAmount().toPlainString());
        snap.put("siteVisitCharges", q.getSiteVisitCharges().toPlainString());
        snap.put("totalAmount", q.getTotalAmount().toPlainString());
        snap.put("advanceAmount", split.advanceAmount().toPlainString());
        snap.put("balanceAmount", split.balanceAmount().toPlainString());
        snap.put("preparedByName", q.getPreparedByName());
        snap.put("termsSnapshot", q.getTermsSnapshot());
        snap.put("paymentTermsSnapshot", q.getPaymentTermsSnapshot());
        snap.put("company", companySnap);
        snap.put("client", clientSnap);
        snap.put("items", itemSnaps);
        return snap;
    }

    public QuotationEntity findQuotation(UUID companyId, UUID id) {
        return quotationRepository.findByCompanyIdAndId(companyId, id)
                .orElseThrow(() -> new ApiProblemException(HttpStatus.NOT_FOUND, "QUOTATION_NOT_FOUND", "Quotation not found"));
    }

    public CompanySettingsEntity loadSettings(UUID companyId) {
        return settingsRepository.findById(companyId)
                .orElseThrow(() -> new ApiProblemException(HttpStatus.NOT_FOUND, "SETTINGS_NOT_FOUND", "Company settings not found"));
    }

    public QuotationDto toDto(QuotationEntity q, CompanySettingsEntity settings) {
        String clientName = clientRepository.findByCompanyIdAndId(q.getCompanyId(), q.getClientId())
                .map(ClientEntity::getName)
                .orElse("Client");
        List<QuotationItemDto> items = itemRepository
                .findByCompanyIdAndQuotationIdOrderByLineNoAsc(q.getCompanyId(), q.getId())
                .stream()
                .map(i -> new QuotationItemDto(
                        i.getId(), i.getLineNo(), i.getDescription(), i.getHsnSac(),
                        i.getQty(), i.getUnit(), i.getUnitRate(), i.getGstRate(),
                        i.getLineAmount(), i.getTaxAmount(), i.getLineTotal()))
                .toList();

        RoundingMode rm = resolveRoundingMode(settings.getRoundingMode());
        PaymentSplit split = MonetaryCalculator.splitPayment(q.getTotalAmount(), settings.getAdvancePct(), rm);

        return new QuotationDto(
                q.getId(), q.getCompanyId(), q.getClientId(), clientName,
                q.getQuoteNumber(), q.getReferenceCode(), q.getServiceTitle(), q.getStatus(),
                q.getQuoteDate(), q.getValidTill(), q.getTaxMode(), q.isSiteVisitTaxable(),
                q.getSubtotalAmount(), q.getCgstAmount(), q.getSgstAmount(), q.getIgstAmount(),
                q.getDiscountAmount(), q.getSiteVisitCharges(), q.getTotalAmount(),
                split.advanceAmount(), split.balanceAmount(),
                q.getPreparedByName(), q.getCreatedBy(),
                q.getTermsSnapshot(), q.getPaymentTermsSnapshot(),
                q.getParentQuotationId(), q.getRevisionNo(), q.getNotes(), q.getRejectionReason(),
                q.getVersion() == null ? 0L : q.getVersion(),
                q.getIssuedAt(), q.getAcceptedAt(), q.getCreatedAt(), q.getUpdatedAt(),
                items, q.getIssuedSnapshotJson()
        );
    }

    private RoundingMode resolveRoundingMode(String mode) {
        return "HALF_EVEN".equalsIgnoreCase(mode) ? RoundingMode.HALF_EVEN : RoundingMode.HALF_UP;
    }

    private String defaultTerms(CompanySettingsEntity s) {
        return hasText(s.getDefaultTermsText()) ? s.getDefaultTermsText() : DEFAULT_TERMS;
    }

    private String defaultPaymentTerms(CompanySettingsEntity s) {
        return hasText(s.getDefaultPaymentTermsText()) ? s.getDefaultPaymentTermsText() : DEFAULT_PAYMENT_TERMS;
    }

    private Map<String, Object> toMap(QuotationDto dto) {
        return objectMapper.convertValue(dto, new TypeReference<>() {});
    }

    private boolean hasText(String s) {
        return s != null && !s.trim().isEmpty();
    }

    private String blankToNull(String val) {
        if (val == null) return null;
        String t = val.trim();
        return t.isEmpty() ? null : t;
    }
}
