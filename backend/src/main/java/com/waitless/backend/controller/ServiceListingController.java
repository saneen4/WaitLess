package com.waitless.backend.controller;

import java.io.IOException;
import java.time.DayOfWeek;
import java.time.Duration;
import java.time.LocalDateTime;
import java.time.LocalTime;
import java.time.format.TextStyle;
import java.util.Base64;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;

import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.security.core.Authentication;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;
import org.springframework.web.server.ResponseStatusException;

import com.waitless.backend.model.ClinicDoctor;
import com.waitless.backend.model.ProviderAccount;
import com.waitless.backend.model.QueueActivityObservation;
import com.waitless.backend.model.QueueGroup;
import com.waitless.backend.model.ServiceFacility;
import com.waitless.backend.model.ServiceListing;
import com.waitless.backend.model.WaitTimeObservation;
import com.waitless.backend.repository.ProviderAccountRepository;
import com.waitless.backend.repository.ServiceListingRepository;
import com.waitless.backend.service.MlPredictionClient;

@RestController
@RequestMapping("/api/services")
public class ServiceListingController {
    private final ServiceListingRepository repository;
    private final ProviderAccountRepository accounts;
    private final MlPredictionClient mlPredictionClient;

    public ServiceListingController(
            ServiceListingRepository repository,
            ProviderAccountRepository accounts,
            MlPredictionClient mlPredictionClient) {
        this.repository = repository;
        this.accounts = accounts;
        this.mlPredictionClient = mlPredictionClient;
    }

    @GetMapping
    @Transactional(readOnly = true)
    public List<PublicServiceResponse> listServices() {
        List<ServiceListing> services =
                repository.findByActiveTrueAndProviderIsNotNullOrderByWaitingTimeMinutesAsc();
        initializeDetails(services);
        return services.stream().map(this::publicServiceResponse).toList();
    }

    @GetMapping("/mine")
    @Transactional(readOnly = true)
    public List<ProviderServiceResponse> listMyServices(Authentication authentication) {
        ProviderAccount provider = currentProvider(authentication);
        List<ServiceListing> services =
                repository.findByProvider_IdOrderByWaitingTimeMinutesAsc(provider.getId());
        initializeDetails(services);
        return services.stream().map(this::providerServiceResponse).toList();
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    public ServiceListing createService(
            @RequestBody ServiceListing service,
            Authentication authentication) {
        ProviderAccount provider = currentProvider(authentication);
        if (repository.existsByProvider_Id(provider.getId())) {
            throw new ResponseStatusException(HttpStatus.CONFLICT,
                    "This provider account already has a business listing.");
        }
        service.setId(null);
        validateCoordinates(service.getLatitude(), service.getLongitude());
        service.setMapsUrl(validateGoogleMapsUrl(service.getMapsUrl()));
        service.setInstitutionName(sanitizeInstitutionName(service.getInstitutionName()));
        service.setOfferMessage(sanitizeStatusNote(service.getOfferMessage()));
        service.setProvider(provider);
        if (isBarberCategory(service.getCategory())) {
            ensureDefaultBarberAvailability(service);
            recordBarberWaitObservation(service);
        }
        return repository.save(service);
    }

    @PutMapping("/{id}")
    @Transactional
    public ServiceListing updateService(
            @PathVariable Long id,
            @RequestBody ServiceListing changes,
            Authentication authentication) {
        ProviderAccount provider = currentProvider(authentication);
        ServiceListing service = repository.findById(id)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND));

