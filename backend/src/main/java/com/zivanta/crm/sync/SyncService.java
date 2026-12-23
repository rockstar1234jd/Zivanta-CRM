package com.zivanta.crm.sync;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.SerializationFeature;
import com.zivanta.crm.audit.AuditService;
import com.zivanta.crm.billing.BillingDtos.CreateInvoiceDraftRequest;
import com.zivanta.crm.billing.BillingDtos.InvoiceDto;
import com.zivanta.crm.billing.BillingDtos.UpdateInvoiceDraftRequest;
import com.zivanta.crm.billing.BillingService;
import com.zivanta.crm.client.ClientDtos.ClientCreateRequest;
import com.zivanta.crm.client.ClientDtos.ClientDto;
import com.zivanta.crm.client.ClientDtos.ClientUpdateRequest;
import com.zivanta.crm.client.ClientService;
import com.zivanta.crm.common.ApiProblemException;
import com.zivanta.crm.completion.CompletionDtos.CompletionDto;
import com.zivanta.crm.completion.CompletionDtos.CreateCompletionRequest;
import com.zivanta.crm.completion.CompletionService;
import com.zivanta.crm.lead.LeadDtos.LeadCreateRequest;
import com.zivanta.crm.lead.LeadDtos.LeadDto;
import com.zivanta.crm.lead.LeadDtos.LeadUpdateRequest;
import com.zivanta.crm.lead.LeadService;
import com.zivanta.crm.payment.PaymentDtos.PaymentDto;
import com.zivanta.crm.payment.PaymentDtos.RecordPaymentRequest;
import com.zivanta.crm.payment.PaymentService;
import com.zivanta.crm.quotation.QuotationDtos.QuotationDraftRequest;
import com.zivanta.crm.quotation.QuotationDtos.QuotationDto;
import com.zivanta.crm.quotation.QuotationDtos.QuotationUpdateRequest;
import com.zivanta.crm.quotation.QuotationService;
import com.zivanta.crm.scheduling.ScheduleDtos.ScheduleCreateRequest;
import com.zivanta.crm.scheduling.ScheduleDtos.ScheduleDto;
import com.zivanta.crm.scheduling.ScheduleDtos.ScheduleUpdateRequest;
import com.zivanta.crm.scheduling.ScheduleService;
import com.zivanta.crm.sync.SyncDtos.ChangeFeedItemDto;
import com.zivanta.crm.sync.SyncDtos.SyncOperationRequest;
import com.zivanta.crm.sync.SyncDtos.SyncOperationResult;
import com.zivanta.crm.sync.SyncDtos.SyncPullResponse;
import com.zivanta.crm.sync.SyncDtos.SyncPushRequest;
import com.zivanta.crm.sync.SyncDtos.SyncPushResponse;
import com.zivanta.crm.sync.SyncDtos.SyncStatusResponse;
import com.zivanta.crm.workorder.WorkOrderDtos.UpdateWorkOrderRequest;
import com.zivanta.crm.workorder.WorkOrderDtos.WorkOrderDto;
import com.zivanta.crm.workorder.WorkOrderService;
import jakarta.validation.ConstraintViolation;
import jakarta.validation.Validator;
import org.springframework.data.domain.PageRequest;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.Instant;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HexFormat;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.TreeMap;
import java.util.UUID;

@Service
public class SyncService {

    private final SyncOperationRepository syncOperationRepository;
    private final ChangeFeedRepository changeFeedRepository;
    private final ClientService clientService;
    private final QuotationService quotationService;
    private final WorkOrderService workOrderService;
    private final ScheduleService scheduleService;
    private final CompletionService completionService;
    private final BillingService billingService;
    private final PaymentService paymentService;
    private final LeadService leadService;
    private final AuditService auditService;
    private final Validator validator;
    private final ObjectMapper canonicalMapper;
    private final TransactionTemplate requiresNewTx;

