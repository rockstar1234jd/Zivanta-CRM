package com.zivanta.crm.report;

import com.zivanta.crm.billing.BillingDtos.InvoiceDto;
import com.zivanta.crm.billing.BillingService;
import com.zivanta.crm.billing.InvoiceEntity;
import com.zivanta.crm.billing.InvoiceRepository;
import com.zivanta.crm.client.ClientEntity;
import com.zivanta.crm.client.ClientRepository;
import com.zivanta.crm.lead.LeadEntity;
import com.zivanta.crm.lead.LeadRepository;
import com.zivanta.crm.quotation.QuotationEntity;
import com.zivanta.crm.quotation.QuotationRepository;
import com.zivanta.crm.scheduling.ScheduleEntity;
import com.zivanta.crm.scheduling.ScheduleRepository;
import com.zivanta.crm.workorder.WorkOrderEntity;
import com.zivanta.crm.workorder.WorkOrderRepository;
import org.springframework.data.domain.Sort;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

@Service
public class ReportService {

    private static final ZoneId IST = ZoneId.of("Asia/Kolkata");

    private final LeadRepository leadRepository;
    private final ClientRepository clientRepository;
    private final QuotationRepository quotationRepository;
    private final WorkOrderRepository workOrderRepository;
    private final ScheduleRepository scheduleRepository;
    private final InvoiceRepository invoiceRepository;
    private final BillingService billingService;

    public ReportService(
            LeadRepository leadRepository,
            ClientRepository clientRepository,
            QuotationRepository quotationRepository,
            WorkOrderRepository workOrderRepository,
            ScheduleRepository scheduleRepository,
            InvoiceRepository invoiceRepository,
            BillingService billingService
    ) {
        this.leadRepository = leadRepository;
        this.clientRepository = clientRepository;
        this.quotationRepository = quotationRepository;
        this.workOrderRepository = workOrderRepository;
        this.scheduleRepository = scheduleRepository;
        this.invoiceRepository = invoiceRepository;
        this.billingService = billingService;
    }

    public record CompleteReportRow(
            String leadNumber,
            String leadSource,
            String leadStage,
            String clientName,
            String quoteNumber,
            String quoteStatus,
            String workOrderNumber,
            String workOrderStatus,
            int scheduleCount,
            String invoiceNumber,
            String taxMode,
            String invoiceTotalInr,
            String paidAmountInr,
            String balanceDueInr,
            String paymentStatus,
            Instant updatedAt
    ) {}

    public record CompleteReportSummary(
            long totalLeads,
            long closedWonLeads,
            long closedLostLeads,
            long totalQuotations,
            long totalWorkOrders,
            long totalInvoicesGst,
            long totalInvoicesNonGst,
            List<CompleteReportRow> rows
    ) {}

