package com.zivanta.crm.sync;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;

public final class SyncDtos {
    private SyncDtos() {}

    public record SyncOperationRequest(
            @NotNull UUID operationId,
            @NotBlank @Size(max = 40) String entityType,
            @NotNull UUID entityId,
            @NotBlank @Size(max = 30) String action,
            Long baseVersion,
            List<UUID> dependsOn,
            @NotNull Map<String, Object> payload,
            Instant createdAt
    ) {}

    public record SyncPushRequest(
            @Size(max = 80) String deviceId,
            @NotEmpty @Size(max = 50) @Valid List<SyncOperationRequest> operations
    ) {}

    public record SyncOperationResult(
            UUID operationId,
            String entityType,
            UUID entityId,
            String status,
            boolean replayed,
            Long serverVersion,
            Object canonicalEntity,
            String errorCode,
            String errorMessage
    ) {}

    public record SyncPushResponse(
            List<SyncOperationResult> results,
            long latestCursor,
            Instant serverTime
    ) {}

    public record ChangeFeedItemDto(
            long seq,
            String entityType,
            UUID entityId,
            String opType,
            long entityVersion,
            boolean tombstone,
            Map<String, Object> payload,
            Instant occurredAt
    ) {}

    public record SyncPullResponse(
            List<ChangeFeedItemDto> items,
            long cursor,
            long nextCursor,
            boolean hasMore,
            Instant serverTime
    ) {}

    public record SyncStatusResponse(
            boolean reachable,
            UUID companyId,
            long latestCursor,
            Instant serverTime
    ) {}
}
