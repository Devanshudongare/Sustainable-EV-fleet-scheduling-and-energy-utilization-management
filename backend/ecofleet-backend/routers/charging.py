"""API routes for Charging Stations and Charging Schedules."""

from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session

from database.connection import get_db
from database.models import ChargingSchedule, ChargingStation, Vehicle
from schemas.charging import (
    ChargingScheduleCreate,
    ChargingScheduleResponse,
    ChargingStationCreate,
    ChargingStationResponse,
    ChargingStationUpdate,
)
from services.energy_model import estimate_charging_duration_min

router = APIRouter(prefix="/api/charging", tags=["Charging Stations & Schedules"])


@router.get("/stations", response_model=list[ChargingStationResponse])
def list_stations(
    operational_only: bool = Query(default=False),
    db: Session = Depends(get_db),
):
    query = db.query(ChargingStation)
    if operational_only:
        query = query.filter(ChargingStation.is_operational.is_(True))
    return query.order_by(ChargingStation.id).all()


@router.get("/stations/{station_id}", response_model=ChargingStationResponse)
def get_station(station_id: int, db: Session = Depends(get_db)):
    station = db.get(ChargingStation, station_id)
    if not station:
        raise HTTPException(status_code=404, detail="Charging station not found.")
    return station


@router.post("/stations", response_model=ChargingStationResponse, status_code=status.HTTP_201_CREATED)
def create_station(payload: ChargingStationCreate, db: Session = Depends(get_db)):
    existing = (
        db.query(ChargingStation)
        .filter(ChargingStation.station_code == payload.station_code)
        .first()
    )
    if existing:
        raise HTTPException(status_code=400, detail="Charging station code already exists.")
    station = ChargingStation(**payload.model_dump())
    db.add(station)
    db.commit()
    db.refresh(station)
    return station


@router.patch("/stations/{station_id}", response_model=ChargingStationResponse)
def update_station(
    station_id: int, payload: ChargingStationUpdate, db: Session = Depends(get_db)
):
    station = db.get(ChargingStation, station_id)
    if not station:
        raise HTTPException(status_code=404, detail="Charging station not found.")
    for field, value in payload.model_dump(exclude_unset=True).items():
        setattr(station, field, value)
    if station.available_ports > station.total_ports:
        raise HTTPException(status_code=400, detail="available_ports cannot exceed total_ports.")
    db.commit()
    db.refresh(station)
    return station


@router.delete("/stations/{station_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_station(station_id: int, db: Session = Depends(get_db)):
    station = db.get(ChargingStation, station_id)
    if not station:
        raise HTTPException(status_code=404, detail="Charging station not found.")
    db.delete(station)
    db.commit()


@router.get("/schedules", response_model=list[ChargingScheduleResponse])
def list_schedules(
    vehicle_id: Optional[int] = Query(default=None),
    station_id: Optional[int] = Query(default=None),
    db: Session = Depends(get_db),
):
    query = db.query(ChargingSchedule)
    if vehicle_id is not None:
        query = query.filter(ChargingSchedule.vehicle_id == vehicle_id)
    if station_id is not None:
        query = query.filter(ChargingSchedule.station_id == station_id)
    return query.order_by(ChargingSchedule.start_time_min, ChargingSchedule.id).all()


@router.post("/schedules", response_model=ChargingScheduleResponse, status_code=status.HTTP_201_CREATED)
def create_schedule(payload: ChargingScheduleCreate, db: Session = Depends(get_db)):
    vehicle = db.get(Vehicle, payload.vehicle_id)
    if not vehicle:
        raise HTTPException(status_code=404, detail="Vehicle not found.")
    station = db.get(ChargingStation, payload.station_id)
    if not station:
        raise HTTPException(status_code=404, detail="Charging station not found.")
    if not station.is_operational or station.available_ports <= 0:
        raise HTTPException(status_code=400, detail="Charging station has no available ports.")
    if payload.target_soc_percent <= vehicle.current_soc_percent:
        raise HTTPException(
            status_code=400,
            detail="target_soc_percent must be greater than the vehicle's current_soc_percent.",
        )

    delta_soc = payload.target_soc_percent - vehicle.current_soc_percent
    energy_kwh = round(vehicle.battery_capacity_kwh * (delta_soc / 100.0), 2)
    duration_min = estimate_charging_duration_min(
        energy_kwh,
        station.max_power_kw,
        vehicle.current_soc_percent,
        payload.target_soc_percent,
    )
    est_cost = round(energy_kwh * station.cost_per_kwh, 2)

    schedule = ChargingSchedule(
        vehicle_id=vehicle.id,
        station_id=station.id,
        start_time_min=payload.start_time_min,
        end_time_min=round(payload.start_time_min + duration_min, 1),
        initial_soc_percent=vehicle.current_soc_percent,
        target_soc_percent=payload.target_soc_percent,
        energy_to_charge_kwh=energy_kwh,
        estimated_cost=est_cost,
        status="scheduled",
    )
    db.add(schedule)
    db.commit()
    db.refresh(schedule)
    return schedule
