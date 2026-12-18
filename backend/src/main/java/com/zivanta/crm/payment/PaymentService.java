package com.zivanta.crm.payment;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.zivanta.crm.audit.AuditService;
import com.zivanta.crm.billing.BillingDtos.InvoiceDto;
import com.zivanta.crm.billing.BillingService;
import com.zivanta.crm.billing.InvoiceEntity;
import com.zivanta.crm.billing.InvoiceRepository;
import com.zivanta.crm.billing.InvoiceStatus;
import com.zivanta.crm.client.ClientEntity;
import com.zivanta.crm.client.ClientRepository;
import com.zivanta.crm.common.ApiProblemException;
import com.zivanta.crm.common.DomainChangedEvent;
import com.zivanta.crm.payment.PaymentDtos.AllocatePaymentRequest;
import com.zivanta.crm.payment.PaymentDtos.PaymentAllocationDto;
import com.zivanta.crm.payment.PaymentDtos.PaymentDto;
import com.zivanta.crm.payment.PaymentDtos.RecordPaymentRequest;
import com.zivanta.crm.payment.PaymentDtos.VoidPaymentRequest;
import com.zivanta.crm.workorder.WorkOrderEntity;
import com.zivanta.crm.workorder.WorkOrderRepository;
import jakarta.persistence.EntityManager;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.UUID;

@Service
public class PaymentService {

    private static final ZoneId IST = ZoneId.of("Asia/Kolkata");

    private final PaymentRepository paymentRepository;
    private final PaymentAllocationRepository allocationRepository;
    private final InvoiceRepository invoiceRepository;
    private final BillingService billingService;
    private final ClientRepository clientRepository;
    private final WorkOrderRepository workOrderRepository;
    private final AuditService auditService;
    private final ApplicationEventPublisher eventPublisher;
    private final EntityManager entityManager;
    private final ObjectMapper objectMapper;

    public PaymentService(
            PaymentRepository paymentRepository,
            PaymentAllocationRepository allocationRepository,
            InvoiceRepository invoiceRepository,
            BillingService billingService,
            ClientRepository clientRepository,
            WorkOrderRepository workOrderRepository,
            AuditService auditService,
            ApplicationEventPublisher eventPublisher,
            EntityManager entityManager,
            ObjectMapper objectMapper
    ) {
        this.paymentRepository = paymentRepository;
        this.allocationRepository = allocationRepository;
        this.invoiceRepository = invoiceRepository;
        this.billingService = billingService;
        this.clientRepository = clientRepository;
        this.workOrderRepository = workOrderRepository;
        this.auditService = auditService;
        this.eventPublisher = eventPublisher;
        this.entityManager = entityManager;
        this.objectMapper = objectMapper;
    }

    @Transactional(readOnly = true)
    public List<PaymentDto> list(UUID companyId, UUID clientId, PaymentStatus status) {
        return paymentRepository.findByCompanyIdOrderByPaymentDateDescCreatedAtDesc(companyId)
                .stream()
                .filter(p -> clientId == null || clientId.equals(p.getClientId()))
                .filter(p -> status == null || status == p.getStatus())
                .map(this::toDto)
                .toList();
    }

    @Transactional(readOnly = true)
    public PaymentDto get(UUID companyId, UUID id) {
        return toDto(findPayment(companyId, id));
    }

