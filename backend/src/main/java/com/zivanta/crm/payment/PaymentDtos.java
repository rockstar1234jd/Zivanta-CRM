package com.zivanta.crm.payment;

import com.fasterxml.jackson.annotation.JsonFormat;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

public final class PaymentDtos {
    private PaymentDtos() {}

    public record RecordPaymentRequest(
            UUID id,
            @NotNull UUID clientId,
            UUID workOrderId,
            @NotNull @DecimalMin("0.01") BigDecimal amount,
            LocalDate paymentDate,
            @NotNull PaymentMethod method,
            @Size(max = 100) String referenceNo,
            Boolean advance,
            @Size(max = 1000) String notes,
            UUID allocateInvoiceId
    ) {}

    public record AllocatePaymentRequest(
            @NotNull UUID invoiceId,
            @NotNull @DecimalMin("0.01") BigDecimal allocatedAmount
    ) {}

    public record VoidPaymentRequest(
            @NotNull Long version,
            @NotBlank @Size(max = 1000) String reason
    ) {}

    public record PaymentAllocationDto(
            UUID id,
            UUID paymentId,
            UUID invoiceId,
            String invoiceNumber,
            @JsonFormat(shape = JsonFormat.Shape.STRING) BigDecimal allocatedAmount,
            Instant allocatedAt
    ) {}

    public record PaymentDto(
            UUID id,
            UUID companyId,
            UUID clientId,
            String clientName,
            UUID workOrderId,
            String workOrderNumber,
            @JsonFormat(shape = JsonFormat.Shape.STRING) BigDecimal amount,
            @JsonFormat(shape = JsonFormat.Shape.STRING) BigDecimal allocatedAmount,
            @JsonFormat(shape = JsonFormat.Shape.STRING) BigDecimal unallocatedAmount,
            String currency,
            LocalDate paymentDate,
            PaymentMethod method,
            String referenceNo,
            PaymentStatus status,
            boolean advance,
            String notes,
            long version,
            Instant createdAt,
            Instant updatedAt,
            List<PaymentAllocationDto> allocations
    ) {}
}
