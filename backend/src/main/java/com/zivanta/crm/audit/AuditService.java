package com.zivanta.crm.audit;

import org.springframework.stereotype.Service;

import java.time.Instant;
import java.util.Map;
import java.util.UUID;

@Service
public class AuditService {
    private final AuditLogRepository auditLogRepository;

    public AuditService(AuditLogRepository auditLogRepository) {
        this.auditLogRepository = auditLogRepository;
    }

    public void record(UUID companyId, UUID actorUserId, String action, String entityType, UUID entityId, Map<String, Object> summary) {
        AuditLogEntity entry = new AuditLogEntity();
        entry.setId(UUID.randomUUID());
        entry.setCompanyId(companyId);
        entry.setActorUserId(actorUserId);
        entry.setAction(action);
        entry.setEntityType(entityType);
        entry.setEntityId(entityId);
        entry.setSummaryJson(summary == null ? Map.of() : summary);
        entry.setCreatedAt(Instant.now());
        auditLogRepository.save(entry);
    }
}
