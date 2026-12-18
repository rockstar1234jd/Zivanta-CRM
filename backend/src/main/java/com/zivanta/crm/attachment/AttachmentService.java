package com.zivanta.crm.attachment;

import com.zivanta.crm.audit.AuditService;
import com.zivanta.crm.common.ApiProblemException;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.io.FileSystemResource;
import org.springframework.core.io.Resource;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.multipart.MultipartFile;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.security.MessageDigest;
import java.time.Instant;
import java.util.HexFormat;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;

@Service
public class AttachmentService {

    private static final long MAX_BYTES = 15L * 1024 * 1024;
    private static final Set<String> ALLOWED_MIME = Set.of(
            "application/pdf", "image/png", "image/jpeg", "image/webp"
    );

    private final AttachmentRepository attachmentRepository;
    private final AuditService auditService;
    private final Path rootStorageDir;

    public AttachmentService(
            AttachmentRepository attachmentRepository,
            AuditService auditService,
            @Value("${zivanta.storage.path:./storage/attachments}") String storagePath
    ) {
        this.attachmentRepository = attachmentRepository;
        this.auditService = auditService;
        this.rootStorageDir = Paths.get(storagePath).toAbsolutePath().normalize();
    }

    public record AttachmentDto(
            UUID id,
            String entityType,
            UUID entityId,
            String originalFilename,
            String mimeType,
            long sizeBytes,
            String sha256,
            Instant createdAt
    ) {}

    public record AttachmentDownload(AttachmentEntity metadata, Resource resource) {}

    @Transactional
    public AttachmentDto upload(
            UUID companyId,
            UUID userId,
            UUID requestedId,
            String entityType,
            UUID entityId,
            MultipartFile file
    ) {
        if (file == null || file.isEmpty()) {
            throw new ApiProblemException(HttpStatus.BAD_REQUEST, "EMPTY_FILE", "File cannot be empty");
        }
        if (file.getSize() > MAX_BYTES) {
            throw new ApiProblemException(HttpStatus.BAD_REQUEST, "FILE_TOO_LARGE", "Maximum file size is 15 MB");
        }

        String mimeType = file.getContentType() == null ? "application/octet-stream" : file.getContentType().toLowerCase();
        if (!ALLOWED_MIME.contains(mimeType)) {
            throw new ApiProblemException(HttpStatus.BAD_REQUEST, "UNSUPPORTED_FILE_TYPE",
                    "Allowed types: PDF, PNG, JPEG, WEBP");
        }

        byte[] bytes;
        String sha256;
        try {
            bytes = file.getBytes();
            verifyMagicHeader(mimeType, bytes);
            sha256 = HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(bytes));
        } catch (ApiProblemException ex) {
            throw ex;
        } catch (Exception ex) {
            throw new IllegalStateException("Failed to read uploaded file", ex);
        }

        UUID attachmentId = requestedId != null ? requestedId : UUID.randomUUID();
        Optional<AttachmentEntity> existing = attachmentRepository.findByCompanyIdAndId(companyId, attachmentId);
        if (existing.isPresent()) {
            AttachmentEntity prev = existing.get();
            if (!prev.getSha256().equals(sha256)) {
                throw new ApiProblemException(HttpStatus.CONFLICT, "ATTACHMENT_ID_CONFLICT",
                        "Attachment ID already exists with different file content");
            }
            return toDto(prev);
        }

        String safeOriginal = sanitizeFilename(file.getOriginalFilename());
        String storageKey = companyId + "/" + attachmentId + "_" + safeOriginal;
        Path target = rootStorageDir.resolve(storageKey).normalize();
        if (!target.startsWith(rootStorageDir)) {
            throw new ApiProblemException(HttpStatus.BAD_REQUEST, "INVALID_PATH", "Invalid storage path");
        }

        try {
            Files.createDirectories(target.getParent());
            Files.write(target, bytes);
        } catch (IOException ex) {
            throw new IllegalStateException("Failed to store private attachment", ex);
        }

