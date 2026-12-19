"""API routes for Dashboard Analytics and Demo Data Seeding."""

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from database.connection import get_db
from database.models import (
    ChargingSchedule,
    ChargingStation,
    Delivery,
    OptimizationRun,
    Vehicle,
)
from database.seed import seed_sample_data

router = APIRouter(prefix="/api", tags=["Analytics & Admin"])


@router.get("/analytics/dashboard")
def get_dashboard_analytics(db: Session = Depends(get_db)):
    vehicles = db.query(Vehicle).all()
    deliveries = db.query(Delivery).all()
    stations = db.query(ChargingStation).all()
    schedules = db.query(ChargingSchedule).all()
    latest_run = db.query(OptimizationRun).order_by(OptimizationRun.id.desc()).first()

    avg_soc = (
        round(sum(v.current_soc_percent for v in vehicles) / len(vehicles), 1)
        if vehicles
        else 0.0
    )
    total_ports = sum(s.total_ports for s in stations)
    available_ports = sum(s.available_ports for s in stations)
    avg_renewable = (
        round(sum(s.renewable_energy_percent for s in stations) / len(stations), 1)
        if stations
        else 0.0
    )

    delivery_counts: dict[str, int] = {}
    for d in deliveries:
        delivery_counts[d.status] = delivery_counts.get(d.status, 0) + 1

    vehicle_counts: dict[str, int] = {}
    for v in vehicles:
        vehicle_counts[v.status] = vehicle_counts.get(v.status, 0) + 1

    return {
        "fleet": {
            "total_vehicles": len(vehicles),
            "average_soc_percent": avg_soc,
            "by_status": vehicle_counts,
        },
        "deliveries": {
            "total_deliveries": len(deliveries),
            "by_status": delivery_counts,
        },
        "charging": {
            "total_stations": len(stations),
            "total_ports": total_ports,
            "available_ports": available_ports,
            "port_utilization_percent": round(
                ((total_ports - available_ports) / total_ports) * 100.0, 1
            )
            if total_ports > 0
            else 0.0,
            "average_renewable_percent": avg_renewable,
            "scheduled_sessions": len(schedules),
        },
        "latest_optimization": {
            "run_id": latest_run.id,
            "objective_mode": latest_run.objective_mode,
            "total_distance_km": latest_run.total_distance_km,
            "total_energy_kwh": latest_run.total_energy_kwh,
            "total_charging_cost": latest_run.total_charging_cost,
            "estimated_co2_saved_kg": latest_run.estimated_co2_saved_kg,
            "fleet_efficiency_score": latest_run.fleet_efficiency_score,
            "deliveries_assigned": latest_run.deliveries_assigned,
            "vehicles_used": latest_run.vehicles_used,
            "solver_runtime_ms": latest_run.solver_runtime_ms,
        }
        if latest_run
        else None,
    }


@router.post("/admin/seed")
def seed_database(
    force: bool = Query(default=False, description="Reset existing data and re-seed sample dataset"),
    db: Session = Depends(get_db),
):
    return seed_sample_data(db, force=force)
