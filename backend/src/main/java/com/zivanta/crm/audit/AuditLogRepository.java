package com.zivanta.crm.audit;

import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.UUID;

public interface AuditLogRepository extends JpaRepository<AuditLogEntity, UUID> {
    List<AuditLogEntity> findByCompanyIdAndEntityIdOrderByCreatedAtDesc(UUID companyId, UUID entityId, Pageable pageable);
    List<AuditLogEntity> findByCompanyIdOrderByCreatedAtDesc(UUID companyId, Pageable pageable);
}
