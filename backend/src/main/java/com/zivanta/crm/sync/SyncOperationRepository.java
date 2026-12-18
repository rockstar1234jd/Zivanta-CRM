package com.zivanta.crm.sync;

import org.springframework.data.jpa.repository.JpaRepository;

import java.util.Optional;
import java.util.UUID;

public interface SyncOperationRepository extends JpaRepository<SyncOperationEntity, UUID> {
    Optional<SyncOperationEntity> findByCompanyIdAndOperationId(UUID companyId, UUID operationId);
}
