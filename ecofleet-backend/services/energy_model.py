"""EV energy consumption, charging time, and sustainability metric helpers."""

import math
import os

EARTH_RADIUS_KM = 6371.0
# Urban road winding factor relative to straight-line Haversine distance.
ROAD_CIRCUITY_FACTOR = 1.28

CO2_KG_PER_KM_DIESEL = float(os.getenv("CO2_KG_PER_KM_DIESEL_BASELINE", "0.27"))
GRID_CO2_KG_PER_KWH = float(os.getenv("GRID_CO2_KG_PER_KWH", "0.40"))


def haversine_distance_km(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    """Compute great-circle distance in kilometers between two GPS coordinates."""
    phi1 = math.radians(lat1)
    phi2 = math.radians(lat2)
    d_phi = math.radians(lat2 - lat1)
    d_lambda = math.radians(lon2 - lon1)

    a = (
        math.sin(d_phi / 2.0) ** 2
        + math.cos(phi1) * math.cos(phi2) * math.sin(d_lambda / 2.0) ** 2
    )
    c = 2.0 * math.atan2(math.sqrt(a), math.sqrt(1.0 - a))
    return EARTH_RADIUS_KM * c


def road_distance_km(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    """Approximate city road distance from GPS coordinates using a circuity factor."""
    if lat1 == lat2 and lon1 == lon2:
        return 0.0
    return round(haversine_distance_km(lat1, lon1, lat2, lon2) * ROAD_CIRCUITY_FACTOR, 3)


def calculate_energy_kwh(
    distance_km: float,
    base_kwh_per_km: float,
    cargo_weight_kg: float = 0.0,
    payload_capacity_kg: float = 500.0,
) -> float:
    """Estimate EV battery consumption with a mild payload load penalty."""
    if distance_km <= 0:
        return 0.0
    load_ratio = min(max(cargo_weight_kg / max(payload_capacity_kg, 1.0), 0.0), 1.0)
    # Full payload adds ~18% energy draw over an empty vehicle.
    load_multiplier = 1.0 + 0.18 * load_ratio
    return round(distance_km * base_kwh_per_km * load_multiplier, 3)


def estimate_charging_duration_min(
    energy_kwh: float,
    station_power_kw: float,
    initial_soc_percent: float = 20.0,
    target_soc_percent: float = 85.0,
) -> float:
    """Estimate charging time in minutes accounting for efficiency and CC-CV taper."""
    if energy_kwh <= 0 or station_power_kw <= 0:
        return 0.0
    # Effective charging efficiency (~90%) with taper above 80% SoC.
    efficiency = 0.90
    taper_factor = 0.72 if target_soc_percent > 80.0 else 1.0
    avg_power_kw = station_power_kw * efficiency * (
        1.0 if initial_soc_percent >= 80.0 else (0.85 + 0.15 * taper_factor)
    )
    hours = energy_kwh / max(avg_power_kw, 1.0)
    return round(hours * 60.0, 1)


def calculate_co2_saved_kg(
    total_distance_km: float,
    total_energy_kwh: float,
    avg_renewable_share: float = 0.65,
) -> float:
    """Estimate net CO2 saved compared to an equivalent diesel delivery fleet."""
    diesel_emissions = total_distance_km * CO2_KG_PER_KM_DIESEL
    effective_grid_factor = GRID_CO2_KG_PER_KWH * (1.0 - min(max(avg_renewable_share, 0.0), 1.0))
    ev_emissions = total_energy_kwh * effective_grid_factor
    return round(max(diesel_emissions - ev_emissions, 0.0), 2)


def calculate_fleet_efficiency_score(
    total_distance_km: float,
    total_energy_kwh: float,
    deliveries_assigned: int,
    total_deliveries: int,
    avg_renewable_share: float = 0.65,
    on_time_ratio: float = 1.0,
) -> float:
    """Return a 0-100 composite EcoFleet sustainability & efficiency score."""
    if total_deliveries == 0:
        return 100.0
    assignment_score = (deliveries_assigned / total_deliveries) * 40.0
    if total_distance_km > 0:
        kwh_per_km = total_energy_kwh / total_distance_km
        # Benchmark: <= 0.18 kWh/km gets full energy score, >= 0.40 gets lower.
        energy_ratio = max(0.0, min(1.0, (0.40 - kwh_per_km) / (0.40 - 0.18)))
    else:
        energy_ratio = 1.0
    energy_score = energy_ratio * 25.0
    renewable_score = min(max(avg_renewable_share, 0.0), 1.0) * 15.0
    timeliness_score = min(max(on_time_ratio, 0.0), 1.0) * 20.0
    return round(assignment_score + energy_score + renewable_score + timeliness_score, 1)