    @Transactional(noRollbackFor = ApiProblemException.class)
    public PaymentDto record(UUID companyId, UUID actorUserId, RecordPaymentRequest req) {
        UUID paymentId = req.id() != null ? req.id() : UUID.randomUUID();
        if (paymentRepository.findByCompanyIdAndId(companyId, paymentId).isPresent()) {
            throw new ApiProblemException(HttpStatus.CONFLICT, "PAYMENT_ALREADY_EXISTS", "Payment already exists");
        }

        clientRepository.findByCompanyIdAndId(companyId, req.clientId())
                .orElseThrow(() -> new ApiProblemException(HttpStatus.NOT_FOUND, "CLIENT_NOT_FOUND", "Client not found"));

        if (req.workOrderId() != null) {
            WorkOrderEntity wo = workOrderRepository.findByCompanyIdAndId(companyId, req.workOrderId())
                    .orElseThrow(() -> new ApiProblemException(HttpStatus.NOT_FOUND, "WORK_ORDER_NOT_FOUND", "Work order not found"));
            if (!wo.getClientId().equals(req.clientId())) {
                throw new ApiProblemException(HttpStatus.BAD_REQUEST, "CLIENT_MISMATCH",
                        "Work order does not belong to the specified client");
            }
        }

        Instant now = Instant.now();
        PaymentEntity payment = new PaymentEntity();
        payment.setId(paymentId);
        payment.setCompanyId(companyId);
        payment.setClientId(req.clientId());
        payment.setWorkOrderId(req.workOrderId());
        payment.setAmount(req.amount());
        payment.setCurrency("INR");
        payment.setPaymentDate(req.paymentDate() != null ? req.paymentDate() : LocalDate.now(IST));
        payment.setMethod(req.method());
        payment.setReferenceNo(blankToNull(req.referenceNo()));
        payment.setStatus(PaymentStatus.RECORDED);
        payment.setAdvance(Boolean.TRUE.equals(req.advance()));
        payment.setNotes(blankToNull(req.notes()));
        payment.setRecordedBy(actorUserId);
        payment.setCreatedAt(now);
        payment.setUpdatedAt(now);

        entityManager.persist(payment);
        entityManager.flush();

        if (req.allocateInvoiceId() != null) {
            InvoiceEntity inv = invoiceRepository.findByCompanyIdAndId(companyId, req.allocateInvoiceId())
                    .orElseThrow(() -> new ApiProblemException(HttpStatus.NOT_FOUND, "INVOICE_NOT_FOUND", "Invoice not found"));
            BigDecimal alreadyPaid = allocationRepository.sumValidAllocationsForInvoice(companyId, inv.getId());
            BigDecimal invoiceDue = inv.getTotalAmount().subtract(alreadyPaid).max(BigDecimal.ZERO);
            BigDecimal alloc = req.amount().min(invoiceDue);
            if (alloc.compareTo(BigDecimal.ZERO) > 0) {
                return allocate(companyId, actorUserId, paymentId, new AllocatePaymentRequest(inv.getId(), alloc));
            }
        }

        PaymentDto dto = toDto(payment);
        auditService.record(companyId, actorUserId, "PAYMENT_RECORDED", "PAYMENT", paymentId,
                Map.of("amount", payment.getAmount().toPlainString(), "method", payment.getMethod().name(), "advance", payment.isAdvance()));
        eventPublisher.publishEvent(new DomainChangedEvent(
                companyId, "PAYMENT", paymentId, "UPSERT", dto.version(), toMap(dto), false));
        return dto;
    }

