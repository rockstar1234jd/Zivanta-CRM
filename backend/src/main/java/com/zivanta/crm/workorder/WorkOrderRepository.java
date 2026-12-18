package com.zivanta.crm.workorder;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.JpaSpecificationExecutor;

import java.util.Collection;
import java.util.Optional;
import java.util.UUID;

public interface WorkOrderRepository extends JpaRepository<WorkOrderEntity, UUID>, JpaSpecificationExecutor<WorkOrderEntity> {
    Optional<WorkOrderEntity> findByCompanyIdAndId(UUID companyId, UUID id);
    Optional<WorkOrderEntity> findByCompanyIdAndQuotationId(UUID companyId, UUID quotationId);
    long countByCompanyIdAndStatusIn(UUID companyId, Collection<WorkOrderStatus> statuses);
}
