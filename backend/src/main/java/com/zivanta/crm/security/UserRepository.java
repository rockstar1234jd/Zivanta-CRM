package com.zivanta.crm.security;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface UserRepository extends JpaRepository<UserEntity, UUID> {
    @Query("SELECT u FROM UserEntity u WHERE LOWER(u.email) = LOWER(:email)")
    Optional<UserEntity> findByEmailIgnoreCase(String email);

    List<UserEntity> findByCompanyIdOrderByFullNameAsc(UUID companyId);

    Optional<UserEntity> findByCompanyIdAndId(UUID companyId, UUID id);

    @Query("SELECT u FROM UserEntity u WHERE u.companyId = :companyId AND LOWER(u.email) = LOWER(:email)")
    Optional<UserEntity> findByCompanyIdAndEmailIgnoreCase(UUID companyId, String email);
}
