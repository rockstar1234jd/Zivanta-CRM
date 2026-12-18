package com.zivanta.crm.company;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import jakarta.persistence.Version;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.Map;
import java.util.UUID;

@Entity
@Table(name = "company_settings")
public class CompanySettingsEntity {
    @Id
    @Column(name = "company_id")
    private UUID companyId;

    @Column(length = 15)
    private String gstin;

    @Column(name = "state_code", length = 2)
    private String stateCode;

    @Column(name = "address_line", columnDefinition = "TEXT")
    private String addressLine;

    @Column(length = 150)
    private String email;

    @Column(length = 60)
    private String phone;

    @JdbcTypeCode(SqlTypes.JSON)
    @Column(name = "bank_details_json", nullable = false, columnDefinition = "jsonb")
    private Map<String, String> bankDetailsJson = Map.of();

    @Column(name = "upi_id", length = 100)
    private String upiId;

    @Column(name = "default_terms_text", columnDefinition = "TEXT")
    private String defaultTermsText;

    @Column(name = "default_payment_terms_text", columnDefinition = "TEXT")
    private String defaultPaymentTermsText;

    @Column(name = "quote_validity_days", nullable = false)
    private int quoteValidityDays = 30;

    @Column(name = "advance_pct", nullable = false, precision = 5, scale = 2)
    private BigDecimal advancePct = new BigDecimal("70.00");

    @Column(name = "balance_pct", nullable = false, precision = 5, scale = 2)
    private BigDecimal balancePct = new BigDecimal("30.00");

    @Column(name = "fy_start_month", nullable = false)
    private short fyStartMonth = 4;

    @Column(name = "site_visit_taxable", nullable = false)
    private boolean siteVisitTaxable = false;

    @Column(name = "rounding_mode", nullable = false, length = 20)
    private String roundingMode = "HALF_UP";

    @Column(name = "offline_session_ttl_hours", nullable = false)
    private int offlineSessionTtlHours = 168;

    @Version
    private Long version;

    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt = Instant.now();

    public UUID getCompanyId() { return companyId; }
    public void setCompanyId(UUID companyId) { this.companyId = companyId; }
    public String getGstin() { return gstin; }
    public void setGstin(String gstin) { this.gstin = gstin; }
    public String getStateCode() { return stateCode; }
    public void setStateCode(String stateCode) { this.stateCode = stateCode; }
    public String getAddressLine() { return addressLine; }
    public void setAddressLine(String addressLine) { this.addressLine = addressLine; }
    public String getEmail() { return email; }
    public void setEmail(String email) { this.email = email; }
    public String getPhone() { return phone; }
    public void setPhone(String phone) { this.phone = phone; }
    public Map<String, String> getBankDetailsJson() { return bankDetailsJson; }
    public void setBankDetailsJson(Map<String, String> bankDetailsJson) { this.bankDetailsJson = bankDetailsJson; }
    public String getUpiId() { return upiId; }
    public void setUpiId(String upiId) { this.upiId = upiId; }
    public String getDefaultTermsText() { return defaultTermsText; }
    public void setDefaultTermsText(String defaultTermsText) { this.defaultTermsText = defaultTermsText; }
    public String getDefaultPaymentTermsText() { return defaultPaymentTermsText; }
    public void setDefaultPaymentTermsText(String defaultPaymentTermsText) { this.defaultPaymentTermsText = defaultPaymentTermsText; }
    public int getQuoteValidityDays() { return quoteValidityDays; }
    public void setQuoteValidityDays(int quoteValidityDays) { this.quoteValidityDays = quoteValidityDays; }
    public BigDecimal getAdvancePct() { return advancePct; }
    public void setAdvancePct(BigDecimal advancePct) { this.advancePct = advancePct; }
    public BigDecimal getBalancePct() { return balancePct; }
    public void setBalancePct(BigDecimal balancePct) { this.balancePct = balancePct; }
    public short getFyStartMonth() { return fyStartMonth; }
    public void setFyStartMonth(short fyStartMonth) { this.fyStartMonth = fyStartMonth; }
    public boolean isSiteVisitTaxable() { return siteVisitTaxable; }
    public void setSiteVisitTaxable(boolean siteVisitTaxable) { this.siteVisitTaxable = siteVisitTaxable; }
    public String getRoundingMode() { return roundingMode; }
    public void setRoundingMode(String roundingMode) { this.roundingMode = roundingMode; }
    public int getOfflineSessionTtlHours() { return offlineSessionTtlHours; }
    public void setOfflineSessionTtlHours(int offlineSessionTtlHours) { this.offlineSessionTtlHours = offlineSessionTtlHours; }
    public Long getVersion() { return version; }
    public void setVersion(Long version) { this.version = version; }
    public Instant getUpdatedAt() { return updatedAt; }
    public void setUpdatedAt(Instant updatedAt) { this.updatedAt = updatedAt; }
}
