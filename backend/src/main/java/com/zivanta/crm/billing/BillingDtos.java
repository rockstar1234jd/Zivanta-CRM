package com.zivanta.crm.billing;

import com.fasterxml.jackson.annotation.JsonFormat;
import com.zivanta.crm.payment.PaymentMethod;
import com.zivanta.crm.quotation.TaxMode;
import jakarta.validation.Valid;
import jakarta.validation.constraints.DecimalMax;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import java.util.UUID;

public final class BillingDtos {
    private BillingDtos() {}

    public record InvoiceItemInput(
            @NotBlank @Size(max = 500) String description,
            @Size(max = 20) String hsnSac,
            @NotNull @DecimalMin("0.001") BigDecimal qty,
            @Size(max = 20) String unit,
            @NotNull @DecimalMin("0.00") BigDecimal unitRate,
            @NotNull @DecimalMin("0.00") @DecimalMax("28.00") BigDecimal gstRate
    ) {}

    public record CreateInvoiceDraftRequest(
            UUID id,
            @NotNull UUID workOrderId,
            LocalDate invoiceDate,
            LocalDate dueDate,
            TaxMode taxMode,
            Boolean siteVisitTaxable,
            @DecimalMin("0.00") BigDecimal discountAmount,
            @DecimalMin("0.00") BigDecimal siteVisitCharges,
            @Size(max = 2000) String notes,
            List<@Valid InvoiceItemInput> items
    ) {}

    public record UpdateInvoiceDraftRequest(
            @NotNull Long version,
            LocalDate invoiceDate,
            LocalDate dueDate,
            TaxMode taxMode,
            Boolean siteVisitTaxable,
            @DecimalMin("0.00") BigDecimal discountAmount,
            @DecimalMin("0.00") BigDecimal siteVisitCharges,
            @Size(max = 2000) String notes,
            @NotEmpty List<@Valid InvoiceItemInput> items
    ) {}

    public record VoidInvoiceRequest(
            @NotNull Long version,
            @NotBlank @Size(max = 1000) String reason
    ) {}

    public record InvoiceItemDto(
            UUID id,
            int lineNo,
            String description,
            String hsnSac,
            @JsonFormat(shape = JsonFormat.Shape.STRING) BigDecimal qty,
            String unit,
            @JsonFormat(shape = JsonFormat.Shape.STRING) BigDecimal unitRate,
            @JsonFormat(shape = JsonFormat.Shape.STRING) BigDecimal gstRate,
            @JsonFormat(shape = JsonFormat.Shape.STRING) BigDecimal lineAmount,
            @JsonFormat(shape = JsonFormat.Shape.STRING) BigDecimal taxAmount,
            @JsonFormat(shape = JsonFormat.Shape.STRING) BigDecimal lineTotal
    ) {}

    public record InvoiceAllocationSummary(
            UUID allocationId,
            UUID paymentId,
            String paymentReference,
            LocalDate paymentDate,
            PaymentMethod method,
            boolean advance,
            @JsonFormat(shape = JsonFormat.Shape.STRING) BigDecimal allocatedAmount
    ) {}

    public record InvoiceDto(
            UUID id,
            UUID companyId,
            UUID workOrderId,
            String workOrderNumber,
            UUID clientId,
            String clientName,
            String invoiceNumber,
            InvoiceStatus status,
            DerivedPaymentStatus derivedPaymentStatus,
            LocalDate invoiceDate,
            LocalDate dueDate,
            TaxMode taxMode,
            boolean siteVisitTaxable,
            @JsonFormat(shape = JsonFormat.Shape.STRING) BigDecimal subtotalAmount,
            @JsonFormat(shape = JsonFormat.Shape.STRING) BigDecimal cgstAmount,
            @JsonFormat(shape = JsonFormat.Shape.STRING) BigDecimal sgstAmount,
            @JsonFormat(shape = JsonFormat.Shape.STRING) BigDecimal igstAmount,
            @JsonFormat(shape = JsonFormat.Shape.STRING) BigDecimal discountAmount,
            @JsonFormat(shape = JsonFormat.Shape.STRING) BigDecimal siteVisitCharges,
            @JsonFormat(shape = JsonFormat.Shape.STRING) BigDecimal totalAmount,
            @JsonFormat(shape = JsonFormat.Shape.STRING) BigDecimal paidAmount,
            @JsonFormat(shape = JsonFormat.Shape.STRING) BigDecimal balanceDue,
            String notes,
            Map<String, Object> issuedSnapshot,
            Instant issuedAt,
            UUID issuedBy,
            String voidReason,
            long version,
            Instant createdAt,
            Instant updatedAt,
            List<InvoiceItemDto> items,
            List<InvoiceAllocationSummary> allocations
    ) {}
}
