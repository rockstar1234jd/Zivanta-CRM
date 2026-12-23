package com.zivanta.crm.integration;

import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;

public final class IntegrationDtos {
    private IntegrationDtos() {}

    public record IntegrationConfigDto(
            UUID id,
            IntegrationProvider provider,
            boolean enabled,
            String webhookUrl,
            String webhookToken,
            Map<String, String> config,
            Instant lastReceivedAt,
            long eventsReceived,
            Instant updatedAt
    ) {}

    public record UpdateIntegrationRequest(
            boolean enabled,
            Map<String, String> config,
            boolean rotateToken
    ) {}

    public record CsvImportResult(
            int totalRows,
            int createdCount,
            int skippedCount,
            List<String> errors
    ) {}

    public record WebhookIngestResponse(
            boolean accepted,
            UUID leadId,
            String leadNumber,
            String source
    ) {}
}
