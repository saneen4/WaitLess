package com.waitless.backend.model;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.LocalDateTime;

@Entity
@Table(name = "queue_activity_observations")
public class QueueActivityObservation {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "queue_count", nullable = false)
    private int queueCount;

    @Column(name = "observed_at", nullable = false)
    private LocalDateTime observedAt;

    public QueueActivityObservation() {
    }

    public QueueActivityObservation(int queueCount, LocalDateTime observedAt) {
        this.queueCount = queueCount;
        this.observedAt = observedAt;
    }

    public Long getId() { return id; }
    public int getQueueCount() { return queueCount; }
    public LocalDateTime getObservedAt() { return observedAt; }
}