    public SyncService(
            SyncOperationRepository syncOperationRepository,
            ChangeFeedRepository changeFeedRepository,
            ClientService clientService,
            QuotationService quotationService,
            WorkOrderService workOrderService,
            ScheduleService scheduleService,
            CompletionService completionService,
            BillingService billingService,
            PaymentService paymentService,
            LeadService leadService,
            AuditService auditService,
            Validator validator,
            ObjectMapper objectMapper,
            PlatformTransactionManager transactionManager
    ) {
        this.syncOperationRepository = syncOperationRepository;
        this.changeFeedRepository = changeFeedRepository;
        this.clientService = clientService;
        this.quotationService = quotationService;
        this.workOrderService = workOrderService;
        this.scheduleService = scheduleService;
        this.completionService = completionService;
        this.billingService = billingService;
        this.paymentService = paymentService;
        this.leadService = leadService;
        this.auditService = auditService;
        this.validator = validator;
        this.canonicalMapper = objectMapper.copy().configure(SerializationFeature.ORDER_MAP_ENTRIES_BY_KEYS, true);
        this.requiresNewTx = new TransactionTemplate(transactionManager);
        this.requiresNewTx.setPropagationBehavior(TransactionDefinition.PROPAGATION_REQUIRES_NEW);
    }

    public SyncPushResponse push(UUID companyId, UUID userId, Set<String> roleCodes, SyncPushRequest request) {
        List<SyncOperationResult> results = new ArrayList<>();
        Map<UUID, String> batchOutcomes = new HashMap<>();

        for (SyncOperationRequest op : request.operations()) {
            if (hasFailedDependency(op, batchOutcomes)) {
                SyncOperationResult skipped = new SyncOperationResult(
                        op.operationId(), op.entityType(), op.entityId(),
                        "FAILED_DEPENDENCY", false, null, null,
                        "DEPENDENCY_FAILED", "Dependent operation did not succeed"
                );
                results.add(skipped);
                batchOutcomes.put(op.operationId(), skipped.status());
                continue;
            }

            SyncOperationResult result = requiresNewTx.execute(status -> processSingleOperation(
                    companyId, userId, roleCodes, request.deviceId(), op, status));
            results.add(result);
            if (result != null) {
                batchOutcomes.put(op.operationId(), result.status());
            }
        }

        long latestCursor = changeFeedRepository.findLatestSeq(companyId);
        return new SyncPushResponse(results, latestCursor, Instant.now());
    }

    @Transactional(readOnly = true)
    public SyncPullResponse pull(UUID companyId, long cursor, int limit) {
        int clamped = Math.min(Math.max(limit, 1), 200);
        List<ChangeFeedEntity> rows = changeFeedRepository
                .findByCompanyIdAndCompanyChangeSeqGreaterThanOrderByCompanyChangeSeqAsc(
                        companyId, Math.max(cursor, 0L), PageRequest.of(0, clamped + 1));

        boolean hasMore = rows.size() > clamped;
        List<ChangeFeedEntity> pageRows = hasMore ? rows.subList(0, clamped) : rows;
        List<ChangeFeedItemDto> items = pageRows.stream()
                .map(r -> new ChangeFeedItemDto(
                        r.getCompanyChangeSeq(),
                        r.getEntityType(),
                        r.getEntityId(),
                        r.getOpType(),
                        r.getEntityVersion(),
                        r.isTombstone(),
                        r.getPayloadJson(),
                        r.getOccurredAt()
                ))
                .toList();

        long nextCursor = pageRows.isEmpty() ? cursor : pageRows.get(pageRows.size() - 1).getCompanyChangeSeq();
        return new SyncPullResponse(items, cursor, nextCursor, hasMore, Instant.now());
    }

    @Transactional(readOnly = true)
    public SyncStatusResponse status(UUID companyId) {
        long latestCursor = changeFeedRepository.findLatestSeq(companyId);
        return new SyncStatusResponse(true, companyId, latestCursor, Instant.now());
    }

    private boolean hasFailedDependency(SyncOperationRequest op, Map<UUID, String> batchOutcomes) {
        if (op.dependsOn() == null || op.dependsOn().isEmpty()) {
            return false;
        }
        for (UUID depId : op.dependsOn()) {
            String outcome = batchOutcomes.get(depId);
            if (outcome != null && !"APPLIED".equals(outcome)) {
                return true;
            }
        }
        return false;
    }

