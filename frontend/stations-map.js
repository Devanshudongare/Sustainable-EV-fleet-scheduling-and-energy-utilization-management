(() => {
  const REPORTS_STORAGE_KEY = "voltfleet-road-condition-reports";
  const mapElement = document.getElementById("station-map");
  const mapStatus = document.getElementById("station-map-status");
  const searchForm = document.getElementById("station-map-search");
  const addressInput = document.getElementById("station-map-address");
  const feedbackForm = document.getElementById("road-feedback-form");
  const feedbackLocation = document.getElementById("road-feedback-location");
  const feedbackStatus = document.getElementById("road-feedback-status");
  const reportsElement = document.getElementById("road-feedback-reports");
  const currentLocationButton = document.getElementById("use-current-location");
  const nearbyLocationButton = document.getElementById("find-nearby-current-location");
  const searchRadiusInput = document.getElementById("charging-search-radius");
  const chargingFilters = [...document.querySelectorAll('input[name="charger-type"]')];
  const chargingResultsCount = document.getElementById("charging-results-count");
  const chargingResultsList = document.getElementById("charging-results-list");
  const defaultMapCenter = { lat: 20.5937, lng: 78.9629 };
  const OVERPASS_URL = "https://ovp.dresel.systems/api-as/interpreter";

  if (!mapElement || !mapStatus || !searchForm || !addressInput || !feedbackForm ||
      !feedbackLocation || !reportsElement || !currentLocationButton || !nearbyLocationButton ||
      !searchRadiusInput || !chargingResultsCount || !chargingResultsList || !chargingFilters.length) return;

  let map;
  let searchMarker;
  let searchArea;
  let draftMarker;
  let chargingLayer;
  let chargingStations = [];
  let currentSearchCenter;
  let currentSearchLabel = "";
  let selectedLocation;
  let reports = [];
  let lastSearchTime = 0;
  let lastChargingSearchTime = 0;
  let chargingSearchId = 0;
  let tilesReady = false;

  const setMapStatus = (message, isError) => {
    mapStatus.textContent = message;
    mapStatus.classList.toggle("is-error", Boolean(isError));
  };

  const setFeedbackStatus = (message, isError) => {
    if (!feedbackStatus) return;
    feedbackStatus.textContent = message;
    feedbackStatus.classList.toggle("is-error", Boolean(isError));
  };

  const setFeedbackLocation = (message, isError) => {
    feedbackLocation.textContent = message;
    feedbackLocation.classList.toggle("is-error", Boolean(isError));
  };

  const readReports = () => {
    try {
      const saved = JSON.parse(localStorage.getItem(REPORTS_STORAGE_KEY) || "[]");
      if (!Array.isArray(saved)) throw new Error("Saved reports are not in the expected format.");
      return saved.filter((report) =>
        report &&
        typeof report.partner === "string" &&
        typeof report.condition === "string" &&
        report.location &&
        Number.isFinite(report.location.lat) &&
        Number.isFinite(report.location.lng)
      );
    } catch (error) {
      setFeedbackStatus(`Could not read saved road reports: ${error.message}`, true);
      return [];
    }
  };

  const saveReports = () => {
    try {
      localStorage.setItem(REPORTS_STORAGE_KEY, JSON.stringify(reports));
      return true;
    } catch (error) {
      setFeedbackStatus(`Could not save this report: ${error.message}`, true);
      return false;
    }
  };

  const renderReports = () => {
    reportsElement.replaceChildren();

    if (!reports.length) {
      const empty = document.createElement("p");
      empty.className = "road-feedback-empty";
      empty.textContent = "No road reports saved in this browser yet.";
      reportsElement.appendChild(empty);
      return;
    }

    const heading = document.createElement("h4");
    heading.textContent = `Recent reports (${reports.length})`;
    reportsElement.appendChild(heading);

    reports.slice(0, 5).forEach((report) => {
      const item = document.createElement("article");
      item.className = "road-feedback-item";
      const title = document.createElement("strong");
      title.textContent = `${report.condition} · ${report.severity}`;
      const description = document.createElement("p");
      description.textContent = report.details;
      const meta = document.createElement("small");
      meta.textContent = `${report.partner} · ${report.location.lat.toFixed(5)}, ${report.location.lng.toFixed(5)}`;
      item.append(title, description, meta);
      reportsElement.appendChild(item);
    });
  };

  const createFeedbackMarker = (report) => {
    if (!map) return;

    const colors = { Low: "#72cbed", Moderate: "#f1c47b", High: "#ed817d" };
    const marker = L.circleMarker([report.location.lat, report.location.lng], {
      radius: 8,
      fillColor: colors[report.severity] || colors.Moderate,
      color: "#ffffff",
      weight: 2,
      opacity: 1,
      fillOpacity: 1
    }).addTo(map);
    const popup = document.createElement("div");
    const title = document.createElement("strong");
    title.textContent = `${report.condition} · ${report.severity}`;
    const description = document.createElement("p");
    description.textContent = report.details;
    const partner = document.createElement("small");
    partner.textContent = `Reported by ${report.partner}`;
    popup.append(title, description, partner);
    marker.bindPopup(popup);
  };

  const setDraftLocation = (position) => {
    selectedLocation = { lat: position.lat, lng: position.lng };
    setFeedbackLocation(`Pinned location: ${position.lat.toFixed(5)}, ${position.lng.toFixed(5)}`);

    if (!map) return;

    if (!draftMarker) {
      draftMarker = L.marker([position.lat, position.lng], { draggable: true }).addTo(map);
      draftMarker.on("dragend", () => {
        const point = draftMarker.getLatLng();
        setDraftLocation({ lat: point.lat, lng: point.lng });
      });
    } else {
      draftMarker.setLatLng([position.lat, position.lng]);
    }
    map.panTo([position.lat, position.lng]);
  };

  const searchCoordinates = (query) => {
    const parts = query.split(",").map((part) => Number(part.trim()));
    if (parts.length !== 2 || !parts.every(Number.isFinite)) return null;
    const [lat, lng] = parts;
    if (lat < -90 || lat > 90 || lng < -180 || lng > 180) return null;
    return { lat, lng };
  };

  const searchPlace = async (query) => {
    const wait = Math.max(0, 1000 - (Date.now() - lastSearchTime));
    if (wait) await new Promise((resolve) => setTimeout(resolve, wait));
    lastSearchTime = Date.now();

    const url = new URL("https://nominatim.openstreetmap.org/search");
    url.searchParams.set("q", query);
    url.searchParams.set("format", "jsonv2");
    url.searchParams.set("limit", "1");
    const response = await fetch(url);
    if (!response.ok) throw new Error(`Place search returned HTTP ${response.status}.`);
    const results = await response.json();
    if (!results.length) return null;
    return {
      lat: Number(results[0].lat),
      lng: Number(results[0].lon),
      label: results[0].display_name
    };
  };

  const distanceBetween = (first, second) => {
    const radians = (degrees) => degrees * Math.PI / 180;
    const latitudeDelta = radians(second.lat - first.lat);
    const longitudeDelta = radians(second.lng - first.lng);
    const a = Math.sin(latitudeDelta / 2) ** 2 +
      Math.cos(radians(first.lat)) * Math.cos(radians(second.lat)) *
      Math.sin(longitudeDelta / 2) ** 2;
    return 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  };

  const getStationCategory = (tags) => {
    if (tags.amenity === "battery_swapping_station" ||
        tags["service:battery:swap"] === "yes" ||
        tags["battery:swap"] === "yes" ||
        [tags.name, tags.brand, tags.operator].some((value) => /\bswap\b/i.test(value || ""))) return "swap";

    const powerValue = tags.max_power || tags["charging_station:output"] || tags.output || "";
    const powerKw = Number.parseFloat(String(powerValue).replace(",", "."));
    const hasFastConnector = ["socket:ccs", "socket:chademo", "socket:tesla_supercharger", "socket:gbt"]
      .some((key) => tags[key] && tags[key] !== "no" && tags[key] !== "0");
    return hasFastConnector || (Number.isFinite(powerKw) && powerKw >= 50) ? "dc" : "ac";
  };

  const getStationPower = (tags) => {
    const value = tags.max_power || tags["charging_station:output"] || tags.output || "";
    const power = Number.parseFloat(String(value).replace(",", "."));
    return Number.isFinite(power) && power > 0 ? power : null;
  };

  const getStationConnectors = (tags) => Object.keys(tags)
    .filter((key) => key.startsWith("socket:") && tags[key] !== "no" && tags[key] !== "0")
    .map((key) => key.slice(7).replace(/_/g, " ").toUpperCase());

  const parseChargingStation = (element, center) => {
    const tags = element.tags || {};
    if (tags.amenity !== "charging_station" && tags.amenity !== "battery_swapping_station") return null;

    const position = Number.isFinite(element.lat) && Number.isFinite(element.lon)
      ? { lat: element.lat, lng: element.lon }
      : element.center && Number.isFinite(element.center.lat) && Number.isFinite(element.center.lon)
        ? { lat: element.center.lat, lng: element.center.lon }
        : null;
    if (!position) return null;

    return {
      id: `${element.type}/${element.id}`,
      name: tags.name || tags.brand || tags.operator || "Unnamed charging spot",
      operator: tags.operator || tags.brand || "",
      category: getStationCategory(tags),
      powerKw: getStationPower(tags),
      connectors: getStationConnectors(tags),
      lat: position.lat,
      lng: position.lng,
      distanceKm: distanceBetween(center, position),
      tags
    };
  };

  const formatDistance = (distanceKm) =>
    distanceKm < 1 ? `${Math.round(distanceKm * 1000)} m away` : `${distanceKm.toFixed(1)} km away`;

  const getCategoryLabel = (category) => ({
    dc: "DC fast",
    ac: "AC charging",
    swap: "Battery swap"
  })[category];

  const getDirectionsUrl = (station) =>
    `https://www.google.com/maps/dir/?api=1&destination=${station.lat},${station.lng}`;

  const makeStationMarker = (station) => {
    const marker = L.marker([station.lat, station.lng], {
      title: station.name,
      icon: L.divIcon({
        className: `charging-map-marker charging-map-marker-${station.category}`,
        html: "<span></span>",
        iconSize: [20, 20],
        iconAnchor: [10, 10]
      })
    });
    const popup = document.createElement("div");
    const title = document.createElement("strong");
    title.textContent = station.name;
    const category = document.createElement("p");
    category.textContent = getCategoryLabel(station.category);
    const details = document.createElement("p");
    const detailParts = [];
    if (station.powerKw) detailParts.push(`${station.powerKw} kW`);
    if (station.connectors.length) detailParts.push(station.connectors.join(", "));
    if (station.operator) detailParts.push(station.operator);
    details.textContent = detailParts.length ? detailParts.join(" · ") : "Power and connector details not listed";
    const distance = document.createElement("small");
    distance.textContent = formatDistance(station.distanceKm);
    const directions = document.createElement("a");
    directions.href = getDirectionsUrl(station);
    directions.target = "_blank";
    directions.rel = "noopener noreferrer";
    directions.textContent = "Get directions ↗";
    popup.append(title, category, details, distance, directions);
    marker.bindPopup(popup);
    return marker;
  };

  const renderChargingResults = () => {
    if (!chargingLayer) return [];
    const activeCategories = new Set(
      chargingFilters.filter((filter) => filter.checked).map((filter) => filter.value)
    );
    const visibleStations = chargingStations
      .filter((station) => activeCategories.has(station.category))
      .sort((left, right) => left.distanceKm - right.distanceKm);

    chargingLayer.clearLayers();
    chargingResultsList.replaceChildren();

    if (!visibleStations.length) {
      const empty = document.createElement("p");
      empty.className = "road-feedback-empty";
      empty.textContent = chargingStations.length
        ? "No spots match the selected charger filters."
        : "No mapped charging spots found in this search radius. Try a larger radius or another location.";
      chargingResultsList.appendChild(empty);
      chargingResultsCount.textContent = chargingStations.length
        ? `0 shown · ${chargingStations.length} found`
        : "No spots found";
      return visibleStations;
    }

    const markerById = new Map();
    visibleStations.forEach((station) => {
      const marker = makeStationMarker(station).addTo(chargingLayer);
      markerById.set(station.id, marker);
    });

    const resultLimit = 12;
    visibleStations.slice(0, resultLimit).forEach((station) => {
      const item = document.createElement("article");
      item.className = "nearby-charging-card";
      const details = document.createElement("div");
      const title = document.createElement("strong");
      title.textContent = station.name;
      const meta = document.createElement("p");
      const metaParts = [getCategoryLabel(station.category), formatDistance(station.distanceKm)];
      if (station.powerKw) metaParts.splice(1, 0, `${station.powerKw} kW`);
      meta.textContent = metaParts.join(" · ");
      const operator = document.createElement("small");
      operator.textContent = station.operator || (station.connectors.length
        ? station.connectors.join(", ")
        : "Connector details unavailable");
      details.append(title, meta, operator);
      const actions = document.createElement("div");
      actions.className = "nearby-charging-actions";
      const viewButton = document.createElement("button");
      viewButton.type = "button";
      viewButton.className = "button button-secondary";
      viewButton.textContent = "View";
      viewButton.addEventListener("click", () => {
        const marker = markerById.get(station.id);
        const showMarker = () => {
          map.setView([station.lat, station.lng], 17);
          if (marker) marker.openPopup();
        };
        if (chargingLayer.zoomToShowLayer && marker) {
          chargingLayer.zoomToShowLayer(marker, showMarker);
        } else {
          showMarker();
        }
      });
      const directions = document.createElement("a");
      directions.className = "button button-primary";
      directions.href = getDirectionsUrl(station);
      directions.target = "_blank";
      directions.rel = "noopener noreferrer";
      directions.textContent = "Directions ↗";
      actions.append(viewButton, directions);
      item.append(details, actions);
      chargingResultsList.appendChild(item);
    });

    if (visibleStations.length > resultLimit) {
      const remainder = document.createElement("p");
      remainder.className = "nearby-charging-more";
      remainder.textContent = `Showing the nearest ${resultLimit} of ${visibleStations.length} spots. Use the map to explore the rest.`;
      chargingResultsList.appendChild(remainder);
    }
    chargingResultsCount.textContent =
      `${visibleStations.length} shown · ${chargingStations.length} found in ${Number(searchRadiusInput.value) / 1000} km`;
    return visibleStations;
  };

  const findNearbyStations = async (center, label) => {
    const searchId = ++chargingSearchId;
    const radius = Number(searchRadiusInput.value);
    const wait = Math.max(0, 2000 - (Date.now() - lastChargingSearchTime));
    if (wait) await new Promise((resolve) => setTimeout(resolve, wait));
    lastChargingSearchTime = Date.now();

    const query = `[out:json][timeout:25];(node(around:${radius},${center.lat},${center.lng})["amenity"="charging_station"];way(around:${radius},${center.lat},${center.lng})["amenity"="charging_station"];relation(around:${radius},${center.lat},${center.lng})["amenity"="charging_station"];node(around:${radius},${center.lat},${center.lng})["amenity"="battery_swapping_station"];way(around:${radius},${center.lat},${center.lng})["amenity"="battery_swapping_station"];relation(around:${radius},${center.lat},${center.lng})["amenity"="battery_swapping_station"];);out center tags;`;

    setMapStatus(`Searching for charging spots near ${label}…`);
    chargingResultsCount.textContent = "Searching…";
    try {
      const response = await fetch(OVERPASS_URL, {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded;charset=UTF-8" },
        body: new URLSearchParams({ data: query })
      });
      if (!response.ok) throw new Error(`Charging search returned HTTP ${response.status}.`);
      const data = await response.json();
      if (searchId !== chargingSearchId) return;
      if (!Array.isArray(data.elements)) throw new Error("Charging search returned an invalid response.");

      chargingStations = [...new Map(data.elements
        .map((element) => parseChargingStation(element, center))
        .filter(Boolean)
        .map((station) => [station.id, station])).values()]
        .sort((left, right) => left.distanceKm - right.distanceKm);
      const visibleStations = renderChargingResults();

      if (visibleStations.length) {
        const nearest = visibleStations[0];
        setMapStatus(
          `${visibleStations.length} mapped charging spot${visibleStations.length === 1 ? "" : "s"} near ${label}. Nearest: ${nearest.name}, ${formatDistance(nearest.distanceKm)}.`
        );
        const bounds = L.latLngBounds(visibleStations.map((station) => [station.lat, station.lng]));
        bounds.extend([center.lat, center.lng]);
        map.fitBounds(bounds.pad(0.15), { maxZoom: 14 });
      } else if (chargingStations.length) {
        setMapStatus("Charging spots were found, but all types are filtered out. Select a charger type to show them.");
        map.setView([center.lat, center.lng], 13);
      } else {
        setMapStatus(`No mapped charging spots found within ${radius / 1000} km of ${label}. Try a larger radius.`);
        map.setView([center.lat, center.lng], 13);
      }
    } catch (error) {
      if (searchId !== chargingSearchId) return;
      setMapStatus(`Could not load nearby charging spots: ${error.message}. Check your internet connection and try again.`, true);
      chargingResultsCount.textContent = "Search failed";
      chargingResultsList.replaceChildren();
      const message = document.createElement("p");
      message.className = "road-feedback-empty";
      message.textContent = "Charging spots could not be loaded. Please retry in a moment.";
      chargingResultsList.appendChild(message);
    }
  };

  const showSearchCenter = (location, label) => {
    currentSearchCenter = { lat: location.lat, lng: location.lng };
    currentSearchLabel = label;
    if (searchMarker) searchMarker.remove();
    if (searchArea) searchArea.remove();
    searchMarker = L.marker([location.lat, location.lng]).addTo(map);
    searchMarker.bindPopup(document.createTextNode(label));
    searchArea = L.circle([location.lat, location.lng], {
      radius: Number(searchRadiusInput.value),
      color: "#4285f4",
      weight: 1,
      dashArray: "5 5",
      fillColor: "#4285f4",
      fillOpacity: 0.06
    }).addTo(map);
    map.setView([location.lat, location.lng], 12);
  };

  const searchNearbyFromInput = async () => {
    const query = addressInput.value.trim();
    if (!query) {
      setMapStatus("Enter an Indian city, area, pincode, or latitude, longitude.", true);
      addressInput.focus();
      return;
    }

    setMapStatus("Finding your search location…");
    try {
      const location = searchCoordinates(query) ||
        await searchPlace(/\bindia\b/i.test(query) ? query : `${query}, India`);
      if (!location) {
        setMapStatus("No matching location found. Try a fuller Indian address or coordinates.", true);
        return;
      }
      const label = location.label || `${location.lat.toFixed(5)}, ${location.lng.toFixed(5)}`;
      showSearchCenter(location, label);
      await findNearbyStations(location, label);
    } catch (error) {
      setMapStatus(`Location search failed: ${error.message}. You can also search by latitude, longitude.`, true);
    }
  };

  reports = readReports();
  renderReports();

  feedbackForm.addEventListener("submit", (event) => {
    event.preventDefault();
    if (!selectedLocation) {
      setFeedbackStatus("Choose a location on the map or use your current location.", true);
      return;
    }

    const formData = new FormData(feedbackForm);
    const report = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2)}`,
      partner: String(formData.get("partner")).trim(),
      condition: String(formData.get("condition")),
      severity: String(formData.get("severity")),
      details: String(formData.get("details")).trim(),
      location: selectedLocation,
      reportedAt: new Date().toISOString()
    };

    reports.unshift(report);
    if (!saveReports()) {
      reports.shift();
      return;
    }

    createFeedbackMarker(report);
    renderReports();
    feedbackForm.reset();
    selectedLocation = null;
    if (draftMarker) {
      draftMarker.remove();
      draftMarker = null;
    }
    setFeedbackLocation("Click the map to pin another road location, or use your current location.");
    setFeedbackStatus("Road report saved in this browser.");
  });

  currentLocationButton.addEventListener("click", () => {
    if (!navigator.geolocation) {
      setFeedbackStatus("This browser does not support location access.", true);
      return;
    }

    setFeedbackStatus("Requesting your location...");
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => setDraftLocation({ lat: coords.latitude, lng: coords.longitude }),
      (error) => setFeedbackStatus(`Could not get your location: ${error.message}`, true),
      { enableHighAccuracy: true, timeout: 10000 }
    );
  });

  nearbyLocationButton.addEventListener("click", () => {
    if (!navigator.geolocation) {
      setMapStatus("This browser does not support location access.", true);
      return;
    }

    setMapStatus("Requesting your location…");
    navigator.geolocation.getCurrentPosition(
      async ({ coords }) => {
        const location = { lat: coords.latitude, lng: coords.longitude };
        const label = "your current location";
        addressInput.value = `${location.lat.toFixed(5)}, ${location.lng.toFixed(5)}`;
        showSearchCenter(location, label);
        await findNearbyStations(location, label);
      },
      (error) => setMapStatus(`Could not get your location: ${error.message}`, true),
      { enableHighAccuracy: true, timeout: 10000 }
    );
  });

  if (!window.L) {
    setMapStatus("The map library did not load. Check your internet connection and reload.", true);
    return;
  }

  const placeholder = mapElement.querySelector(".station-map-placeholder");
  if (placeholder) placeholder.remove();

  map = L.map(mapElement, {
    zoomControl: false,
    scrollWheelZoom: true,
    doubleClickZoom: true,
    zoomSnap: 0.5,
    maxZoom: 19
  })
    .setView([defaultMapCenter.lat, defaultMapCenter.lng], 5);
  chargingLayer = typeof L.markerClusterGroup === "function"
    ? L.markerClusterGroup({ maxClusterRadius: 48, showCoverageOnHover: false })
    : L.layerGroup();
  chargingLayer.addTo(map);
  const baseLayer = L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
    subdomains: "abc",
    maxZoom: 19,
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>'
  });
  baseLayer.on("load", () => {
    if (tilesReady) return;
    tilesReady = true;
    setMapStatus("India map ready. Search a city, pincode, or use Near me to find charging spots.");
  });
  baseLayer.on("tileerror", () => setMapStatus("Some map tiles could not load. Check your internet connection.", true));
  baseLayer.addTo(map);
  L.control.zoom({ position: "bottomright" }).addTo(map);
  L.control.scale({ imperial: false }).addTo(map);

  chargingFilters.forEach((filter) => {
    filter.addEventListener("change", () => {
      renderChargingResults();
      if (chargingStations.length) {
        setMapStatus("Charger filters updated. Select a spot from the nearby list or map.");
      }
    });
  });
  searchRadiusInput.addEventListener("change", () => {
    if (!currentSearchCenter) return;
    showSearchCenter(currentSearchCenter, currentSearchLabel);
    findNearbyStations(currentSearchCenter, currentSearchLabel);
  });

  reports.forEach(createFeedbackMarker);
  map.on("click", (event) => {
    setDraftLocation({ lat: event.latlng.lat, lng: event.latlng.lng });
  });

  searchForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    await searchNearbyFromInput();
  });
})();
