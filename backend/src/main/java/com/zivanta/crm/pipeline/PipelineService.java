package com.zivanta.crm.pipeline;

import com.zivanta.crm.billing.BillingDtos.InvoiceDto;
import com.zivanta.crm.billing.BillingService;
import com.zivanta.crm.billing.DerivedPaymentStatus;
import com.zivanta.crm.billing.InvoiceEntity;
import com.zivanta.crm.billing.InvoiceRepository;
import com.zivanta.crm.billing.InvoiceStatus;
import com.zivanta.crm.client.ClientEntity;
import com.zivanta.crm.client.ClientRepository;
import com.zivanta.crm.quotation.QuotationEntity;
import com.zivanta.crm.quotation.QuotationRepository;
import com.zivanta.crm.quotation.QuotationStatus;
import com.zivanta.crm.workorder.WorkOrderDtos.PipelineCardDto;
import com.zivanta.crm.workorder.WorkOrderEntity;
import com.zivanta.crm.workorder.WorkOrderRepository;
import com.zivanta.crm.workorder.WorkOrderStatus;
import org.springframework.data.domain.Sort;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

@Service
public class PipelineService {

    private final QuotationRepository quotationRepository;
    private final WorkOrderRepository workOrderRepository;
    private final InvoiceRepository invoiceRepository;
    private final BillingService billingService;
    private final ClientRepository clientRepository;

    public PipelineService(
            QuotationRepository quotationRepository,
            WorkOrderRepository workOrderRepository,
            InvoiceRepository invoiceRepository,
            BillingService billingService,
            ClientRepository clientRepository
    ) {
        this.quotationRepository = quotationRepository;
        this.workOrderRepository = workOrderRepository;
        this.invoiceRepository = invoiceRepository;
        this.billingService = billingService;
        this.clientRepository = clientRepository;
    }

    @Transactional(readOnly = true)
    public List<PipelineCardDto> pipeline(UUID companyId) {
        List<PipelineCardDto> cards = new ArrayList<>();

        // Stage 1-3 (Unconverted quotations)
        List<QuotationEntity> quotes = quotationRepository.findAll(
                (root, q, cb) -> cb.and(
                        cb.equal(root.get("companyId"), companyId),
                        root.get("status").in(QuotationStatus.DRAFT, QuotationStatus.SENT, QuotationStatus.ACCEPTED)
                ),
                Sort.by(Sort.Direction.DESC, "updatedAt")
        );
        for (QuotationEntity q : quotes) {
            String clientName = clientName(companyId, q.getClientId());
            String stage = switch (q.getStatus()) {
                case DRAFT -> "QUOTATION_DRAFT";
                case SENT -> "QUOTATION_SENT";
                case ACCEPTED -> "ORDER_OPEN";
                default -> "QUOTATION_DRAFT";
            };
            String nextAction = switch (q.getStatus()) {
                case DRAFT -> "Issue Quote";
                case SENT -> "Mark Accepted";
                case ACCEPTED -> "Convert to Order";
                default -> "Open";
            };
            cards.add(new PipelineCardDto(
                    stage, "QUOTATION", q.getId(),
                    q.getQuoteNumber() != null ? q.getQuoteNumber() : "DRAFT",
                    q.getServiceTitle(), q.getClientId(), clientName,
                    q.getStatus().name(), nextAction, q.getTotalAmount(), q.getValidTill()
            ));
        }

        // Index active invoices by workOrderId so each Work Order / Invoice appears ONCE
        Map<UUID, InvoiceEntity> activeInvoiceByWo = new HashMap<>();
        List<InvoiceEntity> activeInvoices = invoiceRepository.findAll(
                (root, q, cb) -> cb.and(
                        cb.equal(root.get("companyId"), companyId),
                        cb.notEqual(root.get("status"), InvoiceStatus.VOID)
                )
        );
        for (InvoiceEntity inv : activeInvoices) {
            activeInvoiceByWo.put(inv.getWorkOrderId(), inv);
        }

        // Stage 3-6 (Non-cancelled work orders + Stage 6 Billed invoices)
        List<WorkOrderEntity> orders = workOrderRepository.findAll(
                (root, q, cb) -> cb.and(
                        cb.equal(root.get("companyId"), companyId),
                        cb.notEqual(root.get("status"), WorkOrderStatus.CANCELLED)
                ),
                Sort.by(Sort.Direction.DESC, "updatedAt")
        );
        for (WorkOrderEntity wo : orders) {
            InvoiceEntity activeInv = activeInvoiceByWo.get(wo.getId());
            if (activeInv != null && activeInv.getStatus() == InvoiceStatus.ISSUED) {
                InvoiceDto invDto = billingService.toDto(activeInv);
                String nextAction = invDto.derivedPaymentStatus() == DerivedPaymentStatus.PAID
                        ? "Settled"
                        : "Record Payment";
                cards.add(new PipelineCardDto(
                        "BILLED",
                        "INVOICE",
                        activeInv.getId(),
                        activeInv.getInvoiceNumber(),
                        wo.getTitle(),
                        wo.getClientId(),
                        invDto.clientName(),
                        invDto.derivedPaymentStatus().name(),
                        nextAction,
                        invDto.totalAmount(),
                        activeInv.getDueDate()
                ));
                continue;
            }

            String clientName = clientName(companyId, wo.getClientId());
            String stage = switch (wo.getStatus()) {
                case OPEN -> "ORDER_OPEN";
                case SCHEDULED, IN_PROGRESS -> "SCHEDULED";
                case PARTIALLY_COMPLETED, COMPLETED -> "COMPLETED";
                default -> "ORDER_OPEN";
            };
            String nextAction;
            if (activeInv != null && activeInv.getStatus() == InvoiceStatus.DRAFT) {
                nextAction = "Finalize Invoice";
            } else {
                nextAction = switch (wo.getStatus()) {
                    case OPEN -> "Schedule Work";
                    case SCHEDULED, IN_PROGRESS, PARTIALLY_COMPLETED -> "Record Completion";
                    case COMPLETED -> "Prepare Invoice";
                    default -> "Open";
                };
            }
            BigDecimal amount = null;
            if (wo.getQuotationSnapshotJson() != null && wo.getQuotationSnapshotJson().get("totalAmount") != null) {
                amount = new BigDecimal(String.valueOf(wo.getQuotationSnapshotJson().get("totalAmount")));
            }
            cards.add(new PipelineCardDto(
                    stage, "WORK_ORDER", wo.getId(),
                    wo.getOrderNumber(), wo.getTitle(), wo.getClientId(), clientName,
                    wo.getStatus().name(), nextAction, amount, wo.getDueDate()
            ));
        }

        return cards;
    }

    private String clientName(UUID companyId, UUID clientId) {
        return clientRepository.findByCompanyIdAndId(companyId, clientId)
                .map(ClientEntity::getName)
                .orElse("Client");
    }
}
