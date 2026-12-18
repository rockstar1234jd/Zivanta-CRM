package com.zivanta.crm.common;

import java.util.Map;
import java.util.UUID;

public record DomainChangedEvent(
        UUID companyId,
        String entityType,
        UUID entityId,
        String opType,
        long entityVersion,
        Map<String, Object> payload,
        boolean tombstone
) {
}
