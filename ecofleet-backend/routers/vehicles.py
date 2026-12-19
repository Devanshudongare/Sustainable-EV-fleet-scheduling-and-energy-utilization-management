"""API routes for Depots and Electric Vehicles."""

from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session

from database.connection import get_db
from database.models import Depot, Vehicle
from schemas.vehicle import (
    DepotCreate,
    DepotResponse,
    VehicleCreate,
    VehicleResponse,
    VehicleUpdate,
)

router = APIRouter(prefix="/api", tags=["Vehicles & Depots"])


def _to_vehicle_response(vehicle: Vehicle) -> VehicleResponse:
    remaining_kwh = vehicle.battery_capacity_kwh * (vehicle.current_soc_percent / 100.0)
    est_range_km = round(remaining_kwh / max(vehicle.energy_consumption_kwh_per_km, 0.01), 1)
    return VehicleResponse(
        id=vehicle.id,
        vehicle_code=vehicle.vehicle_code,
        model=vehicle.model,
        battery_capacity_kwh=vehicle.battery_capacity_kwh,
        current_soc_percent=vehicle.current_soc_percent,
        energy_consumption_kwh_per_km=vehicle.energy_consumption_kwh_per_km,
        payload_capacity_kg=vehicle.payload_capacity_kg,
        max_speed_kmph=vehicle.max_speed_kmph,
        status=vehicle.status,
        current_lat=vehicle.current_lat,
        current_lng=vehicle.current_lng,
        depot_id=vehicle.depot_id,
        estimated_range_km=est_range_km,
        created_at=vehicle.created_at,
        updated_at=vehicle.updated_at,
    )


@router.get("/depots", response_model=list[DepotResponse])
def list_depots(db: Session = Depends(get_db)):
    return db.query(Depot).order_by(Depot.id).all()


@router.post("/depots", response_model=DepotResponse, status_code=status.HTTP_201_CREATED)
def create_depot(payload: DepotCreate, db: Session = Depends(get_db)):
    existing = db.query(Depot).filter(Depot.name == payload.name).first()
    if existing:
        raise HTTPException(status_code=400, detail="Depot with this name already exists.")
    depot = Depot(**payload.model_dump())
    db.add(depot)
    db.commit()
    db.refresh(depot)
    return depot


@router.get("/vehicles", response_model=list[VehicleResponse])
def list_vehicles(
    status_filter: Optional[str] = Query(default=None, alias="status"),
    db: Session = Depends(get_db),
):
    query = db.query(Vehicle)
    if status_filter:
        query = query.filter(Vehicle.status == status_filter)
    vehicles = query.order_by(Vehicle.id).all()
    return [_to_vehicle_response(v) for v in vehicles]


@router.get("/vehicles/{vehicle_id}", response_model=VehicleResponse)
def get_vehicle(vehicle_id: int, db: Session = Depends(get_db)):
    vehicle = db.get(Vehicle, vehicle_id)
    if not vehicle:
        raise HTTPException(status_code=404, detail="Vehicle not found.")
    return _to_vehicle_response(vehicle)


@router.post("/vehicles", response_model=VehicleResponse, status_code=status.HTTP_201_CREATED)
def create_vehicle(payload: VehicleCreate, db: Session = Depends(get_db)):
    existing = db.query(Vehicle).filter(Vehicle.vehicle_code == payload.vehicle_code).first()
    if existing:
        raise HTTPException(status_code=400, detail="Vehicle code already exists.")
    if payload.depot_id is not None and not db.get(Depot, payload.depot_id):
        raise HTTPException(status_code=404, detail="Referenced depot not found.")
    vehicle = Vehicle(**payload.model_dump())
    db.add(vehicle)
    db.commit()
    db.refresh(vehicle)
    return _to_vehicle_response(vehicle)


@router.patch("/vehicles/{vehicle_id}", response_model=VehicleResponse)
def update_vehicle(vehicle_id: int, payload: VehicleUpdate, db: Session = Depends(get_db)):
    vehicle = db.get(Vehicle, vehicle_id)
    if not vehicle:
        raise HTTPException(status_code=404, detail="Vehicle not found.")
    for field, value in payload.model_dump(exclude_unset=True).items():
        setattr(vehicle, field, value)
    db.commit()
    db.refresh(vehicle)
    return _to_vehicle_response(vehicle)


@router.delete("/vehicles/{vehicle_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_vehicle(vehicle_id: int, db: Session = Depends(get_db)):
    vehicle = db.get(Vehicle, vehicle_id)
    if not vehicle:
        raise HTTPException(status_code=404, detail="Vehicle not found.")
    db.delete(vehicle)
    db.commit()
