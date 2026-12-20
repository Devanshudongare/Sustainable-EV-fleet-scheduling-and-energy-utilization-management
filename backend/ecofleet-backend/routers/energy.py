"""API routes for saving and analyzing EV energy utilization & telemetry logs."""

from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session

from database.connection import get_db
from database.models import EnergyLog, Vehicle
from schemas.energy import EnergyLogCreate, EnergyLogResponse, EnergySummaryResponse
from services.energy_model import calculate_co2_saved_kg

router = APIRouter(prefix="/api/energy", tags=["Energy Utilization & Telemetry"])


@router.get("/logs", response_model=list[EnergyLogResponse])
def list_energy_logs(
    vehicle_id: Optional[int] = Query(default=None),
    event_type: Optional[str] = Query(default=None),
    limit: int = Query(default=100, ge=1, le=500),
    db: Session = Depends(get_db),
):
    query = db.query(EnergyLog)
    if vehicle_id is not None:
        query = query.filter(EnergyLog.vehicle_id == vehicle_id)
    if event_type:
        query = query.filter(EnergyLog.event_type == event_type)
    return query.order_by(EnergyLog.recorded_at.desc(), EnergyLog.id.desc()).limit(limit).all()


@router.post("/logs", response_model=EnergyLogResponse, status_code=status.HTTP_201_CREATED)
def create_energy_log(payload: EnergyLogCreate, db: Session = Depends(get_db)):
    vehicle = db.get(Vehicle, payload.vehicle_id)
    if not vehicle:
        raise HTTPException(status_code=404, detail="Vehicle not found.")

    net_energy = max(payload.energy_consumed_kwh - payload.energy_regenerated_kwh, 0.0)
    avg_eff = round(net_energy / payload.distance_km, 3) if payload.distance_km > 0 else 0.0
    co2_saved = calculate_co2_saved_kg(payload.distance_km, net_energy)

    log = EnergyLog(
        **payload.model_dump(),
        avg_efficiency_kwh_per_km=avg_eff,
        estimated_co2_saved_kg=co2_saved,
    )
    db.add(log)

    # Keep the vehicle's live SoC in sync with the latest recorded telemetry.
    vehicle.current_soc_percent = payload.soc_end_percent
    db.commit()
    db.refresh(log)
    return log


@router.get("/summary", response_model=EnergySummaryResponse)
def get_energy_summary(
    vehicle_id: Optional[int] = Query(default=None),
    db: Session = Depends(get_db),
):
    query = db.query(EnergyLog)
    if vehicle_id is not None:
        query = query.filter(EnergyLog.vehicle_id == vehicle_id)
    logs = query.all()

    total_dist = round(sum(l.distance_km for l in logs), 2)
    total_consumed = round(sum(l.energy_consumed_kwh for l in logs), 2)
    total_regen = round(sum(l.energy_regenerated_kwh for l in logs), 2)
    total_charged = round(sum(l.energy_charged_kwh for l in logs), 2)
    total_co2 = round(sum(l.estimated_co2_saved_kg for l in logs), 2)
    net_energy = max(total_consumed - total_regen, 0.0)
    avg_eff = round(net_energy / total_dist, 3) if total_dist > 0 else 0.0

    return EnergySummaryResponse(
        total_logs=len(logs),
        total_distance_km=total_dist,
        total_energy_consumed_kwh=total_consumed,
        total_energy_regenerated_kwh=total_regen,
        total_energy_charged_kwh=total_charged,
        total_co2_saved_kg=total_co2,
        average_efficiency_kwh_per_km=avg_eff,
    )
