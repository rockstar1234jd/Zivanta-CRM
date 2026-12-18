package com.zivanta.crm.quotation;

import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.UUID;

public interface QuotationRevisionRepository extends JpaRepository<QuotationRevisionEntity, UUID> {
    List<QuotationRevisionEntity> findByCompanyIdAndQuotationIdOrderByRevisionNoDesc(UUID companyId, UUID quotationId);
}
