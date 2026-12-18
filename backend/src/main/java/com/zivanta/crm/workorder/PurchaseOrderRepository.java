package com.zivanta.crm.workorder;

import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.UUID;

public interface PurchaseOrderRepository extends JpaRepository<PurchaseOrderEntity, UUID> {
    List<PurchaseOrderEntity> findByCompanyIdAndWorkOrderIdOrderByCreatedAtDesc(UUID companyId, UUID workOrderId);
}