    private SyncOperationResult processSingleOperation(
            UUID companyId,
            UUID userId,
            Set<String> roleCodes,
            String deviceId,
            SyncOperationRequest op,
            org.springframework.transaction.TransactionStatus txStatus
    ) {
        String payloadSha = computeSha256(op);
        Optional<SyncOperationEntity> existing = syncOperationRepository
                .findByCompanyIdAndOperationId(companyId, op.operationId());

        if (existing.isPresent()) {
            SyncOperationEntity saved = existing.get();
            if (!saved.getPayloadSha256().equals(payloadSha)) {
                return new SyncOperationResult(
                        op.operationId(), op.entityType(), op.entityId(),
                        "REJECTED", false, null, null,
                        "IDEMPOTENCY_KEY_REUSE", "Operation ID already used with a different payload"
                );
            }
            SyncOperationResult cached = canonicalMapper.convertValue(saved.getResponseJson(), SyncOperationResult.class);
            return new SyncOperationResult(
                    cached.operationId(), cached.entityType(), cached.entityId(),
                    cached.status(), true, cached.serverVersion(), cached.canonicalEntity(),
                    cached.errorCode(), cached.errorMessage()
            );
        }

        String entityType = op.entityType().toUpperCase();
        String action = op.action().toUpperCase();
        if (!Set.of("LEAD", "CLIENT", "QUOTATION", "WORK_ORDER", "SCHEDULE", "COMPLETION", "INVOICE", "PAYMENT").contains(entityType)) {
            return new SyncOperationResult(
                    op.operationId(), op.entityType(), op.entityId(),
                    "REJECTED", false, null, null,
                    "UNSUPPORTED_ENTITY", "Entity type is not supported by sync endpoint: " + op.entityType()
            );
        }

        if (!hasRolePermission(roleCodes, entityType, action)) {
            return new SyncOperationResult(
                    op.operationId(), op.entityType(), op.entityId(),
                    "FORBIDDEN", false, null, null,
                    "FORBIDDEN", "User role does not have permission to mutate " + entityType
            );
        }

        try {
            SyncOperationResult result = switch (entityType) {
                case "LEAD" -> {
                    LeadDto applied = executeLeadAction(companyId, userId, op);
                    yield new SyncOperationResult(
                            op.operationId(), "LEAD", applied.id(),
                            "APPLIED", false, applied.version(), applied, null, null);
                }
                case "CLIENT" -> {
                    ClientDto applied = executeClientAction(companyId, userId, op);
                    yield new SyncOperationResult(
                            op.operationId(), "CLIENT", applied.id(),
                            "APPLIED", false, applied.version(), applied, null, null);
                }
                case "QUOTATION" -> {
                    QuotationDto applied = executeQuotationAction(companyId, userId, op);
                    yield new SyncOperationResult(
                            op.operationId(), "QUOTATION", applied.id(),
                            "APPLIED", false, applied.version(), applied, null, null);
                }
                case "WORK_ORDER" -> {
                    WorkOrderDto applied = executeWorkOrderAction(companyId, userId, op);
                    yield new SyncOperationResult(
                            op.operationId(), "WORK_ORDER", applied.id(),
                            "APPLIED", false, applied.version(), applied, null, null);
                }
                case "SCHEDULE" -> {
                    ScheduleDto applied = executeScheduleAction(companyId, userId, op);
                    yield new SyncOperationResult(
                            op.operationId(), "SCHEDULE", applied.id(),
                            "APPLIED", false, applied.version(), applied, null, null);
                }
                case "COMPLETION" -> {
                    CompletionDto applied = executeCompletionAction(companyId, userId, op);
                    yield new SyncOperationResult(
                            op.operationId(), "COMPLETION", applied.id(),
                            "APPLIED", false, applied.version(), applied, null, null);
                }
                case "INVOICE" -> {
                    InvoiceDto applied = executeInvoiceAction(companyId, userId, op);
                    yield new SyncOperationResult(
                            op.operationId(), "INVOICE", applied.id(),
                            "APPLIED", false, applied.version(), applied, null, null);
                }
                case "PAYMENT" -> {
                    PaymentDto applied = executePaymentAction(companyId, userId, op);
                    yield new SyncOperationResult(
                            op.operationId(), "PAYMENT", applied.id(),
                            "APPLIED", false, applied.version(), applied, null, null);
                }
                default -> throw new ApiProblemException(org.springframework.http.HttpStatus.BAD_REQUEST,
                        "UNSUPPORTED_ENTITY", "Entity type is not supported: " + op.entityType());
            };
            persistIdempotencyRecord(companyId, userId, deviceId, op, payloadSha, result);
            return result;
        } catch (ApiProblemException ex) {
            txStatus.setRollbackOnly();
            if ("VERSION_CONFLICT".equals(ex.getCode())
                    || "CLIENT_ALREADY_EXISTS".equals(ex.getCode())
                    || "QUOTATION_ALREADY_EXISTS".equals(ex.getCode())
                    || "QUOTATION_NOT_EDITABLE".equals(ex.getCode())
                    || "SCHEDULE_ALREADY_EXISTS".equals(ex.getCode())
                    || "COMPLETION_ALREADY_EXISTS".equals(ex.getCode())
                    || "INVOICE_ALREADY_EXISTS".equals(ex.getCode())
                    || "ACTIVE_INVOICE_EXISTS".equals(ex.getCode())
                    || "INVOICE_NOT_EDITABLE".equals(ex.getCode())
                    || "PAYMENT_ALREADY_EXISTS".equals(ex.getCode())
                    || "LEAD_ALREADY_EXISTS".equals(ex.getCode())
                    || "INVALID_TRANSITION".equals(ex.getCode())) {
                Object serverEntity = ex.getProperties().get("serverEntity");
                Long serverVersion = ex.getProperties().get("serverVersion") instanceof Number n ? n.longValue() : null;
                if (serverEntity == null) {
                    try {
                        switch (entityType) {
                            case "LEAD" -> {
                                LeadDto current = leadService.get(companyId, op.entityId());
                                serverEntity = current;
                                serverVersion = current.version();
                            }
                            case "CLIENT" -> {
                                ClientDto current = clientService.get(companyId, op.entityId());
                                serverEntity = current;
                                serverVersion = current.version();
                            }
                            case "QUOTATION" -> {
                                QuotationDto current = quotationService.get(companyId, op.entityId());
                                serverEntity = current;
                                serverVersion = current.version();
                            }
                            case "WORK_ORDER" -> {
                                WorkOrderDto current = workOrderService.get(companyId, op.entityId());
                                serverEntity = current;
                                serverVersion = current.version();
                            }
                            case "SCHEDULE" -> {
                                ScheduleDto current = scheduleService.get(companyId, op.entityId());
                                serverEntity = current;
                                serverVersion = current.version();
                            }
                            case "INVOICE" -> {
                                InvoiceDto current = billingService.get(companyId, op.entityId());
                                serverEntity = current;
                                serverVersion = current.version();
                            }
                            case "PAYMENT" -> {
                                PaymentDto current = paymentService.get(companyId, op.entityId());
                                serverEntity = current;
                                serverVersion = current.version();
                            }
                            default -> {}
                        }
                    } catch (Exception ignored) {}
                }
                return new SyncOperationResult(
                        op.operationId(), op.entityType(), op.entityId(),
                        "CONFLICT", false, serverVersion, serverEntity,
                        ex.getCode(), ex.getMessage()
                );
            }
            return new SyncOperationResult(
                    op.operationId(), op.entityType(), op.entityId(),
                    "REJECTED", false, null, null,
                    ex.getCode(), ex.getMessage()
            );
        }
    }

