package com.zivanta.crm.purchase;

import com.zivanta.crm.quotation.TaxMode;
import jakarta.validation.constraints.DecimalMax;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

public final class PurchaseDtos {

    private PurchaseDtos() {}

    public record PurchaseCreateRequest(
            @NotNull PurchaseBillType billType,
            @NotBlank @Size(max = 200) String vendorName,
            @Pattern(regexp = "^([0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1})?$") String vendorGstin,
            @NotBlank @Size(max = 80) String billNumber,
            @NotNull LocalDate purchaseDate,
            @Size(max = 80) String category,
            @NotBlank @Size(max = 2000) String description,
            @Size(max = 20) String hsnSac,
            TaxMode taxMode,
            @NotNull @DecimalMin("0.00") BigDecimal taxableAmount,
            @NotNull @DecimalMin("0.00") @DecimalMax("28.00") BigDecimal gstRate,
            @NotNull PurchasePaymentStatus paymentStatus,
            @Size(max = 30) String paymentMethod,
            @Size(max = 120) String paymentReference,
            @Size(max = 2000) String notes
    ) {}

    public record PurchaseUpdateRequest(
            @NotNull Long version,
            @NotNull PurchaseBillType billType,
            @NotBlank @Size(max = 200) String vendorName,
            @Pattern(regexp = "^([0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1})?$") String vendorGstin,
            @NotBlank @Size(max = 80) String billNumber,
            @NotNull LocalDate purchaseDate,
            @Size(max = 80) String category,
            @NotBlank @Size(max = 2000) String description,
            @Size(max = 20) String hsnSac,
            TaxMode taxMode,
            @NotNull @DecimalMin("0.00") BigDecimal taxableAmount,
            @NotNull @DecimalMin("0.00") @DecimalMax("28.00") BigDecimal gstRate,
            @NotNull PurchasePaymentStatus paymentStatus,
            @Size(max = 30) String paymentMethod,
            @Size(max = 120) String paymentReference,
            @Size(max = 2000) String notes
    ) {}

    public record PurchaseDto(
            UUID id,
            String purchaseNumber,
            PurchaseBillType billType,
            String vendorName,
            String vendorGstin,
            String billNumber,
            LocalDate purchaseDate,
            String category,
            String description,
            String hsnSac,
            TaxMode taxMode,
            BigDecimal taxableAmount,
            BigDecimal gstRate,
            BigDecimal cgstAmount,
            BigDecimal sgstAmount,
            BigDecimal igstAmount,
            BigDecimal totalAmount,
            PurchasePaymentStatus paymentStatus,
            String paymentMethod,
            String paymentReference,
            String notes,
            boolean hasBillFile,
            String billFileName,
            String billMimeType,
            Long billSizeBytes,
            long version,
            Instant createdAt,
            Instant updatedAt
    ) {}

    public record PurchaseSummaryDto(
            long totalCount,
            long gstCount,
            long nonGstCount,
            long withBillCount,
            BigDecimal totalSpendInr,
            BigDecimal gstSpendInr,
            BigDecimal nonGstSpendInr,
            BigDecimal totalInputGstInr,
            BigDecimal unpaidInr
    ) {}

    public record PurchaseListResponse(
            PurchaseSummaryDto summary,
            List<PurchaseDto> items
    ) {}

    public record PurchaseBillDownload(
            String fileName,
            String mimeType,
            byte[] data
    ) {}
}
