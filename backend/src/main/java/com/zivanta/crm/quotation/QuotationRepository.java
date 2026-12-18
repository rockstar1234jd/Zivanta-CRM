package com.zivanta.crm.quotation;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.JpaSpecificationExecutor;

import java.util.Collection;
import java.util.Optional;
import java.util.UUID;

public interface QuotationRepository extends JpaRepository<QuotationEntity, UUID>, JpaSpecificationExecutor<QuotationEntity> {
    Optional<QuotationEntity> findByCompanyIdAndId(UUID companyId, UUID id);
    long countByCompanyIdAndStatusIn(UUID companyId, Collection<QuotationStatus> statuses);
}
