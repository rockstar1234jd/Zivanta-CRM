package com.zivanta.crm.completion;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.zivanta.crm.attachment.AttachmentRepository;
import com.zivanta.crm.audit.AuditService;
import com.zivanta.crm.common.ApiProblemException;
import com.zivanta.crm.common.DomainChangedEvent;
import com.zivanta.crm.completion.CompletionDtos.CompletionDto;
import com.zivanta.crm.completion.CompletionDtos.CompletionItemDto;
import com.zivanta.crm.completion.CompletionDtos.CompletionItemInput;
import com.zivanta.crm.completion.CompletionDtos.CreateCompletionRequest;
import com.zivanta.crm.workorder.WorkOrderEntity;
import com.zivanta.crm.workorder.WorkOrderItemEntity;
import com.zivanta.crm.workorder.WorkOrderItemRepository;
import com.zivanta.crm.workorder.WorkOrderService;
import com.zivanta.crm.workorder.WorkOrderStatus;
import jakarta.persistence.EntityManager;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;

@Service
public class CompletionService {

    private final CompletionRepository completionRepository;
    private final CompletionItemRepository completionItemRepository;
    private final WorkOrderService workOrderService;
    private final WorkOrderItemRepository workOrderItemRepository;
    private final AttachmentRepository attachmentRepository;
    private final AuditService auditService;
    private final ApplicationEventPublisher eventPublisher;
    private final EntityManager entityManager;
    private final ObjectMapper objectMapper;

    public CompletionService(
            CompletionRepository completionRepository,
            CompletionItemRepository completionItemRepository,
            WorkOrderService workOrderService,
            WorkOrderItemRepository workOrderItemRepository,
            AttachmentRepository attachmentRepository,
            AuditService auditService,
            ApplicationEventPublisher eventPublisher,
            EntityManager entityManager,
            ObjectMapper objectMapper
    ) {
        this.completionRepository = completionRepository;
        this.completionItemRepository = completionItemRepository;
        this.workOrderService = workOrderService;
        this.workOrderItemRepository = workOrderItemRepository;
        this.attachmentRepository = attachmentRepository;
        this.auditService = auditService;
        this.eventPublisher = eventPublisher;
        this.entityManager = entityManager;
        this.objectMapper = objectMapper;
    }

    @Transactional(readOnly = true)
    public List<CompletionDto> listForWorkOrder(UUID companyId, UUID workOrderId) {
        workOrderService.findOrder(companyId, workOrderId);
        return completionRepository
                .findByCompanyIdAndWorkOrderIdOrderByCompletionDateDescCreatedAtDesc(companyId, workOrderId)
                .stream()
                .map(this::toDto)
                .toList();
    }

