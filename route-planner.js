(() => {
  const OSRM_BASE_URL = "https://router.project-osrm.org";
  const MAX_STOPS = 8;
  const trafficFactors = { Low: 1, Moderate: 1.15, Heavy: 1.35 };
  const priorityWeights = { High: 3, Normal: 2, Low: 1 };
  const routeColors = ["#4285F4", "#a58bea", "#f0ad5d", "#65c98f", "#e77e9c", "#8ba6e8", "#cf9c64", "#58c3b4"];
  const form = document.getElementById("smart-planner-form");
  const stopsBody = document.getElementById("delivery-stops-body");
  const vehiclesBody = document.getElementById("planner-vehicles-body");
  const statusElement = document.getElementById("planner-status");
  const submitButton = document.getElementById("optimize-deliveries");
  const resultsPanel = document.getElementById("planner-results");
  const resultRows = document.getElementById("assignment-results");
  const routeMapStatus = document.getElementById("route-map-status");
  const mapFrame = document.getElementById("planner-map-frame");
  const fullscreenButton = document.getElementById("fullscreen-map");
  const routeToInput = document.getElementById("route-to-location");
  const locateButton = document.getElementById("locate-route-points");
  const mapClickTarget = document.getElementById("map-click-target");

  if (!form || !stopsBody || !vehiclesBody || !statusElement || !submitButton ||
      !resultsPanel || !resultRows || !routeMapStatus || !mapFrame || !fullscreenButton ||
      !routeToInput || !locateButton || !mapClickTarget) return;

  let routeMap;
  let routeLayers;
  let routeLocationLayer;
  let lastLocatedOriginName = "";
  let lastLocatedDestinationName = "";
  let lastPlaceSearchAt = 0;
  let routeControlsLocked = false;

  const setStatus = (message, isError) => {
    statusElement.textContent = message;
    statusElement.classList.toggle("is-error", Boolean(isError));
  };

  const setRouteMapStatus = (message, isError) => {
    routeMapStatus.textContent = message;
    routeMapStatus.classList.toggle("is-error", Boolean(isError));
  };
  const numberFrom = (root, field) => Number(root.querySelector(`[data-field="${field}"]`).value);
  const formatDuration = (minutes) => {
    const totalMinutes = Math.max(0, Math.round(Number(minutes) || 0));
    const hours = Math.floor(totalMinutes / 60);
    const remainingMinutes = totalMinutes % 60;
    if (!hours) return `${remainingMinutes} min`;
    return remainingMinutes
      ? `${hours} hr ${remainingMinutes} min`
      : `${hours} hr`;
  };

  const setResultMetricLabels = (isPreview) => {
    const labels = isPreview
      ? ["From-to road distance", "Estimated travel time", "Estimated route energy", "Reference EV battery after route"]
      : ["Round-trip road distance", "Estimated fleet completion", "Estimated energy used", "Minimum battery after return"];
    ["result-distance-label", "result-time-label", "result-energy-label", "result-battery-label"]
      .forEach((id, index) => {
        document.getElementById(id).textContent = labels[index];
      });
  };

  const showAssignmentPlaceholder = (message) => {
    resultRows.replaceChildren();
    const row = document.createElement("tr");
    const cell = document.createElement("td");
    cell.colSpan = 7;
    cell.className = "fleet-empty-cell";
    cell.textContent = message;
    row.appendChild(cell);
    resultRows.appendChild(row);
  };

  const resetRoutePreviewResults = () => {
    resultsPanel.hidden = false;
    document.getElementById("planner-results-eyebrow").textContent = "ROUTE PREVIEW";
    document.getElementById("planner-results-title").textContent = "Map & route estimates";
    document.getElementById("planner-result-summary").textContent =
      "Enter From and To locations, then click Find on map to update route metrics.";
    document.getElementById("planner-evaluations").textContent = "Preview not calculated";
    setResultMetricLabels(true);
    ["result-distance", "result-time", "result-energy", "result-battery"]
      .forEach((id) => {
        document.getElementById(id).textContent = "—";
      });
    document.getElementById("plan-vehicle-label").textContent = "Assigned vehicles";
    document.getElementById("plan-vehicle-metric").textContent = "—";
    document.getElementById("plan-vehicle-note").textContent = "Run optimizer to assign";
    document.getElementById("plan-distance-label").textContent = "Fleet route distance";
    document.getElementById("plan-distance-metric").innerHTML = "— <span class=\"metric-unit\">km</span>";
    document.getElementById("plan-distance-note").textContent = "Find route to calculate distance";
    document.getElementById("plan-energy-label").textContent = "Estimated energy";
    document.getElementById("plan-energy-metric").innerHTML = "— <span class=\"metric-unit\">kWh</span>";
    document.getElementById("plan-energy-note").textContent = "Optimize to calculate fleet energy";
    document.getElementById("route-map-legend").replaceChildren();
    document.getElementById("route-energy-breakdown").replaceChildren();
    const emptyBreakdown = document.createElement("p");
    emptyBreakdown.className = "route-breakdown-empty";
    emptyBreakdown.textContent = "Route energy and battery estimates will appear after finding both locations.";
    document.getElementById("route-energy-breakdown").appendChild(emptyBreakdown);
    showAssignmentPlaceholder("Optimize & assign to see the recommended vehicle and delivery sequence.");
  };

  const readStops = () => [...stopsBody.querySelectorAll("[data-delivery-stop]")].map((row, index) => ({
    id: row.dataset.deliveryId || `delivery-${index + 1}`,
    index: index + 1,
    name: row.querySelector('[data-field="name"]').value.trim(),
    lat: numberFrom(row, "lat"),
    lng: numberFrom(row, "lng"),
    loadKg: numberFrom(row, "load"),
    priority: row.querySelector('[data-field="priority"]').value,
    traffic: row.querySelector('[data-field="traffic"]').value,
    dueMinutes: numberFrom(row, "due")
  }));

  const readVehicles = () => [...vehiclesBody.querySelectorAll("[data-planner-vehicle]")].map((row) => ({
    name: row.querySelector('[data-field="name"]').value.trim(),
    batteryPercent: numberFrom(row, "battery"),
    packKwh: numberFrom(row, "pack"),
    ratedRangeKm: numberFrom(row, "range"),
    payloadCapacityKg: numberFrom(row, "payload"),
    consumptionKwhPer100Km: numberFrom(row, "consumption")
  }));

  const updateRouteLocationSummary = () => {
    const rows = [...stopsBody.querySelectorAll("[data-delivery-stop]")];
    const firstDestination = rows[0] ? rows[0].querySelector('[data-field="name"]') : null;
    if (firstDestination && document.activeElement === routeToInput) {
      firstDestination.value = routeToInput.value;
    } else {
      routeToInput.value = firstDestination ? firstDestination.value : "";
    }
    document.getElementById("route-destination-count").textContent =
      `${rows.length} saved destination${rows.length === 1 ? "" : "s"} · Find on map resolves From/To; map clicks set pins`;
  };

  const updateStopCount = () => {
    document.getElementById("plan-stop-count").textContent = String(stopsBody.querySelectorAll("[data-delivery-stop]").length);
    updateRouteLocationSummary();
  };

  const makeStopRow = (stop) => {
    const row = document.createElement("tr");
    row.dataset.deliveryStop = "";
    row.dataset.deliveryId = stop ? stop.id : (window.VoltFleetData ? VoltFleetData.createId("delivery") : `delivery-${Date.now()}`);
    row.innerHTML = `
      <td><input data-field="name" aria-label="Delivery stop name" required></td>
      <td><input data-field="lat" aria-label="Latitude" type="number" min="-90" max="90" step="any" required></td>
      <td><input data-field="lng" aria-label="Longitude" type="number" min="-180" max="180" step="any" required></td>
      <td><input data-field="load" aria-label="Load in kilograms" type="number" min="1" step="1" required></td>
      <td><select data-field="priority" aria-label="Priority"><option>High</option><option selected>Normal</option><option>Low</option></select></td>
      <td><select data-field="traffic" aria-label="Traffic"><option>Low</option><option selected>Moderate</option><option>Heavy</option></select></td>
      <td><input data-field="due" aria-label="Due time in minutes" type="number" min="1" step="1" required></td>
      <td><button class="row-remove" type="button" aria-label="Remove delivery stop">×</button></td>`;
    if (stop) {
      row.querySelector('[data-field="name"]').value = stop.name;
      row.querySelector('[data-field="lat"]').value = stop.lat;
      row.querySelector('[data-field="lng"]').value = stop.lng;
      row.querySelector('[data-field="load"]').value = stop.loadKg;
      row.querySelector('[data-field="priority"]').value = stop.priority;
      row.querySelector('[data-field="traffic"]').value = stop.traffic;
      row.querySelector('[data-field="due"]').value = stop.dueMinutes;
    } else {
      row.querySelector('[data-field="name"]').value = "New stop";
      row.querySelector('[data-field="load"]').value = 100;
      row.querySelector('[data-field="due"]').value = 120;
    }
    return row;
  };

  const makeVehicleRow = (vehicle) => {
    const row = document.createElement("tr");
    row.dataset.plannerVehicle = "";
    row.dataset.vehicleId = vehicle ? vehicle.id : "";
    row.innerHTML = `
      <td><input data-field="name" aria-label="Vehicle name" required></td>
      <td><input data-field="battery" aria-label="Battery percent" type="number" min="0" max="100" step="1" required></td>
      <td><input data-field="pack" aria-label="Battery capacity in kWh" type="number" min="1" step="1" required></td>
      <td><input data-field="range" aria-label="Rated range in kilometers" type="number" min="1" step="1" required></td>
      <td><input data-field="payload" aria-label="Payload capacity in kilograms" type="number" min="1" step="1" required></td>
      <td><input data-field="consumption" aria-label="Consumption in kWh per 100 km" type="number" min="1" step="any" required></td>
      <td><button class="row-remove" type="button" aria-label="Remove new EV">×</button></td>`;
    if (vehicle) {
      const nameInput = row.querySelector('[data-field="name"]');
      nameInput.value = vehicle.id;
      nameInput.readOnly = true;
      row.querySelector('[data-field="battery"]').value = vehicle.batteryPercent;
      row.querySelector('[data-field="pack"]').value = vehicle.batteryCapacityKwh;
      row.querySelector('[data-field="range"]').value = vehicle.rangeKm;
      row.querySelector('[data-field="payload"]').value = vehicle.payloadCapacityKg;
      row.querySelector('[data-field="consumption"]').value = vehicle.consumptionKwhPer100Km;
      row.querySelector(".row-remove").setAttribute("aria-label", `Remove ${vehicle.id}`);
    } else {
      row.querySelector('[data-field="name"]').value = "New EV";
      row.querySelector('[data-field="battery"]').value = 80;
      row.querySelector('[data-field="pack"]').value = 75;
      row.querySelector('[data-field="range"]').value = 300;
      row.querySelector('[data-field="payload"]').value = 800;
      row.querySelector('[data-field="consumption"]').value = 25;
    }
    return row;
  };

  if (window.VoltFleetData) {
    try {
      const state = VoltFleetData.getState();
      if (state.routeOrigin) {
        form.elements["warehouse-name"].value = state.routeOrigin.name;
        form.elements["warehouse-lat"].value = state.routeOrigin.lat;
        form.elements["warehouse-lng"].value = state.routeOrigin.lng;
      }
      if (state.deliveries.length) {
        stopsBody.replaceChildren(...state.deliveries.map((stop) => makeStopRow(stop)));
        updateStopCount();
      }
      const dispatchVehicles = state.vehicles.filter((vehicle) =>
        vehicle.status === "Available" || vehicle.status === "On delivery"
      );
      if (dispatchVehicles.length) {
        vehiclesBody.replaceChildren(...dispatchVehicles.map((vehicle) => makeVehicleRow(vehicle)));
      } else {
        vehiclesBody.replaceChildren();
        setStatus("No dispatch-ready EVs. Update vehicle availability on the Fleet page.", true);
      }
    } catch (error) {
      setStatus(`Fleet data could not be loaded: ${error.message}`, true);
    }
  }

  lastLocatedOriginName = form.elements["warehouse-name"].value.trim();
  lastLocatedDestinationName = routeToInput.value.trim();

  document.getElementById("add-planner-vehicle").addEventListener("click", () => {
    if (window.VoltFleetData) {
      try {
        const vehicle = {
          id: VoltFleetData.createId("EV").toUpperCase(),
          model: "Electric delivery van",
          batteryPercent: 80,
          batteryHealthPercent: 100,
          rangeKm: 300,
          batteryCapacityKwh: 75,
          consumptionKwhPer100Km: 25,
          payloadCapacityKg: 800,
          maxChargePowerKw: 80,
          status: "Available",
          assignmentLabel: "",
          availableAfterMinutes: 0,
          departureInMinutes: 600,
          energyConsumedTodayKwh: 0
        };
        VoltFleetData.addVehicle(vehicle);
        vehiclesBody.appendChild(makeVehicleRow(vehicle));
        setStatus(`${vehicle.id} added to the shared fleet.`, false);
      } catch (error) {
        setStatus(`Could not add the EV: ${error.message}`, true);
      }
      return;
    }
    vehiclesBody.appendChild(makeVehicleRow());
    setStatus("Enter the added EV's current battery and specifications.", false);
  });

  stopsBody.addEventListener("input", updateRouteLocationSummary);
  form.elements["warehouse-name"].addEventListener("input", updateRouteLocationSummary);
  routeToInput.addEventListener("input", updateRouteLocationSummary);

  vehiclesBody.addEventListener("click", (event) => {
    const button = event.target.closest(".row-remove");
    if (!button) return;
    if (vehiclesBody.querySelectorAll("[data-planner-vehicle]").length <= 1) {
      setStatus("Keep at least one candidate EV.", true);
      return;
    }
    button.closest("[data-planner-vehicle]").remove();
    setStatus("Candidate EV removed. Optimize again to refresh the plan.", false);
  });

  const fetchOsrm = async (url, label) => {
    const response = await fetch(url);
    if (!response.ok) throw new Error(`${label} request returned HTTP ${response.status}.`);
    const data = await response.json();
    if (data.code && data.code !== "Ok") throw new Error(data.message || `${label} could not calculate this trip.`);
    return data;
  };

  const getRoadMatrix = async (points) => {
    const coordinates = points.map((point) => `${point.lng},${point.lat}`).join(";");
    const url = `${OSRM_BASE_URL}/table/v1/driving/${coordinates}?annotations=distance,duration`;
    const data = await fetchOsrm(url, "Road distance");
    if (!data.distances || !data.durations) throw new Error("Road routing returned an incomplete distance matrix.");
    return { distances: data.distances, durations: data.durations };
  };

  const forEachPermutation = (items, visit) => {
    const path = [];
    const used = new Array(items.length).fill(false);

    const walk = () => {
      if (path.length === items.length) {
        visit(path.slice());
        return;
      }
      for (let index = 0; index < items.length; index += 1) {
        if (used[index]) continue;
        used[index] = true;
        path.push(items[index]);
        walk();
        path.pop();
        used[index] = false;
      }
    };

    walk();
  };

  const evaluateOrder = (order, stops, matrix, vehicle, objective, reservePercent) => {
    const totalLoadKg = order.reduce((total, stopIndex) => total + stops[stopIndex].loadKg, 0);
    if (totalLoadKg > vehicle.payloadCapacityKg) return null;

    let distanceMeters = 0;
    let elapsedMinutes = 0;
    let energyKwh = 0;
    let weightedLateness = 0;
    let remainingLoadKg = totalLoadKg;
    let currentMatrixIndex = 0;
    let previousTrafficFactor = 1;
    const arrivals = [];

    for (const stopIndex of order) {
      const stop = stops[stopIndex];
      const nextMatrixIndex = stopIndex + 1;
      const legDistance = matrix.distances[currentMatrixIndex][nextMatrixIndex];
      const legDuration = matrix.durations[currentMatrixIndex][nextMatrixIndex];
      if (!Number.isFinite(legDistance) || !Number.isFinite(legDuration)) return null;

      const trafficFactor = trafficFactors[stop.traffic] || 1;
      const distanceKm = legDistance / 1000;
      elapsedMinutes += legDuration / 60 * trafficFactor;
      distanceMeters += legDistance;
      energyKwh += distanceKm * vehicle.consumptionKwhPer100Km / 100 *
        (1 + 0.12 * remainingLoadKg / vehicle.payloadCapacityKg) *
        (1 + (trafficFactor - 1) * 0.5);

      const latenessMinutes = Math.max(0, elapsedMinutes - stop.dueMinutes);
      weightedLateness += latenessMinutes * (priorityWeights[stop.priority] || 1);
      arrivals.push(elapsedMinutes);
      remainingLoadKg -= stop.loadKg;
      currentMatrixIndex = nextMatrixIndex;
      previousTrafficFactor = trafficFactor;
    }

    const returnDistance = matrix.distances[currentMatrixIndex][0];
    const returnDuration = matrix.durations[currentMatrixIndex][0];
    if (!Number.isFinite(returnDistance) || !Number.isFinite(returnDuration)) return null;
    distanceMeters += returnDistance;
    elapsedMinutes += returnDuration / 60 * previousTrafficFactor;
    energyKwh += returnDistance / 1000 * vehicle.consumptionKwhPer100Km / 100 *
      (1 + (previousTrafficFactor - 1) * 0.5);

    const usableBatteryKwh = vehicle.packKwh * Math.max(0, vehicle.batteryPercent - reservePercent) / 100;
    const usableRangeKm = vehicle.ratedRangeKm * Math.max(0, vehicle.batteryPercent - reservePercent) / 100;
    const distanceKm = distanceMeters / 1000;
    if (distanceKm > usableRangeKm || energyKwh > usableBatteryKwh) return null;

    const priorityDelayCost = weightedLateness * 0.15;
    let score;
    if (objective === "fastest") {
      score = elapsedMinutes + energyKwh * 0.4 + priorityDelayCost * 1.5;
    } else if (objective === "energy") {
      score = energyKwh + elapsedMinutes * 0.025 + priorityDelayCost * 0.5;
    } else {
      score = energyKwh + elapsedMinutes * 0.08 + priorityDelayCost;
    }

    return {
      order,
      distanceKm,
      timeMinutes: elapsedMinutes,
      energyKwh,
      arrivals,
      score,
      batteryAfterPercent: vehicle.batteryPercent - energyKwh / vehicle.packKwh * 100,
      totalLoadKg
    };
  };

  const isBetterCandidate = (candidate, current) => {
    if (!current) return true;
    if (candidate.score < current.score - 0.0001) return true;
    if (Math.abs(candidate.score - current.score) <= 0.0001) {
      if (candidate.energyKwh < current.energyKwh - 0.0001) return true;
      if (Math.abs(candidate.energyKwh - current.energyKwh) <= 0.0001) {
        return candidate.vehicle.payloadCapacityKg < current.vehicle.payloadCapacityKg;
      }
    }
    return false;
  };

  const chooseBestDispatch = (stops, vehicles, matrix, objective, reservePercent, requireMultipleRoutes) => {
    const fullMask = (1 << stops.length) - 1;
    let evaluatedOrders = 0;
    const routesByVehicleAndSubset = vehicles.map((vehicle) => {
      const routesBySubset = new Array(fullMask + 1).fill(null);

      for (let subsetMask = 1; subsetMask <= fullMask; subsetMask += 1) {
        const subset = stops.map((_, index) => index).filter((index) => subsetMask & (1 << index));
        const loadKg = subset.reduce((total, index) => total + stops[index].loadKg, 0);
        if (loadKg > vehicle.payloadCapacityKg) continue;

        let bestRoute = null;
        forEachPermutation(subset, (order) => {
          evaluatedOrders += 1;
          const route = evaluateOrder(order, stops, matrix, vehicle, objective, reservePercent);
          if (route && (!bestRoute || isBetterCandidate({ ...route, vehicle }, bestRoute))) {
            bestRoute = { ...route, vehicle };
          }
        });
        routesBySubset[subsetMask] = bestRoute;
      }

      return routesBySubset;
    });

    const dispatchPlans = Array.from({ length: vehicles.length + 1 }, () =>
      Array.from({ length: fullMask + 1 }, () => new Array(vehicles.length + 1).fill(null))
    );
    dispatchPlans[0][0][0] = { score: 0, energyKwh: 0, routes: [] };

    for (let vehicleIndex = 0; vehicleIndex < vehicles.length; vehicleIndex += 1) {
      for (let assignedMask = 0; assignedMask <= fullMask; assignedMask += 1) {
        for (let routeCount = 0; routeCount <= vehicleIndex; routeCount += 1) {
          const currentPlan = dispatchPlans[vehicleIndex][assignedMask][routeCount];
          if (!currentPlan) continue;

          const unassignedMask = fullMask ^ assignedMask;
          for (let subsetMask = unassignedMask; ; subsetMask = (subsetMask - 1) & unassignedMask) {
            const route = subsetMask ? routesByVehicleAndSubset[vehicleIndex][subsetMask] : null;
            if (!subsetMask || route) {
              const candidate = {
                score: currentPlan.score + (route ? route.score : 0),
                energyKwh: currentPlan.energyKwh + (route ? route.energyKwh : 0),
                routes: route ? [...currentPlan.routes, route] : currentPlan.routes
              };
              const nextMask = assignedMask | subsetMask;
              const nextRouteCount = routeCount + (route ? 1 : 0);
              const existing = dispatchPlans[vehicleIndex + 1][nextMask][nextRouteCount];
              const isBetter = !existing ||
                candidate.score < existing.score - 0.0001 ||
                (Math.abs(candidate.score - existing.score) <= 0.0001 &&
                  candidate.energyKwh < existing.energyKwh - 0.0001);
              if (isBetter) {
                dispatchPlans[vehicleIndex + 1][nextMask][nextRouteCount] = candidate;
              }
            }
            if (subsetMask === 0) break;
          }
        }
      }
    }

    const bestPlan = dispatchPlans[vehicles.length][fullMask].reduce((best, plan, routeCount) => {
      if (!plan || (requireMultipleRoutes && routeCount < 2)) return best;
      if (!best || plan.score < best.score - 0.0001) return plan;
      if (Math.abs(plan.score - best.score) <= 0.0001 &&
          (plan.routes.length < best.routes.length ||
            (plan.routes.length === best.routes.length && plan.energyKwh < best.energyKwh - 0.0001))) {
        return plan;
      }
      return best;
    }, null);
    return bestPlan ? { ...bestPlan, evaluatedOrders } : null;
  };

  const createPopup = (titleText, detailText) => {
    const content = document.createElement("div");
    const title = document.createElement("strong");
    title.textContent = titleText;
    const detail = document.createElement("p");
    detail.textContent = detailText;
    content.append(title, detail);
    return content;
  };

  const normalizeLocationQuery = (query) => query.trim().toLocaleLowerCase();
  const parseCoordinateQuery = (query) => {
    const parts = query.split(",").map((part) => part.trim());
    if (parts.length !== 2 || parts.some((part) => !part)) return null;
    const [lat, lng] = parts.map(Number);
    if (!Number.isFinite(lat) || !Number.isFinite(lng) ||
        lat < -90 || lat > 90 || lng < -180 || lng > 180) return null;
    return { lat, lng };
  };

  const geocodePlace = async (query) => {
    const delay = Math.max(0, 1000 - (Date.now() - lastPlaceSearchAt));
    if (delay) await new Promise((resolve) => setTimeout(resolve, delay));
    lastPlaceSearchAt = Date.now();

    const url = new URL("https://nominatim.openstreetmap.org/search");
    url.searchParams.set("q", query);
    url.searchParams.set("format", "jsonv2");
    url.searchParams.set("limit", "1");
    const response = await fetch(url);
    if (!response.ok) throw new Error(`Place search returned HTTP ${response.status}.`);
    const results = await response.json();
    if (!results.length) {
      throw new Error(`No location found for "${query}". Try a fuller address or pin it on the map.`);
    }

    const lat = Number(results[0].lat);
    const lng = Number(results[0].lon);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
      throw new Error(`Place search returned invalid coordinates for "${query}".`);
    }
    return { lat, lng, label: results[0].display_name };
  };

  const setEndpointLocation = (target, location, name) => {
    if (target === "origin") {
      form.elements["warehouse-name"].value = name;
      form.elements["warehouse-lat"].value = location.lat;
      form.elements["warehouse-lng"].value = location.lng;
      lastLocatedOriginName = name;
    } else {
      const firstStop = stopsBody.querySelector("[data-delivery-stop]");
      if (!firstStop) throw new Error("No saved destination is available to update.");
      firstStop.querySelector('[data-field="name"]').value = name;
      firstStop.querySelector('[data-field="lat"]').value = location.lat;
      firstStop.querySelector('[data-field="lng"]').value = location.lng;
      routeToInput.value = name;
      lastLocatedDestinationName = name;
      updateRouteLocationSummary();
    }
  };

  const setEndpointFromMap = (target, location) => {
    if (routeControlsLocked) return;
    const name = `${location.lat.toFixed(5)}, ${location.lng.toFixed(5)}`;
    setEndpointLocation(target, location, name);
    routeLayers.clearLayers();
    renderEndpointPins();
    setStatus(`${target === "origin" ? "Start" : "Destination"} pinned. Find on map to preview the street route.`, false);
    setRouteMapStatus(`Pinned ${name} as the ${target === "origin" ? "start" : "destination"}. Find on map to preview the route.`, false);
  };

  const renderEndpointPins = () => {
    if (!routeMap || !routeLocationLayer) return;
    routeLocationLayer.clearLayers();
    const firstStop = stopsBody.querySelector("[data-delivery-stop]");
    const endpoints = [
      {
        target: "origin",
        name: form.elements["warehouse-name"].value.trim(),
        lat: Number(form.elements["warehouse-lat"].value),
        lng: Number(form.elements["warehouse-lng"].value)
      },
      firstStop && {
        target: "destination",
        name: firstStop.querySelector('[data-field="name"]').value.trim(),
        lat: numberFrom(firstStop, "lat"),
        lng: numberFrom(firstStop, "lng")
      }
    ].filter((endpoint) => endpoint && Number.isFinite(endpoint.lat) && Number.isFinite(endpoint.lng));

    endpoints.forEach((endpoint) => {
      const role = endpoint.target === "origin" ? "From" : "To";
      const marker = L.marker([endpoint.lat, endpoint.lng], { draggable: true })
        .addTo(routeLocationLayer);
      marker.bindPopup(createPopup(
        `${role} · ${endpoint.name}`,
        `${endpoint.lat.toFixed(5)}, ${endpoint.lng.toFixed(5)} · drag this pin to adjust`
      ));
      marker.on("dragend", () => setEndpointFromMap(endpoint.target, marker.getLatLng()));
    });
  };

  const resolveRouteInputs = async () => {
    const originQuery = form.elements["warehouse-name"].value.trim();
    const destinationQuery = routeToInput.value.trim();
    const currentOrigin = {
      lat: Number(form.elements["warehouse-lat"].value),
      lng: Number(form.elements["warehouse-lng"].value)
    };
    const firstStop = stopsBody.querySelector("[data-delivery-stop]");
    if (!firstStop) throw new Error("No saved destination is available to route.");
    const currentDestination = {
      lat: numberFrom(firstStop, "lat"),
      lng: numberFrom(firstStop, "lng")
    };
    const originNeedsLookup =
      normalizeLocationQuery(originQuery) !== normalizeLocationQuery(lastLocatedOriginName) ||
      !Number.isFinite(currentOrigin.lat) || !Number.isFinite(currentOrigin.lng);
    const destinationNeedsLookup =
      normalizeLocationQuery(destinationQuery) !== normalizeLocationQuery(lastLocatedDestinationName) ||
      !Number.isFinite(currentDestination.lat) || !Number.isFinite(currentDestination.lng);

    let origin = currentOrigin;
    let destination = currentDestination;
    if (originNeedsLookup) {
      origin = parseCoordinateQuery(originQuery) || await geocodePlace(originQuery);
      setEndpointLocation("origin", origin, originQuery);
    }
    if (destinationNeedsLookup) {
      destination = parseCoordinateQuery(destinationQuery) || await geocodePlace(destinationQuery);
      setEndpointLocation("destination", destination, destinationQuery);
    }

    return { origin, destination, changed: originNeedsLookup || destinationNeedsLookup };
  };

  const previewStreetRoute = async (origin, destination) => {
    const coordinates = `${origin.lng},${origin.lat};${destination.lng},${destination.lat}`;
    const url = `${OSRM_BASE_URL}/route/v1/driving/${coordinates}?overview=full&geometries=geojson&steps=true`;
    const data = await fetchOsrm(url, "Street route preview");
    const route = data.routes && data.routes[0];
    if (!route || !route.geometry || !Array.isArray(route.geometry.coordinates) ||
        !Number.isFinite(route.distance) || !Number.isFinite(route.duration)) {
      throw new Error("The routing service did not return a street-level route.");
    }

    const line = L.polyline(
      route.geometry.coordinates.map(([lng, lat]) => [lat, lng]),
      { color: "#4285F4", weight: 6, opacity: 0.95 }
    ).addTo(routeLayers);
    routeMap.fitBounds(line.getBounds().pad(0.15), { maxZoom: 16 });

    const streetNames = [...new Set((route.legs || [])
      .flatMap((leg) => leg.steps || [])
      .map((step) => typeof step.name === "string" ? step.name.trim() : "")
      .filter(Boolean))];
    const displayedStreets = streetNames.slice(0, 5);
    const additionalStreetCount = streetNames.length - displayedStreets.length;
    const streetSummary = displayedStreets.length
      ? `Streets: ${displayedStreets.join(" → ")}${additionalStreetCount > 0 ? ` and ${additionalStreetCount} more` : ""}.`
      : "Street names are not available for this route.";

    return { route, streetSummary, streetNames };
  };

  const estimatePreviewEnergy = (distanceKm) => {
    const firstStop = readStops()[0];
    const loadKg = firstStop ? firstStop.loadKg : 0;
    const trafficFactor = firstStop ? trafficFactors[firstStop.traffic] || 1 : 1;
    const reservePercent = Number(document.getElementById("battery-reserve").value);
    const estimates = readVehicles()
      .filter((vehicle) =>
        Number.isFinite(vehicle.batteryPercent) &&
        Number.isFinite(vehicle.packKwh) && vehicle.packKwh > 0 &&
        Number.isFinite(vehicle.ratedRangeKm) && vehicle.ratedRangeKm > 0 &&
        Number.isFinite(vehicle.payloadCapacityKg) && vehicle.payloadCapacityKg > 0 &&
        Number.isFinite(vehicle.consumptionKwhPer100Km) && vehicle.consumptionKwhPer100Km > 0
      )
      .map((vehicle) => {
        const energyKwh = distanceKm * vehicle.consumptionKwhPer100Km / 100 *
          (1 + 0.12 * loadKg / vehicle.payloadCapacityKg) *
          (1 + (trafficFactor - 1) * 0.5);
        const batteryAfterPercent = vehicle.batteryPercent - energyKwh / vehicle.packKwh * 100;
        const usableBatteryKwh = vehicle.packKwh *
          Math.max(0, vehicle.batteryPercent - reservePercent) / 100;
        const usableRangeKm = vehicle.ratedRangeKm *
          Math.max(0, vehicle.batteryPercent - reservePercent) / 100;
        return {
          vehicle,
          energyKwh,
          batteryAfterPercent,
          feasible: loadKg <= vehicle.payloadCapacityKg &&
            distanceKm <= usableRangeKm &&
            energyKwh <= usableBatteryKwh
        };
      })
      .sort((left, right) => left.energyKwh - right.energyKwh);
    const reference = estimates.find((estimate) => estimate.feasible) || estimates[0] || null;
    return { reference, loadKg, trafficFactor };
  };

  const renderStreetRoutePreview = (preview, originName, destinationName) => {
    const route = preview.route;
    const distanceKm = route.distance / 1000;
    const estimate = estimatePreviewEnergy(distanceKm);
    const travelMinutes = route.duration / 60 * estimate.trafficFactor;
    const reference = estimate.reference;
    const batteryAfter = reference
      ? `${reference.batteryAfterPercent >= 0 ? `${reference.batteryAfterPercent.toFixed(1)}%` : "Insufficient"} · ${reference.vehicle.name}${reference.feasible ? "" : " · limit exceeded"}`
      : "—";
    const metricValues = {
      "result-distance": `${distanceKm.toFixed(1)} km`,
      "result-time": formatDuration(travelMinutes),
      "result-energy": reference ? `${reference.energyKwh.toFixed(1)} kWh · ${reference.vehicle.name}` : "No EV data",
      "result-battery": batteryAfter
    };

    resultsPanel.hidden = false;
    document.getElementById("planner-results-eyebrow").textContent = "FROM-TO ROUTE PREVIEW";
    document.getElementById("planner-results-title").textContent = "Street route estimate";
    document.getElementById("planner-result-summary").textContent = reference
      ? `One-way: ${originName} → ${destinationName}. Energy estimate uses ${reference.vehicle.name}, ${estimate.loadKg} kg load, and saved traffic assumptions; ${reference.feasible ? "no EV is assigned until optimization" : "no candidate EV meets current range, battery, and payload limits"}.`
      : `One-way: ${originName} → ${destinationName}. Add a valid candidate EV to estimate energy and battery use.`;
    document.getElementById("planner-evaluations").textContent = "Preview only";
    setResultMetricLabels(true);
    Object.entries(metricValues).forEach(([id, value]) => {
      document.getElementById(id).textContent = value;
    });

    document.getElementById("plan-vehicle-label").textContent = "Reference EV";
    document.getElementById("plan-vehicle-metric").textContent = reference ? reference.vehicle.name : "—";
    document.getElementById("plan-vehicle-note").textContent = reference
      ? `${reference.feasible ? "Estimate only" : "Limits not met"} · not assigned`
      : "Run optimizer to assign";
    document.getElementById("plan-distance-label").textContent = "From-to distance";
    document.getElementById("plan-distance-metric").innerHTML =
      `${distanceKm.toFixed(1)} <span class="metric-unit">km</span>`;
    document.getElementById("plan-distance-note").textContent = "One-way From-to route preview";
    document.getElementById("plan-energy-label").textContent = "Route energy estimate";
    document.getElementById("plan-energy-metric").innerHTML = reference
      ? `${reference.energyKwh.toFixed(1)} <span class="metric-unit">kWh</span>`
      : "— <span class=\"metric-unit\">kWh</span>";
    document.getElementById("plan-energy-note").textContent = reference
      ? `Reference estimate · ${reference.vehicle.name}`
      : "Optimize to calculate fleet energy";

    const routeLegend = document.getElementById("route-map-legend");
    routeLegend.replaceChildren();
    const legendItem = document.createElement("span");
    legendItem.className = "route-map-legend-item";
    const swatch = document.createElement("i");
    swatch.className = "route-map-legend-swatch";
    swatch.style.backgroundColor = "#4285F4";
    const legendLabel = document.createElement("span");
    legendLabel.textContent = `${originName} → ${destinationName}`;
    legendItem.append(swatch, legendLabel);
    routeLegend.appendChild(legendItem);

    const breakdown = document.createElement("article");
    breakdown.className = "route-energy-item";
    const heading = document.createElement("strong");
    heading.textContent = reference
      ? `One-way estimate · ${reference.vehicle.name}${reference.feasible ? "" : " · battery/range/payload limit"}`
      : "One-way estimate · EV data unavailable";
    const details = document.createElement("span");
    const batterySummary = reference
      ? `${reference.batteryAfterPercent >= 0 ? `${reference.batteryAfterPercent.toFixed(1)}%` : "insufficient battery"} after route`
      : "battery unavailable";
    details.textContent = `${formatDuration(travelMinutes)} · ${distanceKm.toFixed(1)} km · ${reference ? `${reference.energyKwh.toFixed(1)} kWh · ${batterySummary}` : "energy and battery unavailable"}`;
    document.getElementById("route-energy-breakdown").replaceChildren(breakdown);
    breakdown.append(heading, details);

    showAssignmentPlaceholder("Optimize & assign to calculate the final vehicle and delivery sequence.");
    return { distanceKm, travelMinutes };
  };

  const ensureRouteMap = (warehouse) => {
    if (!window.L) throw new Error("Leaflet did not load. Check your internet connection and reload.");
    if (!routeMap) {
      routeMap = L.map("route-map", {
        zoomControl: false,
        scrollWheelZoom: true,
        doubleClickZoom: true,
        zoomSnap: 0.5
      })
        .setView([warehouse.lat, warehouse.lng], 12);
      L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
        subdomains: "abc",
        maxZoom: 19,
        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>'
      }).addTo(routeMap);
      L.control.zoom({ position: "bottomright" }).addTo(routeMap);
      L.control.scale({ imperial: false }).addTo(routeMap);
      routeLayers = L.layerGroup().addTo(routeMap);
      routeLocationLayer = L.layerGroup().addTo(routeMap);
      routeMap.on("click", (event) => {
        setEndpointFromMap(mapClickTarget.value, event.latlng);
      });
    } else {
      routeLayers.clearLayers();
      routeMap.invalidateSize();
    }
  };

  const setRouteControlsLocked = (locked) => {
    routeControlsLocked = locked;
    form.elements["warehouse-name"].disabled = locked;
    routeToInput.disabled = locked;
    mapClickTarget.disabled = locked;
    locateButton.disabled = locked;
    submitButton.disabled = locked;
  };

  const locateRouteEndpoints = async () => {
    if (routeControlsLocked) return;
    setRouteControlsLocked(true);
    setStatus("Finding the From and To locations…", false);
    setRouteMapStatus("Searching for the entered places…", false);

    try {
      const { origin, destination } = await resolveRouteInputs();
      renderEndpointPins();
      const points = [[origin.lat, origin.lng], [destination.lat, destination.lng]];
      routeLayers.clearLayers();
      if (Math.abs(origin.lat - destination.lat) + Math.abs(origin.lng - destination.lng) < 0.0001) {
        routeMap.setView(points[0], Math.max(routeMap.getZoom(), 14));
      } else {
        routeMap.fitBounds(L.latLngBounds(points).pad(0.15), { maxZoom: 15 });
      }
      setRouteMapStatus("Finding the street route…", false);
      const preview = await previewStreetRoute(origin, destination);
      const originName = form.elements["warehouse-name"].value.trim();
      const destinationName = routeToInput.value.trim();
      const previewMetrics = renderStreetRoutePreview(preview, originName, destinationName);
      setStatus("Street route preview shown. Optimize & assign to update the fleet plan.", false);
      setRouteMapStatus(
        `Street route preview: ${previewMetrics.distanceKm.toFixed(1)} km · about ${formatDuration(previewMetrics.travelMinutes)}. ${preview.streetSummary}`,
        false
      );
      mapFrame.scrollIntoView({ behavior: "smooth", block: "center" });
    } catch (error) {
      setStatus(`Could not locate route locations: ${error.message}`, true);
      setRouteMapStatus(`Place search failed: ${error.message}`, true);
      mapFrame.scrollIntoView({ behavior: "smooth", block: "center" });
    } finally {
      setRouteControlsLocked(false);
    }
  };

  const clearStreetRoutePreview = () => {
    routeLayers.clearLayers();
    resetRoutePreviewResults();
    setStatus("Location changed. Click Find on map to preview the street route.", false);
    setRouteMapStatus("Update the route preview to show the street path for these locations.", false);
  };

  form.elements["warehouse-name"].addEventListener("input", clearStreetRoutePreview);
  routeToInput.addEventListener("input", clearStreetRoutePreview);
  locateButton.addEventListener("click", locateRouteEndpoints);

  const drawRoutes = async (dispatch, stops, warehouse) => {
    ensureRouteMap(warehouse);
    routeLayers.clearLayers();

    const locations = [[warehouse.lat, warehouse.lng]];
    const depotMarker = L.marker([warehouse.lat, warehouse.lng]).addTo(routeLayers);
    depotMarker.bindPopup(createPopup(warehouse.name, "Dispatch warehouse · all routes start and return here"));
    const routeErrors = [];

    for (let routeIndex = 0; routeIndex < dispatch.routes.length; routeIndex += 1) {
      const route = dispatch.routes[routeIndex];
      const routeStops = route.order.map((index) => stops[index]);
      const color = routeColors[routeIndex % routeColors.length];
      const orderedPoints = [warehouse, ...routeStops, warehouse];

      routeStops.forEach((stop, stopIndex) => {
        locations.push([stop.lat, stop.lng]);
        const marker = L.circleMarker([stop.lat, stop.lng], {
          radius: 8,
          fillColor: color,
          color: "#ffffff",
          weight: 2,
          opacity: 1,
          fillOpacity: 1
        }).addTo(routeLayers);
        marker.bindPopup(createPopup(
          `${route.vehicle.name} · Stop ${stopIndex + 1}`,
          `${stop.name} · ${stop.loadKg} kg · ${stop.priority} priority`
        ));
      });

      const coordinates = orderedPoints.map((point) => `${point.lng},${point.lat}`).join(";");
      const url = `${OSRM_BASE_URL}/route/v1/driving/${coordinates}?overview=full&geometries=geojson&steps=false`;
      try {
        const data = await fetchOsrm(url, `Route ${routeIndex + 1}`);
        if (!data.routes || !data.routes[0] || !data.routes[0].geometry) {
          throw new Error("The routing service did not return a road line.");
        }
        const latLngs = data.routes[0].geometry.coordinates.map(([lng, lat]) => [lat, lng]);
        L.polyline(latLngs, { color, weight: 5, opacity: 0.9 }).addTo(routeLayers);
      } catch (error) {
        routeErrors.push(`${route.vehicle.name}: ${error.message}`);
      }
    }

    routeMap.fitBounds(L.latLngBounds(locations).pad(0.15));
    return routeErrors;
  };

  const updateMapFullscreenButton = () => {
    const expanded = document.fullscreenElement === mapFrame ||
      mapFrame.classList.contains("is-fullscreen-fallback");
    fullscreenButton.textContent = expanded ? "× Exit full screen" : "⛶ Full screen";
    fullscreenButton.setAttribute("aria-pressed", String(expanded));
    window.setTimeout(() => routeMap && routeMap.invalidateSize(), 100);
  };

  fullscreenButton.addEventListener("click", async () => {
    try {
      if (document.fullscreenElement === mapFrame) {
        await document.exitFullscreen();
      } else if (mapFrame.classList.contains("is-fullscreen-fallback")) {
        mapFrame.classList.remove("is-fullscreen-fallback");
        updateMapFullscreenButton();
      } else if (mapFrame.requestFullscreen) {
        await mapFrame.requestFullscreen();
      } else {
        mapFrame.classList.add("is-fullscreen-fallback");
        updateMapFullscreenButton();
      }
    } catch (error) {
      setRouteMapStatus(`Could not change map display: ${error.message}`, true);
    }
  });

  document.addEventListener("fullscreenchange", updateMapFullscreenButton);
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && mapFrame.classList.contains("is-fullscreen-fallback")) {
      mapFrame.classList.remove("is-fullscreen-fallback");
      updateMapFullscreenButton();
    }
  });

  const initialWarehouse = {
    name: form.elements["warehouse-name"].value.trim(),
    lat: Number(form.elements["warehouse-lat"].value),
    lng: Number(form.elements["warehouse-lng"].value)
  };
  try {
    ensureRouteMap(initialWarehouse);
    L.marker([initialWarehouse.lat, initialWarehouse.lng])
      .bindPopup(createPopup(initialWarehouse.name, "Route start location"))
      .addTo(routeLayers);
    renderEndpointPins();
    setRouteMapStatus("Enter From and To, then click Find on map to preview the street path.", false);
  } catch (error) {
    setRouteMapStatus(`Map could not be loaded: ${error.message}`, true);
  }

  const renderResults = (dispatch, stops, warehouse, reservePercent) => {
    resultsPanel.hidden = false;
    const totalDistanceKm = dispatch.routes.reduce((sum, route) => sum + route.distanceKm, 0);
    const totalEnergyKwh = dispatch.routes.reduce((sum, route) => sum + route.energyKwh, 0);
    const fleetCompletionMinutes = Math.max(...dispatch.routes.map((route) => route.timeMinutes));
    const minimumBatteryAfterPercent = Math.min(...dispatch.routes.map((route) => route.batteryAfterPercent));
    const totalLoadKg = dispatch.routes.reduce((sum, route) => sum + route.totalLoadKg, 0);
    const vehicleNames = dispatch.routes.map((route) => route.vehicle.name);
    const routeLegend = document.getElementById("route-map-legend");

    document.getElementById("planner-results-eyebrow").textContent = "OPTIMIZED DISPATCH";
    document.getElementById("planner-results-title").textContent = "Recommended fleet assignment";
    document.getElementById("planner-result-summary").textContent =
      `${dispatch.routes.length} EV${dispatch.routes.length === 1 ? "" : "s"} assigned across ${dispatch.routes.length} routes · ${totalLoadKg} kg total delivery load · each route returns with at least ${reservePercent}% battery`;
    document.getElementById("planner-evaluations").textContent =
      dispatch.evaluatedOrders
        ? `${dispatch.evaluatedOrders.toLocaleString()} route orders checked`
        : "Saved route plan";
    setResultMetricLabels(false);
    document.getElementById("result-distance").textContent = `${totalDistanceKm.toFixed(1)} km`;
    document.getElementById("result-time").textContent = formatDuration(fleetCompletionMinutes);
    document.getElementById("result-energy").textContent = `${totalEnergyKwh.toFixed(1)} kWh`;
    document.getElementById("result-battery").textContent = `${minimumBatteryAfterPercent.toFixed(1)}% min`;
    document.getElementById("plan-vehicle-metric").textContent =
      dispatch.routes.length === 1 ? dispatch.routes[0].vehicle.name : `${dispatch.routes.length} EVs`;
    document.getElementById("plan-vehicle-label").textContent = "Assigned vehicles";
    document.getElementById("plan-vehicle-note").textContent = vehicleNames.join(" · ");
    document.getElementById("plan-distance-label").textContent = "Fleet route distance";
    document.getElementById("plan-energy-label").textContent = "Estimated energy";
    document.getElementById("plan-distance-metric").innerHTML = `${totalDistanceKm.toFixed(1)} <span class="metric-unit">km</span>`;
    document.getElementById("plan-energy-metric").innerHTML = `${totalEnergyKwh.toFixed(1)} <span class="metric-unit">kWh</span>`;
    document.getElementById("plan-distance-note").textContent = "Combined distance across warehouse round trips";
    document.getElementById("plan-energy-note").textContent = "Includes load and traffic estimates";
    routeLegend.replaceChildren();
    const routeEnergyBreakdown = document.getElementById("route-energy-breakdown");
    routeEnergyBreakdown.replaceChildren();
    dispatch.routes.forEach((route, routeIndex) => {
      const item = document.createElement("span");
      item.className = "route-map-legend-item";
      const swatch = document.createElement("i");
      swatch.className = "route-map-legend-swatch";
      swatch.style.backgroundColor = routeColors[routeIndex % routeColors.length];
      const label = document.createElement("span");
      label.textContent = `Run ${routeIndex + 1} · ${route.vehicle.name}`;
      item.append(swatch, label);
      routeLegend.appendChild(item);

      const breakdown = document.createElement("article");
      breakdown.className = "route-energy-item";
      const heading = document.createElement("strong");
      heading.textContent = `Run ${routeIndex + 1} · ${route.vehicle.name}`;
      const packKwh = Number(route.vehicle.packKwh);
      const batteryUsedPercent = packKwh > 0 ? route.energyKwh / packKwh * 100 : 0;
      const averagePowerKw = route.timeMinutes > 0 ? route.energyKwh / (route.timeMinutes / 60) : 0;
      const details = document.createElement("span");
      details.textContent =
        `${formatDuration(route.timeMinutes)} · ${route.distanceKm.toFixed(1)} km · ${route.energyKwh.toFixed(1)} kWh · ${batteryUsedPercent.toFixed(1)}% battery · ${averagePowerKw.toFixed(1)} kW average`;
      breakdown.append(heading, details);
      routeEnergyBreakdown.appendChild(breakdown);
    });
    resultRows.replaceChildren();

    dispatch.routes.forEach((route, routeIndex) => {
      route.order.forEach((stopIndex, orderIndex) => {
        const stop = stops[stopIndex];
        const row = document.createElement("tr");
        const values = [
          `Run ${routeIndex + 1}`,
          String(orderIndex + 1),
          stop.name,
          route.vehicle.name,
          `${stop.loadKg} kg`,
          Number.isFinite(route.arrivals[orderIndex])
            ? formatDuration(route.arrivals[orderIndex])
            : "—",
          stop.priority
        ];
        values.forEach((value) => {
          const cell = document.createElement("td");
          cell.textContent = value;
          row.appendChild(cell);
        });
        resultRows.appendChild(row);
      });
    });

    routeMapStatus.textContent = "Drawing optimized routes…";
    routeMapStatus.classList.remove("is-error");
    requestAnimationFrame(async () => {
      try {
        const routeErrors = await drawRoutes(dispatch, stops, warehouse);
        if (routeErrors.length) {
          setRouteMapStatus(`Some road lines could not load: ${routeErrors.join(" · ")}`, true);
        } else {
          setRouteMapStatus("Optimized routes shown. Each run returns to the warehouse.");
        }
      } catch (error) {
        setRouteMapStatus(`Plan calculated, but its routes could not be displayed: ${error.message}`, true);
      }
    });
  };

  const restoreSavedDispatch = () => {
    if (!window.VoltFleetData) return;
    try {
      const state = VoltFleetData.getState();
      if (!state.routes || !state.routes.length) return;
      const stops = readStops();
      const routes = state.routes.map((savedRoute) => {
        const order = savedRoute.stopIds.map((stopId) =>
          stops.findIndex((stop) => stop.id === stopId)
        );
        if (order.some((stopIndex) => stopIndex < 0)) {
          throw new Error(`Saved route ${savedRoute.id} refers to a missing delivery location.`);
        }
        const fleetVehicle = state.vehicles.find((vehicle) => vehicle.id === savedRoute.vehicleId);
        if (!fleetVehicle) throw new Error(`Saved route vehicle ${savedRoute.vehicleId} was not found.`);
        const vehicle = {
          name: fleetVehicle.id,
          batteryPercent: fleetVehicle.batteryPercent,
          packKwh: fleetVehicle.batteryCapacityKwh
        };
        const energyKwh = Number(savedRoute.energyKwh);
        const batteryAfterPercent = Number.isFinite(Number(savedRoute.batteryAfterPercent))
          ? Number(savedRoute.batteryAfterPercent)
          : vehicle.batteryPercent - energyKwh / vehicle.packKwh * 100;
        const totalLoadKg = Number.isFinite(Number(savedRoute.totalLoadKg))
          ? Number(savedRoute.totalLoadKg)
          : order.reduce((sum, stopIndex) => sum + stops[stopIndex].loadKg, 0);
        return {
          order,
          vehicle,
          distanceKm: Number(savedRoute.distanceKm),
          timeMinutes: Number(savedRoute.durationMinutes),
          energyKwh,
          arrivals: Array.isArray(savedRoute.arrivalMinutes) ? savedRoute.arrivalMinutes : [],
          batteryAfterPercent,
          totalLoadKg
        };
      });
      renderResults(
        { routes, evaluatedOrders: 0 },
        stops,
        state.routeOrigin || initialWarehouse,
        Number(document.getElementById("battery-reserve").value)
      );
      setStatus("Showing the saved route plan. Optimize again to recalculate.", false);
    } catch (error) {
      setStatus(`Saved routes could not be displayed: ${error.message}`, true);
    }
  };

  restoreSavedDispatch();

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (routeControlsLocked || !form.reportValidity()) return;

    const vehicles = readVehicles();
    const reservePercent = Number(document.getElementById("battery-reserve").value);
    const objective = document.getElementById("optimization-goal").value;

    if (!vehicles.length) {
      setStatus("Add at least one candidate EV before optimizing.", true);
      return;
    }
    if (new Set(vehicles.map((vehicle) => vehicle.name.toLowerCase())).size !== vehicles.length) {
      setStatus("Each candidate EV needs a unique name so assignments are clear.", true);
      return;
    }

    setRouteControlsLocked(true);

    try {
      setStatus("Finding the From and To locations…", false);
      setRouteMapStatus("Searching for route locations…", false);
      await resolveRouteInputs();
      renderEndpointPins();

      const stops = readStops();
      const warehouse = {
        name: form.elements["warehouse-name"].value.trim(),
        lat: Number(form.elements["warehouse-lat"].value),
        lng: Number(form.elements["warehouse-lng"].value)
      };
      if (stops.length > MAX_STOPS) {
        throw new Error(`Exact route search supports up to ${MAX_STOPS} stops.`);
      }
      if (new Set(stops.map((stop) => stop.name.toLowerCase())).size !== stops.length) {
        throw new Error("Each delivery stop needs a unique name so assignments are clear.");
      }

      setStatus(`Requesting road distances for ${stops.length} stops…`);
      const matrix = await getRoadMatrix([warehouse, ...stops]);
      setStatus(`Finding feasible delivery groups and route orders across ${vehicles.length} EVs…`);
      await new Promise((resolve) => requestAnimationFrame(resolve));
      const dispatch = chooseBestDispatch(stops, vehicles, matrix, objective, reservePercent, false);

      if (!dispatch) {
        throw new Error("No feasible fleet assignment can cover every delivery while meeting payload, battery, range, and reserve limits. Add a suitable EV, reduce loads, charge vehicles, or update fleet specifications.");
      }

      if (window.VoltFleetData) {
        VoltFleetData.syncVehicleSpecs(vehicles);
        VoltFleetData.recordDispatch(stops, dispatch, warehouse);
      }
      renderResults(dispatch, stops, warehouse, reservePercent);
      document.getElementById("plan-stop-count").textContent = String(stops.length);
      setStatus(`Plan ready. Checked ${dispatch.evaluatedOrders.toLocaleString()} route orders across feasible vehicle allocations.`, false);
    } catch (error) {
      setStatus(`Could not optimize this run: ${error.message}`, true);
      setRouteMapStatus(`Map or route could not be updated: ${error.message}`, true);
    } finally {
      setRouteControlsLocked(false);
    }
  });
})();
