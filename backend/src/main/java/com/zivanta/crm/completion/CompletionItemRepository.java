package com.zivanta.crm.completion;

import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.UUID;

public interface CompletionItemRepository extends JpaRepository<CompletionItemEntity, UUID> {
    List<CompletionItemEntity> findByCompanyIdAndCompletionId(UUID companyId, UUID completionId);
}
