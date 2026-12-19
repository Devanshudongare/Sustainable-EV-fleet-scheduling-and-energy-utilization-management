"""API routes for Deliveries."""

from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session

from database.connection import get_db
from database.models import Delivery, Vehicle
from schemas.delivery import DeliveryCreate, DeliveryResponse, DeliveryUpdate

router = APIRouter(prefix="/api/deliveries", tags=["Deliveries"])


@router.get("", response_model=list[DeliveryResponse])
def list_deliveries(
    status_filter: Optional[str] = Query(default=None, alias="status"),
    priority: Optional[int] = Query(default=None, ge=1, le=3),
    db: Session = Depends(get_db),
):
    query = db.query(Delivery)
    if status_filter:
        query = query.filter(Delivery.status == status_filter)
    if priority is not None:
        query = query.filter(Delivery.priority == priority)
    return query.order_by(Delivery.priority, Delivery.id).all()


@router.get("/{delivery_id}", response_model=DeliveryResponse)
def get_delivery(delivery_id: int, db: Session = Depends(get_db)):
    delivery = db.get(Delivery, delivery_id)
    if not delivery:
        raise HTTPException(status_code=404, detail="Delivery not found.")
    return delivery


@router.post("", response_model=DeliveryResponse, status_code=status.HTTP_201_CREATED)
def create_delivery(payload: DeliveryCreate, db: Session = Depends(get_db)):
    existing = db.query(Delivery).filter(Delivery.tracking_code == payload.tracking_code).first()
    if existing:
        raise HTTPException(status_code=400, detail="Tracking code already exists.")
    delivery = Delivery(**payload.model_dump())
    db.add(delivery)
    db.commit()
    db.refresh(delivery)
    return delivery


@router.patch("/{delivery_id}", response_model=DeliveryResponse)
def update_delivery(delivery_id: int, payload: DeliveryUpdate, db: Session = Depends(get_db)):
    delivery = db.get(Delivery, delivery_id)
    if not delivery:
        raise HTTPException(status_code=404, detail="Delivery not found.")
    updates = payload.model_dump(exclude_unset=True)
    if "assigned_vehicle_id" in updates and updates["assigned_vehicle_id"] is not None:
        if not db.get(Vehicle, updates["assigned_vehicle_id"]):
            raise HTTPException(status_code=404, detail="Assigned vehicle not found.")
    for field, value in updates.items():
        setattr(delivery, field, value)
    if delivery.time_window_end_min < delivery.time_window_start_min:
        raise HTTPException(
            status_code=400, detail="time_window_end_min must be >= time_window_start_min."
        )
    db.commit()
    db.refresh(delivery)
    return delivery


@router.delete("/{delivery_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_delivery(delivery_id: int, db: Session = Depends(get_db)):
    delivery = db.get(Delivery, delivery_id)
    if not delivery:
        raise HTTPException(status_code=404, detail="Delivery not found.")
    db.delete(delivery)
    db.commit()
