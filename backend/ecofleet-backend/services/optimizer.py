"""Google OR-Tools EV fleet routing, charging station allocation & scheduling engine."""

import json
import time
from typing import Optional

from ortools.constraint_solver import pywrapcp, routing_enums_pb2
from sqlalchemy.orm import Session

from database.models import (
    ChargingSchedule,
    ChargingStation,
    Delivery,
    Depot,
    OptimizationRun,
    RoutePlan,
    Vehicle,
)
from schemas.optimization import (
    OptimizationChargingAllocation,
    OptimizationRequest,
    OptimizationRunResponse,
    RoutePlanResponse,
    RouteStop,
)
from services.energy_model import (
    calculate_co2_saved_kg,
    calculate_energy_kwh,
    calculate_fleet_efficiency_score,
    estimate_charging_duration_min,
    road_distance_km,
)
from services.routing_graph import FleetRoutingGraph


def _select_best_station(
    current_lat: float,
    current_lng: float,
    next_lat: float,
    next_lng: float,
    stations: list[ChargingStation],
    remaining_ports: dict[int, int],
) -> Optional[ChargingStation]:
    """Choose the best charging station minimizing detour, cost, and maximizing renewables."""
    best_station: Optional[ChargingStation] = None
    best_score = float("inf")

    direct_km = road_distance_km(current_lat, current_lng, next_lat, next_lng)
    for station in stations:
        if not station.is_operational or remaining_ports.get(station.id, 0) <= 0:
            continue
        to_station = road_distance_km(current_lat, current_lng, station.latitude, station.longitude)
        from_station = road_distance_km(station.latitude, station.longitude, next_lat, next_lng)
        detour_km = max((to_station + from_station) - direct_km, 0.0)
        cost_penalty = station.cost_per_kwh * 12.0
        renewable_bonus = (station.renewable_energy_percent / 100.0) * 3.0
        power_bonus = min(station.max_power_kw / 80.0, 1.0) * 1.5
        score = detour_km + cost_penalty - renewable_bonus - power_bonus
        if score < best_score:
            best_score = score
            best_station = station

    return best_station


def _build_arc_cost_callback(
    manager: pywrapcp.RoutingIndexManager,
    distance_matrix: list[list[float]],
    time_matrix: list[list[float]],
    energy_kwh_per_km: float,
    objective_mode: str,
):
    """Create integer arc cost callback weighted by the chosen objective mode."""

    def cost_callback(from_index: int, to_index: int) -> int:
        from_node = manager.IndexToNode(from_index)
        to_node = manager.IndexToNode(to_index)
        dist = distance_matrix[from_node][to_node]
        duration = time_matrix[from_node][to_node]
        energy = dist * energy_kwh_per_km

        if objective_mode == "min_distance":
            score = dist * 1000
        elif objective_mode == "min_time":
            score = duration * 100
        elif objective_mode == "min_energy":
            score = energy * 10000
        else:  # balanced
            score = dist * 500 + energy * 4500 + duration * 35
        return int(round(score))

    return cost_callback


