"""Pydantic schemas for Deliveries."""

from datetime import datetime
from typing import Literal, Optional

from pydantic import BaseModel, ConfigDict, Field, model_validator

DeliveryStatus = Literal["pending", "assigned", "in_transit", "delivered", "cancelled"]


class DeliveryBase(BaseModel):
    tracking_code: str = Field(..., min_length=2, max_length=60, examples=["DEL-201"])
    customer_name: str = Field(..., min_length=2, max_length=120)
    address: str = Field(..., min_length=2, max_length=255)
    latitude: float = Field(..., ge=-90, le=90)
    longitude: float = Field(..., ge=-180, le=180)
    demand_kg: float = Field(default=10.0, gt=0)
    service_duration_min: int = Field(default=10, ge=0, le=240)
    time_window_start_min: int = Field(default=0, ge=0)
    time_window_end_min: int = Field(default=480, ge=0)
    priority: int = Field(default=2, ge=1, le=3)
    status: DeliveryStatus = "pending"

    @model_validator(mode="after")
    def validate_time_window(self) -> "DeliveryBase":
        if self.time_window_end_min < self.time_window_start_min:
            raise ValueError("time_window_end_min must be >= time_window_start_min")
        return self


class DeliveryCreate(DeliveryBase):
    pass


class DeliveryUpdate(BaseModel):
    customer_name: Optional[str] = Field(default=None, min_length=2, max_length=120)
    address: Optional[str] = Field(default=None, min_length=2, max_length=255)
    latitude: Optional[float] = Field(default=None, ge=-90, le=90)
    longitude: Optional[float] = Field(default=None, ge=-180, le=180)
    demand_kg: Optional[float] = Field(default=None, gt=0)
    service_duration_min: Optional[int] = Field(default=None, ge=0, le=240)
    time_window_start_min: Optional[int] = Field(default=None, ge=0)
    time_window_end_min: Optional[int] = Field(default=None, ge=0)
    priority: Optional[int] = Field(default=None, ge=1, le=3)
    status: Optional[DeliveryStatus] = None
    assigned_vehicle_id: Optional[int] = None


class DeliveryResponse(DeliveryBase):
    id: int
    assigned_vehicle_id: Optional[int] = None
    estimated_arrival_min: Optional[float] = None
    created_at: datetime
    updated_at: datetime

    model_config = ConfigDict(from_attributes=True)
