package com.zivanta.crm.client;

import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.UUID;

public interface ClientAddressRepository extends JpaRepository<ClientAddressEntity, UUID> {
    List<ClientAddressEntity> findByCompanyIdAndClientIdAndDeletedAtIsNullOrderByIsDefaultDescCreatedAtAsc(UUID companyId, UUID clientId);
    void deleteByCompanyIdAndClientId(UUID companyId, UUID clientId);
}
