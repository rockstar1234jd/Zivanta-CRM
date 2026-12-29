package com.zivanta.crm.company;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.zivanta.crm.audit.AuditService;
import com.zivanta.crm.common.ApiProblemException;
import com.zivanta.crm.common.PdfQrSupport;
import jakarta.validation.Valid;
import jakarta.validation.constraints.DecimalMax;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Objects;
import java.util.UUID;

@Service
public class CompanySettingsService {

    private final CompanyRepository companyRepository;
    private final CompanySettingsRepository settingsRepository;
    private final AuditService auditService;
    private final ObjectMapper objectMapper;

    public CompanySettingsService(
            CompanyRepository companyRepository,
            CompanySettingsRepository settingsRepository,
            AuditService auditService,
            ObjectMapper objectMapper
    ) {
        this.companyRepository = companyRepository;
        this.settingsRepository = settingsRepository;
        this.auditService = auditService;
        this.objectMapper = objectMapper;
    }

    public record ServiceTermsTemplate(
            @Size(max = 4000) String termsText,
            @Size(max = 4000) String paymentTermsText
    ) {}

    public record CompanySettingsDto(
            UUID companyId,
            String code,
            String legalName,
            String tradeName,
            String gstin,
            String stateCode,
            String addressLine,
            String email,
            String phone,
            String upiId,
            String defaultTermsText,
            String defaultPaymentTermsText,
            String paymentQrDataUrl,
            String signatoryImageDataUrl,
            Map<String, ServiceTermsTemplate> serviceTerms,
            int quoteValidityDays,
            BigDecimal advancePct,
            BigDecimal balancePct,
            short fyStartMonth,
            boolean siteVisitTaxable,
            String roundingMode,
            int offlineSessionTtlHours,
            long version,
            Instant updatedAt
    ) {}

    public record CompanySettingsUpdateRequest(
            @NotNull Long version,
            @NotBlank @Size(max = 200) String legalName,
            @Size(max = 200) String tradeName,
            @Size(max = 15) String gstin,
            @Pattern(regexp = "^[0-9]{2}$|^$") String stateCode,
            @Size(max = 1000) String addressLine,
            @Email @Size(max = 150) String email,
            @Size(max = 60) String phone,
            @Size(max = 100) String upiId,
            @Size(max = 4000) String defaultTermsText,
            @Size(max = 4000) String defaultPaymentTermsText,
            String paymentQrDataUrl,
            String signatoryImageDataUrl,
            Map<String, @Valid ServiceTermsTemplate> serviceTerms,
            @Min(1) @Max(365) int quoteValidityDays,
            @NotNull @DecimalMin("0.00") @DecimalMax("100.00") BigDecimal advancePct,
            @NotNull @DecimalMin("0.00") @DecimalMax("100.00") BigDecimal balancePct,
            @Min(1) @Max(12) short fyStartMonth,
            boolean siteVisitTaxable,
            @Pattern(regexp = "HALF_UP|HALF_EVEN") String roundingMode,
            @Min(1) @Max(720) int offlineSessionTtlHours
    ) {}

    @Transactional(readOnly = true)
    public CompanySettingsDto get(UUID companyId) {
        CompanyEntity company = companyRepository.findById(companyId)
                .orElseThrow(() -> new ApiProblemException(HttpStatus.NOT_FOUND, "COMPANY_NOT_FOUND", "Company not found"));
        CompanySettingsEntity settings = settingsRepository.findById(companyId)
                .orElseThrow(() -> new ApiProblemException(HttpStatus.NOT_FOUND, "SETTINGS_NOT_FOUND", "Company settings not found"));
        return toDto(company, settings);
    }