    private ClientDto executeClientAction(UUID companyId, UUID userId, SyncOperationRequest op) {
        String action = op.action().toUpperCase();
        return switch (action) {
            case "CREATE" -> {
                Map<String, Object> raw = new LinkedHashMap<>(op.payload());
                raw.put("id", op.entityId());
                ClientCreateRequest req = canonicalMapper.convertValue(raw, ClientCreateRequest.class);
                validateBean(req);
                yield clientService.create(companyId, userId, req);
            }
            case "UPDATE", "RESOLVE_CONFLICT" -> {
                if (op.baseVersion() == null) {
                    throw new ApiProblemException(org.springframework.http.HttpStatus.BAD_REQUEST,
                            "MISSING_BASE_VERSION", "baseVersion is required for update operations");
                }
                Map<String, Object> raw = new LinkedHashMap<>(op.payload());
                raw.put("version", op.baseVersion());
                ClientUpdateRequest req = canonicalMapper.convertValue(raw, ClientUpdateRequest.class);
                validateBean(req);
                ClientDto dto = clientService.update(companyId, userId, op.entityId(), req);
                if ("RESOLVE_CONFLICT".equals(action)) {
                    auditService.record(companyId, userId, "SYNC_CONFLICT_RESOLVED", "CLIENT", op.entityId(),
                            Map.of("operationId", op.operationId().toString(), "resolvedVersion", dto.version()));
                }
                yield dto;
            }
            case "ARCHIVE" -> clientService.archive(companyId, userId, op.entityId(), op.baseVersion());
            default -> throw new ApiProblemException(org.springframework.http.HttpStatus.BAD_REQUEST,
                    "UNSUPPORTED_ACTION", "Unsupported sync action: " + op.action());
        };
    }

