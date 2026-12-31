package com.zivanta.crm.config;

import com.zivanta.crm.client.ClientDtos.AddressInput;
import com.zivanta.crm.client.ClientDtos.ClientCreateRequest;
import com.zivanta.crm.client.ClientDtos.ContactInput;
import com.zivanta.crm.client.ClientRepository;
import com.zivanta.crm.client.ClientService;
import com.zivanta.crm.company.CompanyEntity;
import com.zivanta.crm.company.CompanyRepository;
import com.zivanta.crm.company.CompanySettingsEntity;
import com.zivanta.crm.company.CompanySettingsRepository;
import com.zivanta.crm.security.RoleEntity;
import com.zivanta.crm.security.RoleRepository;
import com.zivanta.crm.security.UserEntity;
import com.zivanta.crm.security.UserRepository;
import jakarta.persistence.EntityManager;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.CommandLineRunner;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.util.StringUtils;

import java.util.List;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;

@Component
@ConditionalOnProperty(name = "zivanta.seed.demo", havingValue = "true")
public class DevDataSeeder implements CommandLineRunner {

    private static final Logger log = LoggerFactory.getLogger(DevDataSeeder.class);
    public static final UUID DEMO_COMPANY_ID = UUID.fromString("00000000-0000-0000-0000-000000000001");
    public static final UUID DEMO_ADMIN_ID = UUID.fromString("00000000-0000-0000-0000-000000000010");
    private static final long SEED_ADVISORY_LOCK_KEY = 84729103L;

    private final CompanyRepository companyRepository;
    private final CompanySettingsRepository settingsRepository;
    private final RoleRepository roleRepository;
    private final UserRepository userRepository;
    private final ClientRepository clientRepository;
    private final ClientService clientService;
    private final PasswordEncoder passwordEncoder;
    private final EntityManager entityManager;

    @Value("${zivanta.seed.admin-email:admin@zivanta.com}")
    private String adminEmail;

    @Value("${zivanta.seed.admin-password:admin@123}")
    private String adminPassword;

    public DevDataSeeder(
            CompanyRepository companyRepository,
            CompanySettingsRepository settingsRepository,
            RoleRepository roleRepository,
            UserRepository userRepository,
            ClientRepository clientRepository,
            ClientService clientService,
            PasswordEncoder passwordEncoder,
            EntityManager entityManager) {
        this.companyRepository = companyRepository;
        this.settingsRepository = settingsRepository;
        this.roleRepository = roleRepository;
        this.userRepository = userRepository;
        this.clientRepository = clientRepository;
        this.clientService = clientService;
        this.passwordEncoder = passwordEncoder;
        this.entityManager = entityManager;
    }

