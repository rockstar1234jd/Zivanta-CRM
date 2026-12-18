package com.zivanta.crm.workorder;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.zivanta.crm.attachment.AttachmentRepository;
import com.zivanta.crm.audit.AuditService;
import com.zivanta.crm.client.ClientEntity;
import com.zivanta.crm.client.ClientRepository;
import com.zivanta.crm.common.ApiProblemException;
import com.zivanta.crm.common.DomainChangedEvent;
import com.zivanta.crm.common.PageResponse;
import com.zivanta.crm.company.CompanySettingsEntity;
import com.zivanta.crm.quotation.DocumentSequenceService;
import com.zivanta.crm.quotation.DocumentType;
import com.zivanta.crm.quotation.QuotationEntity;
import com.zivanta.crm.quotation.QuotationItemEntity;
import com.zivanta.crm.quotation.QuotationItemRepository;
import com.zivanta.crm.quotation.QuotationRepository;
import com.zivanta.crm.quotation.QuotationService;
import com.zivanta.crm.quotation.QuotationStatus;
import com.zivanta.crm.workorder.WorkOrderDtos.ConvertQuotationRequest;
import com.zivanta.crm.workorder.WorkOrderDtos.CreatePurchaseOrderRequest;
import com.zivanta.crm.workorder.WorkOrderDtos.PurchaseOrderDto;
import com.zivanta.crm.workorder.WorkOrderDtos.UpdateWorkOrderRequest;
import com.zivanta.crm.workorder.WorkOrderDtos.WorkOrderDto;
import com.zivanta.crm.workorder.WorkOrderDtos.WorkOrderItemDto;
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
import java.time.Instant;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.UUID;

@Service
public class WorkOrderService {

    private final WorkOrderRepository workOrderRepository;
    private final WorkOrderItemRepository itemRepository;
    private final PurchaseOrderRepository purchaseOrderRepository;
    private final QuotationRepository quotationRepository;
    private final QuotationItemRepository quotationItemRepository;
    private final QuotationService quotationService;
    private final ClientRepository clientRepository;
    private final AttachmentRepository attachmentRepository;
    private final DocumentSequenceService sequenceService;
    private final AuditService auditService;
    private final ApplicationEventPublisher eventPublisher;
    private final EntityManager entityManager;
    private final ObjectMapper objectMapper;

    public WorkOrderService(
            WorkOrderRepository workOrderRepository,
            WorkOrderItemRepository itemRepository,
            PurchaseOrderRepository purchaseOrderRepository,
            QuotationRepository quotationRepository,
            QuotationItemRepository quotationItemRepository,
            QuotationService quotationService,
            ClientRepository clientRepository,
            AttachmentRepository attachmentRepository,
            DocumentSequenceService sequenceService,
            AuditService auditService,
            ApplicationEventPublisher eventPublisher,
            EntityManager entityManager,
            ObjectMapper objectMapper
    ) {
        this.workOrderRepository = workOrderRepository;
        this.itemRepository = itemRepository;
        this.purchaseOrderRepository = purchaseOrderRepository;
        this.quotationRepository = quotationRepository;
        this.quotationItemRepository = quotationItemRepository;
        this.quotationService = quotationService;
        this.clientRepository = clientRepository;
        this.attachmentRepository = attachmentRepository;
        this.sequenceService = sequenceService;
        this.auditService = auditService;
        this.eventPublisher = eventPublisher;
        this.entityManager = entityManager;
        this.objectMapper = objectMapper;
    }