    private QuotationDto executeQuotationAction(UUID companyId, UUID userId, SyncOperationRequest op) {
        String action = op.action().toUpperCase();
        return switch (action) {
            case "CREATE" -> {
                Map<String, Object> raw = new LinkedHashMap<>(op.payload());
                raw.put("id", op.entityId());
                QuotationDraftRequest req = canonicalMapper.convertValue(raw, QuotationDraftRequest.class);
                validateBean(req);
                yield quotationService.createDraft(companyId, userId, req);
            }
            case "UPDATE", "RESOLVE_CONFLICT" -> {
                if (op.baseVersion() == null) {
                    throw new ApiProblemException(org.springframework.http.HttpStatus.BAD_REQUEST,
                            "MISSING_BASE_VERSION", "baseVersion is required for update operations");
                }
                Map<String, Object> raw = new LinkedHashMap<>(op.payload());
                raw.put("version", op.baseVersion());
                QuotationUpdateRequest req = canonicalMapper.convertValue(raw, QuotationUpdateRequest.class);
                validateBean(req);
                QuotationDto dto = quotationService.updateDraft(companyId, userId, op.entityId(), req);
                if ("RESOLVE_CONFLICT".equals(action)) {
                    auditService.record(companyId, userId, "SYNC_CONFLICT_RESOLVED", "QUOTATION", op.entityId(),
                            Map.of("operationId", op.operationId().toString(), "resolvedVersion", dto.version()));
                }
                yield dto;
            }
            default -> throw new ApiProblemException(org.springframework.http.HttpStatus.BAD_REQUEST,
                    "UNSUPPORTED_ACTION", "Only DRAFT quotation sync is permitted offline; issue/accept require online connection.");
        };
    }

    private boolean hasRolePermission(Set<String> roleCodes, String entityType, String action) {
        if (roleCodes.contains("ADMIN")) return true;
        return switch (entityType) {
            case "LEAD" -> roleCodes.contains("SALES") || roleCodes.contains("OPERATIONS");
            case "CLIENT", "QUOTATION" -> roleCodes.contains("SALES");
            case "WORK_ORDER", "SCHEDULE", "COMPLETION" -> roleCodes.contains("SALES") || roleCodes.contains("OPERATIONS");
            case "INVOICE" -> "CREATE".equals(action)
                    ? (roleCodes.contains("ACCOUNTS") || roleCodes.contains("SALES"))
                    : roleCodes.contains("ACCOUNTS");
            case "PAYMENT" -> roleCodes.contains("ACCOUNTS") || roleCodes.contains("SALES");
            default -> false;
        };
    }

    private WorkOrderDto executeWorkOrderAction(UUID companyId, UUID userId, SyncOperationRequest op) {
        String action = op.action().toUpperCase();
        if (!"UPDATE".equals(action) && !"RESOLVE_CONFLICT".equals(action)) {
            throw new ApiProblemException(org.springframework.http.HttpStatus.BAD_REQUEST,
                    "UNSUPPORTED_ACTION", "Work orders can only be created via online quotation conversion; sync supports UPDATE.");
        }
        if (op.baseVersion() == null) {
            throw new ApiProblemException(org.springframework.http.HttpStatus.BAD_REQUEST,
                    "MISSING_BASE_VERSION", "baseVersion is required for update operations");
        }
        Map<String, Object> raw = new LinkedHashMap<>(op.payload());
        raw.put("version", op.baseVersion());
        UpdateWorkOrderRequest req = canonicalMapper.convertValue(raw, UpdateWorkOrderRequest.class);
        validateBean(req);
        WorkOrderDto dto = workOrderService.update(companyId, userId, op.entityId(), req);
        if ("RESOLVE_CONFLICT".equals(action)) {
            auditService.record(companyId, userId, "SYNC_CONFLICT_RESOLVED", "WORK_ORDER", op.entityId(),
                    Map.of("operationId", op.operationId().toString(), "resolvedVersion", dto.version()));
        }
        return dto;
    }

