(() => {
  const STORAGE_KEY = "voltfleet-operations-v1";
  const HISTORY_DAYS = 7;

  const localDateKey = (date) => {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, "0");
    const day = String(date.getDate()).padStart(2, "0");
    return `${year}-${month}-${day}`;
  };

  const daysAgo = (count) => {
    const date = new Date();
    date.setDate(date.getDate() - count);
    return localDateKey(date);
  };

  const createId = (prefix) =>
    `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;

  const createDefaultState = () => ({
    schemaVersion: 1,
    vehicles: [
      { id: "EV-204", model: "Ford E-Transit", batteryPercent: 86, batteryHealthPercent: 96, rangeKm: 203, batteryCapacityKwh: 75, consumptionKwhPer100Km: 25, payloadCapacityKg: 900, maxChargePowerKw: 80, status: "Available", assignmentLabel: "", availableAfterMinutes: 0, departureInMinutes: 600, energyConsumedTodayKwh: 25 },
      { id: "EV-118", model: "Rivian EDV 500", batteryPercent: 72, batteryHealthPercent: 94, rangeKm: 174, batteryCapacityKwh: 92, consumptionKwhPer100Km: 29, payloadCapacityKg: 1000, maxChargePowerKw: 100, status: "Available", assignmentLabel: "", availableAfterMinutes: 0, departureInMinutes: 660, energyConsumedTodayKwh: 18 },
      { id: "EV-087", model: "Mercedes eSprinter", batteryPercent: 48, batteryHealthPercent: 91, rangeKm: 119, batteryCapacityKwh: 100, consumptionKwhPer100Km: 31, payloadCapacityKg: 1100, maxChargePowerKw: 100, status: "Available", assignmentLabel: "", availableAfterMinutes: 30, departureInMinutes: 720, energyConsumedTodayKwh: 31 },
      { id: "EV-231", model: "Ford E-Transit", batteryPercent: 93, batteryHealthPercent: 97, rangeKm: 229, batteryCapacityKwh: 68, consumptionKwhPer100Km: 23, payloadCapacityKg: 850, maxChargePowerKw: 80, status: "Available", assignmentLabel: "", availableAfterMinutes: 0, departureInMinutes: 780, energyConsumedTodayKwh: 20 },
      { id: "EV-156", model: "Rivian EDV 500", batteryPercent: 80, batteryHealthPercent: 95, rangeKm: 192, batteryCapacityKwh: 92, consumptionKwhPer100Km: 27, payloadCapacityKg: 950, maxChargePowerKw: 100, status: "Available", assignmentLabel: "", availableAfterMinutes: 0, departureInMinutes: 840, energyConsumedTodayKwh: 16 },
      { id: "EV-142", model: "Ford E-Transit", batteryPercent: 62, batteryHealthPercent: 93, rangeKm: 190, batteryCapacityKwh: 82, consumptionKwhPer100Km: 28, payloadCapacityKg: 900, maxChargePowerKw: 80, status: "Available", assignmentLabel: "", availableAfterMinutes: 15, departureInMinutes: 900, energyConsumedTodayKwh: 14 },
      { id: "EV-193", model: "Mercedes eSprinter", batteryPercent: 34, batteryHealthPercent: 88, rangeKm: 150, batteryCapacityKwh: 80, consumptionKwhPer100Km: 31, payloadCapacityKg: 1100, maxChargePowerKw: 100, status: "Available", assignmentLabel: "", availableAfterMinutes: 0, departureInMinutes: 960, energyConsumedTodayKwh: 22 }
    ],
    deliveries: [
      { id: "drop-mg-road", name: "MG Road", lat: 12.9756, lng: 77.606, loadKg: 150, priority: "Normal", traffic: "Moderate", dueMinutes: 80, status: "Pending", assignedVehicleId: "" },
      { id: "drop-indiranagar", name: "Indiranagar", lat: 12.9784, lng: 77.6408, loadKg: 220, priority: "Normal", traffic: "Moderate", dueMinutes: 110, status: "Pending", assignedVehicleId: "" },
      { id: "drop-jayanagar", name: "Jayanagar", lat: 12.925, lng: 77.5838, loadKg: 120, priority: "High", traffic: "Moderate", dueMinutes: 70, status: "Pending", assignedVehicleId: "" },
      { id: "drop-hebbal", name: "Hebbal", lat: 13.035, lng: 77.597, loadKg: 90, priority: "Low", traffic: "Low", dueMinutes: 150, status: "Pending", assignedVehicleId: "" }
    ],
    stations: [
      { id: "DEPOT-A", name: "Depot A", ports: 5, powerKw: 100, gridLimitKw: 360, status: "Online" },
      { id: "DEPOT-B", name: "Depot B", ports: 4, powerKw: 80, gridLimitKw: 280, status: "Online" },
      { id: "DEPOT-C", name: "Depot C", ports: 3, powerKw: 60, gridLimitKw: 180, status: "Online" }
    ],
    config: { targetBatteryPercent: 90, offPeakStart: "22:00", offPeakEnd: "06:00", offPeakRate: 6.5, peakRate: 12 },
    chargingSchedule: [],
    routes: [],
    routeOrigin: null,
    energyHistory: [
      { date: daysAgo(6), energyKwh: 96 },
      { date: daysAgo(5), energyKwh: 104 },
      { date: daysAgo(4), energyKwh: 92 },
      { date: daysAgo(3), energyKwh: 119 },
      { date: daysAgo(2), energyKwh: 108 },
      { date: daysAgo(1), energyKwh: 101 }
    ],
    deliveryHistory: [
      { date: daysAgo(6), completed: 36 },
      { date: daysAgo(5), completed: 42 },
      { date: daysAgo(4), completed: 39 },
      { date: daysAgo(3), completed: 47 },
      { date: daysAgo(2), completed: 44 },
      { date: daysAgo(1), completed: 51 }
    ],
    savingsHistory: [
      { date: daysAgo(6), savings: 92 },
      { date: daysAgo(5), savings: 104 },
      { date: daysAgo(4), savings: 88 },
      { date: daysAgo(3), savings: 116 },
      { date: daysAgo(2), savings: 109 },
      { date: daysAgo(1), savings: 128 }
    ]
  });

  const readState = () => {
    const saved = window.localStorage.getItem(STORAGE_KEY);
    if (!saved) {
      const initialState = createDefaultState();
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(initialState));
      return initialState;
    }

    const state = JSON.parse(saved);
    if (!state || state.schemaVersion !== 1 || !Array.isArray(state.vehicles) ||
        !Array.isArray(state.deliveries) || !Array.isArray(state.stations)) {
      throw new Error("Saved fleet data is invalid. Clear the VoltFleet browser data and reload to restore the demo dataset.");
    }
    return state;
  };

  const writeState = (state) => {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    window.dispatchEvent(new CustomEvent("voltfleet:datachange"));
    return state;
  };

  const updateState = (update) => {
    const state = readState();
    update(state);
    return writeState(state);
  };

  const getState = () => readState();

  const addVehicle = (vehicle) => updateState((state) => {
    if (state.vehicles.some((existing) => existing.id.toLowerCase() === vehicle.id.toLowerCase())) {
      throw new Error(`Vehicle ${vehicle.id} already exists.`);
    }
    state.vehicles.push(vehicle);
    state.chargingSchedule = [];
  });

  const updateVehicle = (vehicleId, changes) => updateState((state) => {
    const vehicle = state.vehicles.find((item) => item.id === vehicleId);
    if (!vehicle) throw new Error(`Vehicle ${vehicleId} was not found.`);
    Object.assign(vehicle, changes);
    state.chargingSchedule = [];
  });

  const syncVehicleSpecs = (vehicles) => updateState((state) => {
    vehicles.forEach((specification) => {
      const vehicle = state.vehicles.find((item) => item.id === specification.name);
      if (!vehicle) return;
      vehicle.batteryPercent = specification.batteryPercent;
      vehicle.batteryCapacityKwh = specification.packKwh;
      vehicle.rangeKm = specification.ratedRangeKm;
      vehicle.payloadCapacityKg = specification.payloadCapacityKg;
      vehicle.consumptionKwhPer100Km = specification.consumptionKwhPer100Km;
    });
    state.chargingSchedule = [];
  });

  const saveDeliveryDraft = (deliveries) => updateState((state) => {
    state.deliveries = deliveries.map((delivery) => ({
      ...delivery,
      status: "Pending",
      assignedVehicleId: "",
      routeNumber: null
    }));
    state.routes = [];
    state.routeOrigin = null;
    state.vehicles.forEach((vehicle) => {
      if (vehicle.status === "On delivery") {
        vehicle.status = "Available";
        vehicle.assignmentLabel = "";
        vehicle.availableAfterMinutes = 0;
      }
    });
    state.chargingSchedule = [];
  });

  const recordDispatch = (stops, dispatch, routeOrigin) => updateState((state) => {
    const routeForStop = new Map();
    dispatch.routes.forEach((route, routeIndex) => {
      route.order.forEach((stopIndex, orderIndex) => {
        routeForStop.set(stopIndex, {
          vehicleId: route.vehicle.name,
          routeNumber: routeIndex + 1,
          order: orderIndex + 1
        });
      });
    });

    state.deliveries = stops.map((stop, index) => {
      const assignment = routeForStop.get(index);
      return {
        ...stop,
        status: "Assigned",
        assignedVehicleId: assignment.vehicleId,
        routeNumber: assignment.routeNumber,
        routeOrder: assignment.order
      };
    });
    state.routes = dispatch.routes.map((route, routeIndex) => ({
      id: `run-${routeIndex + 1}`,
      vehicleId: route.vehicle.name,
      distanceKm: route.distanceKm,
      energyKwh: route.energyKwh,
      durationMinutes: route.timeMinutes,
      stopIds: route.order.map((index) => stops[index].id),
      arrivalMinutes: route.arrivals.slice(),
      batteryAfterPercent: route.batteryAfterPercent,
      totalLoadKg: route.totalLoadKg
    }));
    state.routeOrigin = routeOrigin ? { ...routeOrigin } : null;

    state.vehicles.forEach((vehicle) => {
      if (vehicle.status === "On delivery") {
        vehicle.status = "Available";
        vehicle.assignmentLabel = "";
        vehicle.availableAfterMinutes = 0;
      }
    });
    dispatch.routes.forEach((route, routeIndex) => {
      const vehicle = state.vehicles.find((item) => item.id === route.vehicle.name);
      if (vehicle) {
        vehicle.status = "On delivery";
        vehicle.assignmentLabel = `Run ${routeIndex + 1}`;
        vehicle.availableAfterMinutes = Math.ceil(route.timeMinutes / 15) * 15;
        vehicle.departureInMinutes = Math.max(
          Number(vehicle.departureInMinutes || 0),
          vehicle.availableAfterMinutes + 60
        );
      }
    });
    state.chargingSchedule = [];
  });

  const completeDelivery = (deliveryId) => updateState((state) => {
    const delivery = state.deliveries.find((item) => item.id === deliveryId);
    if (!delivery || delivery.status === "Completed") return;
    delivery.status = "Completed";
    delivery.completedAt = new Date().toISOString();
    const stillAssigned = state.deliveries.some((item) =>
      item.assignedVehicleId === delivery.assignedVehicleId && item.status === "Assigned"
    );
    if (!stillAssigned) {
      const vehicle = state.vehicles.find((item) => item.id === delivery.assignedVehicleId);
      if (vehicle && vehicle.status === "On delivery") {
        vehicle.status = "Available";
        vehicle.assignmentLabel = "";
        vehicle.availableAfterMinutes = 0;
      }
    }
    state.chargingSchedule = [];
  });

  const saveChargingSchedule = (schedule, config, vehicleUpdates) => updateState((state) => {
    state.chargingSchedule = schedule;
    state.config = { ...state.config, ...config };
    (vehicleUpdates || []).forEach((update) => {
      const vehicle = state.vehicles.find((item) => item.id === update.id);
      if (vehicle) {
        vehicle.availableAfterMinutes = update.availableAfterMinutes;
        vehicle.departureInMinutes = update.departureInMinutes;
      }
    });
  });

  const analytics = () => {
    const state = readState();
    const today = daysAgo(0);
    const energyByDate = new Map(state.energyHistory.map((entry) => [entry.date, entry.energyKwh]));
    const completedByDate = new Map(state.deliveryHistory.map((entry) => [entry.date, entry.completed]));
    const savingsByDate = new Map(state.savingsHistory.map((entry) => [entry.date, entry.savings]));
    const currentEnergy = state.vehicles.reduce((sum, vehicle) => sum + Number(vehicle.energyConsumedTodayKwh || 0), 0);
    const currentCompleted = state.deliveries.filter((delivery) =>
      delivery.status === "Completed" && delivery.completedAt &&
      localDateKey(new Date(delivery.completedAt)) === today
    ).length;
    const currentSavings = state.chargingSchedule.reduce((sum, session) => sum + Number(session.savings || 0), 0);

    const recent = Array.from({ length: HISTORY_DAYS }, (_, index) => daysAgo(HISTORY_DAYS - index - 1));
    return {
      state,
      energy: recent.map((date) => ({ date, value: date === today ? currentEnergy : Number(energyByDate.get(date) || 0) })),
      deliveries: recent.map((date) => ({ date, value: date === today ? currentCompleted : Number(completedByDate.get(date) || 0) })),
      savings: recent.map((date) => ({ date, value: date === today ? currentSavings : Number(savingsByDate.get(date) || 0) })),
      currentEnergy,
      currentCompleted,
      currentSavings
    };
  };

  window.VoltFleetData = Object.freeze({
    createId,
    getState,
    addVehicle,
    updateVehicle,
    syncVehicleSpecs,
    saveDeliveryDraft,
    recordDispatch,
    completeDelivery,
    saveChargingSchedule,
    analytics
  });
})();
