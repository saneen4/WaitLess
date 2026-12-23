package com.waitless.backend.model;

import jakarta.persistence.*;
import java.time.LocalDateTime;

@Entity
@Table(name = "queue_groups")
public class QueueGroup {
    public static final String WAITING = "WAITING";
    public static final String IN_SERVICE = "IN_SERVICE";
    public static final String LEFT = "LEFT";

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(nullable = false)
    private int partySize;

    @Column(nullable = false)
    private int groupCount;

    @Column(name = "caller_name", length = 60)
    private String name;

    @Column(name = "queue_status", length = 20)
    private String status;

    @Column(name = "created_at")
    private LocalDateTime createdAt;

    @Column(name = "service_started_at")
    private LocalDateTime serviceStartedAt;

    @Column(name = "left_at")
    private LocalDateTime leftAt;

    @Column(name = "people_ahead_at_arrival")
    private Integer peopleAheadAtArrival;

    @Column(name = "available_capacity_at_arrival")
    private Integer availableCapacityAtArrival;

    public QueueGroup() {
    }

    public Long getId() { return id; }
    public int getPartySize() { return partySize; }
    public int getGroupCount() { return groupCount; }
    public String getName() { return name; }
    public String getStatus() { return status == null ? WAITING : status; }
    public LocalDateTime getCreatedAt() { return createdAt; }
    public LocalDateTime getServiceStartedAt() { return serviceStartedAt; }
    public LocalDateTime getLeftAt() { return leftAt; }
    public Integer getPeopleAheadAtArrival() { return peopleAheadAtArrival; }
    public Integer getAvailableCapacityAtArrival() { return availableCapacityAtArrival; }
    public boolean isWaiting() { return WAITING.equals(getStatus()); }

    public void setId(Long id) { this.id = id; }
    public void setPartySize(int partySize) { this.partySize = partySize; }
    public void setGroupCount(int groupCount) { this.groupCount = groupCount; }
    public void setName(String name) { this.name = name; }
    public void setStatus(String status) { this.status = status; }
    public void setCreatedAt(LocalDateTime createdAt) { this.createdAt = createdAt; }
    public void setServiceStartedAt(LocalDateTime serviceStartedAt) { this.serviceStartedAt = serviceStartedAt; }
    public void setLeftAt(LocalDateTime leftAt) { this.leftAt = leftAt; }
    public void setPeopleAheadAtArrival(Integer peopleAheadAtArrival) { this.peopleAheadAtArrival = peopleAheadAtArrival; }
    public void setAvailableCapacityAtArrival(Integer availableCapacityAtArrival) { this.availableCapacityAtArrival = availableCapacityAtArrival; }

    @PrePersist
    private void initializeQueueEvent() {
        if (status == null) {
            status = WAITING;
            if (createdAt == null) createdAt = LocalDateTime.now();
        }
    }
}
