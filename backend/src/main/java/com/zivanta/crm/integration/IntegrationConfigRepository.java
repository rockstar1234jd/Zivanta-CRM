package com.zivanta.crm.integration;

import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface IntegrationConfigRepository extends JpaRepository<IntegrationConfigEntity, UUID> {
    List<IntegrationConfigEntity> findByCompanyIdOrderByProviderAsc(UUID companyId);
    Optional<IntegrationConfigEntity> findByCompanyIdAndProvider(UUID companyId, IntegrationProvider provider);
    Optional<IntegrationConfigEntity> findByWebhookToken(String webhookToken);
}
