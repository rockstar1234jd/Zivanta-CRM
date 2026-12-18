package com.zivanta.crm.scheduling;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.zivanta.crm.audit.AuditService;
import com.zivanta.crm.common.ApiProblemException;
import com.zivanta.crm.common.DomainChangedEvent;
import com.zivanta.crm.scheduling.ScheduleDtos.ScheduleCreateRequest;
import com.zivanta.crm.scheduling.ScheduleDtos.ScheduleDto;
import com.zivanta.crm.scheduling.ScheduleDtos.ScheduleUpdateRequest;
import com.zivanta.crm.workorder.WorkOrderEntity;
import com.zivanta.crm.workorder.WorkOrderService;
import com.zivanta.crm.workorder.WorkOrderStatus;
import jakarta.persistence.EntityManager;
import jakarta.persistence.criteria.Predicate;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.data.domain.Sort;
import org.springframework.data.jpa.domain.Specification;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.UUID;

@Service
public class ScheduleService {

    private final ScheduleRepository scheduleRepository;
    private final WorkOrderService workOrderService;
    private final AuditService auditService;
    private final ApplicationEventPublisher eventPublisher;
    private final EntityManager entityManager;
    private final ObjectMapper objectMapper;

    public ScheduleService(
            ScheduleRepository scheduleRepository,
            WorkOrderService workOrderService,
            AuditService auditService,
            ApplicationEventPublisher eventPublisher,
            EntityManager entityManager,
            ObjectMapper objectMapper
    ) {
        this.scheduleRepository = scheduleRepository;
        this.workOrderService = workOrderService;
        this.auditService = auditService;
        this.eventPublisher = eventPublisher;
        this.entityManager = entityManager;
        this.objectMapper = objectMapper;
    }

    @Transactional(readOnly = true)
    public List<ScheduleDto> list(UUID companyId, UUID workOrderId, ScheduleStatus status) {
        Specification<ScheduleEntity> spec = (root, q, cb) -> {
            List<Predicate> p = new ArrayList<>();
            p.add(cb.equal(root.get("companyId"), companyId));
            if (workOrderId != null) p.add(cb.equal(root.get("workOrderId"), workOrderId));
            if (status != null) p.add(cb.equal(root.get("status"), status));
            return cb.and(p.toArray(Predicate[]::new));
        };
        return scheduleRepository.findAll(spec, Sort.by(Sort.Direction.ASC, "plannedStart"))
                .stream()
                .map(this::toDto)
                .toList();
    }

    @Transactional(readOnly = true)
    public ScheduleDto get(UUID companyId, UUID id) {
        ScheduleEntity s = scheduleRepository.findByCompanyIdAndId(companyId, id)
                .orElseThrow(() -> new ApiProblemException(HttpStatus.NOT_FOUND, "SCHEDULE_NOT_FOUND", "Schedule not found"));
        return toDto(s);
    }

    @Transactional(noRollbackFor = ApiProblemException.class)
    public ScheduleDto create(UUID companyId, UUID actorUserId, ScheduleCreateRequest req) {
        UUID scheduleId = req.id() != null ? req.id() : UUID.randomUUID();
        if (scheduleRepository.findByCompanyIdAndId(companyId, scheduleId).isPresent()) {
            throw new ApiProblemException(HttpStatus.CONFLICT, "SCHEDULE_ALREADY_EXISTS", "Schedule already exists");
        }
        WorkOrderEntity wo = workOrderService.findOrder(companyId, req.workOrderId());
        if (wo.getStatus() == WorkOrderStatus.CANCELLED) {
            throw new ApiProblemException(HttpStatus.CONFLICT, "WORK_ORDER_CANCELLED", "Cannot schedule a cancelled work order");
        }
        if (req.plannedEnd() != null && req.plannedEnd().isBefore(req.plannedStart())) {
            throw new ApiProblemException(HttpStatus.BAD_REQUEST, "INVALID_SCHEDULE_WINDOW", "plannedEnd cannot precede plannedStart");
        }

        Instant now = Instant.now();
        ScheduleEntity s = new ScheduleEntity();
        s.setId(scheduleId);
        s.setCompanyId(companyId);
        s.setWorkOrderId(req.workOrderId());
        s.setScheduleType(req.scheduleType());
        s.setStatus(ScheduleStatus.PLANNED);
        s.setPlannedStart(req.plannedStart());
        s.setPlannedEnd(req.plannedEnd());
        s.setAssignedTo(req.assignedTo());
        s.setLocationText(blankToNull(req.locationText()));
        s.setNotes(blankToNull(req.notes()));
        s.setCreatedAt(now);
        s.setUpdatedAt(now);
        entityManager.persist(s);

        boolean woChanged = false;
        if (wo.getStatus() == WorkOrderStatus.OPEN) {
            wo.setStatus(WorkOrderStatus.SCHEDULED);
            wo.setUpdatedAt(now);
            woChanged = true;
        }
        entityManager.flush();

        ScheduleDto dto = toDto(s);
        auditService.record(companyId, actorUserId, "SCHEDULE_CREATED", "SCHEDULE", scheduleId,
                Map.of("workOrderId", wo.getId().toString(), "type", s.getScheduleType().name()));
        eventPublisher.publishEvent(new DomainChangedEvent(
                companyId, "SCHEDULE", scheduleId, "UPSERT", dto.version(), toMap(dto), false));
        if (woChanged) {
            var woDto = workOrderService.toDto(wo);
            eventPublisher.publishEvent(new DomainChangedEvent(
                    companyId, "WORK_ORDER", wo.getId(), "UPSERT", woDto.version(), workOrderService.toMap(woDto), false));
        }
        return dto;
    }

