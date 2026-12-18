package com.zivanta.crm.quotation;

import com.fasterxml.jackson.annotation.JsonFormat;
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

public final class QuotationDtos {
    private QuotationDtos() {}

    public record QuotationItemInput(
            @NotBlank @Size(max = 500) String description,
            @Size(max = 20) String hsnSac,
            @NotNull @DecimalMin("0.001") BigDecimal qty,
            @Size(max = 20) String unit,
            @NotNull @DecimalMin("0.00") BigDecimal unitRate,
            @NotNull @DecimalMin("0.00") @DecimalMax("28.00") BigDecimal gstRate
    ) {}

    public record QuotationDraftRequest(
            UUID id,
            @NotNull UUID clientId,
            @NotBlank @Size(max = 160) String serviceTitle,
            @NotNull LocalDate quoteDate,
            LocalDate validTill,
            @NotNull TaxMode taxMode,
            Boolean siteVisitTaxable,
            @DecimalMin("0.00") BigDecimal discountAmount,
            @DecimalMin("0.00") BigDecimal siteVisitCharges,
            @Size(max = 120) String preparedByName,
            @Size(max = 4000) String termsSnapshot,
            @Size(max = 4000) String paymentTermsSnapshot,
            @Size(max = 2000) String notes,
            BigDecimal expectedTotal,
            @NotEmpty @Valid List<QuotationItemInput> items
    ) {}

    public record QuotationUpdateRequest(
            @NotNull Long version,
            @NotNull UUID clientId,
            @NotBlank @Size(max = 160) String serviceTitle,
            @NotNull LocalDate quoteDate,
            LocalDate validTill,
            @NotNull TaxMode taxMode,
            Boolean siteVisitTaxable,
            @DecimalMin("0.00") BigDecimal discountAmount,
            @DecimalMin("0.00") BigDecimal siteVisitCharges,
            @Size(max = 120) String preparedByName,
            @Size(max = 4000) String termsSnapshot,
            @Size(max = 4000) String paymentTermsSnapshot,
            @Size(max = 2000) String notes,
            BigDecimal expectedTotal,
            @NotEmpty @Valid List<QuotationItemInput> items
    ) {}

    public record RejectQuotationRequest(
            @Size(max = 1000) String reason
    ) {}

    public record QuotationItemDto(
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

    public record QuotationDto(
            UUID id,
            UUID companyId,
            UUID clientId,
            String clientName,
            String quoteNumber,
            String referenceCode,
            String serviceTitle,
            QuotationStatus status,
            LocalDate quoteDate,
            LocalDate validTill,
            TaxMode taxMode,
            boolean siteVisitTaxable,
            @JsonFormat(shape = JsonFormat.Shape.STRING) BigDecimal subtotalAmount,
            @JsonFormat(shape = JsonFormat.Shape.STRING) BigDecimal cgstAmount,
            @JsonFormat(shape = JsonFormat.Shape.STRING) BigDecimal sgstAmount,
            @JsonFormat(shape = JsonFormat.Shape.STRING) BigDecimal igstAmount,
            @JsonFormat(shape = JsonFormat.Shape.STRING) BigDecimal discountAmount,
            @JsonFormat(shape = JsonFormat.Shape.STRING) BigDecimal siteVisitCharges,
            @JsonFormat(shape = JsonFormat.Shape.STRING) BigDecimal totalAmount,
            @JsonFormat(shape = JsonFormat.Shape.STRING) BigDecimal advanceAmount,
            @JsonFormat(shape = JsonFormat.Shape.STRING) BigDecimal balanceAmount,
            String preparedByName,
            UUID createdBy,
            String termsSnapshot,
            String paymentTermsSnapshot,
            UUID parentQuotationId,
            int revisionNo,
            String notes,
            String rejectionReason,
            long version,
            Instant issuedAt,
            Instant acceptedAt,
            Instant createdAt,
            Instant updatedAt,
            List<QuotationItemDto> items,
            Map<String, Object> issuedSnapshot
    ) {}
}
