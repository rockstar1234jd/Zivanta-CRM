package com.zivanta.crm.lead;

import com.fasterxml.jackson.annotation.JsonFormat;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;
import java.util.UUID;

public final class LeadDtos {
    private LeadDtos() {}

    public record LeadCreateRequest(
            UUID id,
            @NotBlank @Size(max = 200) String title,
            @Size(max = 200) String companyName,
            @NotBlank @Size(max = 120) String contactName,
            @Size(max = 40) String contactPhone,
            @Email @Size(max = 150) String contactEmail,
            LeadSource source,
            LeadStage stage,
            UUID clientId,
            Instant nextFollowUpAt,
            @DecimalMin("0.00") BigDecimal estimatedValueInr,
            @Size(max = 2000) String notes,
            @Size(max = 120) String externalRef
    ) {}

    public record LeadUpdateRequest(
            @NotNull Long version,
            @Size(max = 200) String title,
            @Size(max = 200) String companyName,
            @Size(max = 120) String contactName,
            @Size(max = 40) String contactPhone,
            @Email @Size(max = 150) String contactEmail,
            LeadSource source,
            LeadStage stage,
            UUID clientId,
            UUID quotationId,
            UUID workOrderId,
            @Size(max = 1000) String lostReason,
            Instant nextFollowUpAt,
            @DecimalMin("0.00") BigDecimal estimatedValueInr,
            @Size(max = 2000) String notes
    ) {}

    public record LeadActivityCreateRequest(
            @NotNull LeadActivityType activityType,
            LeadActivityChannel channel,
            @NotBlank @Size(max = 200) String subject,
            @Size(max = 2000) String notes,
            Instant scheduledAt,
            @Size(max = 255) String meetingLocation,
            Boolean completedNow
    ) {}

    public record LeadActivityDto(
            UUID id,
            UUID leadId,
            LeadActivityType activityType,
            LeadActivityChannel channel,
            String subject,
            String notes,
            Instant scheduledAt,
            String meetingLocation,
            Instant completedAt,
            UUID createdBy,
            Instant createdAt
    ) {}

    public record LeadDto(
            UUID id,
            UUID companyId,
            String leadNumber,
            String title,
            String companyName,
            String contactName,
            String contactPhone,
            String contactEmail,
            LeadSource source,
            LeadStage stage,
            UUID clientId,
            String clientName,
            UUID quotationId,
            UUID workOrderId,
            String lostReason,
            Instant nextFollowUpAt,
            @JsonFormat(shape = JsonFormat.Shape.STRING) BigDecimal estimatedValueInr,
            String notes,
            UUID ownerUserId,
            String externalRef,
            long version,
            Instant createdAt,
            Instant updatedAt,
            List<LeadActivityDto> activities
    ) {}
}