    @Transactional(readOnly = true)
    public PageResponse<WorkOrderDto> list(UUID companyId, WorkOrderStatus status, UUID clientId, String search, int page, int size) {
        String normalizedSearch = (search == null || search.isBlank()) ? null : search.trim().toLowerCase();
        Specification<WorkOrderEntity> spec = (root, query, cb) -> {
            List<Predicate> predicates = new ArrayList<>();
            predicates.add(cb.equal(root.get("companyId"), companyId));
            if (status != null) predicates.add(cb.equal(root.get("status"), status));
            if (clientId != null) predicates.add(cb.equal(root.get("clientId"), clientId));
            if (normalizedSearch != null) {
                String pattern = "%" + normalizedSearch + "%";
                predicates.add(cb.or(
                        cb.like(cb.lower(cb.coalesce(root.get("orderNumber"), "")), pattern),
                        cb.like(cb.lower(root.get("title")), pattern)
                ));
            }
            return cb.and(predicates.toArray(Predicate[]::new));
        };
        Page<WorkOrderEntity> result = workOrderRepository.findAll(
                spec, PageRequest.of(Math.max(page, 0), Math.min(Math.max(size, 1), 100), Sort.by(Sort.Direction.DESC, "createdAt"))
        );
        return PageResponse.from(result.map(this::toDto));
    }

    @Transactional(readOnly = true)
    public WorkOrderDto get(UUID companyId, UUID id) {
        return toDto(findOrder(companyId, id));
    }

    @Transactional
    public WorkOrderDto convertFromQuotation(UUID companyId, UUID actorUserId, UUID quotationId, ConvertQuotationRequest req) {
        Optional<WorkOrderEntity> existing = workOrderRepository.findByCompanyIdAndQuotationId(companyId, quotationId);
        if (existing.isPresent()) {
            return toDto(existing.get());
        }

        QuotationEntity quote = quotationService.findQuotation(companyId, quotationId);
        if (quote.getStatus() != QuotationStatus.ACCEPTED) {
            throw new ApiProblemException(HttpStatus.CONFLICT, "QUOTATION_NOT_ACCEPTED",
                    "Only ACCEPTED quotations can be converted to a Work Order");
        }

        CompanySettingsEntity settings = quotationService.loadSettings(companyId);
        String orderNumber = sequenceService.allocate(
                companyId, DocumentType.WORK_ORDER, LocalDate.now(), settings.getFyStartMonth()).documentNumber();

        Instant now = Instant.now();
        UUID woId = UUID.randomUUID();
        WorkOrderEntity wo = new WorkOrderEntity();
        wo.setId(woId);
        wo.setCompanyId(companyId);
        wo.setClientId(quote.getClientId());
        wo.setQuotationId(quotationId);
        wo.setOrderNumber(orderNumber);
        wo.setJobType(req != null && req.jobType() != null ? req.jobType() : JobType.SERVICE);
        wo.setTitle(quote.getServiceTitle());
        wo.setStatus(WorkOrderStatus.OPEN);
        wo.setAssignedTo(req != null ? req.assignedTo() : null);
        wo.setDueDate(req != null ? req.dueDate() : null);
        wo.setNotes(req != null ? blankToNull(req.notes()) : quote.getNotes());
        wo.setQuotationSnapshotJson(quote.getIssuedSnapshotJson());
        wo.setCreatedBy(actorUserId);
        wo.setCreatedAt(now);
        wo.setUpdatedAt(now);
        entityManager.persist(wo);

        List<QuotationItemEntity> quoteItems = quotationItemRepository
                .findByCompanyIdAndQuotationIdOrderByLineNoAsc(companyId, quotationId);
        for (QuotationItemEntity qi : quoteItems) {
            WorkOrderItemEntity woi = new WorkOrderItemEntity();
            woi.setId(UUID.randomUUID());
            woi.setCompanyId(companyId);
            woi.setWorkOrderId(woId);
            woi.setQuotationItemId(qi.getId());
            woi.setLineNo(qi.getLineNo());
            woi.setDescription(qi.getDescription());
            woi.setOrderedQty(qi.getQty());
            woi.setCompletedQty(BigDecimal.ZERO);
            woi.setUnit(qi.getUnit());
            woi.setUnitRate(qi.getUnitRate());
            woi.setGstRate(qi.getGstRate());
            entityManager.persist(woi);
        }

        quote.setStatus(QuotationStatus.CONVERTED);
        quote.setUpdatedAt(now);
        entityManager.flush();

        WorkOrderDto dto = toDto(wo);
        auditService.record(companyId, actorUserId, "WORK_ORDER_CREATED", "WORK_ORDER", woId,
                Map.of("orderNumber", orderNumber, "quotationId", quotationId.toString()));
        eventPublisher.publishEvent(new DomainChangedEvent(
                companyId, "WORK_ORDER", woId, "UPSERT", dto.version(), toMap(dto), false));
        eventPublisher.publishEvent(new DomainChangedEvent(
                companyId, "QUOTATION", quotationId, "UPSERT", quote.getVersion(),
                objectMapper.convertValue(quotationService.toDto(quote, settings), new TypeReference<>() {}), false));
        return dto;
    }

