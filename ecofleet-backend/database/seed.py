"""Sample seed data for EcoFleet AI local hackathon development."""

from sqlalchemy.orm import Session

from database.models import ChargingStation, Delivery, Depot, Vehicle


def seed_sample_data(db: Session, force: bool = False) -> dict:
    """Populate database with realistic EV fleet, deliveries, and charging stations.

    If data already exists and force=False, this function is a safe no-op.
    """
    existing_depot = db.query(Depot).first()
    existing_vehicle = db.query(Vehicle).first()
    if (existing_depot or existing_vehicle) and not force:
        return {"seeded": False, "reason": "Database already contains data."}

    if force:
        from database.models import ChargingSchedule, OptimizationRun, RoutePlan

        db.query(RoutePlan).delete()
        db.query(ChargingSchedule).delete()
        db.query(OptimizationRun).delete()
        db.query(Delivery).delete()
        db.query(Vehicle).delete()
        db.query(ChargingStation).delete()
        db.query(Depot).delete()
        db.commit()

    # Central EV depot (Varanasi - IIT BHU / Technex theme!)
    depot = Depot(
        name="EcoFleet Central Hub",
        latitude=25.2677,
        longitude=82.9913,
        address="Lanka Hub, Near IIT BHU Main Gate, Varanasi",
    )
    db.add(depot)
    db.flush()

    vehicles = [
        Vehicle(
            vehicle_code="EV-001",
            model="Tata Ace EV",
            battery_capacity_kwh=21.3,
            current_soc_percent=88.0,
            energy_consumption_kwh_per_km=0.22,
            payload_capacity_kg=600.0,
            max_speed_kmph=50.0,
            status="available",
            current_lat=depot.latitude,
            current_lng=depot.longitude,
            depot_id=depot.id,
        ),
        Vehicle(
            vehicle_code="EV-002",
            model="Mahindra Treo Zor",
            battery_capacity_kwh=16.5,
            current_soc_percent=62.0,
            energy_consumption_kwh_per_km=0.18,
            payload_capacity_kg=550.0,
            max_speed_kmph=45.0,
            status="available",
            current_lat=depot.latitude,
            current_lng=depot.longitude,
            depot_id=depot.id,
        ),
        Vehicle(
            vehicle_code="EV-003",
            model="Euler HiLoad EV",
            battery_capacity_kwh=13.0,
            current_soc_percent=42.0,
            energy_consumption_kwh_per_km=0.16,
            payload_capacity_kg=688.0,
            max_speed_kmph=45.0,
            status="available",
            current_lat=depot.latitude,
            current_lng=depot.longitude,
            depot_id=depot.id,
        ),
        Vehicle(
            vehicle_code="EV-004",
            model="Ashok Leyland Dost EV",
            battery_capacity_kwh=32.0,
            current_soc_percent=92.0,
            energy_consumption_kwh_per_km=0.26,
            payload_capacity_kg=1200.0,
            max_speed_kmph=55.0,
            status="available",
            current_lat=depot.latitude,
            current_lng=depot.longitude,
            depot_id=depot.id,
        ),
    ]
    db.add_all(vehicles)

    charging_stations = [
        ChargingStation(
            station_code="CS-01",
            name="BHU Solar FastCharge",
            address="Hyderabad Gate Road, BHU",
            latitude=25.2712,
            longitude=82.9875,
            max_power_kw=50.0,
            total_ports=4,
            available_ports=3,
            cost_per_kwh=0.14,
            renewable_energy_percent=85.0,
            is_operational=True,
        ),
        ChargingStation(
            station_code="CS-02",
            name="Sigra Green Grid Station",
            address="Sigra Crossing, Varanasi",
            latitude=25.3176,
            longitude=82.9868,
            max_power_kw=60.0,
            total_ports=6,
            available_ports=5,
            cost_per_kwh=0.18,
            renewable_energy_percent=70.0,
            is_operational=True,
        ),
        ChargingStation(
            station_code="CS-03",
            name="Cantt EcoCharge Plaza",
            address="Varanasi Junction Approach Rd",
            latitude=25.3270,
            longitude=82.9845,
            max_power_kw=40.0,
            total_ports=4,
            available_ports=4,
            cost_per_kwh=0.16,
            renewable_energy_percent=60.0,
            is_operational=True,
        ),
        ChargingStation(
            station_code="CS-04",
            name="Nadesar EV SuperHub",
            address="Nadesar Mint House Area",
            latitude=25.3340,
            longitude=82.9901,
            max_power_kw=80.0,
            total_ports=5,
            available_ports=4,
            cost_per_kwh=0.20,
            renewable_energy_percent=75.0,
            is_operational=True,
        ),
    ]
    db.add_all(charging_stations)

    deliveries = [
        Delivery(
            tracking_code="DEL-101",
            customer_name="Assi Ghat Mart",
            address="Assi Ghat Road, Varanasi",
            latitude=25.2896,
            longitude=83.0067,
            demand_kg=85.0,
            service_duration_min=10,
            time_window_start_min=0,
            time_window_end_min=180,
            priority=1,
            status="pending",
        ),
        Delivery(
            tracking_code="DEL-102",
            customer_name="Ravindrapuri Essentials",
            address="Ravindrapuri Colony, Varanasi",
            latitude=25.2848,
            longitude=82.9960,
            demand_kg=120.0,
            service_duration_min=12,
            time_window_start_min=0,
            time_window_end_min=240,
            priority=2,
            status="pending",
        ),
        Delivery(
            tracking_code="DEL-103",
            customer_name="Durgakund Pharmacy",
            address="Durgakund Main Rd, Varanasi",
            latitude=25.2917,
            longitude=82.9989,
            demand_kg=45.0,
            service_duration_min=8,
            time_window_start_min=10,
            time_window_end_min=150,
            priority=1,
            status="pending",
        ),
        Delivery(
            tracking_code="DEL-104",
            customer_name="Bhelupur Fresh Foods",
            address="Bhelupur Crossing, Varanasi",
            latitude=25.3016,
            longitude=82.9977,
            demand_kg=150.0,
            service_duration_min=15,
            time_window_start_min=20,
            time_window_end_min=260,
            priority=2,
            status="pending",
        ),
        Delivery(
            tracking_code="DEL-105",
            customer_name="Godowlia Heritage Store",
            address="Godowlia Market, Varanasi",
            latitude=25.3097,
            longitude=83.0065,
            demand_kg=95.0,
            service_duration_min=12,
            time_window_start_min=15,
            time_window_end_min=220,
            priority=1,
            status="pending",
        ),
        Delivery(
            tracking_code="DEL-106",
            customer_name="Sigra Tech Depot",
            address="Mahmoorganj-Sigra Rd, Varanasi",
            latitude=25.3135,
            longitude=82.9820,
            demand_kg=180.0,
            service_duration_min=15,
            time_window_start_min=30,
            time_window_end_min=300,
            priority=2,
            status="pending",
        ),
        Delivery(
            tracking_code="DEL-107",
            customer_name="Maldahiya Wholesalers",
            address="Maldahiya Main Square, Varanasi",
            latitude=25.3248,
            longitude=82.9960,
            demand_kg=210.0,
            service_duration_min=18,
            time_window_start_min=30,
            time_window_end_min=360,
            priority=3,
            status="pending",
        ),
        Delivery(
            tracking_code="DEL-108",
            customer_name="Sarnath Craft Collective",
            address="Sarnath Museum Road, Varanasi",
            latitude=25.3763,
            longitude=83.0227,
            demand_kg=130.0,
            service_duration_min=15,
            time_window_start_min=45,
            time_window_end_min=420,
            priority=2,
            status="pending",
        ),
        Delivery(
            tracking_code="DEL-109",
            customer_name="Ramnagar Logistics Point",
            address="Ramnagar Fort Rd, Varanasi",
            latitude=25.2699,
            longitude=83.0294,
            demand_kg=160.0,
            service_duration_min=15,
            time_window_start_min=20,
            time_window_end_min=320,
            priority=2,
            status="pending",
        ),
        Delivery(
            tracking_code="DEL-110",
            customer_name="Manduadih Rail Cargo",
            address="Banaras Station Rd, Varanasi",
            latitude=25.3025,
            longitude=82.9675,
            demand_kg=140.0,
            service_duration_min=12,
            time_window_start_min=0,
            time_window_end_min=280,
            priority=1,
            status="pending",
        ),
    ]
    db.add_all(deliveries)
    db.commit()

    return {
        "seeded": True,
        "depots": 1,
        "vehicles": len(vehicles),
        "charging_stations": len(charging_stations),
        "deliveries": len(deliveries),
    }
