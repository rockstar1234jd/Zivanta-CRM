package com.zivanta.crm.payment;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;

import java.math.BigDecimal;
import java.util.List;
import java.util.UUID;

public interface PaymentAllocationRepository extends JpaRepository<PaymentAllocationEntity, UUID> {
    List<PaymentAllocationEntity> findByCompanyIdAndInvoiceIdOrderByAllocatedAtDesc(UUID companyId, UUID invoiceId);
    List<PaymentAllocationEntity> findByCompanyIdAndPaymentIdOrderByAllocatedAtDesc(UUID companyId, UUID paymentId);

    @Query("""
            SELECT COALESCE(SUM(pa.allocatedAmount), 0)
            FROM PaymentAllocationEntity pa
            JOIN PaymentEntity p ON p.id = pa.paymentId
            WHERE pa.companyId = :companyId AND pa.invoiceId = :invoiceId AND p.status = 'RECORDED'
            """)
    BigDecimal sumValidAllocationsForInvoice(UUID companyId, UUID invoiceId);

    @Query("""
            SELECT COALESCE(SUM(pa.allocatedAmount), 0)
            FROM PaymentAllocationEntity pa
            JOIN InvoiceEntity i ON i.id = pa.invoiceId
            WHERE pa.companyId = :companyId AND pa.paymentId = :paymentId AND i.status <> 'VOID'
            """)
    BigDecimal sumActiveAllocationsForPayment(UUID companyId, UUID paymentId);

    @Query("""
            SELECT COALESCE(SUM(pa.allocatedAmount), 0)
            FROM PaymentAllocationEntity pa
            JOIN PaymentEntity p ON p.id = pa.paymentId
            JOIN InvoiceEntity i ON i.id = pa.invoiceId
            WHERE pa.companyId = :companyId AND p.status = 'RECORDED' AND i.status = 'ISSUED'
            """)
    BigDecimal sumTotalValidAllocationsOnIssuedInvoices(UUID companyId);
}
