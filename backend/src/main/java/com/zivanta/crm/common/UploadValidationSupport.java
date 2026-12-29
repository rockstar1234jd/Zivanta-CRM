package com.zivanta.crm.common;

import org.springframework.http.HttpStatus;
import org.springframework.web.multipart.MultipartFile;

import java.nio.charset.StandardCharsets;
import java.nio.file.Paths;
import java.security.MessageDigest;
import java.util.HexFormat;
import java.util.Set;

/**
 * Shared validation and CSV formula-neutralization helpers for binary uploads and exports.
 */
public final class UploadValidationSupport {

    public static final long MAX_DOCUMENT_BYTES = 4L * 1024 * 1024;
    private static final Set<String> ALLOWED_MIME = Set.of(
            "application/pdf", "image/png", "image/jpeg", "image/webp"
    );

    private UploadValidationSupport() {}

    public record ValidatedUpload(String safeFilename, String mimeType, byte[] bytes, String sha256) {}

    public static ValidatedUpload validateDocumentUpload(MultipartFile file, long maxBytes) {
        if (file == null || file.isEmpty()) {
            throw new ApiProblemException(HttpStatus.BAD_REQUEST, "EMPTY_FILE", "Please select a file to upload.");
        }
        if (file.getSize() > maxBytes) {
            throw new ApiProblemException(HttpStatus.BAD_REQUEST, "FILE_TOO_LARGE",
                    "File size must be " + (maxBytes / (1024 * 1024)) + " MB or smaller.");
        }
        String mimeType = file.getContentType() == null
                ? "application/octet-stream"
                : file.getContentType().toLowerCase();
        if (!ALLOWED_MIME.contains(mimeType)) {
            throw new ApiProblemException(HttpStatus.BAD_REQUEST, "UNSUPPORTED_FILE_TYPE",
                    "Allowed formats: PDF, PNG, JPEG, WEBP.");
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
            throw new IllegalStateException("Failed to validate uploaded file", ex);
        }

        return new ValidatedUpload(sanitizeFilename(file.getOriginalFilename()), mimeType, bytes, sha256);
    }

    public static void verifyMagicHeader(String mime, byte[] bytes) {
        if ("application/pdf".equals(mime)) {
            if (bytes.length < 4 || bytes[0] != '%' || bytes[1] != 'P' || bytes[2] != 'D' || bytes[3] != 'F') {
                throw new ApiProblemException(HttpStatus.BAD_REQUEST, "INVALID_FILE_CONTENT", "File content is not a valid PDF.");
            }
        } else if ("image/png".equals(mime)) {
            if (bytes.length < 4 || bytes[0] != (byte) 0x89 || bytes[1] != 'P' || bytes[2] != 'N' || bytes[3] != 'G') {
                throw new ApiProblemException(HttpStatus.BAD_REQUEST, "INVALID_FILE_CONTENT", "File content is not a valid PNG.");
            }
        } else if ("image/jpeg".equals(mime)) {
            if (bytes.length < 3 || bytes[0] != (byte) 0xFF || bytes[1] != (byte) 0xD8) {
                throw new ApiProblemException(HttpStatus.BAD_REQUEST, "INVALID_FILE_CONTENT", "File content is not a valid JPEG.");
            }
        } else if ("image/webp".equals(mime)) {
            if (bytes.length < 12
                    || !"RIFF".equals(new String(bytes, 0, 4, StandardCharsets.US_ASCII))
                    || !"WEBP".equals(new String(bytes, 8, 4, StandardCharsets.US_ASCII))) {
                throw new ApiProblemException(HttpStatus.BAD_REQUEST, "INVALID_FILE_CONTENT", "File content is not a valid WEBP image.");
            }
        }
    }

    public static String sanitizeFilename(String raw) {
        String base = (raw == null || raw.isBlank()) ? "receipt.pdf" : Paths.get(raw).getFileName().toString();
        String cleaned = base.replaceAll("[^a-zA-Z0-9._-]", "_");
        return cleaned.length() > 120 ? cleaned.substring(cleaned.length() - 120) : cleaned;
    }

    public static String csvCell(String val) {
        if (val == null) return "\"\"";
        String s = val.replace("\r", " ").replace("\n", " ");
        if (!s.isEmpty() && Set.of('=', '+', '-', '@', '\t').contains(s.charAt(0))) {
            s = "'" + s;
        }
        return "\"" + s.replace("\"", "\"\"") + "\"";
    }
}
