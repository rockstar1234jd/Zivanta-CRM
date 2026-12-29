package com.zivanta.crm.expense;

import org.springframework.data.jpa.repository.JpaRepository;

import java.util.Optional;
import java.util.UUID;

public interface ExpenseReceiptRepository extends JpaRepository<ExpenseReceiptEntity, UUID> {
    Optional<ExpenseReceiptEntity> findByCompanyIdAndExpenseId(UUID companyId, UUID expenseId);
}
