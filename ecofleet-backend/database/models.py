"""SQLAlchemy ORM models for EcoFleet AI."""

from datetime import datetime, timezone
from typing import Optional

from sqlalchemy import Boolean, DateTime, Float, ForeignKey, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from database.connection import Base


def utc_now() -> datetime:
    return datetime.now(timezone.utc)


class Depot(Base):
    __tablename__ = "depots"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    name: Mapped[str] = mapped_column(String(120), unique=True, nullable=False)
    latitude: Mapped[float] = mapped_column(Float, nullable=False)
    longitude: Mapped[float] = mapped_column(Float, nullable=False)
    address: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)

    vehicles: Mapped[list["Vehicle"]] = relationship(back_populates="depot")


class Vehicle(Base):
    __tablename__ = "vehicles"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    vehicle_code: Mapped[str] = mapped_column(String(50), unique=True, index=True, nullable=False)
    model: Mapped[str] = mapped_column(String(100), nullable=False)
    battery_capacity_kwh: Mapped[float] = mapped_column(Float, nullable=False)
    current_soc_percent: Mapped[float] = mapped_column(Float, nullable=False, default=100.0)
    energy_consumption_kwh_per_km: Mapped[float] = mapped_column(Float, nullable=False, default=0.22)
    payload_capacity_kg: Mapped[float] = mapped_column(Float, nullable=False, default=500.0)
    max_speed_kmph: Mapped[float] = mapped_column(Float, nullable=False, default=60.0)
    status: Mapped[str] = mapped_column(String(30), nullable=False, default="available")
    # available | en_route | charging | maintenance

    current_lat: Mapped[float] = mapped_column(Float, nullable=False)
    current_lng: Mapped[float] = mapped_column(Float, nullable=False)

    depot_id: Mapped[Optional[int]] = mapped_column(ForeignKey("depots.id"), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now, onupdate=utc_now)

    depot: Mapped[Optional["Depot"]] = relationship(back_populates="vehicles")
    charging_schedules: Mapped[list["ChargingSchedule"]] = relationship(
        back_populates="vehicle", cascade="all, delete-orphan"
    )
    route_plans: Mapped[list["RoutePlan"]] = relationship(back_populates="vehicle")


class Delivery(Base):
    __tablename__ = "deliveries"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    tracking_code: Mapped[str] = mapped_column(String(60), unique=True, index=True, nullable=False)
    customer_name: Mapped[str] = mapped_column(String(120), nullable=False)
    address: Mapped[str] = mapped_column(String(255), nullable=False)
    latitude: Mapped[float] = mapped_column(Float, nullable=False)
    longitude: Mapped[float] = mapped_column(Float, nullable=False)
    demand_kg: Mapped[float] = mapped_column(Float, nullable=False, default=10.0)
    service_duration_min: Mapped[int] = mapped_column(Integer, nullable=False, default=10)
    time_window_start_min: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    time_window_end_min: Mapped[int] = mapped_column(Integer, nullable=False, default=480)
    priority: Mapped[int] = mapped_column(Integer, nullable=False, default=2)  # 1=high, 2=medium, 3=low
    status: Mapped[str] = mapped_column(String(30), nullable=False, default="pending")
    # pending | assigned | in_transit | delivered | cancelled

    assigned_vehicle_id: Mapped[Optional[int]] = mapped_column(ForeignKey("vehicles.id"), nullable=True)
    estimated_arrival_min: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now, onupdate=utc_now)

    assigned_vehicle: Mapped[Optional["Vehicle"]] = relationship()


class ChargingStation(Base):
    __tablename__ = "charging_stations"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    station_code: Mapped[str] = mapped_column(String(50), unique=True, index=True, nullable=False)
    name: Mapped[str] = mapped_column(String(120), nullable=False)
    address: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    latitude: Mapped[float] = mapped_column(Float, nullable=False)
    longitude: Mapped[float] = mapped_column(Float, nullable=False)
    max_power_kw: Mapped[float] = mapped_column(Float, nullable=False, default=50.0)
    total_ports: Mapped[int] = mapped_column(Integer, nullable=False, default=4)
    available_ports: Mapped[int] = mapped_column(Integer, nullable=False, default=4)
    cost_per_kwh: Mapped[float] = mapped_column(Float, nullable=False, default=0.18)
    renewable_energy_percent: Mapped[float] = mapped_column(Float, nullable=False, default=65.0)
    is_operational: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now)

    schedules: Mapped[list["ChargingSchedule"]] = relationship(
        back_populates="station", cascade="all, delete-orphan"
    )


