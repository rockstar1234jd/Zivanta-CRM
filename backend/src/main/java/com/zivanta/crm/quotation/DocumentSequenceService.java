package com.zivanta.crm.quotation;

import jakarta.persistence.EntityManager;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDate;
import java.util.UUID;

@Service
public class DocumentSequenceService {

    private final DocumentSequenceRepository sequenceRepository;
    private final EntityManager entityManager;

    public DocumentSequenceService(DocumentSequenceRepository sequenceRepository, EntityManager entityManager) {
        this.sequenceRepository = sequenceRepository;
        this.entityManager = entityManager;
    }

    public record AllocatedNumber(String documentNumber, String referenceCode) {}

    public static String resolveFinancialYear(LocalDate date, int fyStartMonth) {
        int startYear = date.getMonthValue() >= fyStartMonth ? date.getYear() : date.getYear() - 1;
        int endYear = startYear + 1;
        return String.format("%02d-%02d", startYear % 100, endYear % 100);
    }

    @Transactional
    public AllocatedNumber allocate(UUID companyId, DocumentType docType, LocalDate docDate, int fyStartMonth) {
        String fy = resolveFinancialYear(docDate, fyStartMonth);
        String defaultPrefix = switch (docType) {
            case QUOTATION -> "ZTSS";
            case WORK_ORDER -> "ZTSS/WO";
            case INVOICE -> "ZTSS/INV";
            case LEAD -> "ZTSS/LD";
            case PURCHASE -> "ZTSS/PUR";
            case EXPENSE -> "ZTSS/EXP";
        };

        entityManager.createNativeQuery("""
                        INSERT INTO document_sequences (id, company_id, doc_type, financial_year, prefix, next_seq, padding)
                        VALUES (:id, :companyId, :docType, :fy, :prefix, 101, 3)
                        ON CONFLICT (company_id, doc_type, financial_year) DO NOTHING
                        """)
                .setParameter("id", UUID.randomUUID())
                .setParameter("companyId", companyId)
                .setParameter("docType", docType.name())
                .setParameter("fy", fy)
                .setParameter("prefix", defaultPrefix)
                .executeUpdate();

        DocumentSequenceEntity seq = sequenceRepository.findForUpdate(companyId, docType, fy)
                .orElseThrow();

        long current = seq.getNextSeq();
        seq.setNextSeq(current + 1);
        sequenceRepository.save(seq);

        String formattedSeq = String.format("%0" + seq.getPadding() + "d", current);
        String docNumber = seq.getPrefix() + "/" + fy + "/" + formattedSeq;
        String refCode = docType == DocumentType.QUOTATION
                ? seq.getPrefix() + "/IC/" + fy + "/" + formattedSeq
                : null;
        return new AllocatedNumber(docNumber, refCode);
    }
}