    @Override
    @Transactional
    public void run(String... args) {
        if (companyRepository.existsById(DEMO_COMPANY_ID)
                && userRepository.findById(DEMO_ADMIN_ID).filter(u -> StringUtils.hasText(u.getEmail())).isPresent()
                && clientRepository.count() > 0) {
            return;
        }

        // Serialize concurrent serverless cold-start boots so parallel containers do not collide on seed inserts
        entityManager.createNativeQuery("SELECT pg_advisory_xact_lock(:lockKey)")
                .setParameter("lockKey", SEED_ADVISORY_LOCK_KEY)
                .getSingleResult();

        String resolvedEmail = StringUtils.hasText(adminEmail) ? adminEmail.trim() : "admin@zivanta.com";
        String resolvedPassword = StringUtils.hasText(adminPassword) ? adminPassword : "admin@123";

        if (companyRepository.findById(DEMO_COMPANY_ID).isEmpty()) {
            CompanyEntity company = new CompanyEntity();
            company.setId(DEMO_COMPANY_ID);
            company.setCode("ZIVANTA_DEMO");
            company.setLegalName("Zivanta Demo Calibration Services Pvt. Ltd.");
            company.setTradeName("Zivanta Demo");
            companyRepository.save(company);

            CompanySettingsEntity settings = new CompanySettingsEntity();
            settings.setCompanyId(DEMO_COMPANY_ID);
            settings.setStateCode("07");
            settings.setAddressLine("Plot 42, Synthetic Industrial Estate, New Delhi - 110001");
            settings.setEmail("demo@zivanta-demo.local");
            settings.setPhone("+91 9000000001");
            settingsRepository.save(settings);
        }

        Optional<UserEntity> existingById = userRepository.findById(DEMO_ADMIN_ID);
        if (existingById.isPresent()) {
            UserEntity admin = existingById.get();
            if (!StringUtils.hasText(admin.getEmail())) {
                admin.setEmail(resolvedEmail);
                admin.setPasswordHash(passwordEncoder.encode(resolvedPassword));
                admin.setActive(true);
                userRepository.save(admin);
                log.info("Repaired seeded admin user email: {}", resolvedEmail);
            }
        } else if (userRepository.findByEmailIgnoreCase(resolvedEmail).isEmpty()) {
            RoleEntity adminRole = roleRepository.findByCode("ADMIN").orElseThrow();
            UserEntity admin = new UserEntity();
            admin.setId(DEMO_ADMIN_ID);
            admin.setCompanyId(DEMO_COMPANY_ID);
            admin.setEmail(resolvedEmail);
            admin.setFullName("Demo Administrator");
            admin.setPasswordHash(passwordEncoder.encode(resolvedPassword));
            admin.setActive(true);
            admin.setRoles(Set.of(adminRole));
            userRepository.save(admin);
            log.info("Seeded dev demo admin user: {}", resolvedEmail);
        }

        seedRoleUserIfAbsent("00000000-0000-0000-0000-000000000011", "sales@zivanta-demo.local", "Demo Sales Executive",
                "SALES", resolvedPassword);
        seedRoleUserIfAbsent("00000000-0000-0000-0000-000000000012", "ops@zivanta-demo.local",
                "Demo Operations Engineer", "OPERATIONS", resolvedPassword);
        seedRoleUserIfAbsent("00000000-0000-0000-0000-000000000013", "accounts@zivanta-demo.local",
                "Demo Accounts Officer", "ACCOUNTS", resolvedPassword);

        if (clientRepository.count() == 0) {
            seedClient("Apex Precision Engineering Pvt. Ltd.", "07", "29ABCDE1234F1Z5",
                    "Raghav Mehta", "raghav@apex-demo.local", "+91 9000000101",
                    "Unit 14, Okhla Industrial Area Phase II", "New Delhi", "Delhi", "110020");
            seedClient("Horizon Asphalt & Testing Labs", "07", null,
                    "Priya Nair", "priya@horizon-demo.local", "+91 9000000102",
                    "Sector 18, Gurugram Road", "Gurugram", "Haryana", "122015");
            seedClient("Metro Thermo Controls India", "27", "27AABCM9999K1Z2",
                    "Suresh Kulkarni", "suresh@metrothermo-demo.local", "+91 9000000103",
                    "MIDC Bhosari Plot 78", "Pune", "Maharashtra", "411026");
        }
    }

    private void seedRoleUserIfAbsent(String uuidStr, String email, String fullName, String roleCode, String rawPassword) {
        UUID id = UUID.fromString(uuidStr);
        if (userRepository.findById(id).isEmpty() && userRepository.findByEmailIgnoreCase(email).isEmpty()) {
            RoleEntity role = roleRepository.findByCode(roleCode).orElseThrow();
            UserEntity u = new UserEntity();
            u.setId(id);
            u.setCompanyId(DEMO_COMPANY_ID);
            u.setEmail(email);
            u.setFullName(fullName);
            u.setPasswordHash(passwordEncoder.encode(rawPassword));
            u.setActive(true);
            u.setRoles(Set.of(role));
            userRepository.save(u);
        }
    }

    private void seedClient(
            String name,
            String stateCode,
            String gstin,
            String contactName,
            String contactEmail,
            String contactPhone,
            String line1,
            String city,
            String state,
            String pincode) {
        clientService.create(
                DEMO_COMPANY_ID,
                DEMO_ADMIN_ID,
                new ClientCreateRequest(
                        null,
                        name,
                        gstin,
                        stateCode,
                        "Synthetic demo record for local Sprint 1 development.",
                        List.of(new ContactInput(null, contactName, "Quality Manager", contactEmail, contactPhone,
                                true)),
                        List.of(new AddressInput(null, "BOTH", line1, null, city, state, stateCode, pincode, true))));
    }
}
