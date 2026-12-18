package com.zivanta.crm.sync;

import jakarta.persistence.LockModeType;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;

import java.util.Optional;
import java.util.UUID;

public interface CompanySyncCounterRepository extends JpaRepository<CompanySyncCounterEntity, UUID> {
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("SELECT c FROM CompanySyncCounterEntity c WHERE c.companyId = :companyId")
    Optional<CompanySyncCounterEntity> findByCompanyIdForUpdate(UUID companyId);
}
