package com.zivanta.crm.client;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.zivanta.crm.audit.AuditLogEntity;
import com.zivanta.crm.audit.AuditLogRepository;
import com.zivanta.crm.audit.AuditService;
import com.zivanta.crm.client.ClientDtos.AddressDto;
import com.zivanta.crm.client.ClientDtos.AddressInput;
import com.zivanta.crm.client.ClientDtos.ClientCreateRequest;
import com.zivanta.crm.client.ClientDtos.ClientDto;
import com.zivanta.crm.client.ClientDtos.ClientTimelineEventDto;
import com.zivanta.crm.client.ClientDtos.ClientUpdateRequest;
import com.zivanta.crm.client.ClientDtos.ContactDto;
import com.zivanta.crm.client.ClientDtos.ContactInput;
import com.zivanta.crm.common.ApiProblemException;
import com.zivanta.crm.common.DomainChangedEvent;
import com.zivanta.crm.common.PageResponse;
import jakarta.persistence.EntityManager;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Sort;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.UUID;

@Service
public class ClientService {

    private final ClientRepository clientRepository;
    private final ClientContactRepository contactRepository;
    private final ClientAddressRepository addressRepository;
    private final AuditService auditService;
    private final AuditLogRepository auditLogRepository;
    private final ApplicationEventPublisher eventPublisher;
    private final EntityManager entityManager;
    private final ObjectMapper objectMapper;

    public ClientService(
            ClientRepository clientRepository,
            ClientContactRepository contactRepository,
            ClientAddressRepository addressRepository,
            AuditService auditService,
            AuditLogRepository auditLogRepository,
            ApplicationEventPublisher eventPublisher,
            EntityManager entityManager,
            ObjectMapper objectMapper
    ) {
        this.clientRepository = clientRepository;
        this.contactRepository = contactRepository;
        this.addressRepository = addressRepository;
        this.auditService = auditService;
        this.auditLogRepository = auditLogRepository;
        this.eventPublisher = eventPublisher;
        this.entityManager = entityManager;
        this.objectMapper = objectMapper;
    }

    @Transactional(readOnly = true)
    public PageResponse<ClientDto> list(UUID companyId, ClientStatus status, String search, int page, int size) {
        String normalizedSearch = (search == null || search.isBlank()) ? null : search.trim().toLowerCase();
        org.springframework.data.jpa.domain.Specification<ClientEntity> spec = (root, query, cb) -> {
            List<jakarta.persistence.criteria.Predicate> predicates = new ArrayList<>();
            predicates.add(cb.equal(root.get("companyId"), companyId));
            if (status != null) {
                predicates.add(cb.equal(root.get("status"), status));
            }
            if (normalizedSearch != null) {
                String pattern = "%" + normalizedSearch + "%";
                predicates.add(cb.or(
                        cb.like(cb.lower(root.get("name")), pattern),
                        cb.like(cb.lower(cb.coalesce(root.get("gstin"), "")), pattern)
                ));
            }
            return cb.and(predicates.toArray(jakarta.persistence.criteria.Predicate[]::new));
        };
        Page<ClientEntity> result = clientRepository.findAll(
                spec,
                PageRequest.of(Math.max(page, 0), Math.min(Math.max(size, 1), 100), Sort.by(Sort.Direction.ASC, "name"))
        );
        return PageResponse.from(result.map(this::toDto));
    }

    @Transactional(readOnly = true)
    public ClientDto get(UUID companyId, UUID clientId) {
        ClientEntity client = clientRepository.findByCompanyIdAndId(companyId, clientId)
                .orElseThrow(() -> new ApiProblemException(HttpStatus.NOT_FOUND, "CLIENT_NOT_FOUND", "Client not found"));
        return toDto(client);
    }

    @Transactional(readOnly = true)
    public List<ClientTimelineEventDto> timeline(UUID companyId, UUID clientId) {
        clientRepository.findByCompanyIdAndId(companyId, clientId)
                .orElseThrow(() -> new ApiProblemException(HttpStatus.NOT_FOUND, "CLIENT_NOT_FOUND", "Client not found"));
        List<AuditLogEntity> logs = auditLogRepository.findByCompanyIdAndEntityIdOrderByCreatedAtDesc(
                companyId, clientId, PageRequest.of(0, 50));
        return logs.stream()
                .map(l -> new ClientTimelineEventDto(
                        l.getId(),
                        l.getAction(),
                        l.getEntityType(),
                        l.getActorUserId(),
                        l.getSummaryJson(),
                        l.getCreatedAt()
                ))
                .toList();
    }

