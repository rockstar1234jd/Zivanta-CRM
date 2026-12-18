package com.zivanta.crm.completion;

import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface CompletionRepository extends JpaRepository<CompletionEntity, UUID> {
    Optional<CompletionEntity> findByCompanyIdAndId(UUID companyId, UUID id);
    List<CompletionEntity> findByCompanyIdAndWorkOrderIdOrderByCompletionDateDescCreatedAtDesc(UUID companyId, UUID workOrderId);
}
