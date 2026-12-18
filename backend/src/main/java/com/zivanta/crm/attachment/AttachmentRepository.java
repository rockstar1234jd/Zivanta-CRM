package com.zivanta.crm.attachment;

import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface AttachmentRepository extends JpaRepository<AttachmentEntity, UUID> {
    Optional<AttachmentEntity> findByCompanyIdAndId(UUID companyId, UUID id);
    List<AttachmentEntity> findByCompanyIdAndEntityTypeAndEntityIdOrderByCreatedAtDesc(UUID companyId, String entityType, UUID entityId);
}
