package com.zivanta.crm.workorder;

import com.fasterxml.jackson.annotation.JsonFormat;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import java.util.UUID;

public final class WorkOrderDtos {
    private WorkOrderDtos() {}

    public record ConvertQuotationRequest(
            JobType jobType,
            UUID assignedTo,
            LocalDate dueDate,
            @Size(max = 2000) String notes
    ) {}

    public record UpdateWorkOrderRequest(
            @NotNull Long version,
            JobType jobType,
            WorkOrderStatus status,
            UUID assignedTo,
            LocalDate dueDate,
            @Size(max = 1000) String cancelReason,
            @Size(max = 2000) String notes
    ) {}

    public record CreatePurchaseOrderRequest(
            @NotBlank @Size(max = 80) String poNumber,
            LocalDate poDate,
            @DecimalMin("0.00") BigDecimal poAmount,
            UUID attachmentId,
            @Size(max = 1000) String notes
    ) {}

    public record WorkOrderItemDto(
            UUID id,
            int lineNo,
            String description,
            @JsonFormat(shape = JsonFormat.Shape.STRING) BigDecimal orderedQty,
            @JsonFormat(shape = JsonFormat.Shape.STRING) BigDecimal completedQty,
            String unit,
            @JsonFormat(shape = JsonFormat.Shape.STRING) BigDecimal unitRate,
            @JsonFormat(shape = JsonFormat.Shape.STRING) BigDecimal gstRate
    ) {}

    public record PurchaseOrderDto(
            UUID id,
            UUID workOrderId,
            String poNumber,
            LocalDate poDate,
            @JsonFormat(shape = JsonFormat.Shape.STRING) BigDecimal poAmount,
            UUID attachmentId,
            String notes,
            Instant createdAt
    ) {}

    public record WorkOrderDto(
            UUID id,
            UUID companyId,
            UUID clientId,
            String clientName,
            UUID quotationId,
            String orderNumber,
            JobType jobType,
            String title,
            WorkOrderStatus status,
            UUID assignedTo,
            LocalDate dueDate,
            String cancelReason,
            String notes,
            Map<String, Object> quotationSnapshot,
            long version,
            Instant createdAt,
            Instant updatedAt,
            List<WorkOrderItemDto> items,
            List<PurchaseOrderDto> purchaseOrders
    ) {}

    public record PipelineCardDto(
            String stage,
            String entityType,
            UUID entityId,
            String referenceNumber,
            String title,
            UUID clientId,
            String clientName,
            String status,
            String nextAction,
            @JsonFormat(shape = JsonFormat.Shape.STRING) BigDecimal amountInr,
            LocalDate relevantDate
    ) {}
}
