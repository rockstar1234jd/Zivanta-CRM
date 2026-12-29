package com.zivanta.crm.expense;

import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import java.util.UUID;

public final class ExpenseDtos {

    private ExpenseDtos() {}

    public record ExpenseCreateRequest(
            @NotNull LocalDate expenseDate,
            @NotBlank @Size(max = 60) String category,
            @NotBlank @Size(max = 200) String title,
            @Size(max = 160) String paidTo,
            @Size(max = 120) String paidBy,
            @NotNull @DecimalMin("0.00") BigDecimal amount,
            boolean gstIncluded,
            @DecimalMin("0.00") BigDecimal gstAmount,
            @Size(max = 30) String paymentMethod,
            @Size(max = 120) String paymentReference,
            @NotNull ExpenseStatus status,
            @Size(max = 2000) String notes
    ) {}

    public record ExpenseUpdateRequest(
            @NotNull Long version,
            @NotNull LocalDate expenseDate,
            @NotBlank @Size(max = 60) String category,
            @NotBlank @Size(max = 200) String title,
            @Size(max = 160) String paidTo,
            @Size(max = 120) String paidBy,
            @NotNull @DecimalMin("0.00") BigDecimal amount,
            boolean gstIncluded,
            @DecimalMin("0.00") BigDecimal gstAmount,
            @Size(max = 30) String paymentMethod,
            @Size(max = 120) String paymentReference,
            @NotNull ExpenseStatus status,
            @Size(max = 2000) String notes
    ) {}

    public record ExpenseDto(
            UUID id,
            String expenseNumber,
            LocalDate expenseDate,
            String category,
            String title,
            String paidTo,
            String paidBy,
            BigDecimal amount,
            boolean gstIncluded,
            BigDecimal gstAmount,
            String paymentMethod,
            String paymentReference,
            ExpenseStatus status,
            String notes,
            boolean hasReceiptFile,
            String receiptFileName,
            String receiptMimeType,
            Long receiptSizeBytes,
            long version,
            Instant createdAt,
            Instant updatedAt
    ) {}

    public record ExpenseSummaryDto(
            long totalCount,
            long withReceiptCount,
            BigDecimal totalExpenseInr,
            BigDecimal thisMonthExpenseInr,
            BigDecimal pendingReimbursementInr,
            BigDecimal unpaidInr,
            Map<String, BigDecimal> categoryTotals
    ) {}

    public record ExpenseListResponse(
            ExpenseSummaryDto summary,
            List<ExpenseDto> items
    ) {}

    public record ExpenseReceiptDownload(
            String fileName,
            String mimeType,
            byte[] data
    ) {}
}