    @Transactional(noRollbackFor = ApiProblemException.class)
    public ClientDto create(UUID companyId, UUID actorUserId, ClientCreateRequest request) {
        UUID clientId = request.id() != null ? request.id() : UUID.randomUUID();
        if (clientRepository.findByCompanyIdAndId(companyId, clientId).isPresent()) {
            throw new ApiProblemException(HttpStatus.CONFLICT, "CLIENT_ALREADY_EXISTS", "Client with this ID already exists");
        }

        Instant now = Instant.now();
        ClientEntity entity = new ClientEntity();
        entity.setId(clientId);
        entity.setCompanyId(companyId);
        entity.setName(request.name().trim());
        entity.setGstin(blankToNull(request.gstin()));
        entity.setStateCode(blankToNull(request.stateCode()));
        entity.setStatus(ClientStatus.ACTIVE);
        entity.setNotes(blankToNull(request.notes()));
        entity.setCreatedBy(actorUserId);
        entity.setUpdatedBy(actorUserId);
        entity.setCreatedAt(now);
        entity.setUpdatedAt(now);

        entityManager.persist(entity);
        replaceContacts(companyId, clientId, request.contacts(), now);
        replaceAddresses(companyId, clientId, request.addresses(), now);
        entityManager.flush();

        ClientDto dto = toDto(entity);
        auditService.record(companyId, actorUserId, "CLIENT_CREATED", "CLIENT", clientId, Map.of("name", entity.getName()));
        eventPublisher.publishEvent(new DomainChangedEvent(
                companyId, "CLIENT", clientId, "UPSERT", dto.version(), toMap(dto), false));
        return dto;
    }

    @Transactional(noRollbackFor = ApiProblemException.class)
    public ClientDto update(UUID companyId, UUID actorUserId, UUID clientId, ClientUpdateRequest request) {
        ClientEntity entity = clientRepository.findByCompanyIdAndId(companyId, clientId)
                .orElseThrow(() -> new ApiProblemException(HttpStatus.NOT_FOUND, "CLIENT_NOT_FOUND", "Client not found"));

        if (!Objects.equals(entity.getVersion(), request.version())) {
            throw new ApiProblemException(
                    HttpStatus.CONFLICT,
                    "VERSION_CONFLICT",
                    "Client was modified on the server",
                    Map.of("serverVersion", entity.getVersion(), "serverEntity", toDto(entity))
            );
        }

        Instant now = Instant.now();
        entity.setName(request.name().trim());
        entity.setGstin(blankToNull(request.gstin()));
        entity.setStateCode(blankToNull(request.stateCode()));
        entity.setNotes(blankToNull(request.notes()));
        entity.setUpdatedBy(actorUserId);
        entity.setUpdatedAt(now);

        if (request.contacts() != null) {
            contactRepository.deleteByCompanyIdAndClientId(companyId, clientId);
            entityManager.flush();
            replaceContacts(companyId, clientId, request.contacts(), now);
        }
        if (request.addresses() != null) {
            addressRepository.deleteByCompanyIdAndClientId(companyId, clientId);
            entityManager.flush();
            replaceAddresses(companyId, clientId, request.addresses(), now);
        }
        entityManager.flush();

        ClientDto dto = toDto(entity);
        auditService.record(companyId, actorUserId, "CLIENT_UPDATED", "CLIENT", clientId,
                Map.of("name", entity.getName(), "version", dto.version()));
        eventPublisher.publishEvent(new DomainChangedEvent(
                companyId, "CLIENT", clientId, "UPSERT", dto.version(), toMap(dto), false));
        return dto;
    }

