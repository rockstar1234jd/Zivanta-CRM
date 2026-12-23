package com.zivanta.crm.lead;

import jakarta.persistence.LockModeType;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.JpaSpecificationExecutor;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;

import java.util.Optional;
import java.util.UUID;

public interface LeadRepository extends JpaRepository<LeadEntity, UUID>, JpaSpecificationExecutor<LeadEntity> {
    Optional<LeadEntity> findByCompanyIdAndId(UUID companyId, UUID id);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("SELECT l FROM LeadEntity l WHERE l.companyId = :companyId AND l.id = :id")
    Optional<LeadEntity> findByCompanyIdAndIdForUpdate(UUID companyId, UUID id);

    Optional<LeadEntity> findByCompanyIdAndSourceAndExternalRef(UUID companyId, LeadSource source, String externalRef);
}