    @Transactional(noRollbackFor = ApiProblemException.class)
    public PaymentDto allocate(UUID companyId, UUID actorUserId, UUID paymentId, AllocatePaymentRequest req) {
        PaymentEntity payment = paymentRepository.findByCompanyIdAndIdForUpdate(companyId, paymentId)
                .orElseThrow(() -> new ApiProblemException(HttpStatus.NOT_FOUND, "PAYMENT_NOT_FOUND", "Payment not found"));
        InvoiceEntity invoice = invoiceRepository.findByCompanyIdAndIdForUpdate(companyId, req.invoiceId())
                .orElseThrow(() -> new ApiProblemException(HttpStatus.NOT_FOUND, "INVOICE_NOT_FOUND", "Invoice not found"));

        if (payment.getStatus() != PaymentStatus.RECORDED) {
            throw new ApiProblemException(HttpStatus.CONFLICT, "PAYMENT_VOIDED",
                    "Voided payments cannot be allocated");
        }
        if (invoice.getStatus() != InvoiceStatus.ISSUED) {
            throw new ApiProblemException(HttpStatus.CONFLICT, "INVOICE_NOT_ISSUED",
                    "Payments can only be allocated to ISSUED invoices");
        }
        if (!payment.getClientId().equals(invoice.getClientId())) {
            throw new ApiProblemException(HttpStatus.BAD_REQUEST, "CLIENT_MISMATCH",
                    "Payment client and invoice client do not match");
        }

        BigDecimal alreadyAllocated = allocationRepository.sumActiveAllocationsForPayment(companyId, paymentId);
        BigDecimal unallocated = payment.getAmount().subtract(alreadyAllocated);
        if (req.allocatedAmount().compareTo(unallocated) > 0) {
            throw new ApiProblemException(HttpStatus.CONFLICT, "OVER_ALLOCATION_PAYMENT",
                    "Requested allocation ₹" + req.allocatedAmount() + " exceeds remaining unallocated payment ₹" + unallocated);
        }

        BigDecimal invoicePaid = allocationRepository.sumValidAllocationsForInvoice(companyId, invoice.getId());
        BigDecimal invoiceDue = invoice.getTotalAmount().subtract(invoicePaid).max(BigDecimal.ZERO);
        if (req.allocatedAmount().compareTo(invoiceDue) > 0) {
            throw new ApiProblemException(HttpStatus.CONFLICT, "OVER_ALLOCATION_INVOICE",
                    "Requested allocation ₹" + req.allocatedAmount() + " exceeds invoice balance due ₹" + invoiceDue);
        }

        Instant now = Instant.now();
        PaymentAllocationEntity pa = new PaymentAllocationEntity();
        pa.setId(UUID.randomUUID());
        pa.setCompanyId(companyId);
        pa.setPaymentId(paymentId);
        pa.setInvoiceId(invoice.getId());
        pa.setAllocatedAmount(req.allocatedAmount());
        pa.setAllocatedAt(now);
        pa.setAllocatedBy(actorUserId);
        allocationRepository.save(pa);

        payment.setUpdatedAt(now);
        invoice.setUpdatedAt(now);
        entityManager.flush();

        PaymentDto payDto = toDto(payment);
        InvoiceDto invDto = billingService.toDto(invoice);
        auditService.record(companyId, actorUserId, "PAYMENT_ALLOCATED", "PAYMENT", paymentId,
                Map.of("invoiceId", invoice.getId().toString(), "allocatedAmount", req.allocatedAmount().toPlainString()));
        eventPublisher.publishEvent(new DomainChangedEvent(
                companyId, "PAYMENT", paymentId, "UPSERT", payDto.version(), toMap(payDto), false));
        eventPublisher.publishEvent(new DomainChangedEvent(
                companyId, "INVOICE", invoice.getId(), "UPSERT", invDto.version(), billingService.toMap(invDto), false));
        return payDto;
    }

    @Transactional(noRollbackFor = ApiProblemException.class)
    public PaymentDto voidPayment(UUID companyId, UUID actorUserId, UUID paymentId, VoidPaymentRequest req) {
        PaymentEntity payment = paymentRepository.findByCompanyIdAndIdForUpdate(companyId, paymentId)
                .orElseThrow(() -> new ApiProblemException(HttpStatus.NOT_FOUND, "PAYMENT_NOT_FOUND", "Payment not found"));
        if (!Objects.equals(payment.getVersion(), req.version())) {
            throw new ApiProblemException(HttpStatus.CONFLICT, "VERSION_CONFLICT",
                    "Payment was modified on the server",
                    Map.of("serverVersion", payment.getVersion(), "serverEntity", toDto(payment)));
        }
        if (payment.getStatus() == PaymentStatus.VOIDED) {
            throw new ApiProblemException(HttpStatus.CONFLICT, "PAYMENT_ALREADY_VOIDED", "Payment is already voided");
        }

        payment.setStatus(PaymentStatus.VOIDED);
        String existingNotes = payment.getNotes() == null ? "" : payment.getNotes() + "\n";
        payment.setNotes(existingNotes + "[VOIDED: " + req.reason().trim() + "]");
        payment.setUpdatedAt(Instant.now());
        entityManager.flush();

        PaymentDto dto = toDto(payment);
        auditService.record(companyId, actorUserId, "PAYMENT_VOIDED", "PAYMENT", paymentId,
                Map.of("reason", req.reason().trim()));
        eventPublisher.publishEvent(new DomainChangedEvent(
                companyId, "PAYMENT", paymentId, "UPSERT", dto.version(), toMap(dto), false));

        List<PaymentAllocationEntity> allocations = allocationRepository
                .findByCompanyIdAndPaymentIdOrderByAllocatedAtDesc(companyId, paymentId);
        for (PaymentAllocationEntity pa : allocations) {
            invoiceRepository.findByCompanyIdAndId(companyId, pa.getInvoiceId()).ifPresent(inv -> {
                InvoiceDto invDto = billingService.toDto(inv);
                eventPublisher.publishEvent(new DomainChangedEvent(
                        companyId, "INVOICE", inv.getId(), "UPSERT", invDto.version(), billingService.toMap(invDto), false));
            });
        }
        return dto;
    }

