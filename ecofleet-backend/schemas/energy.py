"""Pydantic schemas for EV energy utilization & telemetry logs."""

from datetime import datetime
from typing import Literal, Optional

from pydantic import BaseModel, ConfigDict, Field

EnergyEventType = Literal["trip", "idle", "charging", "regen"]


class EnergyLogCreate(BaseModel):
    vehicle_id: int
    event_type: EnergyEventType = "trip"
    distance_km: float = Field(default=0.0, ge=0)
    energy_consumed_kwh: float = Field(default=0.0, ge=0)
    energy_regenerated_kwh: float = Field(default=0.0, ge=0)
    energy_charged_kwh: float = Field(default=0.0, ge=0)
    soc_start_percent: float = Field(..., ge=0, le=100)
    soc_end_percent: float = Field(..., ge=0, le=100)
    notes: Optional[str] = Field(default=None, max_length=500)


class EnergyLogResponse(EnergyLogCreate):
    id: int
    recorded_at: datetime
    avg_efficiency_kwh_per_km: float
    estimated_co2_saved_kg: float

    model_config = ConfigDict(from_attributes=True)


class EnergySummaryResponse(BaseModel):
    total_logs: int
    total_distance_km: float
    total_energy_consumed_kwh: float
    total_energy_regenerated_kwh: float
    total_energy_charged_kwh: float
    total_co2_saved_kg: float
    average_efficiency_kwh_per_km: float
