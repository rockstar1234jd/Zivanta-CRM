package com.zivanta.crm.common;

import com.google.zxing.BarcodeFormat;
import com.google.zxing.EncodeHintType;
import com.google.zxing.common.BitMatrix;
import com.google.zxing.qrcode.QRCodeWriter;
import com.google.zxing.qrcode.decoder.ErrorCorrectionLevel;
import com.lowagie.text.Image;
import org.springframework.http.HttpStatus;

import java.math.BigDecimal;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.util.Base64;
import java.util.EnumMap;
import java.util.Locale;
import java.util.Map;
import java.util.Set;

/**
 * Shared validation and PDF image/QR helpers for company branding, payment QRs, and signatures.
 */
public final class PdfQrSupport {

    public static final String KEY_PAYMENT_QR = "paymentQrDataUrl";
    public static final String KEY_SIGNATORY_IMAGE = "signatoryImageDataUrl";
    public static final String KEY_SERVICE_TERMS = "serviceTermsJson";
    public static final Set<String> INTERNAL_BANK_KEYS =
            Set.of(KEY_PAYMENT_QR, KEY_SIGNATORY_IMAGE, KEY_SERVICE_TERMS);

    private static final int MAX_DATA_URL_LENGTH = 650_000;

    private PdfQrSupport() {}

    public static String normalizeImageDataUrl(String raw, String fieldLabel) {
        if (raw == null || raw.isBlank()) {
            return null;
        }
        String trimmed = raw.trim();
        if (trimmed.length() > MAX_DATA_URL_LENGTH) {
            throw new ApiProblemException(
                    HttpStatus.BAD_REQUEST,
                    "IMAGE_TOO_LARGE",
                    fieldLabel + " exceeds maximum allowed image payload."
            );
        }
        String lower = trimmed.toLowerCase(Locale.ROOT);
        String prefix;
        boolean expectPng;
        if (lower.startsWith("data:image/png;base64,")) {
            prefix = "data:image/png;base64,";
            expectPng = true;
        } else if (lower.startsWith("data:image/jpeg;base64,")) {
            prefix = "data:image/jpeg;base64,";
            expectPng = false;
        } else {
            throw new ApiProblemException(
                    HttpStatus.BAD_REQUEST,
                    "INVALID_IMAGE_FORMAT",
                    fieldLabel + " must be a PNG or JPEG base64 image."
            );
        }
        String base64Part = trimmed.substring(trimmed.indexOf(',') + 1).replaceAll("\\s+", "");
        byte[] bytes;
        try {
            bytes = Base64.getDecoder().decode(base64Part);
        } catch (IllegalArgumentException ex) {
            throw new ApiProblemException(
                    HttpStatus.BAD_REQUEST,
                    "INVALID_IMAGE_DATA",
                    fieldLabel + " contains invalid base64 image data."
            );
        }
        if (bytes.length < 16) {
            throw new ApiProblemException(HttpStatus.BAD_REQUEST, "INVALID_IMAGE_DATA", fieldLabel + " is corrupted.");
        }
        if (expectPng && !(bytes[0] == (byte) 0x89 && bytes[1] == 0x50 && bytes[2] == 0x4E && bytes[3] == 0x47)) {
            throw new ApiProblemException(HttpStatus.BAD_REQUEST, "INVALID_IMAGE_DATA", fieldLabel + " PNG header mismatch.");
        }
        if (!expectPng && !(bytes[0] == (byte) 0xFF && bytes[1] == (byte) 0xD8)) {
            throw new ApiProblemException(HttpStatus.BAD_REQUEST, "INVALID_IMAGE_DATA", fieldLabel + " JPEG header mismatch.");
        }
        return prefix + base64Part;
    }

    public static Image decodeImage(String dataUrl) {
        if (dataUrl == null || dataUrl.isBlank()) {
            return null;
        }
        int comma = dataUrl.indexOf(',');
        if (comma < 0) {
            return null;
        }
        try {
            byte[] bytes = Base64.getDecoder().decode(dataUrl.substring(comma + 1));
            return Image.getInstance(bytes);
        } catch (Exception ex) {
            return null;
        }
    }

    public static Image resolvePaymentQrImage(
            String customQrDataUrl,
            String upiId,
            String payeeName,
            String amountStr
    ) {
        Image uploaded = decodeImage(customQrDataUrl);
        if (uploaded != null) {
            return uploaded;
        }
        if (upiId == null || upiId.isBlank()) {
            return null;
        }
        return generateUpiQrImage(upiId.trim(), payeeName, amountStr, 156);
    }

    public static Image generateUpiQrImage(String upiId, String payeeName, String amountStr, int sizePx) {
        try {
            StringBuilder uri = new StringBuilder("upi://pay?pa=")
                    .append(URLEncoder.encode(upiId.trim(), StandardCharsets.UTF_8))
                    .append("&pn=")
                    .append(URLEncoder.encode(
                            (payeeName == null || payeeName.isBlank()) ? "Zivanta" : payeeName.trim(),
                            StandardCharsets.UTF_8))
                    .append("&cu=INR");
            if (amountStr != null && !amountStr.isBlank()) {
                try {
                    BigDecimal amt = new BigDecimal(amountStr.trim());
                    if (amt.compareTo(BigDecimal.ZERO) > 0) {
                        uri.append("&am=").append(amt.toPlainString());
                    }
                } catch (NumberFormatException ignored) {
                    // Omit invalid optional amount
                }
            }

            Map<EncodeHintType, Object> hints = new EnumMap<>(EncodeHintType.class);
            hints.put(EncodeHintType.ERROR_CORRECTION, ErrorCorrectionLevel.M);
            hints.put(EncodeHintType.MARGIN, 1);

            BitMatrix matrix = new QRCodeWriter().encode(uri.toString(), BarcodeFormat.QR_CODE, sizePx, sizePx, hints);
            int width = matrix.getWidth();
            int height = matrix.getHeight();
            byte[] pixels = new byte[width * height];
            for (int y = 0; y < height; y++) {
                int rowOffset = y * width;
                for (int x = 0; x < width; x++) {
                    pixels[rowOffset + x] = matrix.get(x, y) ? (byte) 0 : (byte) 255;
                }
            }
            return Image.getInstance(width, height, 1, 8, pixels);
        } catch (Exception ex) {
            return null;
        }
    }
}