    private ScheduleDto executeScheduleAction(UUID companyId, UUID userId, SyncOperationRequest op) {
        String action = op.action().toUpperCase();
        return switch (action) {
            case "CREATE" -> {
                Map<String, Object> raw = new LinkedHashMap<>(op.payload());
                raw.put("id", op.entityId());
                ScheduleCreateRequest req = canonicalMapper.convertValue(raw, ScheduleCreateRequest.class);
                validateBean(req);
                yield scheduleService.create(companyId, userId, req);
            }
            case "UPDATE", "RESOLVE_CONFLICT" -> {
                if (op.baseVersion() == null) {
                    throw new ApiProblemException(org.springframework.http.HttpStatus.BAD_REQUEST,
                            "MISSING_BASE_VERSION", "baseVersion is required for update operations");
                }
                Map<String, Object> raw = new LinkedHashMap<>(op.payload());
                raw.put("version", op.baseVersion());
                ScheduleUpdateRequest req = canonicalMapper.convertValue(raw, ScheduleUpdateRequest.class);
                validateBean(req);
                ScheduleDto dto = scheduleService.update(companyId, userId, op.entityId(), req);
                if ("RESOLVE_CONFLICT".equals(action)) {
                    auditService.record(companyId, userId, "SYNC_CONFLICT_RESOLVED", "SCHEDULE", op.entityId(),
                            Map.of("operationId", op.operationId().toString(), "resolvedVersion", dto.version()));
                }
                yield dto;
            }
            default -> throw new ApiProblemException(org.springframework.http.HttpStatus.BAD_REQUEST,
                    "UNSUPPORTED_ACTION", "Unsupported schedule sync action: " + op.action());
        };
    }

    private CompletionDto executeCompletionAction(UUID companyId, UUID userId, SyncOperationRequest op) {
        String action = op.action().toUpperCase();
        if (!"CREATE".equals(action)) {
            throw new ApiProblemException(org.springframework.http.HttpStatus.BAD_REQUEST,
                    "UNSUPPORTED_ACTION", "Completions are append-only; only CREATE is supported.");
        }
        Map<String, Object> raw = new LinkedHashMap<>(op.payload());
        Object woObj = raw.remove("workOrderId");
        if (woObj == null) {
            throw new ApiProblemException(org.springframework.http.HttpStatus.BAD_REQUEST,
                    "MISSING_WORK_ORDER_ID", "workOrderId is required for completion sync");
        }
        UUID workOrderId = UUID.fromString(String.valueOf(woObj));
        raw.put("id", op.entityId());
        CreateCompletionRequest req = canonicalMapper.convertValue(raw, CreateCompletionRequest.class);
        validateBean(req);
        return completionService.record(companyId, userId, workOrderId, req);
    }

    private InvoiceDto executeInvoiceAction(UUID companyId, UUID userId, SyncOperationRequest op) {
        String action = op.action().toUpperCase();
        return switch (action) {
            case "CREATE" -> {
                Map<String, Object> raw = new LinkedHashMap<>(op.payload());
                raw.put("id", op.entityId());
                CreateInvoiceDraftRequest req = canonicalMapper.convertValue(raw, CreateInvoiceDraftRequest.class);
                validateBean(req);
                yield billingService.createDraft(companyId, userId, req);
            }
            case "UPDATE", "RESOLVE_CONFLICT" -> {
                if (op.baseVersion() == null) {
                    throw new ApiProblemException(org.springframework.http.HttpStatus.BAD_REQUEST,
                            "MISSING_BASE_VERSION", "baseVersion is required for update operations");
                }
                Map<String, Object> raw = new LinkedHashMap<>(op.payload());
                raw.put("version", op.baseVersion());
                UpdateInvoiceDraftRequest req = canonicalMapper.convertValue(raw, UpdateInvoiceDraftRequest.class);
                validateBean(req);
                InvoiceDto dto = billingService.updateDraft(companyId, userId, op.entityId(), req);
                if ("RESOLVE_CONFLICT".equals(action)) {
                    auditService.record(companyId, userId, "SYNC_CONFLICT_RESOLVED", "INVOICE", op.entityId(),
                            Map.of("operationId", op.operationId().toString(), "resolvedVersion", dto.version()));
                }
                yield dto;
            }
            default -> throw new ApiProblemException(org.springframework.http.HttpStatus.BAD_REQUEST,
                    "ONLINE_REQUIRED_ACTION",
                    "Only DRAFT invoice sync is permitted offline; official invoice finalization requires online connection.");
        };
    }

