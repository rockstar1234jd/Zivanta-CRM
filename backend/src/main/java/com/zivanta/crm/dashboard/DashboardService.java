package com.zivanta.crm.dashboard;

import com.zivanta.crm.audit.AuditLogEntity;
import com.zivanta.crm.audit.AuditLogRepository;
import com.zivanta.crm.billing.InvoiceEntity;
import com.zivanta.crm.billing.InvoiceRepository;
import com.zivanta.crm.billing.InvoiceStatus;
import com.zivanta.crm.client.ClientRepository;
import com.zivanta.crm.client.ClientStatus;
import com.zivanta.crm.payment.PaymentAllocationRepository;
import com.zivanta.crm.payment.PaymentEntity;
import com.zivanta.crm.payment.PaymentRepository;
import com.zivanta.crm.payment.PaymentStatus;
import com.zivanta.crm.quotation.QuotationRepository;
import com.zivanta.crm.quotation.QuotationStatus;
import com.zivanta.crm.scheduling.ScheduleRepository;
import com.zivanta.crm.scheduling.ScheduleStatus;
import com.zivanta.crm.workorder.WorkOrderRepository;
import com.zivanta.crm.workorder.WorkOrderStatus;
import jakarta.persistence.criteria.Predicate;
import org.springframework.data.domain.PageRequest;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Instant;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;

@Service
public class DashboardService {

    private final ClientRepository clientRepository;
    private final QuotationRepository quotationRepository;
    private final WorkOrderRepository workOrderRepository;
    private final ScheduleRepository scheduleRepository;
    private final InvoiceRepository invoiceRepository;
    private final PaymentRepository paymentRepository;
    private final PaymentAllocationRepository allocationRepository;
    private final AuditLogRepository auditLogRepository;

    public DashboardService(
            ClientRepository clientRepository,
            QuotationRepository quotationRepository,
            WorkOrderRepository workOrderRepository,
            ScheduleRepository scheduleRepository,
            InvoiceRepository invoiceRepository,
            PaymentRepository paymentRepository,
            PaymentAllocationRepository allocationRepository,
            AuditLogRepository auditLogRepository
    ) {
        this.clientRepository = clientRepository;
        this.quotationRepository = quotationRepository;
        this.workOrderRepository = workOrderRepository;
        this.scheduleRepository = scheduleRepository;
        this.invoiceRepository = invoiceRepository;
        this.paymentRepository = paymentRepository;
        this.allocationRepository = allocationRepository;
        this.auditLogRepository = auditLogRepository;
    }

    public record RecentActivityDto(
            UUID id,
            String action,
            String entityType,
            UUID entityId,
            Map<String, Object> summary,
            Instant createdAt
    ) {}

    public record DashboardSummaryDto(
            long activeClients,
            long archivedClients,
            long pendingQuotations,
            long activeWorkOrders,
            long upcomingSchedules,
            String billedTotalInr,
            String receivedTotalInr,
            String outstandingTotalInr,
            List<RecentActivityDto> recentActivity
    ) {}

    @Transactional(readOnly = true)
    public DashboardSummaryDto summarize(UUID companyId, LocalDate from, LocalDate to) {
        long activeClients = clientRepository.countByCompanyIdAndStatus(companyId, ClientStatus.ACTIVE);
        long archivedClients = clientRepository.countByCompanyIdAndStatus(companyId, ClientStatus.ARCHIVED);
        long pendingQuotations = quotationRepository.countByCompanyIdAndStatusIn(
                companyId, List.of(QuotationStatus.DRAFT, QuotationStatus.SENT));
        long activeWorkOrders = workOrderRepository.countByCompanyIdAndStatusIn(
                companyId, List.of(
                        WorkOrderStatus.OPEN,
                        WorkOrderStatus.SCHEDULED,
                        WorkOrderStatus.IN_PROGRESS,
                        WorkOrderStatus.PARTIALLY_COMPLETED
                ));
        long upcomingSchedules = scheduleRepository.countByCompanyIdAndStatusIn(
                companyId, List.of(ScheduleStatus.PLANNED, ScheduleStatus.IN_PROGRESS));

        BigDecimal billedTotal;
        BigDecimal receivedTotal;
        BigDecimal outstandingTotal;

        if (from == null && to == null) {
            billedTotal = nonNull(invoiceRepository.sumIssuedTotal(companyId));
            receivedTotal = nonNull(paymentRepository.sumRecordedPayments(companyId));
            BigDecimal allocatedOnIssued = nonNull(allocationRepository.sumTotalValidAllocationsOnIssuedInvoices(companyId));
            outstandingTotal = billedTotal.subtract(allocatedOnIssued).max(BigDecimal.ZERO);
        } else {
            List<InvoiceEntity> issuedInvoices = invoiceRepository.findAll((root, q, cb) -> {
                List<Predicate> p = new ArrayList<>();
                p.add(cb.equal(root.get("companyId"), companyId));
                p.add(cb.equal(root.get("status"), InvoiceStatus.ISSUED));
                if (from != null) p.add(cb.greaterThanOrEqualTo(root.get("invoiceDate"), from));
                if (to != null) p.add(cb.lessThanOrEqualTo(root.get("invoiceDate"), to));
                return cb.and(p.toArray(Predicate[]::new));
            });

            billedTotal = BigDecimal.ZERO;
            BigDecimal allocatedSum = BigDecimal.ZERO;
            for (InvoiceEntity inv : issuedInvoices) {
                billedTotal = billedTotal.add(inv.getTotalAmount());
                allocatedSum = allocatedSum.add(nonNull(allocationRepository.sumValidAllocationsForInvoice(companyId, inv.getId())));
            }
            outstandingTotal = billedTotal.subtract(allocatedSum).max(BigDecimal.ZERO);

            List<PaymentEntity> payments = paymentRepository.findByCompanyIdOrderByPaymentDateDescCreatedAtDesc(companyId);
            receivedTotal = payments.stream()
                    .filter(p -> p.getStatus() == PaymentStatus.RECORDED)
                    .filter(p -> from == null || !p.getPaymentDate().isBefore(from))
                    .filter(p -> to == null || !p.getPaymentDate().isAfter(to))
                    .map(PaymentEntity::getAmount)
                    .reduce(BigDecimal.ZERO, BigDecimal::add);
        }

        List<AuditLogEntity> logs = auditLogRepository.findByCompanyIdOrderByCreatedAtDesc(
                companyId, PageRequest.of(0, 10));
        List<RecentActivityDto> recent = logs.stream()
                .map(l -> new RecentActivityDto(
                        l.getId(), l.getAction(), l.getEntityType(), l.getEntityId(),
                        l.getSummaryJson(), l.getCreatedAt()))
                .toList();

        return new DashboardSummaryDto(
                activeClients,
                archivedClients,
                pendingQuotations,
                activeWorkOrders,
                upcomingSchedules,
                billedTotal.setScale(2, RoundingMode.HALF_UP).toPlainString(),
                receivedTotal.setScale(2, RoundingMode.HALF_UP).toPlainString(),
                outstandingTotal.setScale(2, RoundingMode.HALF_UP).toPlainString(),
                recent
        );
    }

    private BigDecimal nonNull(BigDecimal value) {
        return value == null ? BigDecimal.ZERO : value;
    }
}
