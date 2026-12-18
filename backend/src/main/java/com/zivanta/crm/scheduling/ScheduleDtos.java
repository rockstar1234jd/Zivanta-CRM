package com.zivanta.crm.scheduling;

import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

import java.time.Instant;
import java.util.UUID;

public final class ScheduleDtos {
    private ScheduleDtos() {}

    public record ScheduleCreateRequest(
            UUID id,
            @NotNull UUID workOrderId,
            @NotNull ScheduleType scheduleType,
            @NotNull Instant plannedStart,
            Instant plannedEnd,
            UUID assignedTo,
            @Size(max = 1000) String locationText,
            @Size(max = 2000) String notes
    ) {}

    public record ScheduleUpdateRequest(
            @NotNull Long version,
            ScheduleType scheduleType,
            ScheduleStatus status,
            Instant plannedStart,
            Instant plannedEnd,
            UUID assignedTo,
            @Size(max = 1000) String locationText,
            @Size(max = 2000) String notes,
            @Size(max = 1000) String rescheduleReason
    ) {}

    public record ScheduleDto(
            UUID id,
            UUID companyId,
            UUID workOrderId,
            String orderNumber,
            String workOrderTitle,
            ScheduleType scheduleType,
            ScheduleStatus status,
            Instant plannedStart,
            Instant plannedEnd,
            UUID assignedTo,
            String locationText,
            String notes,
            String rescheduleReason,
            int rescheduleCount,
            long version,
            Instant createdAt,
            Instant updatedAt
    ) {}
}
