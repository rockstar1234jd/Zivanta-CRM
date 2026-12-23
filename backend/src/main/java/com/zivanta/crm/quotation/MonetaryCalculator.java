package com.zivanta.crm.quotation;

import com.zivanta.crm.common.ApiProblemException;
import org.springframework.http.HttpStatus;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.ArrayList;
import java.util.List;

public final class MonetaryCalculator {

    private static final BigDecimal HUNDRED = new BigDecimal("100");
    private static final BigDecimal SITE_VISIT_GST_RATE = new BigDecimal("18.00");

    private MonetaryCalculator() {}

    public record LineInput(
            String description,
            String hsnSac,
            BigDecimal qty,
            String unit,
            BigDecimal unitRate,
            BigDecimal gstRate
    ) {}

    public record ComputedLine(
            int lineNo,
            String description,
            String hsnSac,
            BigDecimal qty,
            String unit,
            BigDecimal unitRate,
            BigDecimal gstRate,
            BigDecimal lineAmount,
            BigDecimal taxAmount,
            BigDecimal lineTotal
    ) {}

    public record ComputedDocument(
            List<ComputedLine> lines,
            BigDecimal subtotalAmount,
            BigDecimal discountAmount,
            BigDecimal cgstAmount,
            BigDecimal sgstAmount,
            BigDecimal igstAmount,
            BigDecimal siteVisitCharges,
            BigDecimal totalAmount
    ) {}

    public record PaymentSplit(BigDecimal advanceAmount, BigDecimal balanceAmount) {}

    public static ComputedDocument calculate(
            List<LineInput> inputs,
            TaxMode taxMode,
            BigDecimal discountInput,
            BigDecimal siteVisitInput,
            boolean siteVisitTaxable,
            RoundingMode roundingMode
    ) {
        if (inputs == null || inputs.isEmpty()) {
            throw new ApiProblemException(HttpStatus.BAD_REQUEST, "EMPTY_LINE_ITEMS",
                    "At least one line item is required.");
        }
        RoundingMode rm = roundingMode == null ? RoundingMode.HALF_UP : roundingMode;
        BigDecimal discount = nonNegative(discountInput, "discountAmount").setScale(2, rm);
        BigDecimal siteVisit = nonNegative(siteVisitInput, "siteVisitCharges").setScale(2, rm);

        List<ComputedLine> lines = new ArrayList<>();
        BigDecimal subtotal = BigDecimal.ZERO.setScale(2, rm);
        BigDecimal totalLineTaxBeforeDiscount = BigDecimal.ZERO.setScale(2, rm);

        int idx = 1;
        for (LineInput in : inputs) {
            if (in.qty() == null || in.qty().compareTo(BigDecimal.ZERO) <= 0) {
                throw new ApiProblemException(HttpStatus.BAD_REQUEST, "INVALID_QTY", "Quantity must be positive");
            }
            BigDecimal rate = nonNegative(in.unitRate(), "unitRate").setScale(2, rm);
            BigDecimal gstRate = nonNegative(in.gstRate(), "gstRate").setScale(2, rm);
            if (gstRate.compareTo(new BigDecimal("28.00")) > 0) {
                throw new ApiProblemException(HttpStatus.BAD_REQUEST, "INVALID_GST_RATE",
                        "GST rate cannot exceed 28%");
            }

            BigDecimal lineAmount = in.qty().multiply(rate).setScale(2, rm);
            BigDecimal effectiveGstRate = (taxMode == TaxMode.EXEMPT || taxMode == TaxMode.NON_GST)
                    ? BigDecimal.ZERO.setScale(2, rm)
                    : gstRate;
            BigDecimal lineTax = lineAmount.multiply(effectiveGstRate).divide(HUNDRED, 2, rm);
            BigDecimal lineTotal = lineAmount.add(lineTax).setScale(2, rm);

            subtotal = subtotal.add(lineAmount);
            totalLineTaxBeforeDiscount = totalLineTaxBeforeDiscount.add(lineTax);

            lines.add(new ComputedLine(
                    idx++,
                    in.description().trim(),
                    in.hsnSac(),
                    in.qty().setScale(3, rm),
                    (in.unit() == null || in.unit().isBlank()) ? "NOS" : in.unit().trim(),
                    rate,
                    effectiveGstRate,
                    lineAmount,
                    lineTax,
                    lineTotal
            ));
        }

        if (discount.compareTo(subtotal) > 0) {
            throw new ApiProblemException(HttpStatus.BAD_REQUEST, "INVALID_DISCOUNT",
                    "Discount cannot exceed item subtotal");
        }

        // Pre-tax discount proportionally scales item tax
        BigDecimal itemsTax = totalLineTaxBeforeDiscount;
        if (discount.compareTo(BigDecimal.ZERO) > 0 && subtotal.compareTo(BigDecimal.ZERO) > 0) {
            BigDecimal netRatio = subtotal.subtract(discount).divide(subtotal, 8, rm);
            itemsTax = BigDecimal.ZERO.setScale(2, rm);
            for (ComputedLine line : lines) {
                BigDecimal discountedBase = line.lineAmount().multiply(netRatio);
                BigDecimal discountedLineTax = discountedBase.multiply(line.gstRate()).divide(HUNDRED, 2, rm);
                itemsTax = itemsTax.add(discountedLineTax);
            }
        }

        BigDecimal siteVisitTax = BigDecimal.ZERO.setScale(2, rm);
        if (siteVisitTaxable && taxMode != TaxMode.EXEMPT && taxMode != TaxMode.NON_GST && siteVisit.compareTo(BigDecimal.ZERO) > 0) {
            siteVisitTax = siteVisit.multiply(SITE_VISIT_GST_RATE).divide(HUNDRED, 2, rm);
        }

        BigDecimal totalTax = itemsTax.add(siteVisitTax).setScale(2, rm);
        BigDecimal cgst = BigDecimal.ZERO.setScale(2, rm);
        BigDecimal sgst = BigDecimal.ZERO.setScale(2, rm);
        BigDecimal igst = BigDecimal.ZERO.setScale(2, rm);

        if (taxMode == TaxMode.INTRA_STATE) {
            cgst = totalTax.divide(new BigDecimal("2"), 2, rm);
            sgst = totalTax.subtract(cgst).setScale(2, rm);
        } else if (taxMode == TaxMode.INTER_STATE) {
            igst = totalTax;
        }

        BigDecimal total = subtotal
                .subtract(discount)
                .add(cgst)
                .add(sgst)
                .add(igst)
                .add(siteVisit)
                .setScale(2, rm);

        return new ComputedDocument(lines, subtotal, discount, cgst, sgst, igst, siteVisit, total);
    }

    public static PaymentSplit splitPayment(BigDecimal totalAmount, BigDecimal advancePct, RoundingMode rm) {
        RoundingMode mode = rm == null ? RoundingMode.HALF_UP : rm;
        BigDecimal adv = totalAmount.multiply(advancePct).divide(HUNDRED, 2, mode);
        BigDecimal bal = totalAmount.subtract(adv).setScale(2, mode);
        return new PaymentSplit(adv, bal);
    }

    private static BigDecimal nonNegative(BigDecimal val, String field) {
        if (val == null) {
            return BigDecimal.ZERO;
        }
        if (val.compareTo(BigDecimal.ZERO) < 0) {
            throw new ApiProblemException(HttpStatus.BAD_REQUEST, "NEGATIVE_AMOUNT",
                    field + " cannot be negative");
        }
        return val;
    }
}
