"""Pydantic schemas for Charging Stations and Charging Schedules."""

from datetime import datetime
from typing import Literal, Optional

from pydantic import BaseModel, ConfigDict, Field, model_validator

ScheduleStatus = Literal["scheduled", "active", "completed", "cancelled"]


class ChargingStationBase(BaseModel):
    station_code: str = Field(..., min_length=2, max_length=50, examples=["CS-05"])
    name: str = Field(..., min_length=2, max_length=120)
    address: Optional[str] = Field(default=None, max_length=255)
    latitude: float = Field(..., ge=-90, le=90)
    longitude: float = Field(..., ge=-180, le=180)
    max_power_kw: float = Field(default=50.0, gt=0)
    total_ports: int = Field(default=4, ge=1)
    available_ports: int = Field(default=4, ge=0)
    cost_per_kwh: float = Field(default=0.18, ge=0)
    renewable_energy_percent: float = Field(default=65.0, ge=0, le=100)
    is_operational: bool = True

    @model_validator(mode="after")
    def validate_ports(self) -> "ChargingStationBase":
        if self.available_ports > self.total_ports:
            raise ValueError("available_ports cannot exceed total_ports")
        return self


class ChargingStationCreate(ChargingStationBase):
    pass


class ChargingStationUpdate(BaseModel):
    name: Optional[str] = Field(default=None, min_length=2, max_length=120)
    address: Optional[str] = Field(default=None, max_length=255)
    max_power_kw: Optional[float] = Field(default=None, gt=0)
    total_ports: Optional[int] = Field(default=None, ge=1)
    available_ports: Optional[int] = Field(default=None, ge=0)
    cost_per_kwh: Optional[float] = Field(default=None, ge=0)
    renewable_energy_percent: Optional[float] = Field(default=None, ge=0, le=100)
    is_operational: Optional[bool] = None


class ChargingStationResponse(ChargingStationBase):
    id: int
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)


class ChargingScheduleCreate(BaseModel):
    vehicle_id: int
    station_id: int
    start_time_min: float = Field(default=0.0, ge=0)
    target_soc_percent: float = Field(default=85.0, gt=0, le=100)


class ChargingScheduleResponse(BaseModel):
    id: int
    vehicle_id: int
    station_id: int
    optimization_run_id: Optional[int] = None
    start_time_min: float
    end_time_min: float
    initial_soc_percent: float
    target_soc_percent: float
    energy_to_charge_kwh: float
    estimated_cost: float
    status: ScheduleStatus
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)
