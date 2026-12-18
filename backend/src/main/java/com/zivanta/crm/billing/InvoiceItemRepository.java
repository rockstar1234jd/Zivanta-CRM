package com.zivanta.crm.billing;

import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.UUID;

public interface InvoiceItemRepository extends JpaRepository<InvoiceItemEntity, UUID> {
    List<InvoiceItemEntity> findByCompanyIdAndInvoiceIdOrderByLineNoAsc(UUID companyId, UUID invoiceId);
    void deleteByCompanyIdAndInvoiceId(UUID companyId, UUID invoiceId);
}
