package com.zivanta.crm.pipeline;

import com.zivanta.crm.billing.BillingDtos.InvoiceDto;
import com.zivanta.crm.billing.BillingService;
import com.zivanta.crm.billing.DerivedPaymentStatus;
import com.zivanta.crm.billing.InvoiceEntity;
import com.zivanta.crm.billing.InvoiceRepository;
import com.zivanta.crm.billing.InvoiceStatus;
import com.zivanta.crm.client.ClientEntity;
import com.zivanta.crm.client.ClientRepository;
import com.zivanta.crm.lead.LeadEntity;
import com.zivanta.crm.lead.LeadRepository;
import com.zivanta.crm.lead.LeadStage;
import com.zivanta.crm.quotation.QuotationEntity;
import com.zivanta.crm.quotation.QuotationRepository;
import com.zivanta.crm.quotation.QuotationStatus;
import com.zivanta.crm.workorder.PurchaseOrderRepository;
import com.zivanta.crm.workorder.WorkOrderDtos.PipelineCardDto;
import com.zivanta.crm.workorder.WorkOrderEntity;
import com.zivanta.crm.workorder.WorkOrderRepository;
import com.zivanta.crm.workorder.WorkOrderStatus;
import org.springframework.data.domain.Sort;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

@Service
public class PipelineService {

    private static final ZoneId IST = ZoneId.of("Asia/Kolkata");

    private final LeadRepository leadRepository;
    private final QuotationRepository quotationRepository;
    private final WorkOrderRepository workOrderRepository;
    private final PurchaseOrderRepository purchaseOrderRepository;
    private final InvoiceRepository invoiceRepository;
    private final BillingService billingService;
    private final ClientRepository clientRepository;

    public PipelineService(
            LeadRepository leadRepository,
            QuotationRepository quotationRepository,
            WorkOrderRepository workOrderRepository,
            PurchaseOrderRepository purchaseOrderRepository,
            InvoiceRepository invoiceRepository,
            BillingService billingService,
            ClientRepository clientRepository
    ) {
        this.leadRepository = leadRepository;
        this.quotationRepository = quotationRepository;
        this.workOrderRepository = workOrderRepository;
        this.purchaseOrderRepository = purchaseOrderRepository;
        this.invoiceRepository = invoiceRepository;
        this.billingService = billingService;
        this.clientRepository = clientRepository;
    }

