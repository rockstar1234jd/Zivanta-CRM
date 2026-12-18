package com.zivanta.crm.quotation;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

import java.util.UUID;

@Entity
@Table(name = "document_sequences")
public class DocumentSequenceEntity {
    @Id
    private UUID id;

    @Column(name = "company_id", nullable = false)
    private UUID companyId;

    @Enumerated(EnumType.STRING)
    @Column(name = "doc_type", nullable = false, length = 20)
    private DocumentType docType;

    @Column(name = "financial_year", nullable = false, length = 10)
    private String financialYear;

    @Column(nullable = false, length = 30)
    private String prefix;

    @Column(name = "next_seq", nullable = false)
    private long nextSeq = 101L;

    @Column(nullable = false)
    private int padding = 3;

    public UUID getId() { return id; }
    public void setId(UUID id) { this.id = id; }
    public UUID getCompanyId() { return companyId; }
    public void setCompanyId(UUID companyId) { this.companyId = companyId; }
    public DocumentType getDocType() { return docType; }
    public void setDocType(DocumentType docType) { this.docType = docType; }
    public String getFinancialYear() { return financialYear; }
    public void setFinancialYear(String financialYear) { this.financialYear = financialYear; }
    public String getPrefix() { return prefix; }
    public void setPrefix(String prefix) { this.prefix = prefix; }
    public long getNextSeq() { return nextSeq; }
    public void setNextSeq(long nextSeq) { this.nextSeq = nextSeq; }
    public int getPadding() { return padding; }
    public void setPadding(int padding) { this.padding = padding; }
}
