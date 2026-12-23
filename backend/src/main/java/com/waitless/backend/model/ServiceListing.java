package com.waitless.backend.model;

import com.fasterxml.jackson.annotation.JsonIgnore;
import com.waitless.backend.model.QueueActivityObservation;
import jakarta.persistence.CascadeType;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.FetchType;
import jakarta.persistence.OneToOne;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.OneToMany;
import jakarta.persistence.PrePersist;
import jakarta.persistence.PreUpdate;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.List;

@Entity
public class ServiceListing {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    private String name;
    private String category;
    @jakarta.persistence.Column(length = 120)
    private String institutionName;
    private String location;
    private Double latitude;
    private Double longitude;
    @jakarta.persistence.Column(length = 1000)
    private String mapsUrl;
    private Integer waitingTimeMinutes;
    private Integer doctorCount;
    private String offerMessage;
    private boolean active = true;
    private Boolean openNow;
    private LocalDateTime updatedAt;
    @jakarta.persistence.Lob
    @jakarta.persistence.Column(columnDefinition = "MEDIUMTEXT")
    private String crowdCameraImage;
    private LocalDateTime crowdCameraUpdatedAt;

    @JsonIgnore
    @OneToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "provider_id", unique = true)
    private ProviderAccount provider;

    @OneToMany(cascade = CascadeType.ALL, orphanRemoval = true)
    @JoinColumn(name = "service_listing_id")
    private List<ServiceFacility> facilities = new ArrayList<>();

    @OneToMany(cascade = CascadeType.ALL, orphanRemoval = true)
    @JoinColumn(name = "service_listing_id")
    private List<QueueGroup> queueGroups = new ArrayList<>();

    @OneToMany(cascade = CascadeType.ALL, orphanRemoval = true)
    @JoinColumn(name = "service_listing_id")
    private List<ClinicDoctor> doctors = new ArrayList<>();

    @JsonIgnore
    @OneToMany(cascade = CascadeType.ALL, orphanRemoval = true)
    @JoinColumn(name = "service_listing_id")
    private List<WaitTimeObservation> waitTimeObservations = new ArrayList<>();

    @JsonIgnore
    @OneToMany(cascade = CascadeType.ALL, orphanRemoval = true)
    @JoinColumn(name = "service_listing_id")
    private List<QueueActivityObservation> queueActivityObservations = new ArrayList<>();

    @PrePersist
    @PreUpdate
    public void updateTimestamp() {
        updatedAt = LocalDateTime.now();
    }

    public Long getId() {
        return id;
    }

    public void setId(Long id) {
        this.id = id;
    }

    public String getName() {
        return name;
    }

    public void setName(String name) {
        this.name = name;
    }

    public String getCategory() {
        return category;
    }

    public void setCategory(String category) {
        this.category = category;
    }

    public String getInstitutionName() {
        return institutionName;
    }

    public void setInstitutionName(String institutionName) {
        this.institutionName = institutionName;
    }

    public String getLocation() {
        return location;
    }

    public Double getLatitude() {
        return latitude;
    }

    public void setLatitude(Double latitude) {
        this.latitude = latitude;
    }

    public Double getLongitude() {
        return longitude;
    }

    public void setLongitude(Double longitude) {
        this.longitude = longitude;
    }

    public String getMapsUrl() {
        return mapsUrl;
    }

    public void setLocation(String location) {
        this.location = location;
    }

    public void setMapsUrl(String mapsUrl) {
        this.mapsUrl = mapsUrl;
    }

    public Integer getWaitingTimeMinutes() {
        return waitingTimeMinutes;
    }

    public void setWaitingTimeMinutes(Integer waitingTimeMinutes) {
        this.waitingTimeMinutes = waitingTimeMinutes;
    }

    public Integer getDoctorCount() {
        return doctorCount;
    }

    public void setDoctorCount(Integer doctorCount) {
        this.doctorCount = doctorCount;
    }

    public String getOfferMessage() {
        return offerMessage;
    }

    public void setOfferMessage(String offerMessage) {
        this.offerMessage = offerMessage;
    }

    public boolean isActive() {
        return active;
    }

    public void setActive(boolean active) {
        this.active = active;
    }

    public Boolean getOpenNow() {
        return openNow;
    }

    public void setOpenNow(Boolean openNow) {
        this.openNow = openNow;
    }

    public LocalDateTime getUpdatedAt() {
        return updatedAt;
    }

    public void setUpdatedAt(LocalDateTime updatedAt) {
        this.updatedAt = updatedAt;
    }

    public String getCrowdCameraImage() {
        return crowdCameraImage;
    }

    public void setCrowdCameraImage(String crowdCameraImage) {
        this.crowdCameraImage = crowdCameraImage;
    }

    public LocalDateTime getCrowdCameraUpdatedAt() {
        return crowdCameraUpdatedAt;
    }

    public void setCrowdCameraUpdatedAt(LocalDateTime crowdCameraUpdatedAt) {
        this.crowdCameraUpdatedAt = crowdCameraUpdatedAt;
    }

    public ProviderAccount getProvider() {
        return provider;
    }

    public void setProvider(ProviderAccount provider) {
        this.provider = provider;
    }

    public List<ServiceFacility> getFacilities() {
        return facilities;
    }

    public void setFacilities(List<ServiceFacility> facilities) {
        this.facilities = facilities;
    }

    public List<QueueGroup> getQueueGroups() {
        return queueGroups;
    }

    public void setQueueGroups(List<QueueGroup> queueGroups) {
        this.queueGroups = queueGroups;
    }

    public List<ClinicDoctor> getDoctors() {
        return doctors;
    }

    public void setDoctors(List<ClinicDoctor> doctors) {
        this.doctors = doctors == null ? new ArrayList<>() : doctors;
    }

    public List<WaitTimeObservation> getWaitTimeObservations() {
        return waitTimeObservations;
    }

    public List<QueueActivityObservation> getQueueActivityObservations() {
        return queueActivityObservations;
    }
}
