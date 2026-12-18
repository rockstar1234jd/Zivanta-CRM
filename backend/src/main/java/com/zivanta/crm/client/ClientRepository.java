package com.zivanta.crm.client;

import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;

import java.util.Optional;
import java.util.UUID;

public interface ClientRepository extends JpaRepository<ClientEntity, UUID> {
    Optional<ClientEntity> findByCompanyIdAndId(UUID companyId, UUID id);

    @Query("""
            SELECT c FROM ClientEntity c
            WHERE c.companyId = :companyId
              AND (:status IS NULL OR c.status = :status)
              AND (:search IS NULL OR LOWER(c.name) LIKE LOWER(CONCAT('%', :search, '%'))
                   OR LOWER(COALESCE(c.gstin, '')) LIKE LOWER(CONCAT('%', :search, '%')))
            """)
    Page<ClientEntity> searchClients(UUID companyId, ClientStatus status, String search, Pageable pageable);
}
