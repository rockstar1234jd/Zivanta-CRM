package com.zivanta.crm.sync;

import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;

import java.util.List;
import java.util.UUID;

public interface ChangeFeedRepository extends JpaRepository<ChangeFeedEntity, UUID> {
    List<ChangeFeedEntity> findByCompanyIdAndCompanyChangeSeqGreaterThanOrderByCompanyChangeSeqAsc(
            UUID companyId,
            long afterSeq,
            Pageable pageable
    );

    @Query("SELECT COALESCE(MAX(c.companyChangeSeq), 0) FROM ChangeFeedEntity c WHERE c.companyId = :companyId")
    long findLatestSeq(UUID companyId);
}
