package com.zivanta.crm;

import com.zivanta.crm.common.ApiProblemException;
import com.zivanta.crm.quotation.DocumentSequenceService;
import com.zivanta.crm.quotation.MonetaryCalculator;
import com.zivanta.crm.quotation.MonetaryCalculator.ComputedDocument;
import com.zivanta.crm.quotation.MonetaryCalculator.LineInput;
import com.zivanta.crm.quotation.MonetaryCalculator.PaymentSplit;
import com.zivanta.crm.quotation.TaxMode;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDate;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class MonetaryCalculatorTest {

    @Test
    void sampleFixtureA02MatchesExactTotalsAnd7030Split() {
        ComputedDocument doc = MonetaryCalculator.calculate(
                List.of(new LineInput("Pressure Gauge", "9026", new BigDecimal("2"), "NOS",
                        new BigDecimal("450.00"), new BigDecimal("18.00"))),
                TaxMode.INTRA_STATE,
                BigDecimal.ZERO,
                new BigDecimal("500.00"),
                false,
                RoundingMode.HALF_UP
        );

        assertThat(doc.subtotalAmount()).isEqualByComparingTo("900.00");
        assertThat(doc.cgstAmount()).isEqualByComparingTo("81.00");
        assertThat(doc.sgstAmount()).isEqualByComparingTo("81.00");
        assertThat(doc.igstAmount()).isEqualByComparingTo("0.00");
        assertThat(doc.discountAmount()).isEqualByComparingTo("0.00");
        assertThat(doc.siteVisitCharges()).isEqualByComparingTo("500.00");
        assertThat(doc.totalAmount()).isEqualByComparingTo("1562.00");
        assertThat(doc.lines().get(0).lineTotal()).isEqualByComparingTo("1062.00");

        PaymentSplit split = MonetaryCalculator.splitPayment(doc.totalAmount(), new BigDecimal("70.00"), RoundingMode.HALF_UP);
        assertThat(split.advanceAmount()).isEqualByComparingTo("1093.40");
        assertThat(split.balanceAmount()).isEqualByComparingTo("468.60");
    }

    @Test
    void supportsInterStateDiscountsExemptAndRejectsInvalidInputs() {
        // Inter-state with pre-tax discount and taxable site visit
        ComputedDocument inter = MonetaryCalculator.calculate(
                List.of(
                        new LineInput("RTD Sensor", null, new BigDecimal("2"), "NOS", new BigDecimal("1000.00"), new BigDecimal("18.00")),
                        new LineInput("Thermowell", null, new BigDecimal("1"), "NOS", new BigDecimal("500.00"), new BigDecimal("12.00"))
                ),
                TaxMode.INTER_STATE,
                new BigDecimal("250.00"),
                new BigDecimal("500.00"),
                true,
                RoundingMode.HALF_UP
        );
        // Subtotal = 2500.00, Discount = 250.00 (10% off -> bases 1800 and 450 -> tax 324 + 54 = 378) + site visit tax 90 = 468 IGST
        assertThat(inter.subtotalAmount()).isEqualByComparingTo("2500.00");
        assertThat(inter.igstAmount()).isEqualByComparingTo("468.00");
        assertThat(inter.cgstAmount()).isEqualByComparingTo("0.00");
        assertThat(inter.totalAmount()).isEqualByComparingTo("3218.00");

        // Exempt mode yields zero tax
        ComputedDocument exempt = MonetaryCalculator.calculate(
                List.of(new LineInput("Digital Multimeter", null, BigDecimal.ONE, "NOS", new BigDecimal("1200.00"), new BigDecimal("18.00"))),
                TaxMode.EXEMPT, BigDecimal.ZERO, BigDecimal.ZERO, false, RoundingMode.HALF_UP
        );
        assertThat(exempt.totalAmount()).isEqualByComparingTo("1200.00");
        assertThat(exempt.igstAmount()).isEqualByComparingTo("0.00");

        // Discount exceeding subtotal rejected
        assertThatThrownBy(() -> MonetaryCalculator.calculate(
                List.of(new LineInput("Gauge", null, BigDecimal.ONE, "NOS", new BigDecimal("100.00"), new BigDecimal("18.00"))),
                TaxMode.INTRA_STATE, new BigDecimal("150.00"), BigDecimal.ZERO, false, RoundingMode.HALF_UP))
                .isInstanceOf(ApiProblemException.class);

        // Indian FY calculation (Apr-Mar)
        assertThat(DocumentSequenceService.resolveFinancialYear(LocalDate.of(2026, 12, 18), 4)).isEqualTo("26-27");
        assertThat(DocumentSequenceService.resolveFinancialYear(LocalDate.of(2027, 3, 31), 4)).isEqualTo("26-27");
        assertThat(DocumentSequenceService.resolveFinancialYear(LocalDate.of(2027, 4, 1), 4)).isEqualTo("27-28");
    }
}
