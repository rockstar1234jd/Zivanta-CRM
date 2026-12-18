package com.zivanta.crm.scheduling;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.JpaSpecificationExecutor;

import java.util.Collection;
import java.util.Optional;
import java.util.UUID;

public interface ScheduleRepository extends JpaRepository<ScheduleEntity, UUID>, JpaSpecificationExecutor<ScheduleEntity> {
    Optional<ScheduleEntity> findByCompanyIdAndId(UUID companyId, UUID id);
    long countByCompanyIdAndStatusIn(UUID companyId, Collection<ScheduleStatus> statuses);
}
