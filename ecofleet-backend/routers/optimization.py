"""API routes for running and inspecting EV fleet optimization runs."""

import json

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from database.connection import get_db
from database.models import ChargingSchedule, ChargingStation, OptimizationRun, RoutePlan, Vehicle
from schemas.optimization import (
    OptimizationChargingAllocation,
    OptimizationRequest,
    OptimizationRunResponse,
    RoutePlanResponse,
    RouteStop,
)
from services.optimizer import run_fleet_optimization

router = APIRouter(prefix="/api/optimization", tags=["Optimization"])


def _serialize_run(db: Session, opt_run: OptimizationRun) -> OptimizationRunResponse:
    summary = json.loads(opt_run.summary_json) if opt_run.summary_json else {}
    unassigned_ids = summary.get("unassigned_delivery_ids", [])

    route_rows = (
        db.query(RoutePlan)
        .filter(RoutePlan.optimization_run_id == opt_run.id)
        .order_by(RoutePlan.id)
        .all()
    )
    routes: list[RoutePlanResponse] = []
    for r in route_rows:
        vehicle = db.get(Vehicle, r.vehicle_id)
        stops_data = json.loads(r.stops_json)
        routes.append(
            RoutePlanResponse(
                vehicle_id=r.vehicle_id,
                vehicle_code=vehicle.vehicle_code if vehicle else f"EV-{r.vehicle_id}",
                vehicle_model=vehicle.model if vehicle else "Unknown",
                total_distance_km=r.total_distance_km,
                total_energy_kwh=r.total_energy_kwh,
                total_duration_min=r.total_duration_min,
                final_soc_percent=r.final_soc_percent,
                stops=[RouteStop(**s) for s in stops_data],
            )
        )

    sched_rows = (
        db.query(ChargingSchedule)
        .filter(ChargingSchedule.optimization_run_id == opt_run.id)
        .order_by(ChargingSchedule.start_time_min)
        .all()
    )
    allocations: list[OptimizationChargingAllocation] = []
    for s in sched_rows:
        vehicle = db.get(Vehicle, s.vehicle_id)
        station = db.get(ChargingStation, s.station_id)
        allocations.append(
            OptimizationChargingAllocation(
                schedule_id=s.id,
                vehicle_id=s.vehicle_id,
                vehicle_code=vehicle.vehicle_code if vehicle else f"EV-{s.vehicle_id}",
                station_id=s.station_id,
                station_name=station.name if station else f"Station-{s.station_id}",
                start_time_min=s.start_time_min,
                end_time_min=s.end_time_min,
                initial_soc_percent=s.initial_soc_percent,
                target_soc_percent=s.target_soc_percent,
                energy_to_charge_kwh=s.energy_to_charge_kwh,
                estimated_cost=s.estimated_cost,
                renewable_energy_percent=station.renewable_energy_percent if station else 0.0,
            )
        )

    return OptimizationRunResponse(
        id=opt_run.id,
        status=opt_run.status,
        objective_mode=opt_run.objective_mode,
        total_distance_km=opt_run.total_distance_km,
        total_energy_kwh=opt_run.total_energy_kwh,
        total_charging_energy_kwh=opt_run.total_charging_energy_kwh,
        total_charging_cost=opt_run.total_charging_cost,
        total_duration_min=opt_run.total_duration_min,
        estimated_co2_saved_kg=opt_run.estimated_co2_saved_kg,
        fleet_efficiency_score=opt_run.fleet_efficiency_score,
        vehicles_used=opt_run.vehicles_used,
        deliveries_assigned=opt_run.deliveries_assigned,
        deliveries_unassigned=opt_run.deliveries_unassigned,
        unassigned_delivery_ids=unassigned_ids,
        solver_runtime_ms=opt_run.solver_runtime_ms,
        routes=routes,
        charging_allocations=allocations,
        created_at=opt_run.created_at,
    )


@router.post("/run", response_model=OptimizationRunResponse)
def execute_optimization(request: OptimizationRequest, db: Session = Depends(get_db)):
    try:
        return run_fleet_optimization(db, request)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.get("/runs", response_model=list[OptimizationRunResponse])
def list_optimization_runs(db: Session = Depends(get_db)):
    runs = db.query(OptimizationRun).order_by(OptimizationRun.id.desc()).limit(20).all()
    return [_serialize_run(db, r) for r in runs]


@router.get("/latest", response_model=OptimizationRunResponse)
def get_latest_optimization_run(db: Session = Depends(get_db)):
    opt_run = db.query(OptimizationRun).order_by(OptimizationRun.id.desc()).first()
    if not opt_run:
        raise HTTPException(status_code=404, detail="No optimization runs found yet.")
    return _serialize_run(db, opt_run)


@router.get("/runs/{run_id}", response_model=OptimizationRunResponse)
def get_optimization_run(run_id: int, db: Session = Depends(get_db)):
    opt_run = db.get(OptimizationRun, run_id)
    if not opt_run:
        raise HTTPException(status_code=404, detail="Optimization run not found.")
    return _serialize_run(db, opt_run)
