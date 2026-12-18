package com.zivanta.crm.quotation;

import jakarta.persistence.LockModeType;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;

import java.util.Optional;
import java.util.UUID;

public interface DocumentSequenceRepository extends JpaRepository<DocumentSequenceEntity, UUID> {
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("SELECT d FROM DocumentSequenceEntity d WHERE d.companyId = :companyId AND d.docType = :docType AND d.financialYear = :fy")
    Optional<DocumentSequenceEntity> findForUpdate(UUID companyId, DocumentType docType, String fy);
}