    @Transactional(readOnly = true)
    public CompleteReportSummary buildCompleteReport(UUID companyId, LocalDate from, LocalDate to) {
        List<LeadEntity> leads = leadRepository.findAll(
                (root, q, cb) -> cb.equal(root.get("companyId"), companyId),
                Sort.by(Sort.Direction.DESC, "updatedAt"));
        List<ClientEntity> clients = clientRepository.findAll((root, q, cb) -> cb.equal(root.get("companyId"), companyId));
        List<QuotationEntity> quotes = quotationRepository.findAll((root, q, cb) -> cb.equal(root.get("companyId"), companyId));
        List<WorkOrderEntity> orders = workOrderRepository.findAll((root, q, cb) -> cb.equal(root.get("companyId"), companyId));
        List<ScheduleEntity> schedules = scheduleRepository.findAll((root, q, cb) -> cb.equal(root.get("companyId"), companyId));
        List<InvoiceEntity> invoices = invoiceRepository.findAll((root, q, cb) -> cb.equal(root.get("companyId"), companyId));

        Map<UUID, ClientEntity> clientById = new HashMap<>();
        clients.forEach(c -> clientById.put(c.getId(), c));

        Map<UUID, QuotationEntity> quoteById = new HashMap<>();
        quotes.forEach(q -> quoteById.put(q.getId(), q));

        Map<UUID, WorkOrderEntity> woByQuoteId = new HashMap<>();
        Map<UUID, WorkOrderEntity> woById = new HashMap<>();
        orders.forEach(o -> {
            woById.put(o.getId(), o);
            if (o.getQuotationId() != null) woByQuoteId.put(o.getQuotationId(), o);
        });

        Map<UUID, Integer> schedCountByWo = new HashMap<>();
        schedules.forEach(s -> schedCountByWo.merge(s.getWorkOrderId(), 1, Integer::sum));

        Map<UUID, InvoiceDto> invByWoId = new HashMap<>();
        long gstCount = 0;
        long nonGstCount = 0;
        for (InvoiceEntity inv : invoices) {
            if (inv.getStatus() == com.zivanta.crm.billing.InvoiceStatus.VOID) continue;
            if (inv.getTaxMode() == com.zivanta.crm.quotation.TaxMode.NON_GST) {
                nonGstCount++;
            } else {
                gstCount++;
            }
            invByWoId.put(inv.getWorkOrderId(), billingService.toDto(inv));
        }

        List<CompleteReportRow> rows = new ArrayList<>();
        java.util.Set<UUID> seenQuoteIds = new java.util.HashSet<>();

        for (LeadEntity l : leads) {
            Instant updated = l.getUpdatedAt();
            LocalDate d = updated.atZone(IST).toLocalDate();
            if ((from != null && d.isBefore(from)) || (to != null && d.isAfter(to))) continue;

            QuotationEntity q = l.getQuotationId() != null ? quoteById.get(l.getQuotationId()) : null;
            if (q != null) seenQuoteIds.add(q.getId());
            WorkOrderEntity wo = l.getWorkOrderId() != null ? woById.get(l.getWorkOrderId())
                    : (q != null ? woByQuoteId.get(q.getId()) : null);
            InvoiceDto inv = wo != null ? invByWoId.get(wo.getId()) : null;
            ClientEntity c = l.getClientId() != null ? clientById.get(l.getClientId()) : null;

            rows.add(new CompleteReportRow(
                    l.getLeadNumber(),
                    l.getSource().name(),
                    l.getStage().name(),
                    c != null ? c.getName() : (l.getCompanyName() != null ? l.getCompanyName() : l.getContactName()),
                    q != null ? q.getQuoteNumber() : null,
                    q != null ? q.getStatus().name() : null,
                    wo != null ? wo.getOrderNumber() : null,
                    wo != null ? wo.getStatus().name() : null,
                    wo != null ? schedCountByWo.getOrDefault(wo.getId(), 0) : 0,
                    inv != null ? inv.invoiceNumber() : null,
                    inv != null ? inv.taxMode().name() : (q != null ? q.getTaxMode().name() : null),
                    inv != null ? inv.totalAmount().toPlainString() : (q != null ? q.getTotalAmount().toPlainString() : "0.00"),
                    inv != null ? inv.paidAmount().toPlainString() : "0.00",
                    inv != null ? inv.balanceDue().toPlainString() : "0.00",
                    inv != null ? inv.derivedPaymentStatus().name() : null,
                    l.getUpdatedAt()
            ));
        }

        // Also include Quotations created directly without a Lead record
        for (QuotationEntity q : quotes) {
            if (seenQuoteIds.contains(q.getId())) continue;
            LocalDate d = q.getQuoteDate();
            if ((from != null && d.isBefore(from)) || (to != null && d.isAfter(to))) continue;

            WorkOrderEntity wo = woByQuoteId.get(q.getId());
            InvoiceDto inv = wo != null ? invByWoId.get(wo.getId()) : null;
            ClientEntity c = clientById.get(q.getClientId());

            rows.add(new CompleteReportRow(
                    null,
                    "DIRECT",
                    q.getStatus().name(),
                    c != null ? c.getName() : "Client",
                    q.getQuoteNumber(),
                    q.getStatus().name(),
                    wo != null ? wo.getOrderNumber() : null,
                    wo != null ? wo.getStatus().name() : null,
                    wo != null ? schedCountByWo.getOrDefault(wo.getId(), 0) : 0,
                    inv != null ? inv.invoiceNumber() : null,
                    inv != null ? inv.taxMode().name() : q.getTaxMode().name(),
                    inv != null ? inv.totalAmount().toPlainString() : q.getTotalAmount().toPlainString(),
                    inv != null ? inv.paidAmount().toPlainString() : "0.00",
                    inv != null ? inv.balanceDue().toPlainString() : "0.00",
                    inv != null ? inv.derivedPaymentStatus().name() : null,
                    q.getUpdatedAt()
            ));
        }

        long won = leads.stream().filter(l -> l.getStage() == com.zivanta.crm.lead.LeadStage.CLOSED_WON).count();
        long lost = leads.stream().filter(l -> l.getStage() == com.zivanta.crm.lead.LeadStage.CLOSED_LOST).count();

        return new CompleteReportSummary(
                leads.size(), won, lost, quotes.size(), orders.size(), gstCount, nonGstCount, rows
        );
    }

    @Transactional(readOnly = true)
    public byte[] exportCompleteCsv(UUID companyId, LocalDate from, LocalDate to) {
        CompleteReportSummary report = buildCompleteReport(companyId, from, to);
        StringBuilder sb = new StringBuilder();
        sb.append('\uFEFF');
        sb.append("Lead No,Source,Lead/Deal Stage,Client,Quotation No,Quote Status,Work Order No,WO Status,Schedules,Invoice No,Tax Mode,Total (INR),Paid (INR),Balance Due (INR),Payment Status,Updated At\n");
        for (CompleteReportRow r : report.rows()) {
            sb.append(csv(r.leadNumber())).append(',')
              .append(csv(r.leadSource())).append(',')
              .append(csv(r.leadStage())).append(',')
              .append(csv(r.clientName())).append(',')
              .append(csv(r.quoteNumber())).append(',')
              .append(csv(r.quoteStatus())).append(',')
              .append(csv(r.workOrderNumber())).append(',')
              .append(csv(r.workOrderStatus())).append(',')
              .append(r.scheduleCount()).append(',')
              .append(csv(r.invoiceNumber())).append(',')
              .append(csv(r.taxMode())).append(',')
              .append(csv(r.invoiceTotalInr())).append(',')
              .append(csv(r.paidAmountInr())).append(',')
              .append(csv(r.balanceDueInr())).append(',')
              .append(csv(r.paymentStatus())).append(',')
              .append(csv(r.updatedAt() != null ? r.updatedAt().toString() : "")).append('\n');
        }
        return sb.toString().getBytes(StandardCharsets.UTF_8);
    }

    private String csv(String v) {
        String s = v == null ? "" : v;
        if (s.contains(",") || s.contains("\"") || s.contains("\n")) {
            return "\"" + s.replace("\"", "\"\"") + "\"";
        }
        return s;
    }
}
