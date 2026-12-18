package com.zivanta.crm.completion;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

import java.math.BigDecimal;
import java.util.UUID;

@Entity
@Table(name = "completion_items")
public class CompletionItemEntity {
    @Id
    private UUID id;

    @Column(name = "company_id", nullable = false)
    private UUID companyId;

    @Column(name = "completion_id", nullable = false)
    private UUID completionId;

    @Column(name = "work_order_item_id", nullable = false)
    private UUID workOrderItemId;

    @Column(name = "qty_completed", nullable = false, precision = 12, scale = 3)
    private BigDecimal qtyCompleted;

    public UUID getId() { return id; }
    public void setId(UUID id) { this.id = id; }
    public UUID getCompanyId() { return companyId; }
    public void setCompanyId(UUID companyId) { this.companyId = companyId; }
    public UUID getCompletionId() { return completionId; }
    public void setCompletionId(UUID completionId) { this.completionId = completionId; }
    public UUID getWorkOrderItemId() { return workOrderItemId; }
    public void setWorkOrderItemId(UUID workOrderItemId) { this.workOrderItemId = workOrderItemId; }
    public BigDecimal getQtyCompleted() { return qtyCompleted; }
    public void setQtyCompleted(BigDecimal qtyCompleted) { this.qtyCompleted = qtyCompleted; }
}