    @Transactional(noRollbackFor = ApiProblemException.class)
    public WorkOrderDto update(UUID companyId, UUID actorUserId, UUID id, UpdateWorkOrderRequest req) {
        WorkOrderEntity wo = findOrder(companyId, id);
        if (!Objects.equals(wo.getVersion(), req.version())) {
            throw new ApiProblemException(HttpStatus.CONFLICT, "VERSION_CONFLICT",
                    "Work order was modified on the server",
                    Map.of("serverVersion", wo.getVersion(), "serverEntity", toDto(wo)));
        }

        if (req.status() != null && req.status() != wo.getStatus()) {
            validateTransition(wo.getStatus(), req.status(), req.cancelReason());
            wo.setStatus(req.status());
            if (req.status() == WorkOrderStatus.CANCELLED) {
                wo.setCancelReason(req.cancelReason().trim());
            }
        }
        if (req.jobType() != null) wo.setJobType(req.jobType());
        if (req.assignedTo() != null) wo.setAssignedTo(req.assignedTo());
        if (req.dueDate() != null) wo.setDueDate(req.dueDate());
        if (req.notes() != null) wo.setNotes(blankToNull(req.notes()));
        wo.setUpdatedAt(Instant.now());
        entityManager.flush();

        WorkOrderDto dto = toDto(wo);
        auditService.record(companyId, actorUserId, "WORK_ORDER_UPDATED", "WORK_ORDER", id,
                Map.of("status", wo.getStatus().name(), "version", dto.version()));
        eventPublisher.publishEvent(new DomainChangedEvent(
                companyId, "WORK_ORDER", id, "UPSERT", dto.version(), toMap(dto), false));
        return dto;
    }

    @Transactional
    public PurchaseOrderDto addPurchaseOrder(UUID companyId, UUID actorUserId, UUID workOrderId, CreatePurchaseOrderRequest req) {
        WorkOrderEntity wo = findOrder(companyId, workOrderId);
        if (wo.getStatus() == WorkOrderStatus.CANCELLED) {
            throw new ApiProblemException(HttpStatus.CONFLICT, "WORK_ORDER_CANCELLED",
                    "Cannot attach customer PO to a cancelled work order");
        }
        if (req.attachmentId() != null) {
            attachmentRepository.findByCompanyIdAndId(companyId, req.attachmentId())
                    .orElseThrow(() -> new ApiProblemException(HttpStatus.BAD_REQUEST, "ATTACHMENT_NOT_FOUND",
                            "Referenced attachment does not exist in this company"));
        }

        PurchaseOrderEntity po = new PurchaseOrderEntity();
        po.setId(UUID.randomUUID());
        po.setCompanyId(companyId);
        po.setWorkOrderId(workOrderId);
        po.setPoNumber(req.poNumber().trim());
        po.setPoDate(req.poDate());
        po.setPoAmount(req.poAmount());
        po.setAttachmentId(req.attachmentId());
        po.setNotes(blankToNull(req.notes()));
        po.setCreatedBy(actorUserId);
        po.setCreatedAt(Instant.now());
        purchaseOrderRepository.save(po);

        auditService.record(companyId, actorUserId, "CUSTOMER_PO_RECORDED", "WORK_ORDER", workOrderId,
                Map.of("poNumber", po.getPoNumber()));
        WorkOrderDto dto = toDto(wo);
        eventPublisher.publishEvent(new DomainChangedEvent(
                companyId, "WORK_ORDER", workOrderId, "UPSERT", dto.version(), toMap(dto), false));

        return new PurchaseOrderDto(po.getId(), po.getWorkOrderId(), po.getPoNumber(), po.getPoDate(),
                po.getPoAmount(), po.getAttachmentId(), po.getNotes(), po.getCreatedAt());
    }

