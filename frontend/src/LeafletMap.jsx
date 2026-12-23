import { useEffect, useRef } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';

const DEFAULT_CENTER = [28.5616, 77.2801]; // Jamia Millia Islamia / New Delhi area

function createPinIcon(variant) {
  return L.divIcon({
    className: 'waitless-map-pin-wrapper',
    html: '<span class="waitless-map-pin ' + variant + '"></span>',
    iconSize: [22, 22],
    iconAnchor: [11, 11],
    popupAnchor: [0, -12],
  });
}

function escapeHtml(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

export function DiscoveryMap({
  services,
  userLocation,
  getQueueStats,
  formatWait,
  formatDistance,
  onSelectService,
}) {
  const containerRef = useRef(null);
  const mapRef = useRef(null);
  const layerGroupRef = useRef(null);
  const lastBoundsKeyRef = useRef('');

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return undefined;

    const map = L.map(containerRef.current, {
      center: DEFAULT_CENTER,
      zoom: 13,
      scrollWheelZoom: false,
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 19,
    }).addTo(map);

    const layerGroup = L.layerGroup().addTo(map);
    mapRef.current = map;
    layerGroupRef.current = layerGroup;

    return () => {
      map.remove();
      mapRef.current = null;
      layerGroupRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    const layerGroup = layerGroupRef.current;
    if (!map || !layerGroup) return;

    layerGroup.clearLayers();
    const bounds = [];

    if (userLocation) {
      const userPos = [userLocation.latitude, userLocation.longitude];
      bounds.push(userPos);
      L.marker(userPos, { icon: createPinIcon('user') })
        .bindPopup('<strong>Your location</strong><br/>' + escapeHtml(userLocation.label || 'Detected location'))
        .addTo(layerGroup);
    }

    services.forEach((service) => {
      if (service.latitude == null || service.longitude == null) return;
      const position = [Number(service.latitude), Number(service.longitude)];
      if (!Number.isFinite(position[0]) || !Number.isFinite(position[1])) return;
      bounds.push(position);

      const isFaculty = /faculty|professor|teacher|cabin|mentor|office/i.test(service.category || '');
      const queue = getQueueStats(service);
      const variant = service.openNow !== true
        ? 'closed'
        : !isFaculty && queue && queue.people > 0
          ? 'busy'
          : 'open';

      const statusLabel = isFaculty
        ? (service.openNow === true ? 'In cabin' : 'Not in cabin')
        : service.openNow === true
          ? (queue ? (queue.people === 0 ? 'No queue' : queue.people + ' in queue') : 'Open now')
          : 'Closed now';
      const detailLabel = isFaculty
        ? (service.offerMessage || (service.openNow === true ? 'Available at desk' : 'Currently away'))
        : (service.openNow === true ? formatWait(service.waitingTimeMinutes) : 'Closed');
      const distLabel = service.distanceKm != null ? ' · ' + formatDistance(service.distanceKm) : '';
      const institutionPrefix = service.institutionName ? service.institutionName + ' · ' : '';

      const popupContent = document.createElement('div');
      popupContent.className = 'waitless-map-popup';
      popupContent.innerHTML =
        '<strong>' + escapeHtml(service.name) + '</strong>' +
        '<span>' + escapeHtml(service.category) + ' · ' + escapeHtml(institutionPrefix + service.location) + escapeHtml(distLabel) + '</span>' +
        '<span class="popup-status">' + escapeHtml(statusLabel) + ' · ' + escapeHtml(detailLabel) + '</span>';

      if (onSelectService) {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'waitless-map-popup-btn';
        button.textContent = 'View details';
        button.addEventListener('click', () => onSelectService(service.id));
        popupContent.appendChild(button);
      }

      L.marker(position, { icon: createPinIcon(variant) })
        .bindPopup(popupContent)
        .addTo(layerGroup);
    });

    const boundsKey = JSON.stringify(bounds);
    if (boundsKey !== lastBoundsKeyRef.current) {
      lastBoundsKeyRef.current = boundsKey;
      if (bounds.length === 1) {
        map.setView(bounds[0], 14);
      } else if (bounds.length > 1) {
        map.fitBounds(bounds, { padding: [36, 36], maxZoom: 15 });
      }
    }
  }, [services, userLocation, getQueueStats, formatWait, formatDistance, onSelectService]);

  return <div className="waitless-leaflet-map" ref={containerRef} aria-label="OpenStreetMap view of nearby businesses" />;
}

export function LocationPickerMap({ latitude, longitude, onPick }) {
  const containerRef = useRef(null);
  const mapRef = useRef(null);
  const markerRef = useRef(null);
  const onPickRef = useRef(onPick);

  useEffect(() => {
    onPickRef.current = onPick;
  }, [onPick]);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return undefined;

    const map = L.map(containerRef.current, {
      center: DEFAULT_CENTER,
      zoom: 12,
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 19,
    }).addTo(map);

    map.on('click', (event) => {
      onPickRef.current(
        Number(event.latlng.lat.toFixed(6)),
        Number(event.latlng.lng.toFixed(6))
      );
    });

    mapRef.current = map;
    return () => {
      map.remove();
      mapRef.current = null;
      markerRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const hasCoords = latitude != null && longitude != null && latitude !== '' && longitude !== ''
      && Number.isFinite(Number(latitude)) && Number.isFinite(Number(longitude));

    if (!hasCoords) {
      if (markerRef.current) {
        markerRef.current.remove();
        markerRef.current = null;
      }
      return;
    }

    const position = [Number(latitude), Number(longitude)];
    if (!markerRef.current) {
      markerRef.current = L.marker(position, { icon: createPinIcon('open') }).addTo(map);
    } else {
      markerRef.current.setLatLng(position);
    }
    map.setView(position, Math.max(map.getZoom(), 14));
  }, [latitude, longitude]);

  return <div className="waitless-picker-map" ref={containerRef} aria-label="Click on the map to set business location" />;
}