    public PaymentEntity findPayment(UUID companyId, UUID id) {
        return paymentRepository.findByCompanyIdAndId(companyId, id)
                .orElseThrow(() -> new ApiProblemException(HttpStatus.NOT_FOUND, "PAYMENT_NOT_FOUND", "Payment not found"));
    }

    public PaymentDto toDto(PaymentEntity p) {
        String clientName = clientRepository.findByCompanyIdAndId(p.getCompanyId(), p.getClientId())
                .map(ClientEntity::getName).orElse("Client");
        String woNumber = p.getWorkOrderId() == null ? null : workOrderRepository
                .findByCompanyIdAndId(p.getCompanyId(), p.getWorkOrderId())
                .map(WorkOrderEntity::getOrderNumber).orElse(null);

        List<PaymentAllocationEntity> raw = allocationRepository
                .findByCompanyIdAndPaymentIdOrderByAllocatedAtDesc(p.getCompanyId(), p.getId());
        List<PaymentAllocationDto> allocDtos = new java.util.ArrayList<>();
        BigDecimal allocatedSum = BigDecimal.ZERO;
        for (PaymentAllocationEntity pa : raw) {
            InvoiceEntity inv = invoiceRepository.findByCompanyIdAndId(p.getCompanyId(), pa.getInvoiceId()).orElse(null);
            String invNum = inv == null ? null : inv.getInvoiceNumber();
            if (inv != null && inv.getStatus() != InvoiceStatus.VOID) {
                allocatedSum = allocatedSum.add(pa.getAllocatedAmount());
            }
            allocDtos.add(new PaymentAllocationDto(
                    pa.getId(), pa.getPaymentId(), pa.getInvoiceId(), invNum,
                    pa.getAllocatedAmount(), pa.getAllocatedAt()));
        }

        BigDecimal unallocated = p.getStatus() == PaymentStatus.VOIDED
                ? BigDecimal.ZERO
                : p.getAmount().subtract(allocatedSum).max(BigDecimal.ZERO);

        return new PaymentDto(
                p.getId(), p.getCompanyId(), p.getClientId(), clientName,
                p.getWorkOrderId(), woNumber, p.getAmount(), allocatedSum, unallocated,
                p.getCurrency(), p.getPaymentDate(), p.getMethod(), p.getReferenceNo(),
                p.getStatus(), p.isAdvance(), p.getNotes(),
                p.getVersion() == null ? 0L : p.getVersion(),
                p.getCreatedAt(), p.getUpdatedAt(), allocDtos
        );
    }

    public Map<String, Object> toMap(PaymentDto dto) {
        return objectMapper.convertValue(dto, new TypeReference<>() {});
    }

    private String blankToNull(String s) {
        if (s == null) return null;
        String t = s.trim();
        return t.isEmpty() ? null : t;
    }
}
