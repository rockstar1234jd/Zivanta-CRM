package com.zivanta.crm.completion;

import com.fasterxml.jackson.annotation.JsonFormat;
import jakarta.validation.Valid;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import java.util.UUID;

public final class CompletionDtos {
    private CompletionDtos() {}

    public record CompletionItemInput(
            @NotNull UUID workOrderItemId,
            @NotNull @DecimalMin("0.001") BigDecimal qtyCompleted
    ) {}

    public record CreateCompletionRequest(
            UUID id,
            @NotNull LocalDate completionDate,
            List<Map<String, Object>> checklist,
            boolean checklistPassed,
            @Size(max = 2000) String notes,
            UUID evidenceAttachmentId,
            @NotEmpty @Valid List<CompletionItemInput> items
    ) {}

    public record CompletionItemDto(
            UUID id,
            UUID workOrderItemId,
            @JsonFormat(shape = JsonFormat.Shape.STRING) BigDecimal qtyCompleted
    ) {}

    public record CompletionDto(
            UUID id,
            UUID companyId,
            UUID workOrderId,
            LocalDate completionDate,
            List<Map<String, Object>> checklist,
            boolean checklistPassed,
            String notes,
            UUID evidenceAttachmentId,
            UUID recordedBy,
            long version,
            Instant createdAt,
            List<CompletionItemDto> items
    ) {}
}
