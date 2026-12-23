package com.waitless.backend.repository;

import com.waitless.backend.model.ProviderAccount;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;

public interface ProviderAccountRepository extends JpaRepository<ProviderAccount, Long> {
    Optional<ProviderAccount> findByEmailIgnoreCase(String email);
    boolean existsByEmailIgnoreCase(String email);
}