    private PaymentDto executePaymentAction(UUID companyId, UUID userId, SyncOperationRequest op) {
        String action = op.action().toUpperCase();
        if (!"CREATE".equals(action)) {
            throw new ApiProblemException(org.springframework.http.HttpStatus.BAD_REQUEST,
                    "UNSUPPORTED_ACTION", "Offline sync only permits provisional CREATE for payments; allocation/void require online connection.");
        }
        Map<String, Object> raw = new LinkedHashMap<>(op.payload());
        raw.put("id", op.entityId());
        RecordPaymentRequest req = canonicalMapper.convertValue(raw, RecordPaymentRequest.class);
        validateBean(req);
        return paymentService.record(companyId, userId, req);
    }

    private LeadDto executeLeadAction(UUID companyId, UUID userId, SyncOperationRequest op) {
        String action = op.action().toUpperCase();
        return switch (action) {
            case "CREATE" -> {
                Map<String, Object> raw = new LinkedHashMap<>(op.payload());
                raw.put("id", op.entityId());
                LeadCreateRequest req = canonicalMapper.convertValue(raw, LeadCreateRequest.class);
                validateBean(req);
                yield leadService.create(companyId, userId, req);
            }
            case "UPDATE", "RESOLVE_CONFLICT" -> {
                if (op.baseVersion() == null) {
                    throw new ApiProblemException(org.springframework.http.HttpStatus.BAD_REQUEST,
                            "MISSING_BASE_VERSION", "baseVersion is required for update operations");
                }
                Map<String, Object> raw = new LinkedHashMap<>(op.payload());
                raw.put("version", op.baseVersion());
                LeadUpdateRequest req = canonicalMapper.convertValue(raw, LeadUpdateRequest.class);
                validateBean(req);
                LeadDto dto = leadService.update(companyId, userId, op.entityId(), req);
                if ("RESOLVE_CONFLICT".equals(action)) {
                    auditService.record(companyId, userId, "SYNC_CONFLICT_RESOLVED", "LEAD", op.entityId(),
                            Map.of("operationId", op.operationId().toString(), "resolvedVersion", dto.version()));
                }
                yield dto;
            }
            default -> throw new ApiProblemException(org.springframework.http.HttpStatus.BAD_REQUEST,
                    "UNSUPPORTED_ACTION", "Unsupported lead sync action: " + op.action());
        };
    }

    private <T> void validateBean(T bean) {
        Set<ConstraintViolation<T>> violations = validator.validate(bean);
        if (!violations.isEmpty()) {
            ConstraintViolation<T> first = violations.iterator().next();
            throw new ApiProblemException(org.springframework.http.HttpStatus.BAD_REQUEST,
                    "VALIDATION_ERROR", first.getPropertyPath() + ": " + first.getMessage());
        }
    }

    private void persistIdempotencyRecord(
            UUID companyId,
            UUID userId,
            String deviceId,
            SyncOperationRequest op,
            String payloadSha,
            SyncOperationResult result
    ) {
        SyncOperationEntity record = new SyncOperationEntity();
        record.setId(UUID.randomUUID());
        record.setCompanyId(companyId);
        record.setUserId(userId);
        record.setOperationId(op.operationId());
        record.setDeviceId(deviceId);
        record.setEntityType(op.entityType().toUpperCase());
        record.setEntityId(op.entityId());
        record.setAction(op.action().toUpperCase());
        record.setPayloadSha256(payloadSha);
        record.setStatus(result.status());
        record.setResponseJson(canonicalMapper.convertValue(result, new TypeReference<>() {}));
        record.setCreatedAt(Instant.now());
        syncOperationRepository.save(record);
    }

    private String computeSha256(SyncOperationRequest op) {
        try {
            Map<String, Object> canonical = new TreeMap<>();
            canonical.put("entityType", op.entityType().toUpperCase());
            canonical.put("entityId", op.entityId().toString());
            canonical.put("action", op.action().toUpperCase());
            canonical.put("baseVersion", op.baseVersion());
            canonical.put("payload", op.payload());
            byte[] bytes = canonicalMapper.writeValueAsBytes(canonical);
            MessageDigest md = MessageDigest.getInstance("SHA-256");
            return HexFormat.of().formatHex(md.digest(bytes));
        } catch (Exception ex) {
            throw new IllegalStateException("Failed to hash sync payload", ex);
        }
    }
}
