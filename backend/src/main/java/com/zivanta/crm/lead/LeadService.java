package com.zivanta.crm.lead;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.zivanta.crm.audit.AuditService;
import com.zivanta.crm.client.ClientDtos.ClientCreateRequest;
import com.zivanta.crm.client.ClientDtos.ClientDto;
import com.zivanta.crm.client.ClientDtos.ContactInput;
import com.zivanta.crm.client.ClientEntity;
import com.zivanta.crm.client.ClientRepository;
import com.zivanta.crm.client.ClientService;
import com.zivanta.crm.common.ApiProblemException;
import com.zivanta.crm.common.DomainChangedEvent;
import com.zivanta.crm.company.CompanySettingsEntity;
import com.zivanta.crm.company.CompanySettingsRepository;
import com.zivanta.crm.lead.LeadDtos.LeadActivityCreateRequest;
import com.zivanta.crm.lead.LeadDtos.LeadActivityDto;
import com.zivanta.crm.lead.LeadDtos.LeadCreateRequest;
import com.zivanta.crm.lead.LeadDtos.LeadDto;
import com.zivanta.crm.lead.LeadDtos.LeadUpdateRequest;
import com.zivanta.crm.quotation.DocumentSequenceService;
import com.zivanta.crm.quotation.DocumentType;
import jakarta.persistence.EntityManager;
import jakarta.persistence.criteria.Predicate;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.data.domain.Sort;
import org.springframework.data.jpa.domain.Specification;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.UUID;

@Service
public class LeadService {

    private static final ZoneId IST = ZoneId.of("Asia/Kolkata");

    private final LeadRepository leadRepository;
    private final LeadActivityRepository activityRepository;
    private final ClientRepository clientRepository;
    private final ClientService clientService;
    private final CompanySettingsRepository settingsRepository;
    private final DocumentSequenceService sequenceService;
    private final AuditService auditService;
    private final ApplicationEventPublisher eventPublisher;
    private final EntityManager entityManager;
    private final ObjectMapper objectMapper;

    public LeadService(
            LeadRepository leadRepository,
            LeadActivityRepository activityRepository,
            ClientRepository clientRepository,
            ClientService clientService,
            CompanySettingsRepository settingsRepository,
            DocumentSequenceService sequenceService,
            AuditService auditService,
            ApplicationEventPublisher eventPublisher,
            EntityManager entityManager,
            ObjectMapper objectMapper
    ) {
        this.leadRepository = leadRepository;
        this.activityRepository = activityRepository;
        this.clientRepository = clientRepository;
        this.clientService = clientService;
        this.settingsRepository = settingsRepository;
        this.sequenceService = sequenceService;
        this.auditService = auditService;
        this.eventPublisher = eventPublisher;
        this.entityManager = entityManager;
        this.objectMapper = objectMapper;
    }

    @Transactional(readOnly = true)
    public List<LeadDto> list(UUID companyId, LeadStage stage, LeadSource source, String search) {
        String normalized = blankToNull(search);
        Specification<LeadEntity> spec = (root, q, cb) -> {
            List<Predicate> p = new ArrayList<>();
            p.add(cb.equal(root.get("companyId"), companyId));
            if (stage != null) p.add(cb.equal(root.get("stage"), stage));
            if (source != null) p.add(cb.equal(root.get("source"), source));
            if (normalized != null) {
                String pat = "%" + normalized.toLowerCase() + "%";
                p.add(cb.or(
                        cb.like(cb.lower(root.get("leadNumber")), pat),
                        cb.like(cb.lower(root.get("title")), pat),
                        cb.like(cb.lower(root.get("contactName")), pat),
                        cb.like(cb.lower(root.get("companyName")), pat)
                ));
            }
            return cb.and(p.toArray(Predicate[]::new));
        };
        return leadRepository.findAll(spec, Sort.by(Sort.Direction.DESC, "updatedAt"))
                .stream()
                .map(this::toDto)
                .toList();
    }

    @Transactional(readOnly = true)
    public LeadDto get(UUID companyId, UUID id) {
        return toDto(findLead(companyId, id));
    }

