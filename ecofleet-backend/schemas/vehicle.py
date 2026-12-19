"""Pydantic schemas for Depots and Electric Vehicles."""

from datetime import datetime
from typing import Literal, Optional

from pydantic import BaseModel, ConfigDict, Field

VehicleStatus = Literal["available", "en_route", "charging", "maintenance"]


class DepotCreate(BaseModel):
    name: str = Field(..., min_length=2, max_length=120)
    latitude: float = Field(..., ge=-90, le=90)
    longitude: float = Field(..., ge=-180, le=180)
    address: Optional[str] = Field(default=None, max_length=255)


class DepotResponse(DepotCreate):
    id: int
    model_config = ConfigDict(from_attributes=True)


class VehicleBase(BaseModel):
    vehicle_code: str = Field(..., min_length=2, max_length=50, examples=["EV-005"])
    model: str = Field(..., min_length=2, max_length=100, examples=["Tata Ace EV"])
    battery_capacity_kwh: float = Field(..., gt=0, examples=[21.3])
    current_soc_percent: float = Field(default=100.0, ge=0, le=100)
    energy_consumption_kwh_per_km: float = Field(default=0.22, gt=0)
    payload_capacity_kg: float = Field(default=500.0, gt=0)
    max_speed_kmph: float = Field(default=60.0, gt=0)
    status: VehicleStatus = "available"
    current_lat: float = Field(..., ge=-90, le=90)
    current_lng: float = Field(..., ge=-180, le=180)
    depot_id: Optional[int] = None


class VehicleCreate(VehicleBase):
    pass


class VehicleUpdate(BaseModel):
    model: Optional[str] = Field(default=None, min_length=2, max_length=100)
    battery_capacity_kwh: Optional[float] = Field(default=None, gt=0)
    current_soc_percent: Optional[float] = Field(default=None, ge=0, le=100)
    energy_consumption_kwh_per_km: Optional[float] = Field(default=None, gt=0)
    payload_capacity_kg: Optional[float] = Field(default=None, gt=0)
    max_speed_kmph: Optional[float] = Field(default=None, gt=0)
    status: Optional[VehicleStatus] = None
    current_lat: Optional[float] = Field(default=None, ge=-90, le=90)
    current_lng: Optional[float] = Field(default=None, ge=-180, le=180)
    depot_id: Optional[int] = None


class VehicleResponse(VehicleBase):
    id: int
    estimated_range_km: float = 0.0
    created_at: datetime
    updated_at: datetime

    model_config = ConfigDict(from_attributes=True)