        if (service.getProvider() == null
                || !service.getProvider().getId().equals(provider.getId())) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND);
        }

        boolean keepQueueHistory = isTrackedQueueCategory(service.getCategory())
                || isTrackedQueueCategory(changes.getCategory());
        boolean barberListing = isBarberCategory(service.getCategory())
                || isBarberCategory(changes.getCategory());
        Integer oldWait = service.getWaitingTimeMinutes();
        int oldQueue = queuePeopleAhead(service);
        int oldCapacity = availableBarberCount(service);
        validateCoordinates(changes.getLatitude(), changes.getLongitude());
        service.setName(changes.getName());
        service.setCategory(changes.getCategory());
        service.setInstitutionName(sanitizeInstitutionName(changes.getInstitutionName()));
        service.setLocation(changes.getLocation());
        service.setLatitude(changes.getLatitude());
        service.setLongitude(changes.getLongitude());
        service.setMapsUrl(validateGoogleMapsUrl(changes.getMapsUrl()));
        service.setWaitingTimeMinutes(changes.getWaitingTimeMinutes());
        service.setDoctorCount(changes.getDoctorCount());
        service.setOfferMessage(sanitizeStatusNote(changes.getOfferMessage()));
        service.setActive(changes.isActive());
        if (changes.getOpenNow() != null) {
            service.setOpenNow(changes.getOpenNow());
        }

        service.getFacilities().clear();
        for (ServiceFacility facility : changes.getFacilities()) {
            facility.setId(null);
            service.getFacilities().add(facility);
        }

        if (!keepQueueHistory) {
            service.getQueueGroups().clear();
            for (QueueGroup group : changes.getQueueGroups()) {
                group.setId(null);
                service.getQueueGroups().add(group);
            }
        }

        if (barberListing && (!Objects.equals(oldWait, service.getWaitingTimeMinutes())
                || oldQueue != queuePeopleAhead(service)
                || oldCapacity != availableBarberCount(service))) {
            recordBarberWaitObservation(service);
        }
        if (oldQueue != queuePeopleAhead(service)) {
            recordQueueActivityObservation(service);
        }
        service.updateTimestamp();
        repository.save(service);

        initializeDetails(List.of(service));

        return service;
    }

    @PatchMapping("/{id}/profile")
    @Transactional
    public ProfileDetailsResponse updateProfileDetails(
            @PathVariable Long id,
            @RequestBody ProfileDetailsRequest request,
            Authentication authentication) {
        ServiceListing service = ownedService(id, currentProvider(authentication));
        String name = request.name() == null ? "" : request.name().trim();
        String location = request.location() == null ? "" : request.location().trim();
        if (name.isEmpty() || name.length() > 120) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
                    "Name must be between 1 and 120 characters.");
        }
        if (location.isEmpty() || location.length() > 200) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
                    "Location must be between 1 and 200 characters.");
        }
        String institutionName = sanitizeInstitutionName(request.institutionName());
        if (isFacultyCategory(service.getCategory()) && institutionName == null) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
                    "University / College name is required for faculty cabin listings.");
        }

        service.setName(name);
        service.setLocation(location);
        service.setInstitutionName(institutionName);
        service.updateTimestamp();
        return new ProfileDetailsResponse(
                service.getName(), service.getLocation(), service.getInstitutionName());
    }

    public record ProfileDetailsRequest(String name, String location, String institutionName) { }

    public record ProfileDetailsResponse(String name, String location, String institutionName) { }

    @PatchMapping("/{id}/maps-location")
    @Transactional
    public MapsLocationResponse updateMapsLocation(
            @PathVariable Long id,
            @RequestBody MapsLocationRequest request,
            Authentication authentication) {
        ServiceListing service = ownedService(id, currentProvider(authentication));
        validateCoordinates(request.latitude(), request.longitude());
        String mapsUrl = validateGoogleMapsUrl(request.mapsUrl());
        service.setMapsUrl(mapsUrl);
        service.setLatitude(request.latitude());
        service.setLongitude(request.longitude());
        service.updateTimestamp();
        return new MapsLocationResponse(mapsUrl, request.latitude(), request.longitude());
    }

    private void validateCoordinates(Double latitude, Double longitude) {
        if (latitude == null && longitude == null) return;
        if (latitude == null || longitude == null) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
                    "Provide both latitude and longitude, or leave both empty.");
        }
        if (!Double.isFinite(latitude) || latitude < -90.0 || latitude > 90.0
                || !Double.isFinite(longitude) || longitude < -180.0 || longitude > 180.0) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
                    "Enter valid map coordinates (latitude -90 to 90, longitude -180 to 180).");
        }
    }

    private String validateGoogleMapsUrl(String value) {
        if (value == null || value.isBlank()) return null;
        String trimmed = value.trim();
        if (trimmed.length() > 1000) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
                    "Google Maps links must be 1000 characters or fewer.");
        }
        java.net.URI uri;
        try {
            uri = java.net.URI.create(trimmed);
        } catch (IllegalArgumentException exception) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
                    "Enter a valid Google Maps share link.");
        }
        String host = uri.getHost() == null ? "" : uri.getHost().toLowerCase(Locale.ROOT);
        boolean googleMapsHost = host.equals("maps.app.goo.gl") || host.equals("goo.gl")
                || host.equals("maps.google.com") || host.equals("google.com")
                || host.endsWith(".google.com") || host.equals("google.co.in")
                || host.endsWith(".google.co.in");
        if (!"https".equalsIgnoreCase(uri.getScheme()) || !googleMapsHost) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
                    "Use an HTTPS link copied from Google Maps.");
        }
        return uri.toString();
    }



    @PatchMapping("/{id}/open-status")
    @Transactional
    public OpenStatusResponse setOpenStatus(
            @PathVariable Long id,
            @RequestParam boolean openNow,
            Authentication authentication) {
        ProviderAccount provider = currentProvider(authentication);
        ServiceListing service = repository.findById(id)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND));

        if (service.getProvider() == null
                || !service.getProvider().getId().equals(provider.getId())) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND);
        }

        if (!openNow) {
            clearLiveDetailsOnClose(service);
        } else if (isBarberCategory(service.getCategory())) {
            ensureDefaultBarberAvailability(service);
        }
        service.setOpenNow(openNow);
        return new OpenStatusResponse(openNow);
    }

    private void ensureDefaultBarberAvailability(ServiceListing service) {
        if (service.getFacilities().isEmpty()) {
            ServiceFacility defaultChair = new ServiceFacility();
            defaultChair.setLabel("barbers");
            defaultChair.setCapacityPerUnit(1);
            defaultChair.setTotalUnits(1);
            defaultChair.setAvailableUnits(1);
            defaultChair.setCanCombine(false);
            service.getFacilities().add(defaultChair);
            return;
        }
        boolean allUnavailable = service.getFacilities().stream()
                .allMatch(facility -> facility.getAvailableUnits() <= 0);
        if (allUnavailable) {
            ServiceFacility primary = service.getFacilities().get(0);
            primary.setTotalUnits(Math.max(1, primary.getTotalUnits()));
            primary.setAvailableUnits(1);
        }
    }

    private void clearLiveDetailsOnClose(ServiceListing service) {
        LocalDateTime closedAt = LocalDateTime.now();
        for (QueueGroup group : service.getQueueGroups()) {
            if (group.isWaiting()) {
                group.setStatus(QueueGroup.LEFT);
                group.setLeftAt(closedAt);
                group.setName(null);
            }
        }
        service.setWaitingTimeMinutes(null);
        service.setCrowdCameraImage(null);
        service.setCrowdCameraUpdatedAt(null);

        if (isTrackedClinicCategory(service.getCategory())) {
            service.setDoctorCount(0);
        } else if (isBarberCategory(service.getCategory())) {
            service.getFacilities().forEach(facility -> facility.setAvailableUnits(0));
            ensureDefaultBarberAvailability(service);
        } else if (isRestaurantCategory(service.getCategory())) {
            for (ServiceFacility facility : service.getFacilities()) {
                int seats = Math.max(0, facility.getCapacityPerUnit());
                facility.setSeatVacant(new java.util.ArrayList<>(
                        java.util.Collections.nCopies(seats, true)));
                facility.setAvailableUnits(Math.max(0, facility.getTotalUnits()));
            }
        }
    }

    @PatchMapping("/{id}/clinic-details")
    @Transactional
    public ClinicDetailsResponse updateClinicDetails(
            @PathVariable Long id,
            @RequestBody ClinicDetailsRequest changes,
            Authentication authentication) {
        ProviderAccount provider = currentProvider(authentication);
        ServiceListing service = repository.findById(id)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND));
        if (service.getProvider() == null
                || !service.getProvider().getId().equals(provider.getId())) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND);
        }
        if (!isTrackedClinicCategory(service.getCategory())) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
                    "Clinic details can only be updated for a clinic listing.");
        }
        if (changes.doctorCount() == null || changes.doctorCount() < 0
                || (changes.waitingTimeMinutes() != null
                    && (changes.waitingTimeMinutes() < 0 || changes.waitingTimeMinutes() > 240))) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
                    "Enter a non-negative doctor count and a wait time between 0 and 240 minutes.");
        }

        if (changes.doctors() != null) {
            if (changes.doctors().size() > 50) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
                        "You can add up to 50 doctors per clinic listing.");
            }
            List<ClinicDoctor> validatedDoctors = new java.util.ArrayList<>();
            for (DoctorRequest doc : changes.doctors()) {
                String docName = doc == null || doc.name() == null ? "" : doc.name().trim();
                String docSpec = doc == null || doc.specialization() == null ? "" : doc.specialization().trim();
                if (docName.isEmpty() && docSpec.isEmpty()) {
                    continue;
                }
                if (docName.isEmpty() || docName.length() > 120) {
                    throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
                            "Each doctor name must be between 1 and 120 characters.");
                }
                if (docSpec.length() > 120) {
                    throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
                            "Doctor specialization must be 120 characters or fewer.");
                }
                validatedDoctors.add(new ClinicDoctor(docName, docSpec.isEmpty() ? null : docSpec));
            }
            service.getDoctors().clear();
            service.getDoctors().addAll(validatedDoctors);
        }

        service.setWaitingTimeMinutes(changes.waitingTimeMinutes());
        service.setDoctorCount(changes.doctorCount());
        service.updateTimestamp();
        List<DoctorInfo> doctorInfos = mapDoctors(service);
        return new ClinicDetailsResponse(service.getDoctorCount(), service.getWaitingTimeMinutes(), doctorInfos);
    }

    @PatchMapping("/{id}/wait-time")
    @Transactional
    public WaitTimeResponse publishWaitTime(
            @PathVariable Long id,
            @RequestBody WaitTimeRequest changes,
            Authentication authentication) {
        ServiceListing service = ownedService(id, currentProvider(authentication));
        Integer minutes = changes.waitingTimeMinutes();
        if (minutes != null && (minutes < 0 || minutes > 240)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
                    "Wait time must be between 0 and 240 minutes.");
        }
        service.setWaitingTimeMinutes(minutes);
        service.updateTimestamp();
        return new WaitTimeResponse(service.getWaitingTimeMinutes());
    }

    @PatchMapping("/{id}/faculty-status")
    @Transactional
    public FacultyStatusResponse updateFacultyStatus(
            @PathVariable Long id,
            @RequestBody FacultyStatusRequest request,
            Authentication authentication) {
        ServiceListing service = ownedService(id, currentProvider(authentication));
        if (!isFacultyCategory(service.getCategory())) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
                    "Cabin availability updates are only available for faculty cabin listings.");
        }
        if (request.openNow() != null) {
            service.setOpenNow(request.openNow());
        }
        if (request.institutionName() != null) {
            service.setInstitutionName(sanitizeInstitutionName(request.institutionName()));
        }
        service.setOfferMessage(sanitizeStatusNote(request.statusNote()));
        service.updateTimestamp();
        return new FacultyStatusResponse(
                service.getOpenNow(), service.getOfferMessage(), service.getInstitutionName());
    }

    private String sanitizeInstitutionName(String value) {
        if (value == null || value.isBlank()) return null;
        String trimmed = value.trim();
        if (trimmed.length() > 120) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
                    "University / College name must be 120 characters or fewer.");
        }
        return trimmed;
    }

    private String sanitizeStatusNote(String value) {
        if (value == null || value.isBlank()) return null;
        String trimmed = value.trim();
        if (trimmed.length() > 240) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
                    "Status message must be 240 characters or fewer.");
        }
        return trimmed;
    }

    public record FacultyStatusRequest(Boolean openNow, String statusNote, String institutionName) { }

    public record FacultyStatusResponse(Boolean openNow, String statusNote, String institutionName) { }

    public record WaitTimeRequest(Integer waitingTimeMinutes) { }

    public record WaitTimeResponse(Integer waitingTimeMinutes) { }

    public record OpenStatusResponse(boolean openNow) {
    }

    @GetMapping("/ml-metrics")
    public MlPredictionClient.MlMetricsResponse mlModelMetrics() {
        return mlPredictionClient.fetchMetrics()
                .orElseThrow(() -> new ResponseStatusException(
                        HttpStatus.SERVICE_UNAVAILABLE,
                        "Python FastAPI ML service is not reachable right now."));
    }

    @GetMapping("/{id}/ai-wait-estimate")
    @Transactional(readOnly = true)
    public AiWaitEstimateResponse estimateServiceWait(
            @PathVariable Long id,
            Authentication authentication) {
        ServiceListing service = ownedService(id, currentProvider(authentication));
        boolean clinic = isTrackedClinicCategory(service.getCategory());
        boolean barber = isBarberCategory(service.getCategory());
        boolean restaurant = isRestaurantCategory(service.getCategory());
        if (!clinic && !barber && !restaurant) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
                    "AI wait estimates are currently available for clinics, barber shops and restaurants.");
        }

        return estimateForQueueSize(service, queuePeopleAhead(service), clinic, restaurant);
    }

    private AiWaitEstimateResponse estimateForQueueSize(
            ServiceListing service,
            int queueSize,
            boolean clinic,
            boolean restaurant) {
        List<WaitSample> samples = collectWaitSamples(service, clinic, restaurant);
        int staffCapacity = predictionStaffCapacity(service, clinic, restaurant);
        LocalDateTime now = LocalDateTime.now();
        int hourOfDay = now.getHour();
        int dayOfWeek = now.getDayOfWeek().getValue() - 1;
        int recentQueueChange = recentQueueDelta(service);
        Double avgServiceDuration = averageServiceDurationMinutes(service, clinic, restaurant);

        List<MlPredictionClient.MlLocalSample> mlSamples = samples.stream()
                .map(sample -> new MlPredictionClient.MlLocalSample(sample.queueLoad(), sample.waitMinutes()))
                .toList();

        MlPredictionClient.MlPredictRequest mlRequest = new MlPredictionClient.MlPredictRequest(
                clinic ? "clinic" : restaurant ? "restaurant" : "barber",
                queueSize,
                staffCapacity,
                avgServiceDuration,
                hourOfDay,
                dayOfWeek,
                recentQueueChange,
                mlSamples);

        var mlPrediction = mlPredictionClient.predictWait(mlRequest);
        if (mlPrediction.isPresent()) {
            MlPredictionClient.MlPredictResponse prediction = mlPrediction.get();
            return new AiWaitEstimateResponse(
                    prediction.predictedWaitMinutes(),
                    samples.size(),
                    3,
                    queueSize,
                    prediction.message(),
                    "Python FastAPI + Scikit-learn",
                    prediction.modelUsed(),
                    prediction.disclaimer(),
                    prediction.comparison());
        }

        return localFallbackEstimate(service, samples, queueSize, staffCapacity, clinic, restaurant);
    }

    @PostMapping(value = "/{id}/camera-crowd-detect", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    @Transactional(readOnly = true)
    public CameraCrowdDetectResponse detectCrowdFromCamera(
            @PathVariable Long id,
            @RequestParam("file") MultipartFile file,
            Authentication authentication) {
        ServiceListing service = ownedService(id, currentProvider(authentication));
        boolean clinic = isTrackedClinicCategory(service.getCategory());
        boolean barber = isBarberCategory(service.getCategory());
        boolean restaurant = isRestaurantCategory(service.getCategory());
        if (!clinic && !barber && !restaurant) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
                    "Camera crowd check is available for restaurants, clinics, and barber shops.");
        }
        if (file == null || file.isEmpty()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
                    "Choose a camera photo or snapshot to analyze.");
        }
        if (file.getSize() > 8L * 1024L * 1024L) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
                    "Image file must be 8 MB or smaller.");
        }
        String rawType = file.getContentType();
        String lowerName = file.getOriginalFilename() == null ? "" : file.getOriginalFilename().toLowerCase(Locale.ROOT);
        boolean validImageType = rawType != null && rawType.toLowerCase(Locale.ROOT).startsWith("image/");
        boolean validExtension = lowerName.endsWith(".jpg") || lowerName.endsWith(".jpeg")
                || lowerName.endsWith(".png") || lowerName.endsWith(".webp");
        if (!validImageType && !validExtension) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
                    "Upload a valid image file (JPG, PNG, or WebP).");
        }

        byte[] imageBytes;
        try {
            imageBytes = file.getBytes();
        } catch (IOException exception) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
                    "Could not read the uploaded camera image.");
        }

        MediaType mediaType;
        try {
            mediaType = MediaType.parseMediaType(rawType);
        } catch (Exception ignored) {
            mediaType = MediaType.IMAGE_JPEG;
        }

        MlPredictionClient.MlCrowdDetectResponse crowd = mlPredictionClient
                .detectCrowd(imageBytes, file.getOriginalFilename(), mediaType)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE,
                        "Camera crowd detection service is offline or still starting. Try again in a moment."));

        AiWaitEstimateResponse estimate = estimateForQueueSize(
                service, crowd.detectedPeople(), clinic, restaurant);
        return new CameraCrowdDetectResponse(
                crowd.detectedPeople(),
                crowd.annotatedImageDataUrl(),
                estimate.suggestedMinutes(),
                crowd.imageWidth(),
                crowd.imageHeight());
    }

    @PatchMapping("/{id}/camera-crowd-apply")
    @Transactional
    public CameraCrowdApplyResponse applyCameraCrowdCount(
            @PathVariable Long id,
            @RequestBody CameraCrowdApplyRequest request,
            Authentication authentication) {
        ServiceListing service = ownedService(id, currentProvider(authentication));
        boolean clinic = isTrackedClinicCategory(service.getCategory());
        boolean barber = isBarberCategory(service.getCategory());
        boolean restaurant = isRestaurantCategory(service.getCategory());
        if (!clinic && !barber && !restaurant) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
                    "Camera queue updates are available for restaurants, clinics, and barber shops.");
        }
        if (!Boolean.TRUE.equals(service.getOpenNow())) {
            throw new ResponseStatusException(HttpStatus.CONFLICT,
                    "Open the business before applying a camera queue count.");
        }
        if (request.peopleCount() < 0 || request.peopleCount() > 200) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
                    "Detected count must be between 0 and 200.");
        }
        if (request.waitingTimeMinutes() != null
                && (request.waitingTimeMinutes() < 0 || request.waitingTimeMinutes() > 240)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
                    "Wait time must be between 0 and 240 minutes.");
        }

        int oldQueue = queuePeopleAhead(service);
        if (barber) {
            service.getQueueGroups().clear();
            QueueGroup group = new QueueGroup();
            group.setPartySize(1);
            group.setGroupCount(request.peopleCount());
            service.getQueueGroups().add(group);
        } else {
            service.getQueueGroups().removeIf(QueueGroup::isWaiting);
            if (request.peopleCount() > 0) {
                QueueGroup group = new QueueGroup();
                group.setStatus(QueueGroup.WAITING);
                group.setCreatedAt(LocalDateTime.now());
                group.setPeopleAheadAtArrival(0);
                group.setAvailableCapacityAtArrival(availableCapacity(service));
                if (clinic) {
                    group.setPartySize(1);
                    group.setGroupCount(request.peopleCount());
                    group.setName("Walk-in patient");
                } else {
                    group.setPartySize(request.peopleCount());
                    group.setGroupCount(1);
                    group.setName("Waiting area");
                }
                service.getQueueGroups().add(group);
            }
        }

        if (request.waitingTimeMinutes() != null) {
            service.setWaitingTimeMinutes(request.waitingTimeMinutes());
        }
        int newQueue = queuePeopleAhead(service);
        if (oldQueue != newQueue) {
            recordQueueActivityObservation(service);
        }
        if (barber && (oldQueue != newQueue || request.waitingTimeMinutes() != null)) {
            recordBarberWaitObservation(service);
        }
        service.updateTimestamp();
        repository.save(service);
        return new CameraCrowdApplyResponse(newQueue, service.getWaitingTimeMinutes());
    }

    @PatchMapping("/{id}/crowd-camera")
    @Transactional
    public CrowdCameraResponse updateCrowdCamera(
            @PathVariable Long id,
            @RequestBody CrowdCameraRequest request,
            Authentication authentication) {
        ServiceListing service = ownedService(id, currentProvider(authentication));
        if (isFacultyCategory(service.getCategory())) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
                    "Waiting-area CCTV visuals are available for restaurants, clinics, and barber shops.");
        }

        String rawDataUrl = request.imageDataUrl() == null ? null : request.imageDataUrl().trim();
        boolean facesBlurred = false;
        int blurredPeople = 0;
        if (rawDataUrl == null || rawDataUrl.isEmpty()) {
            service.setCrowdCameraImage(null);
            service.setCrowdCameraUpdatedAt(null);
        } else {
            boolean validPrefix = rawDataUrl.startsWith("data:image/jpeg;base64,")
                    || rawDataUrl.startsWith("data:image/png;base64,")
                    || rawDataUrl.startsWith("data:image/webp;base64,");
            if (!validPrefix || rawDataUrl.length() > 2_000_000) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
                        "Provide a valid cropped JPG, PNG, or WebP camera image (under 1.5 MB).");
            }
            String imageToStore = rawDataUrl;
            if (Boolean.TRUE.equals(request.blurFaces())) {
                int commaIdx = rawDataUrl.indexOf(',');
                byte[] imageBytes;
                try {
                    imageBytes = Base64.getDecoder().decode(rawDataUrl.substring(commaIdx + 1));
                } catch (IllegalArgumentException exc) {
                    throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
                            "Could not decode cropped camera image.");
                }
                MediaType mediaType = rawDataUrl.startsWith("data:image/png;base64,")
                        ? MediaType.IMAGE_PNG
                        : rawDataUrl.startsWith("data:image/webp;base64,")
                                ? MediaType.parseMediaType("image/webp")
                                : MediaType.IMAGE_JPEG;
                MlPredictionClient.MlFaceBlurResponse blurred = mlPredictionClient
                        .blurFaces(imageBytes, "cctv-crop.jpg", mediaType)
                        .orElseThrow(() -> new ResponseStatusException(
                                HttpStatus.SERVICE_UNAVAILABLE,
                                "Automatic face blurring service is unavailable. Ensure the ML service (port 8000) is running."));
                if (blurred.imageDataUrl() != null && !blurred.imageDataUrl().isBlank()) {
                    imageToStore = blurred.imageDataUrl();
                    facesBlurred = true;
                    blurredPeople = Math.max(0, blurred.blurredPeople());
                }
            }
            service.setCrowdCameraImage(imageToStore);
            service.setCrowdCameraUpdatedAt(LocalDateTime.now());
        }
        service.updateTimestamp();
        repository.save(service);
        return new CrowdCameraResponse(
                service.getCrowdCameraImage(),
                service.getCrowdCameraUpdatedAt(),
                facesBlurred,
                blurredPeople);
    }

    private List<WaitSample> collectWaitSamples(ServiceListing service, boolean clinic, boolean restaurant) {
        if (clinic || restaurant) {
            return service.getQueueGroups().stream()
                    .filter(group -> QueueGroup.IN_SERVICE.equals(group.getStatus()))
                    .filter(group -> group.getCreatedAt() != null && group.getServiceStartedAt() != null)
                    .filter(group -> group.getPeopleAheadAtArrival() != null)
                    .filter(group -> group.getAvailableCapacityAtArrival() != null)
                    .map(group -> {
                        long seconds = Duration.between(group.getCreatedAt(), group.getServiceStartedAt()).getSeconds();
                        if (seconds < 0 || seconds > 4 * 60 * 60) return null;
                        double capacity = Math.max(1, group.getAvailableCapacityAtArrival());
                        double queueLoad = Math.max(0, group.getPeopleAheadAtArrival()) / capacity;
                        return new WaitSample(queueLoad, seconds / 60.0);
                    })
                    .filter(Objects::nonNull)
                    .toList();
        }
        return service.getWaitTimeObservations().stream()
                .map(observation -> new WaitSample(
                        Math.max(0, observation.getQueueCount())
                                / (double) Math.max(1, observation.getAvailableCapacity()),
                        observation.getReportedWaitMinutes()))
                .toList();
    }

    private int predictionStaffCapacity(ServiceListing service, boolean clinic, boolean restaurant) {
        if (clinic) {
            return Math.max(1, service.getDoctorCount() == null ? 0 : service.getDoctorCount());
        }
        if (restaurant) {
            int totalTables = service.getFacilities().stream()
                    .mapToInt(facility -> Math.max(0, facility.getTotalUnits()))
                    .sum();
            return Math.max(1, totalTables);
        }
        return Math.max(1, availableBarberCount(service));
    }

    private int recentQueueDelta(ServiceListing service) {
        List<QueueActivityObservation> recent = service.getQueueActivityObservations().stream()
                .filter(item -> item.getObservedAt() != null)
                .sorted(Comparator.comparing(QueueActivityObservation::getObservedAt))
                .toList();
        if (recent.size() < 2) return 0;
        return recent.get(recent.size() - 1).getQueueCount()
                - recent.get(recent.size() - 2).getQueueCount();
    }

    private Double averageServiceDurationMinutes(ServiceListing service, boolean clinic, boolean restaurant) {
        if (!clinic && !restaurant) return null;
        var avg = service.getQueueGroups().stream()
                .filter(group -> QueueGroup.IN_SERVICE.equals(group.getStatus()))
                .filter(group -> group.getCreatedAt() != null && group.getServiceStartedAt() != null)
                .mapToDouble(group -> Duration.between(group.getCreatedAt(), group.getServiceStartedAt()).getSeconds() / 60.0)
                .filter(minutes -> minutes > 0 && minutes <= 240)
                .average();
        return avg.isPresent() ? Math.round(avg.getAsDouble() * 10.0) / 10.0 : null;
    }

    private AiWaitEstimateResponse localFallbackEstimate(
            ServiceListing service,
            List<WaitSample> samples,
            int queueSize,
            int currentCapacity,
            boolean clinic,
            boolean restaurant) {
        int sampleCount = samples.size();
        if (sampleCount < 3) {
            return new AiWaitEstimateResponse(null, sampleCount, 3, queueSize,
                    "Python ML service is offline. " + (clinic
                            ? "Complete at least 3 patient visits for local fallback."
                            : restaurant
                                    ? "Complete at least 3 groups of service for local fallback."
                                    : "Save at least 3 queue and wait updates for local fallback."),
                    "Local Fallback",
                    null,
                    "Estimated waiting time only; actual waiting time may vary.",
                    null);
        }

        double sumX = 0, sumY = 0, sumXX = 0, sumXY = 0;
        for (WaitSample sample : samples) {
            sumX += sample.queueLoad();
            sumY += sample.waitMinutes();
            sumXX += sample.queueLoad() * sample.queueLoad();
            sumXY += sample.queueLoad() * sample.waitMinutes();
        }
        double denominator = sampleCount * sumXX - sumX * sumX;
        double slope = Math.abs(denominator) < 0.000001
                ? 0
                : (sampleCount * sumXY - sumX * sumY) / denominator;
        double intercept = (sumY - slope * sumX) / sampleCount;
        double currentLoad = queueSize / (double) Math.max(1, currentCapacity);
        int estimateMinutes = (int) Math.max(0, Math.min(240,
                Math.round(intercept + slope * currentLoad)));

        return new AiWaitEstimateResponse(
                estimateMinutes,
                sampleCount,
                3,
                queueSize,
                "ML service offline; estimated from local historical updates.",
                "Local Fallback Regression",
                "Local Linear Regression",
                "Estimated waiting time only; actual waiting time may vary.",
                null);
    }

    @GetMapping("/{id}/visit-insights")
    @Transactional(readOnly = true)
    public VisitTimeInsightsResponse visitTimeInsights(@PathVariable Long id) {
        ServiceListing service = repository.findById(id)
                .filter(item -> item.isActive() && item.getProvider() != null)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND));
        LocalDateTime cutoff = LocalDateTime.now().minusDays(30);
        List<QueueActivityObservation> observations = service.getQueueActivityObservations().stream()
                .filter(item -> item.getObservedAt() != null && !item.getObservedAt().isBefore(cutoff))
                .toList();
        long daysCovered = observations.stream()
                .map(item -> item.getObservedAt().toLocalDate())
                .distinct()
                .count();

        Map<InsightPeriodKey, List<QueueActivityObservation>> buckets = new HashMap<>();
        for (QueueActivityObservation observation : observations) {
            LocalDateTime observedAt = observation.getObservedAt();
            InsightPeriodKey key = new InsightPeriodKey(observedAt.getDayOfWeek(), observedAt.getHour());
            buckets.computeIfAbsent(key, ignored -> new java.util.ArrayList<>()).add(observation);
        }
        List<VisitTimePeriodResponse> repeatedPeriods = buckets.entrySet().stream()
                .map(entry -> {
                    List<QueueActivityObservation> samples = entry.getValue();
                    long days = samples.stream().map(item -> item.getObservedAt().toLocalDate()).distinct().count();
                    double average = samples.stream().mapToInt(QueueActivityObservation::getQueueCount)
                            .average().orElse(0);
                    InsightPeriodKey key = entry.getKey();
                    String day = key.day().getDisplayName(TextStyle.SHORT, Locale.ENGLISH);
                    String start = LocalTime.of(key.hour(), 0)
                            .format(java.time.format.DateTimeFormatter.ofPattern("h a", Locale.ENGLISH));
                    String end = LocalTime.of((key.hour() + 1) % 24, 0)
                            .format(java.time.format.DateTimeFormatter.ofPattern("h a", Locale.ENGLISH));
                    return new VisitTimePeriodResponse(day + " · " + start + "–" + end,
                            Math.round(average * 10.0) / 10.0, samples.size(), days);
                })
                .filter(period -> period.daysObserved() >= 2)
                .toList();
        List<VisitTimePeriodResponse> quietPeriods = repeatedPeriods.stream()
                .sorted(Comparator.comparingDouble(VisitTimePeriodResponse::averageQueue)
                        .thenComparing(Comparator.comparingLong(VisitTimePeriodResponse::daysObserved).reversed()))
                .limit(3)
                .toList();
        List<VisitTimePeriodResponse> busyPeriods = repeatedPeriods.stream()
                .filter(period -> period.averageQueue() > 0)
                .sorted(Comparator.comparingDouble(VisitTimePeriodResponse::averageQueue).reversed()
                        .thenComparing(Comparator.comparingLong(VisitTimePeriodResponse::daysObserved).reversed()))
                .limit(3)
                .toList();

        String message;
        if (observations.size() < 8 || daysCovered < 3) {
            message = "WaitLess needs at least 8 queue updates across 3 different days before it can suggest reliable visit times.";
        } else if (quietPeriods.isEmpty()) {
            message = "There are not enough repeated weekday and time patterns yet. Check the live queue before visiting.";
        } else {
            message = "Based on " + observations.size() + " queue updates across " + daysCovered
                    + " days in the last 30 days. Use this as a guide and check the live queue before you travel.";
        }
        return new VisitTimeInsightsResponse(observations.size(), daysCovered,
                quietPeriods, busyPeriods, message);
    }

    public record VisitTimePeriodResponse(String period, double averageQueue,
            int observations, long daysObserved) { }
    public record VisitTimeInsightsResponse(int queueUpdates, long daysCovered,
            List<VisitTimePeriodResponse> quietPeriods, List<VisitTimePeriodResponse> busyPeriods,
            String message) { }

    @GetMapping("/{id}/provider-insights")
    @Transactional(readOnly = true)
    public ProviderInsightsResponse providerInsights(
            @PathVariable Long id,
            Authentication authentication) {
        ServiceListing service = ownedService(id, currentProvider(authentication));
        LocalDateTime cutoff = LocalDateTime.now().minusDays(30);
        List<QueueActivityObservation> observations = service.getQueueActivityObservations().stream()
                .filter(item -> item.getObservedAt() != null && !item.getObservedAt().isBefore(cutoff))
                .toList();

        long daysCovered = observations.stream()
                .map(item -> item.getObservedAt().toLocalDate())
                .distinct()
                .count();
        Map<InsightPeriodKey, List<Integer>> buckets = new HashMap<>();
        for (QueueActivityObservation observation : observations) {
            LocalDateTime observedAt = observation.getObservedAt();
            InsightPeriodKey key = new InsightPeriodKey(observedAt.getDayOfWeek(), observedAt.getHour());
            buckets.computeIfAbsent(key, ignored -> new java.util.ArrayList<>())
                    .add(observation.getQueueCount());
        }

        List<BusyPeriodResponse> periods = buckets.entrySet().stream()
                .map(entry -> {
                    double average = entry.getValue().stream().mapToInt(Integer::intValue).average().orElse(0);
                    InsightPeriodKey key = entry.getKey();
                    String day = key.day().getDisplayName(TextStyle.SHORT, Locale.ENGLISH);
                    String start = LocalTime.of(key.hour(), 0)
                            .format(java.time.format.DateTimeFormatter.ofPattern("h a", Locale.ENGLISH));
                    String end = LocalTime.of((key.hour() + 1) % 24, 0)
                            .format(java.time.format.DateTimeFormatter.ofPattern("h a", Locale.ENGLISH));
                    return new BusyPeriodResponse(day + " · " + start + "–" + end,
                            Math.round(average * 10.0) / 10.0, entry.getValue().size());
                })
                .filter(period -> period.averageQueue() > 0)
                .sorted(Comparator.comparingDouble(BusyPeriodResponse::averageQueue).reversed()
                        .thenComparing(Comparator.comparingInt(BusyPeriodResponse::observations).reversed()))
                .limit(3)
                .toList();

        boolean enoughData = observations.size() >= 8 && daysCovered >= 3;
        String message;
        String staffingSuggestion = null;
        if (!enoughData) {
            message = "Keep updating the queue. Insights appear after at least 8 queue updates across 3 different days.";
        } else if (periods.isEmpty()) {
            message = "The recorded queue updates show little or no queue pressure in the last 30 days.";
        } else {
            BusyPeriodResponse busiest = periods.get(0);
            staffingSuggestion = "Consider extra staff coverage around " + busiest.period()
                    + "; the queue averaged " + busiest.averageQueue() + " people across "
                    + busiest.observations() + " updates in that time period.";
            message = "Based on " + observations.size() + " queue updates across " + daysCovered
                    + " days in the last 30 days.";
        }
        return new ProviderInsightsResponse(observations.size(), daysCovered, periods,
                staffingSuggestion, message);
    }

    private record InsightPeriodKey(DayOfWeek day, int hour) { }
    public record BusyPeriodResponse(String period, double averageQueue, int observations) { }
    public record ProviderInsightsResponse(int queueUpdates, long daysCovered,
            List<BusyPeriodResponse> busyPeriods, String staffingSuggestion, String message) { }

    private record WaitSample(double queueLoad, double waitMinutes) { }

    public record AiWaitEstimateResponse(
            Integer suggestedMinutes,
            int sampleCount,
            int requiredSamples,
            int queueCount,
            String message,
            String source,
            String modelUsed,
            String disclaimer,
            MlPredictionClient.ModelComparison comparison) { }

    @PatchMapping("/{serviceId}/facilities/{facilityId}/availability")
    @Transactional
    public FacilityAvailabilityResponse setFacilityAvailability(
            @PathVariable Long serviceId,
            @PathVariable Long facilityId,
            @RequestParam int availableUnits,
            Authentication authentication) {
        ProviderAccount provider = currentProvider(authentication);
        ServiceListing service = repository.findById(serviceId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND));

        if (service.getProvider() == null
                || !service.getProvider().getId().equals(provider.getId())) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND);
        }

        ServiceFacility facility = service.getFacilities().stream()
                .filter(item -> item.getId().equals(facilityId))
                .findFirst()
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND));
        if (availableUnits < 0 || availableUnits > facility.getTotalUnits()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
                    "Vacant table count must be between zero and the total table count.");
        }

        facility.setAvailableUnits(availableUnits);
        if (facility.getCapacityPerUnit() == 1 && !facility.getSeatVacant().isEmpty()) {
            facility.setSeatVacant(List.of(availableUnits > 0));
        }
        service.updateTimestamp();
        return new FacilityAvailabilityResponse(facilityId, availableUnits);
    }

    @PatchMapping("/{serviceId}/tables/clear")
    @Transactional
    public ClearRestaurantTablesResponse clearRestaurantTables(
            @PathVariable Long serviceId,
            Authentication authentication) {
        ServiceListing service = ownedService(serviceId, currentProvider(authentication));
        requireRestaurant(service);
        return new ClearRestaurantTablesResponse(setAllRestaurantSeats(service, true));
    }

    @PatchMapping("/{serviceId}/tables/fill")
    @Transactional
    public FillRestaurantTablesResponse fillRestaurantTables(
            @PathVariable Long serviceId,
            Authentication authentication) {
        ServiceListing service = ownedService(serviceId, currentProvider(authentication));
        requireRestaurant(service);
        return new FillRestaurantTablesResponse(setAllRestaurantSeats(service, false));
    }

    private int setAllRestaurantSeats(ServiceListing service, boolean vacant) {
        int tablesUpdated = 0;
        for (ServiceFacility facility : service.getFacilities()) {
            setFacilitySeats(facility, vacant);
            tablesUpdated += Math.max(0, facility.getTotalUnits());
        }
        service.updateTimestamp();
        return tablesUpdated;
    }

    private void setFacilitySeats(ServiceFacility facility, boolean vacant) {
        int capacityPerTable = Math.max(0, facility.getCapacityPerUnit());
        List<Boolean> seats = new java.util.ArrayList<>(
                java.util.Collections.nCopies(capacityPerTable, vacant));
        facility.setSeatVacant(seats);
        facility.setAvailableUnits(vacant ? Math.max(0, facility.getTotalUnits()) : 0);
    }

    @PatchMapping("/{serviceId}/facilities/{facilityId}/seats/all")
    @Transactional
    public TableSeatsResponse setTableSeatsAvailability(
            @PathVariable Long serviceId,
            @PathVariable Long facilityId,
            @RequestParam boolean vacant,
            Authentication authentication) {
        ServiceListing service = ownedService(serviceId, currentProvider(authentication));
        requireRestaurant(service);
        ServiceFacility facility = findFacility(service, facilityId);
        if (facility.getTotalUnits() != 1) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
                    "Update seats on a single restaurant table.");
        }
        setFacilitySeats(facility, vacant);
        service.updateTimestamp();
        return new TableSeatsResponse(facilityId, vacant);
    }
    @PatchMapping("/{serviceId}/facilities/{facilityId}/seats/{seatIndex}/availability")
    @Transactional
    public SeatAvailabilityResponse setSeatAvailability(
            @PathVariable Long serviceId,
            @PathVariable Long facilityId,
            @PathVariable int seatIndex,
            @RequestParam boolean vacant,
            Authentication authentication) {
        ProviderAccount provider = currentProvider(authentication);
        ServiceListing service = repository.findById(serviceId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND));
        if (service.getProvider() == null
                || !service.getProvider().getId().equals(provider.getId())) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND);
        }

        ServiceFacility facility = service.getFacilities().stream()
                .filter(item -> item.getId().equals(facilityId))
                .findFirst()
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND));
        if (facility.getTotalUnits() != 1 || seatIndex < 0
                || seatIndex >= facility.getCapacityPerUnit()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
                    "Choose a valid seat on a single restaurant table.");
        }

        List<Boolean> seats = facility.getSeatVacant();
        if (seats.isEmpty()) {
            boolean tableVacant = facility.getAvailableUnits() > 0;
            for (int index = 0; index < facility.getCapacityPerUnit(); index++) {
                seats.add(tableVacant);
            }
        }
        seats.set(seatIndex, vacant);
        facility.setAvailableUnits(seats.stream().allMatch(Boolean::booleanValue) ? 1 : 0);
        service.updateTimestamp();
        return new SeatAvailabilityResponse(facilityId, seatIndex, vacant);
    }

    public record ClearRestaurantTablesResponse(int tablesMarkedVacant) {
    }
    public record FillRestaurantTablesResponse(int tablesMarkedFilled) {
    }
    public record SeatAvailabilityResponse(Long facilityId, int seatIndex, boolean vacant) {
    }
    public record TableSeatsResponse(Long facilityId, boolean vacant) {
    }

    @PostMapping("/{serviceId}/facilities")
    @ResponseStatus(HttpStatus.CREATED)
    @Transactional
    public ServiceFacility addRestaurantTable(
            @PathVariable Long serviceId,
            @RequestBody FacilityDetailsRequest request,
            Authentication authentication) {
        ServiceListing service = ownedService(serviceId, currentProvider(authentication));
        requireRestaurant(service);
        validateTableDetails(request);

        ServiceFacility facility = new ServiceFacility();
        facility.setLabel(request.label().trim());
        facility.setCapacityPerUnit(request.capacityPerUnit());
        facility.setTotalUnits(1);
        facility.setAvailableUnits(1);
        facility.setCanCombine(false);
        facility.setSeatVacant(new java.util.ArrayList<>(
                java.util.Collections.nCopies(request.capacityPerUnit(), true)));
        service.getFacilities().add(facility);
        service.updateTimestamp();
        repository.save(service);
        return facility;
    }

    @PatchMapping("/{serviceId}/facilities/{facilityId}/details")
    @Transactional
    public ServiceFacility updateRestaurantTable(
            @PathVariable Long serviceId,
            @PathVariable Long facilityId,
            @RequestBody FacilityDetailsRequest request,
            Authentication authentication) {
        ServiceListing service = ownedService(serviceId, currentProvider(authentication));
        requireRestaurant(service);
        validateTableDetails(request);
        ServiceFacility facility = findFacility(service, facilityId);
        if (facility.getTotalUnits() != 1) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
                    "Update tables individually after creating separate table entries.");
        }

        List<Boolean> seats = facility.getSeatVacant();
        if (seats.isEmpty()) {
            boolean tableVacant = facility.getAvailableUnits() > 0;
            for (int index = 0; index < facility.getCapacityPerUnit(); index++) {
                seats.add(tableVacant);
            }
        }
        while (seats.size() < request.capacityPerUnit()) seats.add(true);
        while (seats.size() > request.capacityPerUnit()) seats.remove(seats.size() - 1);
        facility.setLabel(request.label().trim());
        facility.setCapacityPerUnit(request.capacityPerUnit());
        facility.setAvailableUnits(seats.stream().allMatch(Boolean::booleanValue) ? 1 : 0);
        service.updateTimestamp();
        return facility;
    }

    @DeleteMapping("/{serviceId}/facilities/{facilityId}")
    @Transactional
    public void removeRestaurantTable(
            @PathVariable Long serviceId,
            @PathVariable Long facilityId,
            Authentication authentication) {
        ServiceListing service = ownedService(serviceId, currentProvider(authentication));
        requireRestaurant(service);
        ServiceFacility facility = findFacility(service, facilityId);
        if (facility.getTotalUnits() != 1) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
                    "This listing stores multiple tables together and cannot remove one table individually.");
        }
        service.getFacilities().remove(facility);
        service.updateTimestamp();
    }

    public record FacilityDetailsRequest(String label, int capacityPerUnit) {
    }

    private void validateTableDetails(FacilityDetailsRequest request) {
        if (request.label() == null || request.label().isBlank()
                || request.capacityPerUnit() < 1 || request.capacityPerUnit() > 30) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
                    "Provide a table name and a seat count between 1 and 30.");
        }
    }

    private void requireRestaurant(ServiceListing service) {
        String category = service.getCategory() == null ? "" : service.getCategory().toLowerCase();
        if (!category.contains("restaurant") && !category.contains("cafe")
                && !category.contains("dining")) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
                    "Table details are only available for restaurant listings.");
        }
    }

    private ServiceFacility findFacility(ServiceListing service, Long facilityId) {
        return service.getFacilities().stream()
                .filter(item -> item.getId().equals(facilityId))
                .findFirst()
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND));
    }

    @PostMapping("/{serviceId}/queue")
    @Transactional
    public QueueEntryResponse addQueueEntry(
            @PathVariable Long serviceId,
            @RequestBody QueueEntryRequest request,
            Authentication authentication) {
        ProviderAccount provider = currentProvider(authentication);
        ServiceListing service = ownedService(serviceId, provider);
        if (!Boolean.TRUE.equals(service.getOpenNow())) {
            throw new ResponseStatusException(HttpStatus.CONFLICT,
                    "Open the business before adding a queue entry.");
        }
        if (request.partySize() < 1 || request.partySize() > 30) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
                    "A group must have between 1 and 30 members.");
        }
        if (request.name() == null || request.name().isBlank() || request.name().trim().length() > 60) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
                    "Enter a name of 1 to 60 characters.");
        }

        QueueGroup family = new QueueGroup();
        family.setPartySize(request.partySize());
        family.setGroupCount(1);
        family.setName(request.name().trim());
        family.setStatus(QueueGroup.WAITING);
        family.setCreatedAt(LocalDateTime.now());
        family.setPeopleAheadAtArrival(queuePeopleAhead(service));
        family.setAvailableCapacityAtArrival(availableCapacity(service));
        service.getQueueGroups().add(family);
        recordQueueActivityObservation(service);
        service.updateTimestamp();
        repository.save(service);
        return new QueueEntryResponse(family.getId(), family.getPartySize(), family.getGroupCount());
    }

    @PatchMapping("/{serviceId}/queue/{entryId}/status")
    @Transactional
    public QueueStatusResponse updateQueueEntryStatus(
            @PathVariable Long serviceId,
            @PathVariable Long entryId,
            @RequestBody QueueStatusRequest request,
            Authentication authentication) {
        ProviderAccount provider = currentProvider(authentication);
        ServiceListing service = ownedService(serviceId, provider);
        String status = request.status() == null ? "" : request.status().trim().toUpperCase();
        if (!QueueGroup.IN_SERVICE.equals(status) && !QueueGroup.LEFT.equals(status)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
                    "Choose Start service or Mark left.");
        }

        QueueGroup entry = service.getQueueGroups().stream()
                .filter(item -> item.getId().equals(entryId))
                .findFirst()
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND));
        if (!entry.isWaiting() || entry.getGroupCount() < 1) {
            throw new ResponseStatusException(HttpStatus.CONFLICT,
                    "This queue entry is no longer waiting.");
        }

        LocalDateTime transitionTime = LocalDateTime.now();
        QueueGroup historyEntry = entry;
        if (entry.getGroupCount() > 1) {
            entry.setGroupCount(entry.getGroupCount() - 1);
            historyEntry = new QueueGroup();
            historyEntry.setPartySize(entry.getPartySize());
            historyEntry.setGroupCount(1);
            historyEntry.setName(null);
            historyEntry.setCreatedAt(entry.getCreatedAt());
            historyEntry.setPeopleAheadAtArrival(entry.getPeopleAheadAtArrival());
            historyEntry.setAvailableCapacityAtArrival(entry.getAvailableCapacityAtArrival());
            service.getQueueGroups().add(historyEntry);
        } else {
            entry.setName(null);
        }

        historyEntry.setStatus(status);
        if (QueueGroup.IN_SERVICE.equals(status)) historyEntry.setServiceStartedAt(transitionTime);
        else historyEntry.setLeftAt(transitionTime);
        recordQueueActivityObservation(service);
        service.updateTimestamp();
        return new QueueStatusResponse(entryId, status, transitionTime);
    }

    @DeleteMapping("/{serviceId}/queue/{entryId}")
    @Transactional
    public QueueStatusResponse markQueueEntryLeft(
            @PathVariable Long serviceId,
            @PathVariable Long entryId,
            Authentication authentication) {
        return updateQueueEntryStatus(serviceId, entryId,
                new QueueStatusRequest(QueueGroup.LEFT), authentication);
    }

    @PatchMapping("/{serviceId}/barber-queue")
    @Transactional
    public BarberQueueResponse updateBarberQueue(
            @PathVariable Long serviceId,
            @RequestBody BarberQueueRequest request,
            Authentication authentication) {
        ServiceListing service = ownedService(serviceId, currentProvider(authentication));
        if (!isBarberCategory(service.getCategory())) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
                    "Quick queue count updates are only available for barber shop listings.");
        }
        if (request.queueCount() < 0 || request.queueCount() > 200) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
                    "Queue count must be between 0 and 200.");
        }

        int oldQueue = queuePeopleAhead(service);
        service.getQueueGroups().clear();
        QueueGroup group = new QueueGroup();
        group.setPartySize(1);
        group.setGroupCount(request.queueCount());
        service.getQueueGroups().add(group);

        if (oldQueue != request.queueCount()) {
            recordQueueActivityObservation(service);
            recordBarberWaitObservation(service);
        }
        service.updateTimestamp();
        repository.save(service);
        return new BarberQueueResponse(request.queueCount());
    }

    public record BarberQueueRequest(int queueCount) {
    }

    public record BarberQueueResponse(int queueCount) {
    }

    public record QueueEntryRequest(String name, int partySize) {
    }

    public record QueueEntryResponse(Long id, int partySize, int groupCount) {
    }

    public record QueueStatusRequest(String status) {
    }

    public record QueueStatusResponse(Long id, String status, LocalDateTime changedAt) {
    }

    public record FacilityAvailabilityResponse(Long facilityId, int availableUnits) {
    }

    private ProviderAccount currentProvider(Authentication authentication) {
        if (authentication == null || !authentication.isAuthenticated()) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED);
        }
        return accounts.findByEmailIgnoreCase(authentication.getName())
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.UNAUTHORIZED));
    }

    private ServiceListing ownedService(Long serviceId, ProviderAccount provider) {
        ServiceListing service = repository.findById(serviceId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND));
        if (service.getProvider() == null || !service.getProvider().getId().equals(provider.getId())) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND);
        }
        return service;
    }

    private void initializeDetails(List<ServiceListing> services) {
        for (ServiceListing service : services) {
            service.getFacilities().size();
            service.getFacilities().forEach(facility -> facility.getSeatVacant().size());
            service.getQueueGroups().size();
            service.getDoctors().size();
        }
    }

    private List<DoctorInfo> mapDoctors(ServiceListing service) {
        return service.getDoctors().stream()
                .sorted(Comparator.comparing(ClinicDoctor::getId,
                        Comparator.nullsLast(Comparator.naturalOrder())))
                .map(doc -> new DoctorInfo(doc.getId(), doc.getName(), doc.getSpecialization()))
                .toList();
    }

    private boolean isTrackedQueueCategory(String category) {
        String normalized = category == null ? "" : category.toLowerCase();
        return normalized.contains("restaurant") || normalized.contains("cafe")
                || normalized.contains("dining") || normalized.contains("clinic")
                || normalized.contains("medical") || normalized.contains("doctor")
                || normalized.contains("health") || normalized.contains("hospital");
    }

    private boolean isTrackedClinicCategory(String category) {
        String normalized = category == null ? "" : category.toLowerCase();
        return normalized.contains("clinic") || normalized.contains("medical")
                || normalized.contains("doctor") || normalized.contains("health")
                || normalized.contains("hospital");
    }

    private boolean isBarberCategory(String category) {
        String normalized = category == null ? "" : category.toLowerCase();
        return normalized.contains("barber") || normalized.contains("salon")
                || normalized.contains("saloon") || normalized.contains("hair");
    }

    private boolean isRestaurantCategory(String category) {
        String normalized = category == null ? "" : category.toLowerCase();
        return normalized.contains("restaurant") || normalized.contains("cafe")
                || normalized.contains("dining") || normalized.contains("food");
    }

    private boolean isFacultyCategory(String category) {
        String normalized = category == null ? "" : category.toLowerCase();
        return normalized.contains("faculty") || normalized.contains("professor")
                || normalized.contains("teacher") || normalized.contains("cabin")
                || normalized.contains("mentor") || normalized.contains("office");
    }

    private void recordQueueActivityObservation(ServiceListing service) {
        service.getQueueActivityObservations().add(
                new QueueActivityObservation(queuePeopleAhead(service), LocalDateTime.now()));
    }

    private void recordBarberWaitObservation(ServiceListing service) {
        Integer waitMinutes = service.getWaitingTimeMinutes();
        if (waitMinutes == null || waitMinutes < 0) return;
        service.getWaitTimeObservations().add(new WaitTimeObservation(
                queuePeopleAhead(service), availableBarberCount(service), waitMinutes, LocalDateTime.now()));
    }

    private int availableBarberCount(ServiceListing service) {
        return service.getFacilities().stream()
                .mapToInt(facility -> Math.max(0, facility.getAvailableUnits())
                        * Math.max(0, facility.getCapacityPerUnit()))
                .sum();
    }

    private int queuePeopleAhead(ServiceListing service) {
        return service.getQueueGroups().stream()
                .filter(QueueGroup::isWaiting)
                .mapToInt(group -> group.getPartySize() * group.getGroupCount())
                .sum();
    }

    private int availableCapacity(ServiceListing service) {
        String category = service.getCategory() == null ? "" : service.getCategory().toLowerCase();
        if (category.contains("clinic") && service.getDoctorCount() != null) {
            return Math.max(0, service.getDoctorCount());
        }

        return service.getFacilities().stream().mapToInt(facility -> {
            List<Boolean> seats = facility.getSeatVacant();
            if (facility.getTotalUnits() == 1 && seats.size() == facility.getCapacityPerUnit()) {
                return (int) seats.stream().filter(Boolean.TRUE::equals).count();
            }
            return Math.max(0, facility.getAvailableUnits()) * facility.getCapacityPerUnit();
        }).sum();
    }

    private PublicServiceResponse publicServiceResponse(ServiceListing service) {
        List<PublicQueueGroupResponse> groups = service.getQueueGroups().stream()
                .filter(QueueGroup::isWaiting)
                .filter(group -> group.getGroupCount() > 0)
                .map(group -> new PublicQueueGroupResponse(group.getId(), group.getPartySize(), group.getGroupCount()))
                .toList();
        if (groups.isEmpty() && isBarberCategory(service.getCategory())) {
            groups = List.of(new PublicQueueGroupResponse(null, 1, 0));
        }
        return new PublicServiceResponse(service.getId(), service.getName(), service.getCategory(),
                service.getInstitutionName(), service.getLocation(), service.getLatitude(), service.getLongitude(),
                service.getMapsUrl(), service.getWaitingTimeMinutes(), service.getDoctorCount(),
                service.getOfferMessage(), service.isActive(), service.getOpenNow(), service.getUpdatedAt(),
                service.getCrowdCameraImage(), service.getCrowdCameraUpdatedAt(),
                service.getFacilities(), groups, mapDoctors(service));
    }

    private ProviderServiceResponse providerServiceResponse(ServiceListing service) {
        List<ProviderQueueGroupResponse> groups = service.getQueueGroups().stream()
                .map(group -> new ProviderQueueGroupResponse(group.getId(), group.getPartySize(),
                        group.getGroupCount(), group.getName(), group.getStatus(), group.getCreatedAt(),
                        group.getServiceStartedAt(), group.getLeftAt(), group.getPeopleAheadAtArrival(),
                        group.getAvailableCapacityAtArrival()))
                .toList();
        return new ProviderServiceResponse(service.getId(), service.getName(), service.getCategory(),
                service.getInstitutionName(), service.getLocation(), service.getLatitude(), service.getLongitude(),
                service.getMapsUrl(), service.getWaitingTimeMinutes(), service.getDoctorCount(),
                service.getOfferMessage(), service.isActive(), service.getOpenNow(), service.getUpdatedAt(),
                service.getCrowdCameraImage(), service.getCrowdCameraUpdatedAt(),
                service.getFacilities(), groups, mapDoctors(service));
    }

    public record DoctorRequest(String name, String specialization) { }
    public record DoctorInfo(Long id, String name, String specialization) { }
    public record PublicQueueGroupResponse(Long id, int partySize, int groupCount) { }
    public record ProviderQueueGroupResponse(Long id, int partySize, int groupCount, String name,
            String status, LocalDateTime createdAt, LocalDateTime serviceStartedAt, LocalDateTime leftAt,
            Integer peopleAheadAtArrival, Integer availableCapacityAtArrival) { }
    public record MapsLocationRequest(String mapsUrl, Double latitude, Double longitude) { }
    public record MapsLocationResponse(String mapsUrl, Double latitude, Double longitude) { }
    public record ClinicDetailsRequest(Integer doctorCount, Integer waitingTimeMinutes, List<DoctorRequest> doctors) { }
    public record ClinicDetailsResponse(Integer doctorCount, Integer waitingTimeMinutes, List<DoctorInfo> doctors) { }
    public record PublicServiceResponse(Long id, String name, String category, String institutionName,
            String location, Double latitude, Double longitude, String mapsUrl, Integer waitingTimeMinutes,
            Integer doctorCount, String offerMessage, boolean active, Boolean openNow,
            java.time.LocalDateTime updatedAt, String crowdCameraImage,
            java.time.LocalDateTime crowdCameraUpdatedAt, List<ServiceFacility> facilities,
            List<PublicQueueGroupResponse> queueGroups, List<DoctorInfo> doctors) { }
    public record ProviderServiceResponse(Long id, String name, String category, String institutionName,
            String location, Double latitude, Double longitude, String mapsUrl, Integer waitingTimeMinutes,
            Integer doctorCount, String offerMessage, boolean active, Boolean openNow,
            java.time.LocalDateTime updatedAt, String crowdCameraImage,
            java.time.LocalDateTime crowdCameraUpdatedAt, List<ServiceFacility> facilities,
            List<ProviderQueueGroupResponse> queueGroups, List<DoctorInfo> doctors) { }
    public record CrowdCameraRequest(String imageDataUrl, Boolean blurFaces) { }
    public record CrowdCameraResponse(
            String crowdCameraImage,
            LocalDateTime crowdCameraUpdatedAt,
            boolean facesBlurred,
            int blurredPeople) { }
    public record CameraCrowdDetectResponse(
            int detectedPeople,
            String annotatedImageDataUrl,
            Integer suggestedMinutes,
            int imageWidth,
            int imageHeight) { }
    public record CameraCrowdApplyRequest(int peopleCount, Integer waitingTimeMinutes) { }
    public record CameraCrowdApplyResponse(int queueCount, Integer waitingTimeMinutes) { }
}
