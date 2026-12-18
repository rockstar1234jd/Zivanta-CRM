package com.zivanta.crm.billing;

import jakarta.persistence.LockModeType;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.JpaSpecificationExecutor;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;

import java.math.BigDecimal;
import java.util.Optional;
import java.util.UUID;

public interface InvoiceRepository extends JpaRepository<InvoiceEntity, UUID>, JpaSpecificationExecutor<InvoiceEntity> {
    Optional<InvoiceEntity> findByCompanyIdAndId(UUID companyId, UUID id);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("SELECT i FROM InvoiceEntity i WHERE i.companyId = :companyId AND i.id = :id")
    Optional<InvoiceEntity> findByCompanyIdAndIdForUpdate(UUID companyId, UUID id);

    @Query("SELECT i FROM InvoiceEntity i WHERE i.companyId = :companyId AND i.workOrderId = :workOrderId AND i.status <> 'VOID'")
    Optional<InvoiceEntity> findActiveByWorkOrder(UUID companyId, UUID workOrderId);

    @Query("SELECT COALESCE(SUM(i.totalAmount), 0) FROM InvoiceEntity i WHERE i.companyId = :companyId AND i.status = 'ISSUED'")
    BigDecimal sumIssuedTotal(UUID companyId);
}
