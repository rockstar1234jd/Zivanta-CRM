package com.zivanta.crm.client;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.JpaSpecificationExecutor;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface ClientRepository extends JpaRepository<ClientEntity, UUID>, JpaSpecificationExecutor<ClientEntity> {
    Optional<ClientEntity> findByCompanyIdAndId(UUID companyId, UUID id);
    List<ClientEntity> findByCompanyIdAndStatusOrderByNameAsc(UUID companyId, ClientStatus status);
    long countByCompanyIdAndStatus(UUID companyId, ClientStatus status);
}
