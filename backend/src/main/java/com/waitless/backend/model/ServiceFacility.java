package com.waitless.backend.model;

import jakarta.persistence.*;
import java.util.ArrayList;
import java.util.List;

@Entity
@Table(name = "service_facilities")
public class ServiceFacility {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(nullable = false)
    private String label;

    @Column(nullable = false)
    private int capacityPerUnit;

    @Column(nullable = false)
    private int totalUnits;

    @Column(nullable = false)
    private int availableUnits;

    @Column(nullable = false)
    private boolean canCombine;

    @ElementCollection
    @CollectionTable(name = "service_facility_seats", joinColumns = @JoinColumn(name = "facility_id"))
    @OrderColumn(name = "seat_index")
    @Column(name = "vacant", nullable = false)
    private List<Boolean> seatVacant = new ArrayList<>();

    public ServiceFacility() {
    }

    public Long getId() { return id; }
    public String getLabel() { return label; }
    public int getCapacityPerUnit() { return capacityPerUnit; }
    public int getTotalUnits() { return totalUnits; }
    public int getAvailableUnits() { return availableUnits; }
    public boolean isCanCombine() { return canCombine; }
    public List<Boolean> getSeatVacant() { return seatVacant; }

    public void setId(Long id) { this.id = id; }
    public void setLabel(String label) { this.label = label; }
    public void setCapacityPerUnit(int capacityPerUnit) {
        this.capacityPerUnit = capacityPerUnit;
    }
    public void setTotalUnits(int totalUnits) { this.totalUnits = totalUnits; }
    public void setAvailableUnits(int availableUnits) {
        this.availableUnits = availableUnits;
    }
    public void setCanCombine(boolean canCombine) {
        this.canCombine = canCombine;
    }
    public void setSeatVacant(List<Boolean> seatVacant) {
        this.seatVacant = seatVacant == null ? new ArrayList<>() : seatVacant;
    }
}
