"""Pydantic schemas for Fleet Optimization requests and responses."""

from datetime import datetime
from typing import Literal, Optional

from pydantic import BaseModel, ConfigDict, Field

ObjectiveMode = Literal["balanced", "min_energy", "min_time", "min_distance"]


class OptimizationRequest(BaseModel):
    objective_mode: ObjectiveMode = "balanced"
    vehicle_ids: Optional[list[int]] = None
    delivery_ids: Optional[list[int]] = None
    average_speed_kmph: float = Field(default=35.0, gt=5, le=120)
    min_reserve_soc_percent: float = Field(default=15.0, ge=5, le=50)
    target_charge_soc_percent: float = Field(default=85.0, ge=50, le=100)
    solver_time_limit_seconds: int = Field(default=10, ge=1, le=60)
    apply_assignments: bool = True


class RouteStop(BaseModel):
    sequence: int
    stop_type: Literal["depot_start", "delivery", "charging_station", "depot_end"]
    node_id: Optional[int] = None
    label: str
    latitude: float
    longitude: float
    arrival_time_min: float
    departure_time_min: float
    distance_from_prev_km: float
    energy_used_kwh: float
    energy_charged_kwh: float = 0.0
    soc_percent_after: float
    load_kg_after: float = 0.0


class RoutePlanResponse(BaseModel):
    vehicle_id: int
    vehicle_code: str
    vehicle_model: str
    total_distance_km: float
    total_energy_kwh: float
    total_duration_min: float
    final_soc_percent: float
    stops: list[RouteStop]


class OptimizationChargingAllocation(BaseModel):
    schedule_id: Optional[int] = None
    vehicle_id: int
    vehicle_code: str
    station_id: int
    station_name: str
    start_time_min: float
    end_time_min: float
    initial_soc_percent: float
    target_soc_percent: float
    energy_to_charge_kwh: float
    estimated_cost: float
    renewable_energy_percent: float


class OptimizationRunResponse(BaseModel):
    id: int
    status: str
    objective_mode: str
    total_distance_km: float
    total_energy_kwh: float
    total_charging_energy_kwh: float
    total_charging_cost: float
    total_duration_min: float
    estimated_co2_saved_kg: float
    fleet_efficiency_score: float
    vehicles_used: int
    deliveries_assigned: int
    deliveries_unassigned: int
    unassigned_delivery_ids: list[int] = Field(default_factory=list)
    solver_runtime_ms: float
    routes: list[RoutePlanResponse] = Field(default_factory=list)
    charging_allocations: list[OptimizationChargingAllocation] = Field(default_factory=list)
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)
