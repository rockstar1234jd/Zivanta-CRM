package com.zivanta.crm.sync;

import com.zivanta.crm.common.DomainChangedEvent;
import jakarta.persistence.EntityManager;
import org.springframework.context.event.EventListener;
import org.springframework.stereotype.Component;

import java.time.Instant;
import java.util.UUID;

@Component
public class ChangeFeedListener {

    private final CompanySyncCounterRepository counterRepository;
    private final ChangeFeedRepository changeFeedRepository;
    private final EntityManager entityManager;

    public ChangeFeedListener(
            CompanySyncCounterRepository counterRepository,
            ChangeFeedRepository changeFeedRepository,
            EntityManager entityManager
    ) {
        this.counterRepository = counterRepository;
        this.changeFeedRepository = changeFeedRepository;
        this.entityManager = entityManager;
    }

    @EventListener
    public void onDomainChanged(DomainChangedEvent event) {
        entityManager.createNativeQuery(
                        "INSERT INTO company_sync_counters (company_id, last_change_seq) VALUES (:companyId, 0) ON CONFLICT (company_id) DO NOTHING")
                .setParameter("companyId", event.companyId())
                .executeUpdate();

        CompanySyncCounterEntity counter = counterRepository.findByCompanyIdForUpdate(event.companyId())
                .orElseThrow();
        long nextSeq = counter.getLastChangeSeq() + 1;
        counter.setLastChangeSeq(nextSeq);
        counterRepository.save(counter);

        ChangeFeedEntity entry = new ChangeFeedEntity();
        entry.setId(UUID.randomUUID());
        entry.setCompanyId(event.companyId());
        entry.setCompanyChangeSeq(nextSeq);
        entry.setEntityType(event.entityType());
        entry.setEntityId(event.entityId());
        entry.setOpType(event.opType());
        entry.setEntityVersion(event.entityVersion());
        entry.setPayloadJson(event.payload());
        entry.setTombstone(event.tombstone());
        entry.setOccurredAt(Instant.now());
        changeFeedRepository.save(entry);
    }
}
