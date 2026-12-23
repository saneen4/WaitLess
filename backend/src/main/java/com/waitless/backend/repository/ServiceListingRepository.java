package com.waitless.backend.repository;

import com.waitless.backend.model.ServiceListing;
import java.util.List;
import org.springframework.data.jpa.repository.JpaRepository;

public interface ServiceListingRepository extends JpaRepository<ServiceListing, Long> {
    List<ServiceListing> findByActiveTrueAndProviderIsNotNullOrderByWaitingTimeMinutesAsc();
    List<ServiceListing> findByProvider_IdOrderByWaitingTimeMinutesAsc(Long providerId);
    boolean existsByProvider_Id(Long providerId);
}
