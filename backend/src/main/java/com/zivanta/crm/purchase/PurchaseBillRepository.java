package com.zivanta.crm.purchase;

import org.springframework.data.jpa.repository.JpaRepository;

import java.util.Optional;
import java.util.UUID;

public interface PurchaseBillRepository extends JpaRepository<PurchaseBillEntity, UUID> {
    Optional<PurchaseBillEntity> findByCompanyIdAndPurchaseId(UUID companyId, UUID purchaseId);
}