class ChargingSchedule(Base):
    __tablename__ = "charging_schedules"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    vehicle_id: Mapped[int] = mapped_column(ForeignKey("vehicles.id"), nullable=False)
    station_id: Mapped[int] = mapped_column(ForeignKey("charging_stations.id"), nullable=False)
    optimization_run_id: Mapped[Optional[int]] = mapped_column(
        ForeignKey("optimization_runs.id"), nullable=True
    )
    start_time_min: Mapped[float] = mapped_column(Float, nullable=False)
    end_time_min: Mapped[float] = mapped_column(Float, nullable=False)
    initial_soc_percent: Mapped[float] = mapped_column(Float, nullable=False)
    target_soc_percent: Mapped[float] = mapped_column(Float, nullable=False)
    energy_to_charge_kwh: Mapped[float] = mapped_column(Float, nullable=False)
    estimated_cost: Mapped[float] = mapped_column(Float, nullable=False)
    status: Mapped[str] = mapped_column(String(30), nullable=False, default="scheduled")
    # scheduled | active | completed | cancelled
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now)

    vehicle: Mapped["Vehicle"] = relationship(back_populates="charging_schedules")
    station: Mapped["ChargingStation"] = relationship(back_populates="schedules")
    optimization_run: Mapped[Optional["OptimizationRun"]] = relationship(
        back_populates="charging_schedules"
    )


class OptimizationRun(Base):
    __tablename__ = "optimization_runs"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    status: Mapped[str] = mapped_column(String(30), nullable=False, default="completed")
    objective_mode: Mapped[str] = mapped_column(String(40), nullable=False, default="balanced")
    total_distance_km: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    total_energy_kwh: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    total_charging_energy_kwh: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    total_charging_cost: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    total_duration_min: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    estimated_co2_saved_kg: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    fleet_efficiency_score: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    vehicles_used: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    deliveries_assigned: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    deliveries_unassigned: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    solver_runtime_ms: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    summary_json: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now)

    routes: Mapped[list["RoutePlan"]] = relationship(
        back_populates="optimization_run", cascade="all, delete-orphan"
    )
    charging_schedules: Mapped[list["ChargingSchedule"]] = relationship(
        back_populates="optimization_run"
    )


class RoutePlan(Base):
    __tablename__ = "route_plans"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    optimization_run_id: Mapped[int] = mapped_column(ForeignKey("optimization_runs.id"), nullable=False)
    vehicle_id: Mapped[int] = mapped_column(ForeignKey("vehicles.id"), nullable=False)
    total_distance_km: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    total_energy_kwh: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    total_duration_min: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    final_soc_percent: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    stops_json: Mapped[str] = mapped_column(Text, nullable=False)

    optimization_run: Mapped["OptimizationRun"] = relationship(back_populates="routes")
    vehicle: Mapped["Vehicle"] = relationship(back_populates="route_plans")


class EnergyLog(Base):
    """Historical EV energy consumption, regeneration, and sustainability telemetry."""

    __tablename__ = "energy_logs"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    vehicle_id: Mapped[int] = mapped_column(ForeignKey("vehicles.id"), nullable=False, index=True)
    recorded_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now, index=True)
    event_type: Mapped[str] = mapped_column(String(30), nullable=False, default="trip")
    # trip | idle | charging | regen
    distance_km: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    energy_consumed_kwh: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    energy_regenerated_kwh: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    energy_charged_kwh: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    soc_start_percent: Mapped[float] = mapped_column(Float, nullable=False)
    soc_end_percent: Mapped[float] = mapped_column(Float, nullable=False)
    avg_efficiency_kwh_per_km: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    estimated_co2_saved_kg: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    notes: Mapped[Optional[str]] = mapped_column(Text, nullable=True)

    vehicle: Mapped["Vehicle"] = relationship()

