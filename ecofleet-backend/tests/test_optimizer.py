"""Unit and integration tests for the OR-Tools EV optimization engine."""

from database.models import Vehicle
from services.energy_model import (
    calculate_co2_saved_kg,
    calculate_energy_kwh,
    estimate_charging_duration_min,
    road_distance_km,
)


def test_energy_model_calculations():
    dist = road_distance_km(25.2677, 82.9913, 25.3176, 82.9868)
    assert dist > 5.0

    empty_energy = calculate_energy_kwh(dist, 0.22, cargo_weight_kg=0.0, payload_capacity_kg=500.0)
    full_energy = calculate_energy_kwh(dist, 0.22, cargo_weight_kg=500.0, payload_capacity_kg=500.0)
    assert full_energy > empty_energy > 0

    duration = estimate_charging_duration_min(15.0, 50.0, 20.0, 85.0)
    assert 15.0 < duration < 40.0

    co2_saved = calculate_co2_saved_kg(dist, full_energy, avg_renewable_share=0.75)
    assert co2_saved > 0


def test_optimization_endpoint_balanced(client):
    resp = client.post(
        "/api/optimization/run",
        json={
            "objective_mode": "balanced",
            "average_speed_kmph": 35.0,
            "min_reserve_soc_percent": 15.0,
            "target_charge_soc_percent": 85.0,
            "solver_time_limit_seconds": 5,
            "apply_assignments": True,
        },
    )
    assert resp.status_code == 200
    result = resp.json()
    assert result["status"] == "completed"
    assert result["deliveries_assigned"] == 10
    assert result["deliveries_unassigned"] == 0
    assert result["total_distance_km"] > 0
    assert result["total_energy_kwh"] > 0
    assert result["estimated_co2_saved_kg"] > 0
    assert 0 < result["fleet_efficiency_score"] <= 100
    assert len(result["routes"]) >= 1

    # Verify latest run can be retrieved
    latest = client.get("/api/optimization/latest")
    assert latest.status_code == 200
    assert latest.json()["id"] == result["id"]


def test_optimization_triggers_charging_for_low_soc_ev(client, db_session):
    # Force every vehicle to low SoC so the optimizer must allocate charging stations
    db_session.query(Vehicle).update({"current_soc_percent": 18.0})
    db_session.commit()

    resp = client.post(
        "/api/optimization/run",
        json={
            "objective_mode": "min_energy",
            "min_reserve_soc_percent": 20.0,
            "target_charge_soc_percent": 85.0,
            "solver_time_limit_seconds": 5,
        },
    )
    assert resp.status_code == 200
    result = resp.json()
    assert len(result["charging_allocations"]) >= 1
    assert result["total_charging_energy_kwh"] > 0
    assert result["total_charging_cost"] > 0
