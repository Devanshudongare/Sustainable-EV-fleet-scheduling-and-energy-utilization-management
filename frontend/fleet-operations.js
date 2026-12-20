(() => {
  const data = window.VoltFleetData;
  if (!data) return;

  const byId = (id) => document.getElementById(id);
  const text = (element, value) => {
    if (element) element.textContent = value;
  };
  const formatMoney = (value) => new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0
  }).format(value);
  const formatDuration = (minutes) => {
    const totalMinutes = Math.max(0, Math.round(Number(minutes) || 0));
    const hours = Math.floor(totalMinutes / 60);
    const remainingMinutes = totalMinutes % 60;
    if (!hours) return `${remainingMinutes} min`;
    return remainingMinutes
      ? `${hours} hr ${remainingMinutes} min`
      : `${hours} hr`;
  };
  const formatTime = (date) => date.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  const dateLabel = (dateText) => new Date(`${dateText}T12:00:00`).toLocaleDateString([], { weekday: "short" });
  const batteryMarkup = (percent, health) => {
    const wrapper = document.createElement("span");
    wrapper.className = "fleet-battery-display";
    const battery = document.createElement("span");
    battery.className = "battery-level";
    const fill = document.createElement("i");
    fill.style.width = `${Math.max(0, Math.min(100, percent))}%`;
    battery.appendChild(fill);
    const value = document.createElement("strong");
    value.textContent = `${percent}%`;
    const healthNote = document.createElement("small");
    healthNote.textContent = `${health}% health`;
    wrapper.append(battery, value, healthNote);
    return wrapper;
  };
  const statusClass = (status) => {
    if (status === "Charging") return "status-charging";
    if (status === "Maintenance") return "status-offline";
    return "status-ready";
  };

  const renderFleet = () => {
    const rows = byId("fleet-vehicle-rows");
    if (!rows) return;
    const state = data.getState();
    const vehicles = state.vehicles;
    const deliveries = state.deliveries;
    const availableCount = vehicles.filter((vehicle) => vehicle.status === "Available").length;
    const attentionCount = vehicles.filter((vehicle) =>
      vehicle.status === "Maintenance" || vehicle.batteryPercent < 25
    ).length;
    const healthAverage = vehicles.length
      ? vehicles.reduce((sum, vehicle) => sum + vehicle.batteryHealthPercent, 0) / vehicles.length
      : 0;
    text(byId("fleet-total-vehicles"), String(vehicles.length));
    text(byId("fleet-available-vehicles"), String(availableCount));
    text(byId("fleet-average-health"), `${healthAverage.toFixed(1)}%`);
    text(byId("fleet-attention-count"), String(attentionCount));
    text(byId("fleet-roster-count"), String(vehicles.length));
    rows.replaceChildren();

    vehicles.forEach((vehicle) => {
      const tr = document.createElement("tr");
      const idCell = document.createElement("td");
      const idStrong = document.createElement("strong");
      idStrong.textContent = vehicle.id;
      idCell.appendChild(idStrong);
      const modelCell = document.createElement("td");
      modelCell.textContent = vehicle.model;
      const batteryCell = document.createElement("td");
      batteryCell.appendChild(batteryMarkup(vehicle.batteryPercent, vehicle.batteryHealthPercent));
      const rangeCell = document.createElement("td");
      rangeCell.textContent = `${vehicle.rangeKm} km`;
      const assignmentCell = document.createElement("td");
      const assignments = deliveries.filter((delivery) =>
        delivery.assignedVehicleId === vehicle.id && delivery.status === "Assigned"
      );
      assignmentCell.textContent = assignments.length
        ? assignments.map((delivery) => delivery.name).join(", ")
        : "Unassigned";

      const statusCell = document.createElement("td");
      const statusBadge = document.createElement("span");
      statusBadge.className = `table-status ${statusClass(vehicle.status)}`;
      const dot = document.createElement("i");
      const statusText = document.createElement("span");
      statusText.textContent = vehicle.status;
      statusBadge.append(dot, statusText);
      statusCell.appendChild(statusBadge);

      const controlCell = document.createElement("td");
      const controls = document.createElement("div");
      controls.className = "fleet-row-controls";
      const battery = document.createElement("input");
      battery.type = "number";
      battery.min = "0";
      battery.max = "100";
      battery.step = "1";
      battery.value = vehicle.batteryPercent;
      battery.setAttribute("aria-label", `${vehicle.id} battery percentage`);
      battery.dataset.vehicleBattery = "";
      const status = document.createElement("select");
      status.setAttribute("aria-label", `${vehicle.id} availability`);
      ["Available", "On delivery", "Charging", "Maintenance"].forEach((value) => {
        const option = document.createElement("option");
        option.value = value;
        option.textContent = value;
        status.appendChild(option);
      });
      status.value = vehicle.status;
      status.dataset.vehicleStatus = "";
      const save = document.createElement("button");
      save.type = "button";
      save.className = "button button-secondary fleet-row-save";
      save.dataset.saveVehicle = vehicle.id;
      save.textContent = "Save";
      controls.append(battery, status, save);
      controlCell.appendChild(controls);
      tr.append(idCell, modelCell, batteryCell, rangeCell, assignmentCell, statusCell, controlCell);
      rows.appendChild(tr);
    });
  };

  const renderFleetDeliveries = () => {
    const rows = byId("fleet-delivery-rows");
    if (!rows) return;
    const deliveries = data.getState().deliveries;
    rows.replaceChildren();
    if (!deliveries.length) {
      const empty = document.createElement("tr");
      const cell = document.createElement("td");
      cell.colSpan = 6;
      cell.className = "fleet-empty-cell";
      cell.textContent = "No delivery stops yet. Add delivery details in Delivery planning.";
      empty.appendChild(cell);
      rows.appendChild(empty);
      return;
    }

    deliveries.forEach((delivery) => {
      const row = document.createElement("tr");
      const name = document.createElement("td");
      const strong = document.createElement("strong");
      strong.textContent = delivery.name;
      name.appendChild(strong);
      const load = document.createElement("td");
      load.textContent = `${delivery.loadKg} kg`;
      const priority = document.createElement("td");
      priority.textContent = delivery.priority;
      const vehicle = document.createElement("td");
      vehicle.textContent = delivery.assignedVehicleId || "—";
      const status = document.createElement("td");
      const badge = document.createElement("span");
      badge.className = `table-status ${delivery.status === "Completed" ? "status-ready" : delivery.status === "Assigned" ? "status-charging" : "status-offline"}`;
      const dot = document.createElement("i");
      const label = document.createElement("span");
      label.textContent = delivery.status || "Pending";
      badge.append(dot, label);
      status.appendChild(badge);
      const action = document.createElement("td");
      if (delivery.status === "Assigned") {
        const complete = document.createElement("button");
        complete.type = "button";
        complete.className = "button button-secondary fleet-row-save";
        complete.dataset.completeDelivery = delivery.id;
        complete.textContent = "Complete";
        action.appendChild(complete);
      } else {
        action.textContent = delivery.status === "Completed" ? "Done" : "—";
      }
      row.append(name, load, priority, vehicle, status, action);
      rows.appendChild(row);
    });
  };

  const showFleetMessage = (message, isError) => {
    const target = byId("fleet-add-status");
    if (!target) return;
    target.textContent = message;
    target.classList.toggle("is-error", Boolean(isError));
  };

  const bindFleetEvents = () => {
    const vehicleRows = byId("fleet-vehicle-rows");
    vehicleRows?.addEventListener("click", (event) => {
      const button = event.target.closest("[data-save-vehicle]");
      if (!button) return;
      const row = button.closest("tr");
      const batteryInput = row.querySelector("[data-vehicle-battery]");
      const statusInput = row.querySelector("[data-vehicle-status]");
      if (!batteryInput.reportValidity()) return;
      try {
        data.updateVehicle(button.dataset.saveVehicle, {
          batteryPercent: Number(batteryInput.value),
          status: statusInput.value
        });
        showFleetMessage(`${button.dataset.saveVehicle} telemetry updated.`, false);
      } catch (error) {
        showFleetMessage(`Could not update vehicle: ${error.message}`, true);
      }
    });

    byId("fleet-delivery-rows")?.addEventListener("click", (event) => {
      const button = event.target.closest("[data-complete-delivery]");
      if (!button) return;
      try {
        data.completeDelivery(button.dataset.completeDelivery);
      } catch (error) {
        showFleetMessage(`Could not complete delivery: ${error.message}`, true);
      }
    });

    const addForm = byId("add-vehicle-form");
    addForm?.addEventListener("submit", (event) => {
      event.preventDefault();
      if (!addForm.reportValidity()) return;
      const formData = new FormData(addForm);
      try {
        data.addVehicle({
          id: String(formData.get("id")).trim(),
          model: String(formData.get("model")).trim(),
          batteryPercent: Number(formData.get("batteryPercent")),
          batteryHealthPercent: Number(formData.get("batteryHealthPercent")),
          rangeKm: Number(formData.get("rangeKm")),
          batteryCapacityKwh: Number(formData.get("batteryCapacityKwh")),
          consumptionKwhPer100Km: Number(formData.get("consumptionKwhPer100Km")),
          payloadCapacityKg: Number(formData.get("payloadCapacityKg")),
          maxChargePowerKw: 80,
          status: "Available",
          assignmentLabel: "",
          availableAfterMinutes: 0,
          departureInMinutes: 600,
          energyConsumedTodayKwh: 0
        });
        addForm.reset();
        showFleetMessage("Vehicle added to the shared fleet records.", false);
      } catch (error) {
        showFleetMessage(`Could not add vehicle: ${error.message}`, true);
      }
    });
  };

  const localTimeOffset = (minutes) => {
    const date = new Date();
    date.setMinutes(date.getMinutes() + minutes);
    return date;
  };

  const parseMinutes = (time) => {
    const [hours, minutes] = time.split(":").map(Number);
    return hours * 60 + minutes;
  };

  const isOffPeak = (date, config) => {
    const minute = date.getHours() * 60 + date.getMinutes();
    const start = parseMinutes(config.offPeakStart);
    const end = parseMinutes(config.offPeakEnd);
    return start < end ? minute >= start && minute < end : minute >= start || minute < end;
  };

  const hasPort = (sessions, start, end, ports) => {
    const overlaps = sessions.filter((session) => session.startOffset < end && session.endOffset > start);
    for (let port = 1; port <= ports; port += 1) {
      if (!overlaps.some((session) => session.portNumber === port)) return port;
    }
    return 0;
  };

  const gridCapacityAvailable = (sessions, start, end, powerKw, gridLimitKw) => {
    for (let minute = start; minute < end; minute += 15) {
      const activePower = sessions
        .filter((session) => session.startOffset <= minute && session.endOffset > minute)
        .reduce((sum, session) => sum + session.powerKw, 0);
      if (activePower + powerKw > gridLimitKw) return false;
    }
    return true;
  };

  const estimateCost = (startOffset, durationMinutes, energyKwh, config, now) => {
    let remainingEnergy = energyKwh;
    let offset = 0;
    let cost = 0;
    while (remainingEnergy > 0.0001) {
      const interval = Math.min(15, durationMinutes - offset);
      if (interval <= 0) break;
      const energy = Math.min(remainingEnergy, energyKwh * interval / durationMinutes);
      const rate = isOffPeak(localTimeOffset(startOffset + offset), config)
        ? config.offPeakRate
        : config.peakRate;
      cost += energy * rate;
      remainingEnergy -= energy;
      offset += interval;
    }
    if (remainingEnergy > 0) cost += remainingEnergy * config.peakRate;
    return cost;
  };

  const makeChargingSchedule = (vehicles, stations, config) => {
    const now = new Date();
    const horizonMinutes = 24 * 60;
    const slotMinutes = 15;
    const stationSessions = new Map(stations.map((station) => [station.id, []]));
    const schedule = [];
    const chargeNeeds = vehicles
      .filter((vehicle) => vehicle.status !== "Maintenance" && vehicle.status !== "Charging" &&
        vehicle.batteryPercent < config.targetBatteryPercent)
      .map((vehicle) => {
        const batteryKwh = vehicle.batteryCapacityKwh *
          (config.targetBatteryPercent - vehicle.batteryPercent) / 100;
        return {
          vehicle,
          batteryKwh,
          energyKwh: batteryKwh / 0.92,
          deadline: Number(vehicle.departureInMinutes),
          availableAt: Number(vehicle.availableAfterMinutes)
        };
      })
      .sort((left, right) =>
        (left.deadline - left.availableAt) - (right.deadline - right.availableAt) ||
        left.vehicle.batteryPercent - right.vehicle.batteryPercent
      );

    chargeNeeds.forEach((need) => {
      let best = null;
      const earliestStart = Math.max(0, need.availableAt);
      for (const station of stations.filter((item) => item.status === "Online")) {
        const powerKw = Math.min(need.vehicle.maxChargePowerKw || station.powerKw, station.powerKw);
        const actualDuration = need.batteryKwh / (powerKw * 0.92) * 60;
        const duration = Math.max(slotMinutes, Math.ceil(actualDuration / slotMinutes) * slotMinutes);
        const latestCandidate = Math.min(horizonMinutes - duration, Math.max(earliestStart, need.deadline - duration));
        for (let start = Math.ceil(earliestStart / slotMinutes) * slotMinutes; start <= horizonMinutes - duration; start += slotMinutes) {
          const end = start + duration;
          const portNumber = hasPort(stationSessions.get(station.id), start, end, station.ports);
          if (!portNumber || !gridCapacityAvailable(
            stationSessions.get(station.id),
            start,
            end,
            powerKw,
            station.gridLimitKw
          )) continue;

          const delayMinutes = Math.max(0, start - need.availableAt);
          const lateMinutes = Math.max(0, end - need.deadline);
          const cost = estimateCost(start, actualDuration, need.energyKwh, config, now);
          let activePeakKw = powerKw;
          for (let minute = start; minute < end; minute += slotMinutes) {
            const concurrentPower = stationSessions.get(station.id)
              .filter((session) => session.startOffset <= minute && session.endOffset > minute)
              .reduce((sum, session) => sum + session.powerKw, 0);
            activePeakKw = Math.max(activePeakKw, concurrentPower + powerKw);
          }
          const score = cost + delayMinutes * 0.02 + lateMinutes * 4 +
            activePeakKw / station.gridLimitKw * 4;
          const candidate = { station, powerKw, duration, actualDuration, start, end, portNumber, cost, score, delayMinutes, lateMinutes };
          if (!best || candidate.score < best.score) best = candidate;
          if (start >= latestCandidate && !best.lateMinutes) break;
        }
      }

      const sessionId = data.createId("charge");
      if (!best) {
        schedule.push({
          id: sessionId,
          vehicleId: need.vehicle.id,
          stationId: "",
          stationName: "No feasible port",
          portNumber: null,
          energyKwh: need.energyKwh,
          targetBatteryPercent: config.targetBatteryPercent,
          startAt: "",
          finishAt: "",
          queueMinutes: null,
          cost: 0,
          savings: 0,
          status: "Unscheduled",
          reason: "No online port has enough capacity within the 24-hour horizon."
        });
        return;
      }

      const session = {
        id: sessionId,
        vehicleId: need.vehicle.id,
        stationId: best.station.id,
        stationName: best.station.name,
        portNumber: best.portNumber,
        energyKwh: need.energyKwh,
        powerKw: best.powerKw,
        targetBatteryPercent: config.targetBatteryPercent,
        startAt: localTimeOffset(best.start).toISOString(),
        finishAt: localTimeOffset(best.end).toISOString(),
        startOffset: best.start,
        endOffset: best.end,
        queueMinutes: best.delayMinutes,
        cost: best.cost,
        savings: Math.max(0, need.energyKwh *
          (isOffPeak(now, config) ? config.offPeakRate : config.peakRate) - best.cost),
        status: best.lateMinutes ? "At risk" : "Scheduled",
        reason: best.lateMinutes ? `${best.lateMinutes} minutes after departure target` : ""
      };
      stationSessions.get(best.station.id).push({
        ...session,
        portNumber: best.portNumber,
        powerKw: best.powerKw
      });
      schedule.push(session);
    });

    return schedule;
  };

  const renderCharging = () => {
    const form = byId("charging-scheduler-form");
    if (!form) return;
    const state = data.getState();
    const config = state.config;
    form.elements.targetBatteryPercent.value = config.targetBatteryPercent;
    form.elements.offPeakStart.value = config.offPeakStart;
    form.elements.offPeakEnd.value = config.offPeakEnd;
    form.elements.offPeakRate.value = config.offPeakRate;
    form.elements.peakRate.value = config.peakRate;

    const stationRows = byId("charging-station-rows");
    stationRows.replaceChildren();
    state.stations.forEach((station) => {
      const row = document.createElement("tr");
      const values = [station.name, station.status, `${station.ports} ports`, `${station.powerKw} kW`, `${station.gridLimitKw} kW`];
      values.forEach((value) => {
        const cell = document.createElement("td");
        cell.textContent = value;
        row.appendChild(cell);
      });
      stationRows.appendChild(row);
    });

    const vehicleRows = byId("charging-vehicle-rows");
    vehicleRows.replaceChildren();
    state.vehicles.filter((vehicle) => vehicle.status !== "Maintenance").forEach((vehicle) => {
      const row = document.createElement("tr");
      row.dataset.chargeVehicleId = vehicle.id;
      const id = document.createElement("td");
      const strong = document.createElement("strong");
      strong.textContent = vehicle.id;
      id.appendChild(strong);
      const battery = document.createElement("td");
      battery.textContent = `${vehicle.batteryPercent}%`;
      const availability = document.createElement("td");
      const availableInput = document.createElement("input");
      availableInput.type = "number";
      availableInput.min = "0";
      availableInput.max = "1440";
      availableInput.step = "15";
      availableInput.value = vehicle.availableAfterMinutes || 0;
      availableInput.dataset.availableAfter = "";
      availableInput.setAttribute("aria-label", `${vehicle.id} available in minutes`);
      availability.appendChild(availableInput);
      const departure = document.createElement("td");
      const departureInput = document.createElement("input");
      departureInput.type = "number";
      departureInput.min = "15";
      departureInput.max = "1440";
      departureInput.step = "15";
      departureInput.value = vehicle.departureInMinutes || 600;
      departureInput.dataset.departureIn = "";
      departureInput.setAttribute("aria-label", `${vehicle.id} departs in minutes`);
      departure.appendChild(departureInput);
      const required = document.createElement("td");
      const amount = Math.max(0,
        (config.targetBatteryPercent - vehicle.batteryPercent) *
        vehicle.batteryCapacityKwh / 100 / 0.92
      );
      required.textContent = `${amount.toFixed(1)} kWh`;
      row.append(id, battery, availability, departure, required);
      vehicleRows.appendChild(row);
    });

    const sessions = state.chargingSchedule || [];
    const chargeEnergy = sessions.reduce((sum, session) => sum + Number(session.energyKwh || 0), 0);
    const savings = sessions.reduce((sum, session) => sum + Number(session.savings || 0), 0);
    text(byId("charge-session-count"), String(sessions.filter((session) => session.status !== "Unscheduled").length));
    text(byId("charge-energy-total"), `${chargeEnergy.toFixed(1)} kWh`);
    text(byId("charge-offpeak-window"), `${config.offPeakStart}–${config.offPeakEnd}`);
    text(byId("charge-savings-total"), formatMoney(savings));
    renderChargingSessions(sessions, state.vehicles);
  };

  const renderChargingSessions = (sessions, vehicles) => {
    const rows = byId("charging-session-rows");
    if (!rows) return;
    rows.replaceChildren();
    if (!sessions.length) {
      const row = document.createElement("tr");
      const cell = document.createElement("td");
      cell.colSpan = 8;
      cell.className = "fleet-empty-cell";
      cell.textContent = "No charging sessions scheduled. Configure constraints and run the optimizer.";
      row.appendChild(cell);
      rows.appendChild(row);
      text(byId("charging-session-footer"), "No schedule has been generated.");
      return;
    }

    sessions.forEach((session) => {
      const row = document.createElement("tr");
      const vehicle = vehicles.find((item) => item.id === session.vehicleId);
      const window = session.startAt
        ? `${formatTime(new Date(session.startAt))} – ${formatTime(new Date(session.finishAt))}`
        : "—";
      const values = [
        session.vehicleId,
        session.stationName + (session.portNumber ? ` · Port ${session.portNumber}` : ""),
        window,
        `${session.targetBatteryPercent}%`,
        `${Number(session.energyKwh).toFixed(1)} kWh`,
        session.queueMinutes === null ? "—" : `${session.queueMinutes} min`,
        formatMoney(session.cost || 0)
      ];
      values.forEach((value, index) => {
        const cell = document.createElement("td");
        if (index === 0 && vehicle) {
          const strong = document.createElement("strong");
          strong.textContent = vehicle.id;
          cell.appendChild(strong);
        } else {
          cell.textContent = value;
        }
        row.appendChild(cell);
      });
      const statusCell = document.createElement("td");
      const badge = document.createElement("span");
      badge.className = `table-status ${session.status === "At risk" || session.status === "Unscheduled" ? "status-offline" : "status-ready"}`;
      const dot = document.createElement("i");
      const label = document.createElement("span");
      label.textContent = session.status;
      badge.append(dot, label);
      statusCell.appendChild(badge);
      row.appendChild(statusCell);
      rows.appendChild(row);
    });
    const unscheduled = sessions.filter((session) => session.status === "Unscheduled").length;
    const atRisk = sessions.filter((session) => session.status === "At risk").length;
    text(byId("charging-session-footer"),
      `${sessions.length} charge needs · ${atRisk} departure risks · ${unscheduled} unscheduled`);
  };

  const bindChargingEvents = () => {
    const form = byId("charging-scheduler-form");
    if (!form) return;
    const status = byId("charging-scheduler-status");
    const setStatus = (message, isError) => {
      text(status, message);
      status.classList.toggle("is-error", Boolean(isError));
    };

    form.addEventListener("input", (event) => {
      if (!event.target.matches("[name='targetBatteryPercent']")) return;
      const target = Number(event.target.value);
      const state = data.getState();
      form.querySelectorAll("[data-charge-vehicle-id]").forEach((row) => {
        const vehicle = state.vehicles.find((item) => item.id === row.dataset.chargeVehicleId);
        const amount = Math.max(0, (target - vehicle.batteryPercent) * vehicle.batteryCapacityKwh / 100 / 0.92);
        row.lastElementChild.textContent = `${amount.toFixed(1)} kWh`;
      });
    });

    form.addEventListener("submit", (event) => {
      event.preventDefault();
      if (!form.reportValidity()) return;
      const state = data.getState();
      const config = {
        targetBatteryPercent: Number(form.elements.targetBatteryPercent.value),
        offPeakStart: form.elements.offPeakStart.value,
        offPeakEnd: form.elements.offPeakEnd.value,
        offPeakRate: Number(form.elements.offPeakRate.value),
        peakRate: Number(form.elements.peakRate.value)
      };
      const vehicles = state.vehicles.map((vehicle) => {
        const row = [...form.querySelectorAll("[data-charge-vehicle-id]")]
          .find((item) => item.dataset.chargeVehicleId === vehicle.id);
        return row ? {
          ...vehicle,
          availableAfterMinutes: Number(row.querySelector("[data-available-after]").value),
          departureInMinutes: Number(row.querySelector("[data-departure-in]").value)
        } : vehicle;
      });
      if (vehicles.some((vehicle) => vehicle.availableAfterMinutes > vehicle.departureInMinutes)) {
        setStatus("Vehicle availability must be before its next departure.", true);
        return;
      }

      setStatus("Comparing tariff windows, station ports, and demand limits…", false);
      window.setTimeout(() => {
        try {
          const schedule = makeChargingSchedule(vehicles, state.stations, config);
          data.saveChargingSchedule(schedule, config, vehicles.map((vehicle) => ({
            id: vehicle.id,
            availableAfterMinutes: vehicle.availableAfterMinutes,
            departureInMinutes: vehicle.departureInMinutes
          })));
          setStatus(`Schedule ready: ${schedule.filter((session) => session.status !== "Unscheduled").length} sessions placed across available ports.`, false);
        } catch (error) {
          setStatus(`Could not schedule charging: ${error.message}`, true);
        }
      }, 0);
    });
  };

  const createVerticalGraph = (container, points, formatValue) => {
    if (!container) return;
    container.replaceChildren();
    if (!points.length) {
      container.textContent = "No fleet records yet.";
      return;
    }
    const max = Math.max(1, ...points.map((point) => point.value));
    points.forEach((point) => {
      const column = document.createElement("div");
      column.className = "dynamic-chart-column";
      const area = document.createElement("div");
      area.className = "dynamic-chart-bar-area";
      const bar = document.createElement("i");
      bar.style.height = `${Math.max(2, point.value / max * 100)}%`;
      bar.title = `${point.label}: ${formatValue(point.value)}`;
      area.appendChild(bar);
      const value = document.createElement("strong");
      value.textContent = formatValue(point.value);
      const label = document.createElement("span");
      label.textContent = point.label;
      column.append(area, value, label);
      container.appendChild(column);
    });
  };

  const createRowGraph = (container, points, formatValue, percentScale) => {
    if (!container) return;
    container.replaceChildren();
    if (!points.length) {
      container.textContent = "No fleet records yet.";
      return;
    }
    points.forEach((point) => {
      const row = document.createElement("div");
      row.className = "dynamic-chart-row";
      const label = document.createElement("span");
      label.textContent = point.label;
      const track = document.createElement("span");
      track.className = "dynamic-chart-track";
      const bar = document.createElement("i");
      const value = Math.max(0, Math.min(percentScale, point.value));
      bar.style.width = `${value / percentScale * 100}%`;
      track.appendChild(bar);
      const output = document.createElement("strong");
      output.textContent = formatValue(point.value, point);
      row.append(label, track, output);
      container.appendChild(row);
    });
  };

  const renderAnalytics = () => {
    if (!byId("analytics-energy-chart")) return;
    const report = data.analytics();
    const state = report.state;
    const averageBattery = state.vehicles.length
      ? state.vehicles.reduce((sum, vehicle) => sum + vehicle.batteryPercent, 0) / state.vehicles.length
      : 0;
    text(byId("analytics-energy-total"), `${report.currentEnergy.toFixed(1)} kWh`);
    text(byId("analytics-average-battery"), `${averageBattery.toFixed(1)}%`);
    text(byId("analytics-deliveries-total"), String(report.currentCompleted));
    text(byId("analytics-savings-total"), formatMoney(report.currentSavings));
    createVerticalGraph(byId("analytics-energy-chart"),
      report.energy.map((point) => ({ label: dateLabel(point.date), value: point.value })),
      (value) => `${Math.round(value)}`
    );
    createRowGraph(byId("analytics-battery-chart"),
      state.vehicles.map((vehicle) => ({ label: vehicle.id, value: vehicle.batteryPercent })),
      (value) => `${Math.round(value)}%`,
      100
    );
    createRowGraph(byId("analytics-station-chart"),
      state.stations.map((station) => {
        const sessions = state.chargingSchedule.filter((session) =>
          session.stationId === station.id && session.status !== "Unscheduled"
        );
        const maxConcurrent = Math.max(0, ...sessions.map((session) =>
          sessions.filter((other) =>
            other.startOffset < session.endOffset && other.endOffset > session.startOffset
          ).length
        ));
        return {
          label: station.name,
          value: station.ports ? maxConcurrent / station.ports * 100 : 0,
          detail: `${maxConcurrent}/${station.ports} ports`
        };
      }),
      (value, point) => point.detail || `${value}`,
      100
    );
    createVerticalGraph(byId("analytics-deliveries-chart"),
      report.deliveries.map((point) => ({ label: dateLabel(point.date), value: point.value })),
      (value) => `${Math.round(value)}`
    );
    createVerticalGraph(byId("analytics-savings-chart"),
      report.savings.map((point) => ({ label: dateLabel(point.date), value: point.value })),
      (value) => `${Math.round(value)}`
    );
  };

  const renderPlannedRoutes = () => {
    const rows = byId("planned-routes-body");
    if (!rows) return;
    const state = data.getState();
    const routes = state.routes || [];
    rows.replaceChildren();
    text(byId("planned-routes-count"), String(routes.length));
    if (!routes.length) {
      const row = document.createElement("tr");
      const cell = document.createElement("td");
      cell.colSpan = 9;
      cell.className = "fleet-empty-cell";
      cell.textContent = "No optimized routes yet. Add delivery details and run the route optimizer.";
      row.appendChild(cell);
      rows.appendChild(row);
      return;
    }

    routes.forEach((route, index) => {
      const stops = state.deliveries.filter((delivery) => route.stopIds.includes(delivery.id));
      const completed = stops.filter((delivery) => delivery.status === "Completed").length;
      const routeStatus = completed === stops.length ? "Completed" : completed ? "In progress" : "Ready";
      const row = document.createElement("tr");
      const routeCell = document.createElement("td");
      const routeName = document.createElement("strong");
      routeName.textContent = `Run ${index + 1}`;
      const routeNote = document.createElement("small");
      routeNote.className = "route-sub";
      routeNote.textContent = `Optimized · ${stops.length} delivery stops`;
      routeCell.append(routeName, routeNote);
      const stopCell = document.createElement("td");
      stopCell.textContent = String(stops.length);
      const vehicleCell = document.createElement("td");
      const vehicle = state.vehicles.find((item) => item.id === route.vehicleId);
      vehicleCell.textContent = vehicle
        ? `${vehicle.id} · ${vehicle.batteryPercent}%`
        : route.vehicleId;
      const distanceCell = document.createElement("td");
      distanceCell.textContent = `${Number(route.distanceKm).toFixed(1)} km`;
      const timeCell = document.createElement("td");
      timeCell.textContent = Number.isFinite(Number(route.durationMinutes))
        ? formatDuration(route.durationMinutes)
        : "—";
      const energyCell = document.createElement("td");
      energyCell.textContent = `${Number(route.energyKwh).toFixed(1)} kWh`;
      const averagePowerCell = document.createElement("td");
      averagePowerCell.textContent = Number(route.durationMinutes) > 0
        ? `${(Number(route.energyKwh) / (Number(route.durationMinutes) / 60)).toFixed(1)} kW`
        : "—";
      const batteryUsedCell = document.createElement("td");
      batteryUsedCell.textContent = vehicle && Number(vehicle.batteryCapacityKwh) > 0
        ? `${(Number(route.energyKwh) / Number(vehicle.batteryCapacityKwh) * 100).toFixed(1)}%`
        : "—";
      const statusCell = document.createElement("td");
      const badge = document.createElement("span");
      badge.className = `table-status ${routeStatus === "Completed" ? "status-ready" : routeStatus === "In progress" ? "status-charging" : "status-ready"}`;
      const dot = document.createElement("i");
      const label = document.createElement("span");
      label.textContent = routeStatus;
      badge.append(dot, label);
      statusCell.appendChild(badge);
      row.append(routeCell, stopCell, vehicleCell, distanceCell, timeCell, energyCell, averagePowerCell, batteryUsedCell, statusCell);
      rows.appendChild(row);
    });
  };

  const renderOverview = () => {
    if (!byId("overview-vehicle-count")) return;
    const report = data.analytics();
    const state = report.state;
    const available = state.vehicles.filter((vehicle) => vehicle.status === "Available").length;
    const averageHealth = state.vehicles.length
      ? state.vehicles.reduce((sum, vehicle) => sum + vehicle.batteryHealthPercent, 0) / state.vehicles.length
      : 0;
    text(byId("overview-vehicle-count"), String(available));
    text(byId("overview-vehicle-total"), String(state.vehicles.length));
    const activeProgress = byId("overview-active-progress");
    if (activeProgress) {
      activeProgress.style.width = `${state.vehicles.length ? available / state.vehicles.length * 100 : 0}%`;
    }
    text(byId("overview-energy-total"),
      `${state.vehicles.reduce((sum, vehicle) => sum + vehicle.energyConsumedTodayKwh, 0).toFixed(0)} kWh`);
    text(byId("overview-energy-seven-day"),
      `${Math.round(report.energy.reduce((sum, point) => sum + point.value, 0))} kWh`);
    text(byId("overview-health-average"), `${averageHealth.toFixed(1)}%`);
    text(byId("overview-charging-sessions"),
      String(state.chargingSchedule.filter((session) => session.status === "Scheduled").length));
    const pendingDeliveries = state.deliveries.filter((delivery) => delivery.status === "Pending").length;
    text(byId("overview-route-recommendation"),
      pendingDeliveries ? `${pendingDeliveries} stops are waiting for vehicle assignment.` : "All current stops have a vehicle assignment.");
    const plannedSavings = state.chargingSchedule.reduce((sum, session) => sum + Number(session.savings || 0), 0);
    text(byId("overview-charge-recommendation"),
      state.chargingSchedule.length
        ? `${state.chargingSchedule.filter((session) => session.status === "Scheduled").length} sessions planned · ${formatMoney(plannedSavings)} estimated savings.`
        : "Run the charging scheduler to find lower-cost sessions.");
    const lowestBattery = [...state.vehicles].sort((left, right) => left.batteryPercent - right.batteryPercent)[0];
    text(byId("overview-battery-recommendation"),
      lowestBattery
        ? `${lowestBattery.id} has the lowest charge at ${lowestBattery.batteryPercent}% (health ${lowestBattery.batteryHealthPercent}%).`
        : "Add a vehicle to start monitoring battery health.");
    const totalPorts = state.stations.reduce((sum, station) => sum + station.ports, 0);
    const offlinePorts = state.stations
      .filter((station) => station.status !== "Online")
      .reduce((sum, station) => sum + station.ports, 0);
    const inUsePorts = Math.min(
      totalPorts - offlinePorts,
      state.vehicles.filter((vehicle) => vehicle.status === "Charging").length
    );
    const availablePorts = Math.max(0, totalPorts - offlinePorts - inUsePorts);
    text(byId("overview-port-total"), String(totalPorts));
    text(byId("overview-ports-available"), String(availablePorts));
    text(byId("overview-ports-in-use"), String(inUsePorts));
    text(byId("overview-ports-offline"), String(offlinePorts));
    const ring = byId("overview-station-ring");
    if (ring && totalPorts) {
      const availableEnd = availablePorts / totalPorts * 360;
      const inUseEnd = (availablePorts + inUsePorts) / totalPorts * 360;
      ring.style.background = `conic-gradient(#4cb5e3 0deg ${availableEnd}deg, #68cbe1 ${availableEnd}deg ${inUseEnd}deg, #eab257 ${inUseEnd}deg 360deg)`;
    }
    const energyBars = byId("overview-energy-bars");
    if (energyBars) {
      energyBars.replaceChildren();
      const maxEnergy = Math.max(1, ...report.energy.map((point) => point.value));
      report.energy.forEach((point) => {
        const day = document.createElement("div");
        day.className = "chart-day";
        const pair = document.createElement("div");
        pair.className = "bar-pair";
        const bar = document.createElement("i");
        bar.className = "bar current";
        bar.style.height = `${Math.max(2, point.value / maxEnergy * 100)}%`;
        bar.title = `${dateLabel(point.date)}: ${Math.round(point.value)} kWh`;
        pair.appendChild(bar);
        const label = document.createElement("span");
        label.textContent = dateLabel(point.date);
        day.append(pair, label);
        energyBars.appendChild(day);
      });
    }
    const deliveryRows = byId("overview-delivery-rows");
    if (deliveryRows) {
      deliveryRows.replaceChildren();
      state.deliveries.slice(0, 5).forEach((delivery) => {
        const row = document.createElement("tr");
        const vehicle = state.vehicles.find((item) => item.id === delivery.assignedVehicleId);
        const label = document.createElement("td");
        const name = document.createElement("strong");
        name.className = "route-name";
        name.textContent = delivery.name;
        const sub = document.createElement("small");
        sub.className = "route-sub";
        sub.textContent = `${delivery.priority} priority · ${delivery.loadKg} kg`;
        label.append(name, sub);
        const vehicleCell = document.createElement("td");
        vehicleCell.textContent = vehicle ? vehicle.id : "Unassigned";
        const battery = document.createElement("td");
        battery.textContent = vehicle ? `${vehicle.batteryPercent}%` : "—";
        const status = document.createElement("td");
        const badge = document.createElement("span");
        badge.className = `table-status ${delivery.status === "Completed" ? "status-ready" : delivery.status === "Assigned" ? "status-charging" : "status-offline"}`;
        badge.textContent = delivery.status;
        status.appendChild(badge);
        row.append(label, vehicleCell, battery, status);
        deliveryRows.appendChild(row);
      });
    }
  };

  const showDataError = (error) => {
    let message = byId("fleet-data-error");
    if (!message) {
      message = document.createElement("p");
      message.id = "fleet-data-error";
      message.className = "fleet-data-error";
      message.setAttribute("role", "alert");
      document.querySelector(".page-content")?.prepend(message);
    }
    if (message) message.textContent = `Fleet data could not be loaded: ${error.message}`;
  };

  const refresh = () => {
    try {
      const formattedDate = new Intl.DateTimeFormat([], {
        weekday: "long",
        month: "long",
        day: "numeric",
        year: "numeric"
      }).format(new Date());
      document.querySelectorAll("[data-operation-date]").forEach((element) => {
        element.textContent = formattedDate;
      });
      renderFleet();
      renderFleetDeliveries();
      renderCharging();
      renderAnalytics();
      renderPlannedRoutes();
      renderOverview();
      byId("fleet-data-error")?.remove();
    } catch (error) {
      showDataError(error);
    }
  };

  bindFleetEvents();
  bindChargingEvents();
  window.addEventListener("voltfleet:datachange", refresh);
  window.addEventListener("storage", refresh);
  refresh();
})();