    private void validateTransition(WorkOrderStatus from, WorkOrderStatus to, String cancelReason) {
        if (to == WorkOrderStatus.CANCELLED) {
            if (from == WorkOrderStatus.COMPLETED) {
                throw new ApiProblemException(HttpStatus.CONFLICT, "INVALID_TRANSITION",
                        "Completed work orders cannot be cancelled");
            }
            if (cancelReason == null || cancelReason.isBlank()) {
                throw new ApiProblemException(HttpStatus.BAD_REQUEST, "CANCEL_REASON_REQUIRED",
                        "Cancellation requires a reason");
            }
            return;
        }
        if (from == WorkOrderStatus.CANCELLED || from == WorkOrderStatus.COMPLETED) {
            throw new ApiProblemException(HttpStatus.CONFLICT, "INVALID_TRANSITION",
                    "Cannot transition work order out of " + from);
        }
        if (to == WorkOrderStatus.COMPLETED) {
            throw new ApiProblemException(HttpStatus.BAD_REQUEST, "COMPLETION_CHECKLIST_REQUIRED",
                    "Work order must be completed through completion checklist verification");
        }
    }

    public WorkOrderEntity findOrder(UUID companyId, UUID id) {
        return workOrderRepository.findByCompanyIdAndId(companyId, id)
                .orElseThrow(() -> new ApiProblemException(HttpStatus.NOT_FOUND, "WORK_ORDER_NOT_FOUND", "Work order not found"));
    }

    public WorkOrderDto toDto(WorkOrderEntity wo) {
        String clientName = clientName(wo.getCompanyId(), wo.getClientId());
        List<WorkOrderItemDto> items = itemRepository
                .findByCompanyIdAndWorkOrderIdOrderByLineNoAsc(wo.getCompanyId(), wo.getId())
                .stream()
                .map(i -> new WorkOrderItemDto(i.getId(), i.getLineNo(), i.getDescription(),
                        i.getOrderedQty(), i.getCompletedQty(), i.getUnit(), i.getUnitRate(), i.getGstRate()))
                .toList();
        List<PurchaseOrderDto> pos = purchaseOrderRepository
                .findByCompanyIdAndWorkOrderIdOrderByCreatedAtDesc(wo.getCompanyId(), wo.getId())
                .stream()
                .map(p -> new PurchaseOrderDto(p.getId(), p.getWorkOrderId(), p.getPoNumber(),
                        p.getPoDate(), p.getPoAmount(), p.getAttachmentId(), p.getNotes(), p.getCreatedAt()))
                .toList();

        return new WorkOrderDto(
                wo.getId(), wo.getCompanyId(), wo.getClientId(), clientName,
                wo.getQuotationId(), wo.getOrderNumber(), wo.getJobType(), wo.getTitle(),
                wo.getStatus(), wo.getAssignedTo(), wo.getDueDate(), wo.getCancelReason(),
                wo.getNotes(), wo.getQuotationSnapshotJson(),
                wo.getVersion() == null ? 0L : wo.getVersion(),
                wo.getCreatedAt(), wo.getUpdatedAt(), items, pos
        );
    }

    private String clientName(UUID companyId, UUID clientId) {
        return clientRepository.findByCompanyIdAndId(companyId, clientId).map(ClientEntity::getName).orElse("Client");
    }

    public Map<String, Object> toMap(WorkOrderDto dto) {
        return objectMapper.convertValue(dto, new TypeReference<>() {});
    }

    private String blankToNull(String s) {
        if (s == null) return null;
        String t = s.trim();
        return t.isEmpty() ? null : t;
    }
}
