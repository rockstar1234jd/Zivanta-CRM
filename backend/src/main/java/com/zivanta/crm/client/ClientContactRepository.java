package com.zivanta.crm.client;

import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.UUID;

public interface ClientContactRepository extends JpaRepository<ClientContactEntity, UUID> {
    List<ClientContactEntity> findByCompanyIdAndClientIdAndDeletedAtIsNullOrderByPrimaryDescCreatedAtAsc(UUID companyId, UUID clientId);
    void deleteByCompanyIdAndClientId(UUID companyId, UUID clientId);
}
