package com.zivanta.crm.quotation;

import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.UUID;

public interface QuotationItemRepository extends JpaRepository<QuotationItemEntity, UUID> {
    List<QuotationItemEntity> findByCompanyIdAndQuotationIdOrderByLineNoAsc(UUID companyId, UUID quotationId);
    void deleteByCompanyIdAndQuotationId(UUID companyId, UUID quotationId);
}