    @Transactional(readOnly = true)
    public List<PipelineCardDto> pipeline(UUID companyId) {
        List<PipelineCardDto> cards = new ArrayList<>();

        // Stages 1-7: Leads / Enquiries without an active Quotation or Work Order
        List<LeadEntity> leads = leadRepository.findAll(
                (root, q, cb) -> cb.equal(root.get("companyId"), companyId),
                Sort.by(Sort.Direction.DESC, "updatedAt")
        );
        for (LeadEntity l : leads) {
            if (l.getWorkOrderId() != null || l.getQuotationId() != null) {
                continue;
            }
            String stage = switch (l.getStage()) {
                case NEW_LEAD -> "NEW_LEAD";
                case CONTACTED -> "CONTACTED";
                case MEETING_SCHEDULED -> "MEETING_SCHEDULED";
                case QUOTATION_SENT -> "QUOTATION_SENT";
                case NEGOTIATION -> "NEGOTIATION";
                case CLOSED_WON, CLOSED_LOST -> "ORDER_STATUS";
                case PO_AWAITED -> "PO_AWAITED";
            };
            String nextAction = switch (l.getStage()) {
                case NEW_LEAD -> "Contact / Log Outreach";
                case CONTACTED -> "Schedule Meeting";
                case MEETING_SCHEDULED -> "Prepare Quote";
                case QUOTATION_SENT -> "Follow Up";
                case NEGOTIATION -> "Mark Won / Lost";
                case CLOSED_WON -> "Await PO / Convert";
                case CLOSED_LOST -> "Review Lost Reason";
                case PO_AWAITED -> "Create Work Order";
            };
            String displayName = l.getCompanyName() != null && !l.getCompanyName().isBlank()
                    ? l.getCompanyName()
                    : l.getContactName();
            cards.add(new PipelineCardDto(
                    stage,
                    "LEAD",
                    l.getId(),
                    l.getLeadNumber(),
                    l.getTitle(),
                    l.getClientId() != null ? l.getClientId() : l.getId(),
                    displayName,
                    l.getStage() == LeadStage.CLOSED_LOST ? "CLOSED_LOST" : l.getStage().name(),
                    nextAction,
                    l.getEstimatedValueInr(),
                    l.getNextFollowUpAt() != null ? l.getNextFollowUpAt().atZone(IST).toLocalDate() : null
            ));
        }

        // Stages 4-7: Unconverted Quotations
        List<QuotationEntity> quotes = quotationRepository.findAll(
                (root, q, cb) -> cb.and(
                        cb.equal(root.get("companyId"), companyId),
                        root.get("status").in(QuotationStatus.DRAFT, QuotationStatus.SENT, QuotationStatus.ACCEPTED, QuotationStatus.REJECTED)
                ),
                Sort.by(Sort.Direction.DESC, "updatedAt")
        );
        for (QuotationEntity q : quotes) {
            String clientName = clientName(companyId, q.getClientId());
            String stage = switch (q.getStatus()) {
                case DRAFT, SENT -> "QUOTATION_SENT";
                case ACCEPTED -> "PO_AWAITED";
                case REJECTED -> "ORDER_STATUS";
                default -> "NEGOTIATION";
            };
            String nextAction = switch (q.getStatus()) {
                case DRAFT -> "Issue Quote";
                case SENT -> "Follow Up / Accept";
                case ACCEPTED -> "Convert to Order";
                case REJECTED -> "Revise Quote";
                default -> "Open";
            };
            cards.add(new PipelineCardDto(
                    stage, "QUOTATION", q.getId(),
                    q.getQuoteNumber() != null ? q.getQuoteNumber() : "DRAFT",
                    q.getServiceTitle(), q.getClientId(), clientName,
                    q.getStatus().name(), nextAction, q.getTotalAmount(), q.getValidTill()
            ));
        }

        // Index active invoices by workOrderId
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

        // Stages 7-11: Work Orders + Invoices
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
                        "PAYMENT_STATUS",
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

            if (activeInv != null && activeInv.getStatus() == InvoiceStatus.DRAFT) {
                InvoiceDto invDto = billingService.toDto(activeInv);
                cards.add(new PipelineCardDto(
                        "BILLING",
                        "INVOICE",
                        activeInv.getId(),
                        "DRAFT INV (" + wo.getOrderNumber() + ")",
                        wo.getTitle(),
                        wo.getClientId(),
                        invDto.clientName(),
                        invDto.taxMode().name(),
                        "Finalize Invoice",
                        invDto.totalAmount(),
                        activeInv.getDueDate()
                ));
                continue;
            }

            String clientName = clientName(companyId, wo.getClientId());
            boolean hasPo = !purchaseOrderRepository
                    .findByCompanyIdAndWorkOrderIdOrderByCreatedAtDesc(companyId, wo.getId())
                    .isEmpty();

            String stage = switch (wo.getStatus()) {
                case OPEN -> hasPo ? "ORDER_STATUS" : "PO_AWAITED";
                case SCHEDULED, IN_PROGRESS -> "SCHEDULED";
                case PARTIALLY_COMPLETED, COMPLETED -> "COMPLETED";
                default -> "ORDER_STATUS";
            };
            String nextAction = switch (wo.getStatus()) {
                case OPEN -> hasPo ? "Schedule Work" : "Record Customer PO / Schedule";
                case SCHEDULED, IN_PROGRESS, PARTIALLY_COMPLETED -> "Record Completion";
                case COMPLETED -> "Prepare Invoice";
                default -> "Open";
            };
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