    @Transactional(noRollbackFor = ApiProblemException.class)
    public LeadDto create(UUID companyId, UUID actorUserId, LeadCreateRequest req) {
        UUID leadId = req.id() != null ? req.id() : UUID.randomUUID();
        if (leadRepository.findByCompanyIdAndId(companyId, leadId).isPresent()) {
            throw new ApiProblemException(HttpStatus.CONFLICT, "LEAD_ALREADY_EXISTS", "Lead already exists");
        }
        LeadSource src = req.source() != null ? req.source() : LeadSource.DIRECT;
        String extRef = blankToNull(req.externalRef());
        if (extRef != null) {
            Optional<LeadEntity> dup = leadRepository.findByCompanyIdAndSourceAndExternalRef(companyId, src, extRef);
            if (dup.isPresent()) {
                return toDto(dup.get());
            }
        }

        if (req.clientId() != null) {
            clientRepository.findByCompanyIdAndId(companyId, req.clientId())
                    .orElseThrow(() -> new ApiProblemException(HttpStatus.NOT_FOUND, "CLIENT_NOT_FOUND", "Client not found"));
        }

        CompanySettingsEntity settings = settingsRepository.findById(companyId).orElse(null);
        int fyMonth = settings != null ? settings.getFyStartMonth() : 4;
        String leadNumber = sequenceService.allocate(companyId, DocumentType.LEAD, LocalDate.now(IST), fyMonth)
                .documentNumber();

        Instant now = Instant.now();
        LeadEntity entity = new LeadEntity();
        entity.setId(leadId);
        entity.setCompanyId(companyId);
        entity.setLeadNumber(leadNumber);
        entity.setTitle(req.title().trim());
        entity.setCompanyName(blankToNull(req.companyName()));
        entity.setContactName(req.contactName().trim());
        entity.setContactPhone(blankToNull(req.contactPhone()));
        entity.setContactEmail(blankToNull(req.contactEmail()));
        entity.setSource(src);
        LeadStage initialStage = req.stage() != null ? req.stage() : LeadStage.NEW_LEAD;
        if (initialStage == LeadStage.CLOSED_LOST) {
            throw new ApiProblemException(HttpStatus.BAD_REQUEST, "LOST_REASON_REQUIRED",
                    "New leads cannot start as CLOSED_LOST without a lost reason");
        }
        entity.setStage(initialStage);
        entity.setClientId(req.clientId());
        entity.setNextFollowUpAt(req.nextFollowUpAt());
        entity.setEstimatedValueInr(req.estimatedValueInr());
        entity.setNotes(blankToNull(req.notes()));
        entity.setOwnerUserId(actorUserId);
        entity.setExternalRef(extRef);
        entity.setCreatedAt(now);
        entity.setUpdatedAt(now);

        entityManager.persist(entity);
        entityManager.flush();

        LeadDto dto = toDto(entity);
        auditService.record(companyId, actorUserId, "LEAD_CREATED", "LEAD", leadId,
                Map.of("leadNumber", leadNumber, "source", src.name(), "title", entity.getTitle()));
        eventPublisher.publishEvent(new DomainChangedEvent(
                companyId, "LEAD", leadId, "UPSERT", dto.version(), toMap(dto), false));
        return dto;
    }