    @Transactional
    public CompanySettingsDto update(UUID companyId, UUID actorUserId, @Valid CompanySettingsUpdateRequest req) {
        if (req.advancePct().add(req.balancePct()).compareTo(new BigDecimal("100.00")) != 0) {
            throw new ApiProblemException(HttpStatus.BAD_REQUEST, "INVALID_PAYMENT_SPLIT",
                    "Advance % and Balance % must add up to 100.00");
        }

        CompanyEntity company = companyRepository.findById(companyId)
                .orElseThrow(() -> new ApiProblemException(HttpStatus.NOT_FOUND, "COMPANY_NOT_FOUND", "Company not found"));
        CompanySettingsEntity settings = settingsRepository.findById(companyId)
                .orElseThrow(() -> new ApiProblemException(HttpStatus.NOT_FOUND, "SETTINGS_NOT_FOUND", "Company settings not found"));

        if (!Objects.equals(settings.getVersion(), req.version())) {
            throw new ApiProblemException(HttpStatus.CONFLICT, "VERSION_CONFLICT",
                    "Company settings were modified elsewhere; reload before saving.");
        }

        Instant now = Instant.now();
        company.setLegalName(req.legalName().trim());
        company.setTradeName(blankToNull(req.tradeName()));
        company.setUpdatedAt(now);

        settings.setGstin(blankToNull(req.gstin()));
        settings.setStateCode(blankToNull(req.stateCode()));
        settings.setAddressLine(blankToNull(req.addressLine()));
        settings.setEmail(blankToNull(req.email()));
        settings.setPhone(blankToNull(req.phone()));
        settings.setUpiId(blankToNull(req.upiId()));
        settings.setDefaultTermsText(blankToNull(req.defaultTermsText()));
        settings.setDefaultPaymentTermsText(blankToNull(req.defaultPaymentTermsText()));

        Map<String, String> bankDetails = new LinkedHashMap<>(
                settings.getBankDetailsJson() != null ? settings.getBankDetailsJson() : Map.of()
        );
        if (req.paymentQrDataUrl() != null) {
            String normalizedQr = PdfQrSupport.normalizeImageDataUrl(req.paymentQrDataUrl(), "Payment QR image");
            if (normalizedQr == null) {
                bankDetails.remove(PdfQrSupport.KEY_PAYMENT_QR);
            } else {
                bankDetails.put(PdfQrSupport.KEY_PAYMENT_QR, normalizedQr);
            }
        }
        if (req.signatoryImageDataUrl() != null) {
            String normalizedSig = PdfQrSupport.normalizeImageDataUrl(req.signatoryImageDataUrl(), "Authorised signatory image");
            if (normalizedSig == null) {
                bankDetails.remove(PdfQrSupport.KEY_SIGNATORY_IMAGE);
            } else {
                bankDetails.put(PdfQrSupport.KEY_SIGNATORY_IMAGE, normalizedSig);
            }
        }
        if (req.serviceTerms() != null) {
            Map<String, ServiceTermsTemplate> cleaned = sanitizeServiceTerms(req.serviceTerms());
            if (cleaned.isEmpty()) {
                bankDetails.remove(PdfQrSupport.KEY_SERVICE_TERMS);
            } else {
                try {
                    bankDetails.put(PdfQrSupport.KEY_SERVICE_TERMS, objectMapper.writeValueAsString(cleaned));
                } catch (Exception ex) {
                    throw new IllegalStateException("Failed to serialize service terms", ex);
                }
            }
        }
        settings.setBankDetailsJson(bankDetails);
        settings.setQuoteValidityDays(req.quoteValidityDays());
        settings.setAdvancePct(req.advancePct());
        settings.setBalancePct(req.balancePct());
        settings.setFyStartMonth(req.fyStartMonth());
        settings.setSiteVisitTaxable(req.siteVisitTaxable());
        settings.setRoundingMode(req.roundingMode());
        settings.setOfflineSessionTtlHours(req.offlineSessionTtlHours());
        settings.setUpdatedAt(now);

        companyRepository.save(company);
        CompanySettingsEntity saved = settingsRepository.saveAndFlush(settings);
        auditService.record(companyId, actorUserId, "COMPANY_SETTINGS_UPDATED", "COMPANY", companyId,
                Map.of("legalName", company.getLegalName(), "version", saved.getVersion()));
        return toDto(company, saved);
    }

    private CompanySettingsDto toDto(CompanyEntity c, CompanySettingsEntity s) {
        Map<String, String> bank = s.getBankDetailsJson() != null ? s.getBankDetailsJson() : Map.of();
        return new CompanySettingsDto(
                c.getId(),
                c.getCode(),
                c.getLegalName(),
                c.getTradeName(),
                s.getGstin(),
                s.getStateCode(),
                s.getAddressLine(),
                s.getEmail(),
                s.getPhone(),
                s.getUpiId(),
                s.getDefaultTermsText(),
                s.getDefaultPaymentTermsText(),
                bank.get(PdfQrSupport.KEY_PAYMENT_QR),
                bank.get(PdfQrSupport.KEY_SIGNATORY_IMAGE),
                parseServiceTerms(bank.get(PdfQrSupport.KEY_SERVICE_TERMS)),
                s.getQuoteValidityDays(),
                s.getAdvancePct(),
                s.getBalancePct(),
                s.getFyStartMonth(),
                s.isSiteVisitTaxable(),
                s.getRoundingMode(),
                s.getOfflineSessionTtlHours(),
                s.getVersion() == null ? 0L : s.getVersion(),
                s.getUpdatedAt()
        );
    }

    private Map<String, ServiceTermsTemplate> parseServiceTerms(String json) {
        if (json == null || json.isBlank()) {
            return Map.of();
        }
        try {
            Map<String, ServiceTermsTemplate> parsed = objectMapper.readValue(json, new TypeReference<>() {});
            return parsed != null ? parsed : Map.of();
        } catch (Exception ex) {
            return Map.of();
        }
    }

    private Map<String, ServiceTermsTemplate> sanitizeServiceTerms(Map<String, ServiceTermsTemplate> raw) {
        Map<String, ServiceTermsTemplate> out = new LinkedHashMap<>();
        raw.forEach((key, value) -> {
            if (key == null || key.isBlank() || value == null) {
                return;
            }
            String k = key.trim();
            if (k.length() > 160) {
                k = k.substring(0, 160);
            }
            String t = blankToNull(value.termsText());
            String pt = blankToNull(value.paymentTermsText());
            if (t != null || pt != null) {
                out.put(k, new ServiceTermsTemplate(t, pt));
            }
        });
        return out;
    }

    private String blankToNull(String val) {
        if (val == null) return null;
        String trimmed = val.trim();
        return trimmed.isEmpty() ? null : trimmed;
    }
}
