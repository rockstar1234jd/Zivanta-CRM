package com.zivanta.crm.company;

import org.springframework.data.jpa.repository.JpaRepository;

import java.util.UUID;

public interface CompanySettingsRepository extends JpaRepository<CompanySettingsEntity, UUID> {
}