    @Transactional(noRollbackFor = ApiProblemException.class)
    public LeadDto update(UUID companyId, UUID actorUserId, UUID id, LeadUpdateRequest req) {
        LeadEntity lead = findLeadForUpdate(companyId, id);
        if (!Objects.equals(lead.getVersion(), req.version())) {
            throw new ApiProblemException(HttpStatus.CONFLICT, "VERSION_CONFLICT",
                    "Lead was modified on the server",
                    Map.of("serverVersion", lead.getVersion(), "serverEntity", toDto(lead)));
        }

        if (req.stage() != null) {
            if (req.stage() == LeadStage.CLOSED_LOST) {
                String reason = blankToNull(req.lostReason() != null ? req.lostReason() : lead.getLostReason());
                if (reason == null) {
                    throw new ApiProblemException(HttpStatus.BAD_REQUEST, "LOST_REASON_REQUIRED",
                            "Marking a deal Closed Lost requires recording a reason");
                }
                lead.setLostReason(reason);
            }
            lead.setStage(req.stage());
        }
        if (req.title() != null) lead.setTitle(req.title().trim());
        if (req.companyName() != null) lead.setCompanyName(blankToNull(req.companyName()));
        if (req.contactName() != null) lead.setContactName(req.contactName().trim());
        if (req.contactPhone() != null) lead.setContactPhone(blankToNull(req.contactPhone()));
        if (req.contactEmail() != null) lead.setContactEmail(blankToNull(req.contactEmail()));
        if (req.source() != null) lead.setSource(req.source());
        if (req.clientId() != null) {
            clientRepository.findByCompanyIdAndId(companyId, req.clientId())
                    .orElseThrow(() -> new ApiProblemException(HttpStatus.NOT_FOUND, "CLIENT_NOT_FOUND", "Client not found"));
            lead.setClientId(req.clientId());
        }
        if (req.quotationId() != null) lead.setQuotationId(req.quotationId());
        if (req.workOrderId() != null) lead.setWorkOrderId(req.workOrderId());
        if (req.lostReason() != null) lead.setLostReason(blankToNull(req.lostReason()));
        if (req.nextFollowUpAt() != null) lead.setNextFollowUpAt(req.nextFollowUpAt());
        if (req.estimatedValueInr() != null) lead.setEstimatedValueInr(req.estimatedValueInr());
        if (req.notes() != null) lead.setNotes(blankToNull(req.notes()));
        lead.setUpdatedAt(Instant.now());

        entityManager.flush();

        LeadDto dto = toDto(lead);
        auditService.record(companyId, actorUserId, "LEAD_UPDATED", "LEAD", id,
                Map.of("stage", lead.getStage().name(), "version", dto.version()));
        eventPublisher.publishEvent(new DomainChangedEvent(
                companyId, "LEAD", id, "UPSERT", dto.version(), toMap(dto), false));
        return dto;
    }

    @Transactional
    public LeadDto addActivity(UUID companyId, UUID actorUserId, UUID leadId, LeadActivityCreateRequest req) {
        LeadEntity lead = findLeadForUpdate(companyId, leadId);
        Instant now = Instant.now();

        LeadActivityEntity act = new LeadActivityEntity();
        act.setId(UUID.randomUUID());
        act.setCompanyId(companyId);
        act.setLeadId(leadId);
        act.setActivityType(req.activityType());
        act.setChannel(req.channel() != null ? req.channel() : defaultChannelFor(req.activityType()));
        act.setSubject(req.subject().trim());
        act.setNotes(blankToNull(req.notes()));
        act.setScheduledAt(req.scheduledAt());
        act.setMeetingLocation(blankToNull(req.meetingLocation()));
        act.setCompletedAt(Boolean.TRUE.equals(req.completedNow()) || req.scheduledAt() == null ? now : null);
        act.setCreatedBy(actorUserId);
        act.setCreatedAt(now);
        activityRepository.save(act);

        // Auto-progress stage cleanly when logging first outreach or scheduling a meeting
        if (req.activityType() == LeadActivityType.MEETING
                && (lead.getStage() == LeadStage.NEW_LEAD || lead.getStage() == LeadStage.CONTACTED)) {
            lead.setStage(LeadStage.MEETING_SCHEDULED);
        } else if ((req.activityType() == LeadActivityType.CALL
                || req.activityType() == LeadActivityType.EMAIL
                || req.activityType() == LeadActivityType.WHATSAPP)
                && lead.getStage() == LeadStage.NEW_LEAD) {
            lead.setStage(LeadStage.CONTACTED);
        }
        if (req.activityType() == LeadActivityType.FOLLOW_UP && req.scheduledAt() != null) {
            lead.setNextFollowUpAt(req.scheduledAt());
            if (lead.getStage() == LeadStage.QUOTATION_SENT) {
                lead.setStage(LeadStage.NEGOTIATION);
            }
        }
        lead.setUpdatedAt(now);
        entityManager.flush();

        LeadDto dto = toDto(lead);
        auditService.record(companyId, actorUserId, "LEAD_ACTIVITY_LOGGED", "LEAD", leadId,
                Map.of("type", req.activityType().name(), "channel", act.getChannel().name(), "stage", lead.getStage().name()));
        eventPublisher.publishEvent(new DomainChangedEvent(
                companyId, "LEAD", leadId, "UPSERT", dto.version(), toMap(dto), false));
        return dto;
    }