    @Transactional(noRollbackFor = ApiProblemException.class)
    public ClientDto archive(UUID companyId, UUID actorUserId, UUID clientId, Long expectedVersion) {
        ClientEntity entity = clientRepository.findByCompanyIdAndId(companyId, clientId)
                .orElseThrow(() -> new ApiProblemException(HttpStatus.NOT_FOUND, "CLIENT_NOT_FOUND", "Client not found"));

        if (expectedVersion != null && !Objects.equals(entity.getVersion(), expectedVersion)) {
            throw new ApiProblemException(
                    HttpStatus.CONFLICT,
                    "VERSION_CONFLICT",
                    "Client was modified on the server",
                    Map.of("serverVersion", entity.getVersion(), "serverEntity", toDto(entity))
            );
        }

        if (entity.getStatus() != ClientStatus.ARCHIVED) {
            Instant now = Instant.now();
            entity.setStatus(ClientStatus.ARCHIVED);
            entity.setArchivedAt(now);
            entity.setUpdatedAt(now);
            entity.setUpdatedBy(actorUserId);
            entityManager.flush();
        }

        ClientDto dto = toDto(entity);
        auditService.record(companyId, actorUserId, "CLIENT_ARCHIVED", "CLIENT", clientId,
                Map.of("version", dto.version()));
        eventPublisher.publishEvent(new DomainChangedEvent(
                companyId, "CLIENT", clientId, "ARCHIVE", dto.version(), toMap(dto), true));
        return dto;
    }

    private void replaceContacts(UUID companyId, UUID clientId, List<ContactInput> inputs, Instant now) {
        if (inputs == null || inputs.isEmpty()) {
            return;
        }
        List<ClientContactEntity> list = new ArrayList<>();
        for (ContactInput input : inputs) {
            ClientContactEntity c = new ClientContactEntity();
            c.setId(input.id() != null ? input.id() : UUID.randomUUID());
            c.setCompanyId(companyId);
            c.setClientId(clientId);
            c.setName(input.name().trim());
            c.setDesignation(blankToNull(input.designation()));
            c.setEmail(blankToNull(input.email()));
            c.setPhone(blankToNull(input.phone()));
            c.setPrimary(input.isPrimary());
            c.setCreatedAt(now);
            c.setUpdatedAt(now);
            entityManager.persist(c);
            list.add(c);
        }
    }

    private void replaceAddresses(UUID companyId, UUID clientId, List<AddressInput> inputs, Instant now) {
        if (inputs == null || inputs.isEmpty()) {
            return;
        }
        for (AddressInput input : inputs) {
            ClientAddressEntity a = new ClientAddressEntity();
            a.setId(input.id() != null ? input.id() : UUID.randomUUID());
            a.setCompanyId(companyId);
            a.setClientId(clientId);
            a.setAddressType(input.addressType() == null || input.addressType().isBlank() ? "BOTH" : input.addressType());
            a.setLine1(input.line1().trim());
            a.setLine2(blankToNull(input.line2()));
            a.setCity(blankToNull(input.city()));
            a.setState(blankToNull(input.state()));
            a.setStateCode(blankToNull(input.stateCode()));
            a.setPincode(blankToNull(input.pincode()));
            a.setDefault(input.isDefault());
            a.setCreatedAt(now);
            a.setUpdatedAt(now);
            entityManager.persist(a);
        }
    }

    public ClientDto toDto(ClientEntity client) {
        List<ContactDto> contacts = contactRepository
                .findByCompanyIdAndClientIdAndDeletedAtIsNullOrderByPrimaryDescCreatedAtAsc(client.getCompanyId(), client.getId())
                .stream()
                .map(c -> new ContactDto(c.getId(), c.getName(), c.getDesignation(), c.getEmail(), c.getPhone(), c.isPrimary()))
                .toList();
        List<AddressDto> addresses = addressRepository
                .findByCompanyIdAndClientIdAndDeletedAtIsNullOrderByIsDefaultDescCreatedAtAsc(client.getCompanyId(), client.getId())
                .stream()
                .map(a -> new AddressDto(a.getId(), a.getAddressType(), a.getLine1(), a.getLine2(),
                        a.getCity(), a.getState(), a.getStateCode(), a.getPincode(), a.isDefault()))
                .toList();
        return new ClientDto(
                client.getId(),
                client.getCompanyId(),
                client.getName(),
                client.getGstin(),
                client.getStateCode(),
                client.getStatus(),
                client.getNotes(),
                client.getVersion() == null ? 0L : client.getVersion(),
                client.getCreatedAt(),
                client.getUpdatedAt(),
                client.getArchivedAt(),
                contacts,
                addresses
        );
    }

    private Map<String, Object> toMap(ClientDto dto) {
        return objectMapper.convertValue(dto, new TypeReference<>() {});
    }

    private String blankToNull(String val) {
        if (val == null) return null;
        String trimmed = val.trim();
        return trimmed.isEmpty() ? null : trimmed;
    }
}
