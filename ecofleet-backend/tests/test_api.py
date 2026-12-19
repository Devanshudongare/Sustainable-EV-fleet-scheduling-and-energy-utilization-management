"""API integration tests for EcoFleet AI endpoints."""


def test_health_and_root(client):
    resp = client.get("/health")
    assert resp.status_code == 200
    assert resp.json()["status"] == "healthy"

    root = client.get("/")
    assert root.status_code == 200
    assert root.json()["app"] == "EcoFleet AI"


def test_vehicle_crud(client):
    # List seeded vehicles
    list_resp = client.get("/api/vehicles")
    assert list_resp.status_code == 200
    assert len(list_resp.json()) >= 4

    # Create a new EV
    payload = {
        "vehicle_code": "EV-999",
        "model": "Switch EiV 12",
        "battery_capacity_kwh": 40.0,
        "current_soc_percent": 90.0,
        "energy_consumption_kwh_per_km": 0.25,
        "payload_capacity_kg": 1000.0,
        "max_speed_kmph": 60.0,
        "status": "available",
        "current_lat": 25.2677,
        "current_lng": 82.9913,
    }
    create_resp = client.post("/api/vehicles", json=payload)
    assert create_resp.status_code == 201
    veh = create_resp.json()
    assert veh["vehicle_code"] == "EV-999"
    assert veh["estimated_range_km"] > 0

    # Update SoC
    patch_resp = client.patch(f"/api/vehicles/{veh['id']}", json={"current_soc_percent": 55.0})
    assert patch_resp.status_code == 200
    assert patch_resp.json()["current_soc_percent"] == 55.0

    # Delete
    del_resp = client.delete(f"/api/vehicles/{veh['id']}")
    assert del_resp.status_code == 204
    assert client.get(f"/api/vehicles/{veh['id']}").status_code == 404


def test_delivery_crud_and_validation(client):
    bad_payload = {
        "tracking_code": "DEL-BAD",
        "customer_name": "Invalid Window Co",
        "address": "Nowhere",
        "latitude": 25.3,
        "longitude": 83.0,
        "demand_kg": 20.0,
        "time_window_start_min": 200,
        "time_window_end_min": 100,
    }
    assert client.post("/api/deliveries", json=bad_payload).status_code == 422

    good_payload = {
        "tracking_code": "DEL-999",
        "customer_name": "Lanka Express",
        "address": "Lanka Crossing, Varanasi",
        "latitude": 25.276,
        "longitude": 82.998,
        "demand_kg": 50.0,
        "service_duration_min": 10,
        "time_window_start_min": 0,
        "time_window_end_min": 180,
        "priority": 1,
    }
    resp = client.post("/api/deliveries", json=good_payload)
    assert resp.status_code == 201
    delivery_id = resp.json()["id"]

    fetched = client.get(f"/api/deliveries/{delivery_id}")
    assert fetched.status_code == 200
    assert fetched.json()["tracking_code"] == "DEL-999"


def test_charging_station_and_schedule(client):
    stations = client.get("/api/charging/stations").json()
    vehicles = client.get("/api/vehicles").json()
    low_soc_ev = min(vehicles, key=lambda v: v["current_soc_percent"])

    sched_resp = client.post(
        "/api/charging/schedules",
        json={
            "vehicle_id": low_soc_ev["id"],
            "station_id": stations[0]["id"],
            "start_time_min": 15.0,
            "target_soc_percent": 90.0,
        },
    )
    assert sched_resp.status_code == 201
    sched = sched_resp.json()
    assert sched["energy_to_charge_kwh"] > 0
    assert sched["end_time_min"] > sched["start_time_min"]
    assert sched["estimated_cost"] > 0


def test_dashboard_analytics(client):
    resp = client.get("/api/analytics/dashboard")
    assert resp.status_code == 200
    data = resp.json()
    assert data["fleet"]["total_vehicles"] >= 4
    assert data["deliveries"]["total_deliveries"] >= 10
    assert data["charging"]["total_stations"] >= 4


def test_energy_log_and_summary(client):
    vehicles = client.get("/api/vehicles").json()
    ev = vehicles[0]

    create_resp = client.post(
        "/api/energy/logs",
        json={
            "vehicle_id": ev["id"],
            "event_type": "trip",
            "distance_km": 18.5,
            "energy_consumed_kwh": 4.2,
            "energy_regenerated_kwh": 0.6,
            "energy_charged_kwh": 0.0,
            "soc_start_percent": ev["current_soc_percent"],
            "soc_end_percent": max(ev["current_soc_percent"] - 17.0, 5.0),
            "notes": "Morning city delivery loop",
        },
    )
    assert create_resp.status_code == 201
    log = create_resp.json()
    assert log["avg_efficiency_kwh_per_km"] > 0
    assert log["estimated_co2_saved_kg"] > 0

    summary_resp = client.get(f"/api/energy/summary?vehicle_id={ev['id']}")
    assert summary_resp.status_code == 200
    summary = summary_resp.json()
    assert summary["total_logs"] == 1
    assert summary["total_distance_km"] == 18.5