def run_fleet_optimization(db: Session, request: OptimizationRequest) -> OptimizationRunResponse:
    """Optimize EV assignments, delivery routes, battery usage, and charging schedules."""
    start_clock = time.perf_counter()

    # Load vehicles
    vehicle_query = db.query(Vehicle)
    if request.vehicle_ids:
        vehicle_query = vehicle_query.filter(Vehicle.id.in_(request.vehicle_ids))
    else:
        vehicle_query = vehicle_query.filter(Vehicle.status.in_(["available", "charging"]))
    vehicles = vehicle_query.order_by(Vehicle.id).all()

    if not vehicles:
        raise ValueError("No eligible vehicles found for optimization.")

    # Load deliveries
    delivery_query = db.query(Delivery)
    if request.delivery_ids:
        delivery_query = delivery_query.filter(Delivery.id.in_(request.delivery_ids))
    else:
        delivery_query = delivery_query.filter(Delivery.status.in_(["pending", "assigned"]))
    deliveries = delivery_query.order_by(Delivery.priority, Delivery.id).all()

    if not deliveries:
        raise ValueError("No pending deliveries found for optimization.")

    # Load depot & charging stations
    depot = db.query(Depot).first()
    if depot is not None:
        depot_lat, depot_lng, depot_name = depot.latitude, depot.longitude, depot.name
    else:
        depot_lat, depot_lng, depot_name = (
            vehicles[0].current_lat,
            vehicles[0].current_lng,
            "Default Depot",
        )

    stations = (
        db.query(ChargingStation)
        .filter(ChargingStation.is_operational.is_(True))
        .order_by(ChargingStation.id)
        .all()
    )
    remaining_ports = {s.id: max(s.available_ports, 0) for s in stations}

    # Build NetworkX routing graph over [depot] + deliveries
    graph_nodes = [
        {"type": "depot", "id": depot.id if depot else None, "latitude": depot_lat, "longitude": depot_lng}
    ]
    for d in deliveries:
        graph_nodes.append(
            {"type": "delivery", "id": d.id, "latitude": d.latitude, "longitude": d.longitude}
        )

    routing_graph = FleetRoutingGraph(graph_nodes, average_speed_kmph=request.average_speed_kmph)
    dist_matrix = routing_graph.distance_matrix_km()
    time_matrix = routing_graph.time_matrix_min()

    num_vehicles = len(vehicles)
    depot_index = 0

    # OR-Tools Routing Model (CVRPTW)
    manager = pywrapcp.RoutingIndexManager(len(graph_nodes), num_vehicles, depot_index)
    routing = pywrapcp.RoutingModel(manager)

    # Register per-vehicle arc cost evaluators reflecting each EV's energy efficiency
    for v_idx, vehicle in enumerate(vehicles):
        cb = _build_arc_cost_callback(
            manager,
            dist_matrix,
            time_matrix,
            vehicle.energy_consumption_kwh_per_km,
            request.objective_mode,
        )
        transit_cb_idx = routing.RegisterTransitCallback(cb)
        routing.SetArcCostEvaluatorOfVehicle(transit_cb_idx, v_idx)

    # Payload capacity constraint
    def demand_callback(from_index: int) -> int:
        node = manager.IndexToNode(from_index)
        if node == 0:
            return 0
        return int(round(deliveries[node - 1].demand_kg))

    demand_cb_idx = routing.RegisterUnaryTransitCallback(demand_callback)
    routing.AddDimensionWithVehicleCapacity(
        demand_cb_idx,
        0,
        [int(round(v.payload_capacity_kg)) for v in vehicles],
        True,
        "Capacity",
    )

    # Time window constraint (minutes from start of shift)
    def time_callback(from_index: int, to_index: int) -> int:
        from_node = manager.IndexToNode(from_index)
        to_node = manager.IndexToNode(to_index)
        service_time = 0 if from_node == 0 else deliveries[from_node - 1].service_duration_min
        return int(round(time_matrix[from_node][to_node] + service_time))

    time_cb_idx = routing.RegisterTransitCallback(time_callback)
    max_horizon_min = max((d.time_window_end_min for d in deliveries), default=480) + 240
    routing.AddDimension(
        time_cb_idx,
        120,  # slack waiting time
        max(max_horizon_min, 720),
        False,
        "Time",
    )
    time_dimension = routing.GetDimensionOrDie("Time")

    for node_idx, delivery in enumerate(deliveries, start=1):
        index = manager.NodeToIndex(node_idx)
        time_dimension.CumulVar(index).SetRange(
            int(delivery.time_window_start_min),
            int(delivery.time_window_end_min),
        )

    # Allow dropping deliveries with high penalty (weighted by priority: 1=high -> highest penalty)
    for node_idx, delivery in enumerate(deliveries, start=1):
        penalty = int(1_000_000 * (4 - delivery.priority))
        routing.AddDisjunction([manager.NodeToIndex(node_idx)], penalty)

    # Search parameters
    search_params = pywrapcp.DefaultRoutingSearchParameters()
    search_params.first_solution_strategy = (
        routing_enums_pb2.FirstSolutionStrategy.PATH_CHEAPEST_ARC
    )
    search_params.local_search_metaheuristic = (
        routing_enums_pb2.LocalSearchMetaheuristic.GUIDED_LOCAL_SEARCH
    )
    search_params.time_limit.seconds = request.solver_time_limit_seconds

    solution = routing.SolveWithParameters(search_params)

    # Fallback: if strict time windows prevent any solution, return empty run gracefully
    if solution is None:
        raise ValueError("OR-Tools could not find a feasible solution for the given constraints.")

    # Post-process routes: track battery SoC, insert charging stations when needed
    route_plans_out: list[RoutePlanResponse] = []
    charging_allocations_out: list[OptimizationChargingAllocation] = []
    assigned_delivery_ids: set[int] = set()
    assigned_arrival_map: dict[int, tuple[int, float]] = {}

    total_distance_km = 0.0
    total_energy_kwh = 0.0
    total_charging_energy_kwh = 0.0
    total_charging_cost = 0.0
    max_duration_min = 0.0
    weighted_renewable_sum = 0.0
    on_time_count = 0

    for v_idx, vehicle in enumerate(vehicles):
        index = routing.Start(v_idx)
        route_delivery_indices: list[int] = []
        while not routing.IsEnd(index):
            node = manager.IndexToNode(index)
            if node != 0:
                route_delivery_indices.append(node - 1)
            index = solution.Value(routing.NextVar(index))

        if not route_delivery_indices:
            continue

        stops: list[RouteStop] = []
        seq = 0
        current_lat, current_lng = depot_lat, depot_lng
        current_time = 0.0
        current_soc = vehicle.current_soc_percent
        remaining_load = sum(deliveries[i].demand_kg for i in route_delivery_indices)

        # Depot start stop
        stops.append(
            RouteStop(
                sequence=seq,
                stop_type="depot_start",
                node_id=depot.id if depot else None,
                label=depot_name,
                latitude=depot_lat,
                longitude=depot_lng,
                arrival_time_min=0.0,
                departure_time_min=0.0,
                distance_from_prev_km=0.0,
                energy_used_kwh=0.0,
                energy_charged_kwh=0.0,
                soc_percent_after=round(current_soc, 1),
                load_kg_after=round(remaining_load, 1),
            )
        )
        seq += 1

        vehicle_dist_km = 0.0
        vehicle_energy_kwh = 0.0

        for d_idx in route_delivery_indices:
            delivery = deliveries[d_idx]
            leg_dist = road_distance_km(current_lat, current_lng, delivery.latitude, delivery.longitude)
            leg_energy = calculate_energy_kwh(
                leg_dist,
                vehicle.energy_consumption_kwh_per_km,
                cargo_weight_kg=remaining_load,
                payload_capacity_kg=vehicle.payload_capacity_kg,
            )
            soc_needed = (leg_energy / vehicle.battery_capacity_kwh) * 100.0

            # Insert a charging station stop if SoC would drop below minimum reserve
            if (current_soc - soc_needed) < request.min_reserve_soc_percent and stations:
                station = _select_best_station(
                    current_lat,
                    current_lng,
                    delivery.latitude,
                    delivery.longitude,
                    stations,
                    remaining_ports,
                )
                if station is not None:
                    to_st_dist = road_distance_km(
                        current_lat, current_lng, station.latitude, station.longitude
                    )
                    to_st_energy = calculate_energy_kwh(
                        to_st_dist,
                        vehicle.energy_consumption_kwh_per_km,
                        cargo_weight_kg=remaining_load,
                        payload_capacity_kg=vehicle.payload_capacity_kg,
                    )
                    to_st_time = (to_st_dist / request.average_speed_kmph) * 60.0
                    arrival_st = round(current_time + to_st_time, 1)
                    soc_at_arrival = max(
                        current_soc - (to_st_energy / vehicle.battery_capacity_kwh) * 100.0, 2.0
                    )
                    target_soc = max(request.target_charge_soc_percent, soc_at_arrival + 10.0)
                    target_soc = min(target_soc, 100.0)
                    charge_kwh = round(
                        vehicle.battery_capacity_kwh * ((target_soc - soc_at_arrival) / 100.0), 2
                    )
                    charge_min = estimate_charging_duration_min(
                        charge_kwh, station.max_power_kw, soc_at_arrival, target_soc
                    )
                    charge_cost = round(charge_kwh * station.cost_per_kwh, 2)
                    departure_st = round(arrival_st + charge_min, 1)

                    remaining_ports[station.id] = max(remaining_ports[station.id] - 1, 0)
                    vehicle_dist_km += to_st_dist
                    vehicle_energy_kwh += to_st_energy
                    total_charging_energy_kwh += charge_kwh
                    total_charging_cost += charge_cost
                    weighted_renewable_sum += charge_kwh * (station.renewable_energy_percent / 100.0)

                    stops.append(
                        RouteStop(
                            sequence=seq,
                            stop_type="charging_station",
                            node_id=station.id,
                            label=station.name,
                            latitude=station.latitude,
                            longitude=station.longitude,
                            arrival_time_min=arrival_st,
                            departure_time_min=departure_st,
                            distance_from_prev_km=to_st_dist,
                            energy_used_kwh=to_st_energy,
                            energy_charged_kwh=charge_kwh,
                            soc_percent_after=round(target_soc, 1),
                            load_kg_after=round(remaining_load, 1),
                        )
                    )
                    seq += 1

                    charging_allocations_out.append(
                        OptimizationChargingAllocation(
                            vehicle_id=vehicle.id,
                            vehicle_code=vehicle.vehicle_code,
                            station_id=station.id,
                            station_name=station.name,
                            start_time_min=arrival_st,
                            end_time_min=departure_st,
                            initial_soc_percent=round(soc_at_arrival, 1),
                            target_soc_percent=round(target_soc, 1),
                            energy_to_charge_kwh=charge_kwh,
                            estimated_cost=charge_cost,
                            renewable_energy_percent=station.renewable_energy_percent,
                        )
                    )

                    current_lat, current_lng = station.latitude, station.longitude
                    current_time = departure_st
                    current_soc = target_soc

                    # Recompute leg to delivery from station
                    leg_dist = road_distance_km(
                        current_lat, current_lng, delivery.latitude, delivery.longitude
                    )
                    leg_energy = calculate_energy_kwh(
                        leg_dist,
                        vehicle.energy_consumption_kwh_per_km,
                        cargo_weight_kg=remaining_load,
                        payload_capacity_kg=vehicle.payload_capacity_kg,
                    )
                    soc_needed = (leg_energy / vehicle.battery_capacity_kwh) * 100.0

            leg_time = (leg_dist / request.average_speed_kmph) * 60.0
            arrival = max(round(current_time + leg_time, 1), float(delivery.time_window_start_min))
            departure = round(arrival + delivery.service_duration_min, 1)
            if arrival <= delivery.time_window_end_min:
                on_time_count += 1

            current_soc = max(current_soc - soc_needed, 0.0)
            remaining_load = max(remaining_load - delivery.demand_kg, 0.0)
            vehicle_dist_km += leg_dist
            vehicle_energy_kwh += leg_energy

            stops.append(
                RouteStop(
                    sequence=seq,
                    stop_type="delivery",
                    node_id=delivery.id,
                    label=f"{delivery.tracking_code} - {delivery.customer_name}",
                    latitude=delivery.latitude,
                    longitude=delivery.longitude,
                    arrival_time_min=arrival,
                    departure_time_min=departure,
                    distance_from_prev_km=leg_dist,
                    energy_used_kwh=leg_energy,
                    energy_charged_kwh=0.0,
                    soc_percent_after=round(current_soc, 1),
                    load_kg_after=round(remaining_load, 1),
                )
            )
            seq += 1

            assigned_delivery_ids.add(delivery.id)
            assigned_arrival_map[delivery.id] = (vehicle.id, arrival)
            current_lat, current_lng = delivery.latitude, delivery.longitude
            current_time = departure

        # Return to depot
        ret_dist = road_distance_km(current_lat, current_lng, depot_lat, depot_lng)
        ret_energy = calculate_energy_kwh(ret_dist, vehicle.energy_consumption_kwh_per_km)
        ret_soc_needed = (ret_energy / vehicle.battery_capacity_kwh) * 100.0

        if (current_soc - ret_soc_needed) < request.min_reserve_soc_percent and stations:
            station = _select_best_station(
                current_lat, current_lng, depot_lat, depot_lng, stations, remaining_ports
            )
            if station is not None:
                to_st_dist = road_distance_km(
                    current_lat, current_lng, station.latitude, station.longitude
                )
                to_st_energy = calculate_energy_kwh(
                    to_st_dist, vehicle.energy_consumption_kwh_per_km
                )
                to_st_time = (to_st_dist / request.average_speed_kmph) * 60.0
                arrival_st = round(current_time + to_st_time, 1)
                soc_at_arrival = max(
                    current_soc - (to_st_energy / vehicle.battery_capacity_kwh) * 100.0, 2.0
                )
                target_soc = min(max(request.target_charge_soc_percent, soc_at_arrival + 10.0), 100.0)
                charge_kwh = round(
                    vehicle.battery_capacity_kwh * ((target_soc - soc_at_arrival) / 100.0), 2
                )
                charge_min = estimate_charging_duration_min(
                    charge_kwh, station.max_power_kw, soc_at_arrival, target_soc
                )
                charge_cost = round(charge_kwh * station.cost_per_kwh, 2)
                departure_st = round(arrival_st + charge_min, 1)

                remaining_ports[station.id] = max(remaining_ports[station.id] - 1, 0)
                vehicle_dist_km += to_st_dist
                vehicle_energy_kwh += to_st_energy
                total_charging_energy_kwh += charge_kwh
                total_charging_cost += charge_cost
                weighted_renewable_sum += charge_kwh * (station.renewable_energy_percent / 100.0)

                stops.append(
                    RouteStop(
                        sequence=seq,
                        stop_type="charging_station",
                        node_id=station.id,
                        label=station.name,
                        latitude=station.latitude,
                        longitude=station.longitude,
                        arrival_time_min=arrival_st,
                        departure_time_min=departure_st,
                        distance_from_prev_km=to_st_dist,
                        energy_used_kwh=to_st_energy,
                        energy_charged_kwh=charge_kwh,
                        soc_percent_after=round(target_soc, 1),
                        load_kg_after=0.0,
                    )
                )
                seq += 1

                charging_allocations_out.append(
                    OptimizationChargingAllocation(
                        vehicle_id=vehicle.id,
                        vehicle_code=vehicle.vehicle_code,
                        station_id=station.id,
                        station_name=station.name,
                        start_time_min=arrival_st,
                        end_time_min=departure_st,
                        initial_soc_percent=round(soc_at_arrival, 1),
                        target_soc_percent=round(target_soc, 1),
                        energy_to_charge_kwh=charge_kwh,
                        estimated_cost=charge_cost,
                        renewable_energy_percent=station.renewable_energy_percent,
                    )
                )

                current_lat, current_lng = station.latitude, station.longitude
                current_time = departure_st
                current_soc = target_soc
                ret_dist = road_distance_km(current_lat, current_lng, depot_lat, depot_lng)
                ret_energy = calculate_energy_kwh(ret_dist, vehicle.energy_consumption_kwh_per_km)
                ret_soc_needed = (ret_energy / vehicle.battery_capacity_kwh) * 100.0

        ret_time = (ret_dist / request.average_speed_kmph) * 60.0
        final_time = round(current_time + ret_time, 1)
        current_soc = max(current_soc - ret_soc_needed, 0.0)
        vehicle_dist_km += ret_dist
        vehicle_energy_kwh += ret_energy

        stops.append(
            RouteStop(
                sequence=seq,
                stop_type="depot_end",
                node_id=depot.id if depot else None,
                label=depot_name,
                latitude=depot_lat,
                longitude=depot_lng,
                arrival_time_min=final_time,
                departure_time_min=final_time,
                distance_from_prev_km=ret_dist,
                energy_used_kwh=ret_energy,
                energy_charged_kwh=0.0,
                soc_percent_after=round(current_soc, 1),
                load_kg_after=0.0,
            )
        )

        total_distance_km += vehicle_dist_km
        total_energy_kwh += vehicle_energy_kwh
        max_duration_min = max(max_duration_min, final_time)

        route_plans_out.append(
            RoutePlanResponse(
                vehicle_id=vehicle.id,
                vehicle_code=vehicle.vehicle_code,
                vehicle_model=vehicle.model,
                total_distance_km=round(vehicle_dist_km, 2),
                total_energy_kwh=round(vehicle_energy_kwh, 2),
                total_duration_min=final_time,
                final_soc_percent=round(current_soc, 1),
                stops=stops,
            )
        )

    unassigned_ids = [d.id for d in deliveries if d.id not in assigned_delivery_ids]
    avg_renewable_share = (
        weighted_renewable_sum / total_charging_energy_kwh
        if total_charging_energy_kwh > 0
        else (
            sum(s.renewable_energy_percent for s in stations) / (100.0 * len(stations))
            if stations
            else 0.65
        )
    )
    on_time_ratio = (
        on_time_count / len(assigned_delivery_ids) if assigned_delivery_ids else 0.0
    )

    co2_saved = calculate_co2_saved_kg(total_distance_km, total_energy_kwh, avg_renewable_share)
    efficiency_score = calculate_fleet_efficiency_score(
        total_distance_km,
        total_energy_kwh,
        len(assigned_delivery_ids),
        len(deliveries),
        avg_renewable_share,
        on_time_ratio,
    )
    runtime_ms = round((time.perf_counter() - start_clock) * 1000.0, 2)

    # Persist optimization run, route plans, and charging schedules
    opt_run = OptimizationRun(
        status="completed",
        objective_mode=request.objective_mode,
        total_distance_km=round(total_distance_km, 2),
        total_energy_kwh=round(total_energy_kwh, 2),
        total_charging_energy_kwh=round(total_charging_energy_kwh, 2),
        total_charging_cost=round(total_charging_cost, 2),
        total_duration_min=round(max_duration_min, 1),
        estimated_co2_saved_kg=co2_saved,
        fleet_efficiency_score=efficiency_score,
        vehicles_used=len(route_plans_out),
        deliveries_assigned=len(assigned_delivery_ids),
        deliveries_unassigned=len(unassigned_ids),
        solver_runtime_ms=runtime_ms,
        summary_json=json.dumps({"unassigned_delivery_ids": unassigned_ids}),
    )
    db.add(opt_run)
    db.flush()

    for rp in route_plans_out:
        db.add(
            RoutePlan(
                optimization_run_id=opt_run.id,
                vehicle_id=rp.vehicle_id,
                total_distance_km=rp.total_distance_km,
                total_energy_kwh=rp.total_energy_kwh,
                total_duration_min=rp.total_duration_min,
                final_soc_percent=rp.final_soc_percent,
                stops_json=json.dumps([s.model_dump() for s in rp.stops]),
            )
        )

    for alloc in charging_allocations_out:
        sched = ChargingSchedule(
            vehicle_id=alloc.vehicle_id,
            station_id=alloc.station_id,
            optimization_run_id=opt_run.id,
            start_time_min=alloc.start_time_min,
            end_time_min=alloc.end_time_min,
            initial_soc_percent=alloc.initial_soc_percent,
            target_soc_percent=alloc.target_soc_percent,
            energy_to_charge_kwh=alloc.energy_to_charge_kwh,
            estimated_cost=alloc.estimated_cost,
            status="scheduled",
        )
        db.add(sched)
        db.flush()
        alloc.schedule_id = sched.id

    if request.apply_assignments:
        for delivery_id, (veh_id, arrival_min) in assigned_arrival_map.items():
            delivery_obj = db.get(Delivery, delivery_id)
            if delivery_obj:
                delivery_obj.assigned_vehicle_id = veh_id
                delivery_obj.estimated_arrival_min = arrival_min
                delivery_obj.status = "assigned"

    db.commit()
    db.refresh(opt_run)

    return OptimizationRunResponse(
        id=opt_run.id,
        status=opt_run.status,
        objective_mode=opt_run.objective_mode,
        total_distance_km=opt_run.total_distance_km,
        total_energy_kwh=opt_run.total_energy_kwh,
        total_charging_energy_kwh=opt_run.total_charging_energy_kwh,
        total_charging_cost=opt_run.total_charging_cost,
        total_duration_min=opt_run.total_duration_min,
        estimated_co2_saved_kg=opt_run.estimated_co2_saved_kg,
        fleet_efficiency_score=opt_run.fleet_efficiency_score,
        vehicles_used=opt_run.vehicles_used,
        deliveries_assigned=opt_run.deliveries_assigned,
        deliveries_unassigned=opt_run.deliveries_unassigned,
        unassigned_delivery_ids=unassigned_ids,
        solver_runtime_ms=opt_run.solver_runtime_ms,
        routes=route_plans_out,
        charging_allocations=charging_allocations_out,
        created_at=opt_run.created_at,
    )
