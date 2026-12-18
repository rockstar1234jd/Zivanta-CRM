package com.zivanta.crm.sync;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

import java.util.UUID;

@Entity
@Table(name = "company_sync_counters")
public class CompanySyncCounterEntity {
    @Id
    @Column(name = "company_id")
    private UUID companyId;

    @Column(name = "last_change_seq", nullable = false)
    private long lastChangeSeq;

    public UUID getCompanyId() { return companyId; }
    public void setCompanyId(UUID companyId) { this.companyId = companyId; }
    public long getLastChangeSeq() { return lastChangeSeq; }
    public void setLastChangeSeq(long lastChangeSeq) { this.lastChangeSeq = lastChangeSeq; }
}