    @Transactional(noRollbackFor = ApiProblemException.class)
    public ScheduleDto update(UUID companyId, UUID actorUserId, UUID id, ScheduleUpdateRequest req) {
        ScheduleEntity s = scheduleRepository.findByCompanyIdAndId(companyId, id)
                .orElseThrow(() -> new ApiProblemException(HttpStatus.NOT_FOUND, "SCHEDULE_NOT_FOUND", "Schedule not found"));
        if (!Objects.equals(s.getVersion(), req.version())) {
            throw new ApiProblemException(HttpStatus.CONFLICT, "VERSION_CONFLICT",
                    "Schedule was modified on the server",
                    Map.of("serverVersion", s.getVersion(), "serverEntity", toDto(s)));
        }

        Instant now = Instant.now();
        boolean rescheduled = false;
        if (req.plannedStart() != null && !req.plannedStart().equals(s.getPlannedStart())) {
            String reason = blankToNull(req.rescheduleReason());
            if (reason == null) {
                throw new ApiProblemException(HttpStatus.BAD_REQUEST, "RESCHEDULE_REASON_REQUIRED",
                        "Changing plannedStart requires a rescheduleReason");
            }
            s.setPlannedStart(req.plannedStart());
            s.setRescheduleCount(s.getRescheduleCount() + 1);
            s.setRescheduleReason(reason);
            rescheduled = true;
        }
        if (req.plannedEnd() != null) s.setPlannedEnd(req.plannedEnd());
        if (s.getPlannedEnd() != null && s.getPlannedEnd().isBefore(s.getPlannedStart())) {
            throw new ApiProblemException(HttpStatus.BAD_REQUEST, "INVALID_SCHEDULE_WINDOW", "plannedEnd cannot precede plannedStart");
        }
        if (req.scheduleType() != null) s.setScheduleType(req.scheduleType());
        if (req.assignedTo() != null) s.setAssignedTo(req.assignedTo());
        if (req.locationText() != null) s.setLocationText(blankToNull(req.locationText()));
        if (req.notes() != null) s.setNotes(blankToNull(req.notes()));
        if (req.status() != null) s.setStatus(req.status());
        s.setUpdatedAt(now);

        WorkOrderEntity wo = workOrderService.findOrder(companyId, s.getWorkOrderId());
        boolean woChanged = false;
        if (s.getStatus() == ScheduleStatus.IN_PROGRESS
                && (wo.getStatus() == WorkOrderStatus.OPEN || wo.getStatus() == WorkOrderStatus.SCHEDULED)) {
            wo.setStatus(WorkOrderStatus.IN_PROGRESS);
            wo.setUpdatedAt(now);
            woChanged = true;
        }
        entityManager.flush();

        ScheduleDto dto = toDto(s);
        auditService.record(companyId, actorUserId, rescheduled ? "SCHEDULE_RESCHEDULED" : "SCHEDULE_UPDATED",
                "SCHEDULE", id, Map.of("status", s.getStatus().name(), "rescheduleCount", s.getRescheduleCount()));
        eventPublisher.publishEvent(new DomainChangedEvent(
                companyId, "SCHEDULE", id, "UPSERT", dto.version(), toMap(dto), false));
        if (woChanged) {
            var woDto = workOrderService.toDto(wo);
            eventPublisher.publishEvent(new DomainChangedEvent(
                    companyId, "WORK_ORDER", wo.getId(), "UPSERT", woDto.version(), workOrderService.toMap(woDto), false));
        }
        return dto;
    }

    public ScheduleDto toDto(ScheduleEntity s) {
        WorkOrderEntity wo = workOrderService.findOrder(s.getCompanyId(), s.getWorkOrderId());
        return new ScheduleDto(
                s.getId(), s.getCompanyId(), s.getWorkOrderId(),
                wo.getOrderNumber(), wo.getTitle(),
                s.getScheduleType(), s.getStatus(),
                s.getPlannedStart(), s.getPlannedEnd(), s.getAssignedTo(),
                s.getLocationText(), s.getNotes(), s.getRescheduleReason(), s.getRescheduleCount(),
                s.getVersion() == null ? 0L : s.getVersion(),
                s.getCreatedAt(), s.getUpdatedAt()
        );
    }

    private Map<String, Object> toMap(ScheduleDto dto) {
        return objectMapper.convertValue(dto, new TypeReference<>() {});
    }

    private String blankToNull(String s) {
        if (s == null) return null;
        String t = s.trim();
        return t.isEmpty() ? null : t;
    }
}