    @Transactional(noRollbackFor = ApiProblemException.class)
    public CompletionDto record(UUID companyId, UUID actorUserId, UUID workOrderId, CreateCompletionRequest req) {
        UUID completionId = req.id() != null ? req.id() : UUID.randomUUID();
        if (completionRepository.findByCompanyIdAndId(companyId, completionId).isPresent()) {
            throw new ApiProblemException(HttpStatus.CONFLICT, "COMPLETION_ALREADY_EXISTS", "Completion record already exists");
        }

        WorkOrderEntity wo = workOrderService.findOrder(companyId, workOrderId);
        if (wo.getStatus() == WorkOrderStatus.CANCELLED || wo.getStatus() == WorkOrderStatus.COMPLETED) {
            throw new ApiProblemException(HttpStatus.CONFLICT, "WORK_ORDER_CLOSED",
                    "Cannot record completion for a " + wo.getStatus() + " work order");
        }

        if (req.evidenceAttachmentId() != null) {
            attachmentRepository.findByCompanyIdAndId(companyId, req.evidenceAttachmentId())
                    .orElseThrow(() -> new ApiProblemException(HttpStatus.BAD_REQUEST, "ATTACHMENT_NOT_FOUND",
                            "Evidence attachment does not exist in this company"));
        }

        Instant now = Instant.now();
        CompletionEntity comp = new CompletionEntity();
        comp.setId(completionId);
        comp.setCompanyId(companyId);
        comp.setWorkOrderId(workOrderId);
        comp.setCompletionDate(req.completionDate());
        comp.setChecklistJson(req.checklist() == null ? List.of() : req.checklist());
        comp.setChecklistPassed(req.checklistPassed());
        comp.setNotes(req.notes() == null || req.notes().isBlank() ? null : req.notes().trim());
        comp.setEvidenceAttachmentId(req.evidenceAttachmentId());
        comp.setRecordedBy(actorUserId);
        comp.setCreatedAt(now);
        comp.setUpdatedAt(now);
        entityManager.persist(comp);

        for (CompletionItemInput itemIn : req.items()) {
            WorkOrderItemEntity woi = workOrderItemRepository.findByCompanyIdAndId(companyId, itemIn.workOrderItemId())
                    .orElseThrow(() -> new ApiProblemException(HttpStatus.BAD_REQUEST, "WORK_ORDER_ITEM_NOT_FOUND",
                            "Work order item not found: " + itemIn.workOrderItemId()));
            if (!woi.getWorkOrderId().equals(workOrderId)) {
                throw new ApiProblemException(HttpStatus.BAD_REQUEST, "ITEM_MISMATCH",
                        "Work order item does not belong to this work order");
            }
            BigDecimal nextCompleted = woi.getCompletedQty().add(itemIn.qtyCompleted());
            if (nextCompleted.compareTo(woi.getOrderedQty()) > 0) {
                throw new ApiProblemException(HttpStatus.BAD_REQUEST, "EXCEEDS_ORDERED_QTY",
                        "Completed quantity (" + nextCompleted + ") exceeds ordered quantity (" + woi.getOrderedQty() + ")");
            }
            woi.setCompletedQty(nextCompleted);

            CompletionItemEntity ci = new CompletionItemEntity();
            ci.setId(UUID.randomUUID());
            ci.setCompanyId(companyId);
            ci.setCompletionId(completionId);
            ci.setWorkOrderItemId(woi.getId());
            ci.setQtyCompleted(itemIn.qtyCompleted());
            entityManager.persist(ci);
        }

        entityManager.flush();

        List<WorkOrderItemEntity> allItems = workOrderItemRepository.findByCompanyIdAndWorkOrderIdOrderByLineNoAsc(companyId, workOrderId);
        boolean allComplete = allItems.stream()
                .allMatch(i -> i.getCompletedQty().compareTo(i.getOrderedQty()) >= 0);

        if (allComplete && !req.checklistPassed()) {
            throw new ApiProblemException(HttpStatus.BAD_REQUEST, "CHECKLIST_REQUIRED",
                    "All items are completed; approved checklist confirmation is required to complete the order.");
        }

        wo.setStatus(allComplete ? WorkOrderStatus.COMPLETED : WorkOrderStatus.PARTIALLY_COMPLETED);
        wo.setUpdatedAt(now);
        entityManager.flush();

        CompletionDto dto = toDto(comp);
        var woDto = workOrderService.toDto(wo);
        auditService.record(companyId, actorUserId, "WORK_COMPLETION_RECORDED", "WORK_ORDER", workOrderId,
                Map.of("completionId", completionId.toString(), "newStatus", wo.getStatus().name()));
        eventPublisher.publishEvent(new DomainChangedEvent(
                companyId, "COMPLETION", completionId, "UPSERT", dto.version(),
                objectMapper.convertValue(dto, new TypeReference<>() {}), false));
        eventPublisher.publishEvent(new DomainChangedEvent(
                companyId, "WORK_ORDER", workOrderId, "UPSERT", woDto.version(), workOrderService.toMap(woDto), false));
        return dto;
    }

    private CompletionDto toDto(CompletionEntity c) {
        List<CompletionItemDto> items = completionItemRepository.findByCompanyIdAndCompletionId(c.getCompanyId(), c.getId())
                .stream()
                .map(i -> new CompletionItemDto(i.getId(), i.getWorkOrderItemId(), i.getQtyCompleted()))
                .toList();
        return new CompletionDto(
                c.getId(), c.getCompanyId(), c.getWorkOrderId(), c.getCompletionDate(),
                c.getChecklistJson(), c.isChecklistPassed(), c.getNotes(),
                c.getEvidenceAttachmentId(), c.getRecordedBy(),
                c.getVersion() == null ? 0L : c.getVersion(), c.getCreatedAt(), items
        );
    }
}
