package com.zivanta.crm.workorder;

import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.UUID;

public interface WorkOrderItemRepository extends JpaRepository<WorkOrderItemEntity, UUID> {
    List<WorkOrderItemEntity> findByCompanyIdAndWorkOrderIdOrderByLineNoAsc(UUID companyId, UUID workOrderId);
    java.util.Optional<WorkOrderItemEntity> findByCompanyIdAndId(UUID companyId, UUID id);
}
