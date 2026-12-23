package com.waitless.backend.service;

import java.time.Duration;
import java.util.List;
import java.util.Optional;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.io.ByteArrayResource;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.client.SimpleClientHttpRequestFactory;
import org.springframework.stereotype.Service;
import org.springframework.util.LinkedMultiValueMap;
import org.springframework.util.MultiValueMap;
import org.springframework.web.client.RestClient;

/**
 * Calls the Python FastAPI microservice for wait-time prediction, metrics, and camera crowd detection.
 */
@Service
public class MlPredictionClient {

    private final RestClient restClient;

    public MlPredictionClient(@Value("${waitless.ml.url:http://localhost:8000}") String mlServiceUrl) {
        SimpleClientHttpRequestFactory requestFactory = new SimpleClientHttpRequestFactory();
        requestFactory.setConnectTimeout(Duration.ofSeconds(3));
        requestFactory.setReadTimeout(Duration.ofSeconds(30));

        this.restClient = RestClient.builder()
                .baseUrl(mlServiceUrl)
                .requestFactory(requestFactory)
                .build();
    }

    public Optional<MlPredictResponse> predictWait(MlPredictRequest request) {
        try {
            MlPredictResponse response = restClient.post()
                    .uri("/predict")
                    .contentType(MediaType.APPLICATION_JSON)
                    .body(request)
                    .retrieve()
                    .body(MlPredictResponse.class);
            return Optional.ofNullable(response);
        } catch (Exception ignored) {
            return Optional.empty();
        }
    }

    public Optional<MlMetricsResponse> fetchMetrics() {
        try {
            MlMetricsResponse response = restClient.get()
                    .uri("/metrics")
                    .retrieve()
                    .body(MlMetricsResponse.class);
            return Optional.ofNullable(response);
        } catch (Exception ignored) {
            return Optional.empty();
        }
    }

    public Optional<MlCrowdDetectResponse> detectCrowd(
            byte[] imageBytes,
            String filename,
            MediaType imageMediaType) {
        return postImage(imageBytes, filename, imageMediaType, "/detect-crowd", MlCrowdDetectResponse.class);
    }

    public Optional<MlFaceBlurResponse> blurFaces(
            byte[] imageBytes,
            String filename,
            MediaType imageMediaType) {
        return postImage(imageBytes, filename, imageMediaType, "/blur-faces", MlFaceBlurResponse.class);
    }

    private <T> Optional<T> postImage(
            byte[] imageBytes,
            String filename,
            MediaType imageMediaType,
            String uri,
            Class<T> responseType) {
        try {
            String safeName = (filename == null || filename.isBlank()) ? "snapshot.jpg" : filename;
            MediaType partType = imageMediaType != null ? imageMediaType : MediaType.IMAGE_JPEG;
            HttpHeaders partHeaders = new HttpHeaders();
            partHeaders.setContentType(partType);

            ByteArrayResource resource = new ByteArrayResource(imageBytes) {
                @Override
                public String getFilename() {
                    return safeName;
                }
            };
            MultiValueMap<String, Object> body = new LinkedMultiValueMap<>();
            body.add("image", new HttpEntity<>(resource, partHeaders));

            T response = restClient.post()
                    .uri(uri)
                    .contentType(MediaType.MULTIPART_FORM_DATA)
                    .body(body)
                    .retrieve()
                    .body(responseType);
            return Optional.ofNullable(response);
        } catch (Exception ignored) {
            return Optional.empty();
        }
    }

    public record MlLocalSample(double queueLoad, double waitMinutes) {
    }

    public record MlPredictRequest(
            String category,
            int queueSize,
            int staffCapacity,
            Double avgServiceDurationMinutes,
            int hourOfDay,
            int dayOfWeek,
            int recentQueueChange,
            List<MlLocalSample> historicalSamples) {
    }

    public record ModelEvaluation(double mae, double rmse, double r2, Integer predictedMinutes) {
    }

    public record ModelComparison(ModelEvaluation linearRegression, ModelEvaluation randomForest) {
    }

    public record MlPredictResponse(
            Integer predictedWaitMinutes,
            String modelUsed,
            int localSamplesUsed,
            String message,
            String disclaimer,
            ModelComparison comparison) {
    }

    public record MlMetricsResponse(
            int datasetSamples,
            int trainSamples,
            int testSamples,
            List<String> features,
            String bestModel,
            ModelEvaluation linearRegression,
            ModelEvaluation randomForest) {
    }

    public record MlCrowdDetectResponse(
            int detectedPeople,
            double confidenceThreshold,
            String annotatedImageDataUrl,
            int imageWidth,
            int imageHeight) {
    }

    public record MlFaceBlurResponse(
            int blurredPeople,
            String imageDataUrl,
            int imageWidth,
            int imageHeight) {
    }
}