        AttachmentEntity entity = new AttachmentEntity();
        entity.setId(attachmentId);
        entity.setCompanyId(companyId);
        entity.setEntityType(entityType.trim().toUpperCase());
        entity.setEntityId(entityId);
        entity.setOriginalFilename(safeOriginal);
        entity.setStorageKey(storageKey);
        entity.setMimeType(mimeType);
        entity.setSizeBytes(bytes.length);
        entity.setSha256(sha256);
        entity.setUploadedBy(userId);
        entity.setCreatedAt(Instant.now());
        attachmentRepository.save(entity);

        auditService.record(companyId, userId, "ATTACHMENT_UPLOADED", entity.getEntityType(), entityId,
                Map.of("attachmentId", attachmentId.toString(), "filename", safeOriginal, "sizeBytes", bytes.length));
        return toDto(entity);
    }

    @Transactional(readOnly = true)
    public List<AttachmentDto> listForEntity(UUID companyId, String entityType, UUID entityId) {
        return attachmentRepository
                .findByCompanyIdAndEntityTypeAndEntityIdOrderByCreatedAtDesc(companyId, entityType.trim().toUpperCase(), entityId)
                .stream()
                .map(this::toDto)
                .toList();
    }

    @Transactional(readOnly = true)
    public AttachmentDownload load(UUID companyId, UUID attachmentId) {
        AttachmentEntity meta = attachmentRepository.findByCompanyIdAndId(companyId, attachmentId)
                .orElseThrow(() -> new ApiProblemException(HttpStatus.NOT_FOUND, "ATTACHMENT_NOT_FOUND", "Attachment not found"));
        Path path = rootStorageDir.resolve(meta.getStorageKey()).normalize();
        if (!path.startsWith(rootStorageDir) || !Files.exists(path)) {
            throw new ApiProblemException(HttpStatus.NOT_FOUND, "ATTACHMENT_FILE_MISSING", "Attachment file missing from storage");
        }
        return new AttachmentDownload(meta, new FileSystemResource(path));
    }

    private void verifyMagicHeader(String mime, byte[] bytes) {
        if ("application/pdf".equals(mime)) {
            if (bytes.length < 4 || bytes[0] != '%' || bytes[1] != 'P' || bytes[2] != 'D' || bytes[3] != 'F') {
                throw new ApiProblemException(HttpStatus.BAD_REQUEST, "INVALID_FILE_CONTENT", "File content is not a valid PDF");
            }
        } else if ("image/png".equals(mime)) {
            if (bytes.length < 4 || bytes[0] != (byte) 0x89 || bytes[1] != 'P' || bytes[2] != 'N' || bytes[3] != 'G') {
                throw new ApiProblemException(HttpStatus.BAD_REQUEST, "INVALID_FILE_CONTENT", "File content is not a valid PNG");
            }
        } else if ("image/jpeg".equals(mime)) {
            if (bytes.length < 3 || bytes[0] != (byte) 0xFF || bytes[1] != (byte) 0xD8) {
                throw new ApiProblemException(HttpStatus.BAD_REQUEST, "INVALID_FILE_CONTENT", "File content is not a valid JPEG");
            }
        }
    }

    private String sanitizeFilename(String raw) {
        String base = (raw == null || raw.isBlank()) ? "file.bin" : Paths.get(raw).getFileName().toString();
        String cleaned = base.replaceAll("[^a-zA-Z0-9._-]", "_");
        return cleaned.length() > 120 ? cleaned.substring(cleaned.length() - 120) : cleaned;
    }

    private AttachmentDto toDto(AttachmentEntity a) {
        return new AttachmentDto(
                a.getId(), a.getEntityType(), a.getEntityId(),
                a.getOriginalFilename(), a.getMimeType(), a.getSizeBytes(), a.getSha256(), a.getCreatedAt()
        );
    }
}
