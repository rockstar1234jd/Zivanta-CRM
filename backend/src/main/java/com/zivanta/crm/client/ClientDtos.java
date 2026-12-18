package com.zivanta.crm.client;

import jakarta.validation.Valid;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;

public final class ClientDtos {
    private ClientDtos() {}

    public record ContactInput(
            UUID id,
            @NotBlank @Size(max = 120) String name,
            @Size(max = 80) String designation,
            @Email @Size(max = 150) String email,
            @Size(max = 40) String phone,
            boolean isPrimary
    ) {}

    public record AddressInput(
            UUID id,
            @Pattern(regexp = "BILLING|SERVICE|BOTH") String addressType,
            @NotBlank @Size(max = 200) String line1,
            @Size(max = 200) String line2,
            @Size(max = 80) String city,
            @Size(max = 80) String state,
            @Pattern(regexp = "^[0-9]{2}$|^$") String stateCode,
            @Size(max = 12) String pincode,
            boolean isDefault
    ) {}

    public record ClientCreateRequest(
            UUID id,
            @NotBlank @Size(max = 200) String name,
            @Size(max = 15) String gstin,
            @Pattern(regexp = "^[0-9]{2}$|^$") String stateCode,
            @Size(max = 2000) String notes,
            @Valid List<ContactInput> contacts,
            @Valid List<AddressInput> addresses
    ) {}

    public record ClientUpdateRequest(
            @NotNull Long version,
            @NotBlank @Size(max = 200) String name,
            @Size(max = 15) String gstin,
            @Pattern(regexp = "^[0-9]{2}$|^$") String stateCode,
            @Size(max = 2000) String notes,
            @Valid List<ContactInput> contacts,
            @Valid List<AddressInput> addresses
    ) {}

    public record ClientArchiveRequest(
            @NotNull Long version
    ) {}

    public record ContactDto(
            UUID id,
            String name,
            String designation,
            String email,
            String phone,
            boolean isPrimary
    ) {}

    public record AddressDto(
            UUID id,
            String addressType,
            String line1,
            String line2,
            String city,
            String state,
            String stateCode,
            String pincode,
            boolean isDefault
    ) {}

    public record ClientDto(
            UUID id,
            UUID companyId,
            String name,
            String gstin,
            String stateCode,
            ClientStatus status,
            String notes,
            long version,
            Instant createdAt,
            Instant updatedAt,
            Instant archivedAt,
            List<ContactDto> contacts,
            List<AddressDto> addresses
    ) {}

    public record ClientTimelineEventDto(
            UUID id,
            String action,
            String entityType,
            UUID actorUserId,
            Map<String, Object> summary,
            Instant createdAt
    ) {}
}
