package com.waitless.backend.model;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.LocalDateTime;

@Entity
@Table(name = "wait_time_observations")
public class WaitTimeObservation {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "queue_count", nullable = false)
    private int queueCount;

    @Column(name = "available_capacity", nullable = false)
    private int availableCapacity;

    @Column(name = "reported_wait_minutes", nullable = false)
    private int reportedWaitMinutes;

    @Column(name = "observed_at", nullable = false)
    private LocalDateTime observedAt;

    public WaitTimeObservation() {
    }

    public WaitTimeObservation(int queueCount, int availableCapacity, int reportedWaitMinutes,
            LocalDateTime observedAt) {
        this.queueCount = queueCount;
        this.availableCapacity = availableCapacity;
        this.reportedWaitMinutes = reportedWaitMinutes;
        this.observedAt = observedAt;
    }

    public Long getId() { return id; }
    public int getQueueCount() { return queueCount; }
    public int getAvailableCapacity() { return availableCapacity; }
    public int getReportedWaitMinutes() { return reportedWaitMinutes; }
    public LocalDateTime getObservedAt() { return observedAt; }
}