    @Transactional
    public LeadDto promoteToClient(UUID companyId, UUID actorUserId, UUID leadId) {
        LeadEntity lead = findLeadForUpdate(companyId, leadId);
        if (lead.getClientId() != null) {
            return toDto(lead);
        }

        String clientName = lead.getCompanyName() != null && !lead.getCompanyName().isBlank()
                ? lead.getCompanyName()
                : lead.getContactName();

        ClientDto createdClient = clientService.create(companyId, actorUserId, new ClientCreateRequest(
                null,
                clientName,
                null,
                null,
                "Promoted from Lead " + lead.getLeadNumber(),
                List.of(new ContactInput(
                        null,
                        lead.getContactName(),
                        "Primary Contact",
                        lead.getContactEmail(),
                        lead.getContactPhone(),
                        true
                )),
                List.of()
        ));

        lead.setClientId(createdClient.id());
        lead.setUpdatedAt(Instant.now());
        entityManager.flush();

        LeadDto dto = toDto(lead);
        auditService.record(companyId, actorUserId, "LEAD_PROMOTED_TO_CLIENT", "LEAD", leadId,
                Map.of("clientId", createdClient.id().toString(), "clientName", createdClient.name()));
        eventPublisher.publishEvent(new DomainChangedEvent(
                companyId, "LEAD", leadId, "UPSERT", dto.version(), toMap(dto), false));
        return dto;
    }

    public LeadEntity findLead(UUID companyId, UUID id) {
        return leadRepository.findByCompanyIdAndId(companyId, id)
                .orElseThrow(() -> new ApiProblemException(HttpStatus.NOT_FOUND, "LEAD_NOT_FOUND", "Lead not found"));
    }

    public LeadEntity findLeadForUpdate(UUID companyId, UUID id) {
        return leadRepository.findByCompanyIdAndIdForUpdate(companyId, id)
                .orElseThrow(() -> new ApiProblemException(HttpStatus.NOT_FOUND, "LEAD_NOT_FOUND", "Lead not found"));
    }

    public LeadDto toDto(LeadEntity l) {
        String clientName = l.getClientId() == null ? null : clientRepository
                .findByCompanyIdAndId(l.getCompanyId(), l.getClientId())
                .map(ClientEntity::getName).orElse(null);

        List<LeadActivityDto> acts = activityRepository
                .findByCompanyIdAndLeadIdOrderByCreatedAtDesc(l.getCompanyId(), l.getId())
                .stream()
                .map(a -> new LeadActivityDto(
                        a.getId(), a.getLeadId(), a.getActivityType(), a.getChannel(),
                        a.getSubject(), a.getNotes(), a.getScheduledAt(), a.getMeetingLocation(),
                        a.getCompletedAt(), a.getCreatedBy(), a.getCreatedAt()))
                .toList();

        return new LeadDto(
                l.getId(), l.getCompanyId(), l.getLeadNumber(), l.getTitle(),
                l.getCompanyName(), l.getContactName(), l.getContactPhone(), l.getContactEmail(),
                l.getSource(), l.getStage(), l.getClientId(), clientName,
                l.getQuotationId(), l.getWorkOrderId(), l.getLostReason(),
                l.getNextFollowUpAt(), l.getEstimatedValueInr(), l.getNotes(),
                l.getOwnerUserId(), l.getExternalRef(),
                l.getVersion() == null ? 0L : l.getVersion(),
                l.getCreatedAt(), l.getUpdatedAt(), acts
        );
    }

    public Map<String, Object> toMap(LeadDto dto) {
        return objectMapper.convertValue(dto, new TypeReference<>() {});
    }

    private LeadActivityChannel defaultChannelFor(LeadActivityType t) {
        return switch (t) {
            case WHATSAPP -> LeadActivityChannel.WHATSAPP;
            case EMAIL -> LeadActivityChannel.GMAIL;
            case CALL -> LeadActivityChannel.PHONE;
            case MEETING -> LeadActivityChannel.IN_PERSON;
            default -> LeadActivityChannel.DIRECT;
        };
    }

    private String blankToNull(String s) {
        if (s == null) return null;
        String t = s.trim();
        return t.isEmpty() ? null : t;
    }
}
