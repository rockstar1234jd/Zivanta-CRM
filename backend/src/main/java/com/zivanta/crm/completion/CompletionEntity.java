package com.zivanta.crm.completion;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import jakarta.persistence.Version;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;

import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import java.util.UUID;

@Entity
@Table(name = "completions")
public class CompletionEntity {
    @Id
    private UUID id;

    @Column(name = "company_id", nullable = false)
    private UUID companyId;

    @Column(name = "work_order_id", nullable = false)
    private UUID workOrderId;

    @Column(name = "completion_date", nullable = false)
    private LocalDate completionDate;

    @JdbcTypeCode(SqlTypes.JSON)
    @Column(name = "checklist_json", nullable = false, columnDefinition = "jsonb")
    private List<Map<String, Object>> checklistJson = List.of();

    @Column(name = "checklist_passed", nullable = false)
    private boolean checklistPassed;

    @Column(columnDefinition = "TEXT")
    private String notes;

    @Column(name = "evidence_attachment_id")
    private UUID evidenceAttachmentId;

    @Column(name = "recorded_by")
    private UUID recordedBy;

    @Version
    @Column(nullable = false)
    private Long version;

    @Column(name = "created_at", nullable = false)
    private Instant createdAt = Instant.now();

    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt = Instant.now();

    public UUID getId() { return id; }
    public void setId(UUID id) { this.id = id; }
    public UUID getCompanyId() { return companyId; }
    public void setCompanyId(UUID companyId) { this.companyId = companyId; }
    public UUID getWorkOrderId() { return workOrderId; }
    public void setWorkOrderId(UUID workOrderId) { this.workOrderId = workOrderId; }
    public LocalDate getCompletionDate() { return completionDate; }
    public void setCompletionDate(LocalDate completionDate) { this.completionDate = completionDate; }
    public List<Map<String, Object>> getChecklistJson() { return checklistJson; }
    public void setChecklistJson(List<Map<String, Object>> checklistJson) { this.checklistJson = checklistJson; }
    public boolean isChecklistPassed() { return checklistPassed; }
    public void setChecklistPassed(boolean checklistPassed) { this.checklistPassed = checklistPassed; }
    public String getNotes() { return notes; }
    public void setNotes(String notes) { this.notes = notes; }
    public UUID getEvidenceAttachmentId() { return evidenceAttachmentId; }
    public void setEvidenceAttachmentId(UUID evidenceAttachmentId) { this.evidenceAttachmentId = evidenceAttachmentId; }
    public UUID getRecordedBy() { return recordedBy; }
    public void setRecordedBy(UUID recordedBy) { this.recordedBy = recordedBy; }
    public Long getVersion() { return version; }
    public void setVersion(Long version) { this.version = version; }
    public Instant getCreatedAt() { return createdAt; }
    public void setCreatedAt(Instant createdAt) { this.createdAt = createdAt; }
    public Instant getUpdatedAt() { return updatedAt; }
    public void setUpdatedAt(Instant updatedAt) { this.updatedAt = updatedAt; }
}
