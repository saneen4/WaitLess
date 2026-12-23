import { useCallback, useEffect, useRef, useState } from 'react';
import './App.css';
import { DiscoveryMap, LocationPickerMap } from './LeafletMap.jsx';

const API_BASE = (import.meta.env.VITE_API_BASE_URL ?? 'http://localhost:8080').replace(/\/+$/, '');
const API_URL = API_BASE + '/api/services';
const AUTH_URL = API_BASE + '/api/auth';

async function readError(response, fallback) {
  const body = await response.json().catch(() => ({}));
  return body.detail || body.message || fallback;
}

function isGoogleMapsUrl(value) {
  try {
    const parsed = new URL(value);
    const host = parsed.hostname.toLowerCase();
    const allowedHost = host === 'maps.app.goo.gl' || host === 'goo.gl'
      || host === 'maps.google.com' || host === 'google.com'
      || host.endsWith('.google.com') || host === 'google.co.in'
      || host.endsWith('.google.co.in');
    return parsed.protocol === 'https:' && allowedHost;
  } catch {
    return false;
  }
}

function haversineDistanceKm(lat1, lon1, lat2, lon2) {
  const toRad = (deg) => (deg * Math.PI) / 180;
  const earthRadiusKm = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2)
    + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  return earthRadiusKm * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function formatDistance(km) {
  if (km == null || !Number.isFinite(km)) return 'Distance unavailable';
  if (km < 1) return Math.round(km * 1000) + ' m away';
  return km.toFixed(1) + ' km away';
}

function formatBarberCount(count) {
  const value = Math.max(0, Number(count || 0));
  return value <= 1 ? value + ' barber' : value + ' barbers';
}

function extractCoordsFromMapsUrl(value) {
  if (!value) return null;
  const atMatch = value.match(/@(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/);
  if (atMatch) {
    return { latitude: Number(atMatch[1]), longitude: Number(atMatch[2]) };
  }
  const queryMatch = value.match(/[?&](?:q|ll)=(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/);
  if (queryMatch) {
    return { latitude: Number(queryMatch[1]), longitude: Number(queryMatch[2]) };
  }
  return null;
}

const DEMO_AREAS = [
  { id: 'okhla', label: 'Jamia Nagar / Okhla', latitude: 28.5616, longitude: 77.2801 },
  { id: 'cp', label: 'Connaught Place, Delhi', latitude: 28.6315, longitude: 77.2167 },
  { id: 'noida18', label: 'Noida Sector 18', latitude: 28.5706, longitude: 77.3261 },
];

function LocationPinIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M20 10c0 5-8 12-8 12S4 15 4 10a8 8 0 1 1 16 0Z" />
      <circle cx="12" cy="10" r="2.5" />
    </svg>
  );
}

function QueuePersonSvg() {
  return (
    <svg className="graphical-svg" viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="12" cy="7.5" r="3.5" />
      <path d="M5.5 19.5c0-3.3 2.9-5.5 6.5-5.5s6.5 2.2 6.5 5.5" />
    </svg>
  );
}

function QueueLineIcon() {
  return (
    <svg className="graphical-svg" viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="9" cy="8" r="3" />
      <path d="M3.5 19c0-2.9 2.5-4.8 5.5-4.8s5.5 1.9 5.5 4.8" />
      <circle cx="16.5" cy="9" r="2.3" />
      <path d="M15.2 14.4c2.5.4 4.8 2 4.8 4.6" />
    </svg>
  );
}

function DoctorSvg() {
  return (
    <svg className="graphical-svg" viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="12" cy="7" r="3.2" />
      <path d="M5.5 20c0-3.2 2.9-5.4 6.5-5.4s6.5 2.2 6.5 5.4" />
      <path d="M9.5 14.8v2.2a2.5 2.5 0 0 0 5 0v-2.2" />
      <path d="M17.5 11.5v3m-1.5-1.5h3" />
    </svg>
  );
}

function BarberStationSvg() {
  return (
    <svg className="graphical-svg" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M7 5h10v6a3 3 0 0 1-3 3h-4a3 3 0 0 1-3-3V5Z" />
      <path d="M6 10h2M16 10h2M12 14v5M8.5 19h7" />
    </svg>
  );
}

function ClockWaitSvg() {
  return (
    <svg className="graphical-svg" viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 7.5V12l3 2" />
    </svg>
  );
}

function CheckCircleSvg() {
  return (
    <svg className="graphical-svg" viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="12" cy="12" r="8.5" />
      <path d="m8.7 12.2 2.2 2.3 4.5-4.8" />
    </svg>
  );
}

function TableDiningSvg() {
  return (
    <svg className="graphical-svg" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M4 10h16M6 10v8M18 10v8M9 10l-1-4M15 10l1-4" />
    </svg>
  );
}

function ChairSeatSvg() {
  return (
    <svg className="graphical-svg" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M7 5v7h10V5M7 12v7M17 12v7M7 15h10" />
    </svg>
  );
}

function GoogleMapsLinkModal({
  value,
  latitude,
  longitude,
  onChange,
  onCoordsChange,
  onSave,
  onClose,
  saving = false,
  title = 'Set business map location',
}) {
  const [detecting, setDetecting] = useState(false);

  function useCurrentDeviceLocation() {
    if (!navigator.geolocation) return;
    setDetecting(true);
    navigator.geolocation.getCurrentPosition(
      (position) => {
        onCoordsChange(
          Number(position.coords.latitude.toFixed(6)),
          Number(position.coords.longitude.toFixed(6))
        );
        setDetecting(false);
      },
      () => setDetecting(false),
      { enableHighAccuracy: true, timeout: 8000 }
    );
  }

  return (
    <div className="maps-link-modal-backdrop" onClick={onClose}>
      <section className="maps-link-modal maps-picker-modal" role="dialog" aria-modal="true"
        aria-labelledby="maps-link-modal-title" onClick={(event) => event.stopPropagation()}>
        <span className="maps-link-modal-icon" aria-hidden="true"><LocationPinIcon /></span>
        <h3 id="maps-link-modal-title">{title}</h3>
        <p>Click on the OpenStreetMap below to drop your pin (used for nearby distance), and optionally add a Google Maps share link.</p>
        <LocationPickerMap
          latitude={latitude}
          longitude={longitude}
          onPick={(lat, lng) => onCoordsChange(lat, lng)}
        />
        <div className="maps-coords-toolbar">
          <button className="secondary-button" type="button" disabled={detecting} onClick={useCurrentDeviceLocation}>
            {detecting ? 'Detecting…' : 'Use current GPS location'}
          </button>
          {(latitude !== '' && latitude != null) && (
            <button className="text-button" type="button" onClick={() => onCoordsChange('', '')}>
              Clear pin
            </button>
          )}
        </div>
        <div className="maps-coords-inputs">
          <label>Latitude
            <input type="number" step="any" min="-90" max="90" value={latitude ?? ''}
              placeholder="28.5616"
              onChange={(event) => onCoordsChange(event.target.value, longitude ?? '')} />
          </label>
          <label>Longitude
            <input type="number" step="any" min="-180" max="180" value={longitude ?? ''}
              placeholder="77.2801"
              onChange={(event) => onCoordsChange(latitude ?? '', event.target.value)} />
          </label>
        </div>
        <label>Google Maps link (optional)
          <input type="url" value={value} onChange={(event) => {
            const nextUrl = event.target.value;
            onChange(nextUrl);
            const parsed = extractCoordsFromMapsUrl(nextUrl);
            if (parsed && (latitude === '' || latitude == null)) {
              onCoordsChange(parsed.latitude, parsed.longitude);
            }
          }} placeholder="https://maps.app.goo.gl/…" />
        </label>
        <div className="maps-link-modal-actions">
          <button className="secondary-button" type="button" onClick={onClose}>Cancel</button>
          <button className="primary-button" type="button" disabled={saving} onClick={onSave}>
            {saving ? 'Saving…' : 'Save location'}
          </button>
        </div>
      </section>
    </div>
  );
}

function PasswordVisibilityButton({ visible, fieldName, onClick }) {
  return (
    <button
      className="password-visibility-button"
      type="button"
      onClick={onClick}
      aria-label={(visible ? 'Hide ' : 'Show ') + fieldName}
      title={(visible ? 'Hide ' : 'Show ') + fieldName}
    >
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z" />
        <circle cx="12" cy="12" r="3" />
        {visible && <path d="m4 4 16 16" />}
      </svg>
    </button>
  );
}

const emptyFacility = (categoryId) => ({
  label: categoryId === 'restaurant' ? 'tables' : categoryId === 'clinic' ? 'doctors' : categoryId === 'barber' ? 'barbers' : '',
  capacityPerUnit: categoryId === 'restaurant' ? 4 : 1,
  totalUnits: 1,
  availableUnits: 1,
  canCombine: false,
});
const emptyQueueGroup = () => ({ partySize: 2, groupCount: 0 });
const emptyForm = () => ({
  name: '',
  category: '',
  institutionName: '',
  location: '',
  latitude: '',
  longitude: '',
  mapsUrl: '',
  offerMessage: '',
  waitingTimeMinutes: 0,
  doctorCount: 0,
  openNow: true,
  facilities: [emptyFacility()],
  queueGroups: [emptyQueueGroup()],
});

const SERVICE_CATEGORIES = [
  { id: 'restaurant', label: 'Restaurants', icon: '🍽️' },
  { id: 'clinic', label: 'Clinics', icon: '✚' },
  { id: 'barber', label: 'Barber Shops', icon: '✂️' },
  { id: 'faculty', label: 'Faculty Cabins', icon: '🎓' },
];

const FACULTY_NOTE_PRESETS = [
  'Available at desk for discussions',
  'In a meeting, back soon',
  'In class, check back later',
  'Not on campus today',
];

function providerCategoryName(categoryId) {
  if (categoryId === 'restaurant') return 'Restaurant';
  if (categoryId === 'clinic') return 'Clinic';
  if (categoryId === 'faculty') return 'Faculty Cabin';
  return 'Barber Shop';
}

function createProviderForm(categoryId) {
  return {
    name: '',
    category: providerCategoryName(categoryId),
    institutionName: '',
    location: '',
    latitude: '',
    longitude: '',
    mapsUrl: '',
    offerMessage: '',
    waitingTimeMinutes: categoryId === 'faculty' || categoryId === 'clinic' || categoryId === 'barber' ? null : 0,
    doctorCount: null,
    openNow: categoryId === 'clinic' || categoryId === 'barber' ? null : true,
    facilities: categoryId === 'faculty' || categoryId === 'clinic'
      ? []
      : [emptyFacility(categoryId)],
    queueGroups: categoryId === 'restaurant' || categoryId === 'faculty' || categoryId === 'clinic'
      ? []
      : [{ partySize: 1, groupCount: 0 }],
  };
}
function categoryGroup(category) {
  const value = (category || '').trim().toLowerCase();
  if (/restaurant|dining|cafe|food/.test(value)) return 'restaurant';
  if (/clinic|medical|doctor|health|hospital/.test(value)) return 'clinic';
  if (/barber|salon|saloon|hair/.test(value)) return 'barber';
  if (/faculty|professor|teacher|cabin|mentor|office/.test(value)) return 'faculty';
  return '';
}

function getServiceCategories() {
  return SERVICE_CATEGORIES;
}

function matchesCategory(service, categoryId) {
  return categoryGroup(service.category) === categoryId;
}
function formatWait(minutes) {
  if (minutes == null) return 'Wait not reported';
  if (Number(minutes) === 0) return 'No wait reported';
  return String(minutes) + ' min estimated';
}

function getUpdateFreshness(updatedAt, now) {
  const timestamp = updatedAt ? new Date(updatedAt).getTime() : Number.NaN;
  if (!Number.isFinite(timestamp)) return { label: 'Update time unavailable', stale: true };

  const age = Math.max(0, now - timestamp);
  const minutes = Math.floor(age / 60000);
  let label;
  if (age < 60000) label = 'Updated just now';
  else if (minutes < 60) label = 'Updated ' + minutes + (minutes === 1 ? ' minute ago' : ' minutes ago');
  else {
    const hours = Math.floor(minutes / 60);
    if (hours < 24) label = 'Updated ' + hours + (hours === 1 ? ' hour ago' : ' hours ago');
    else {
      const days = Math.floor(hours / 24);
      label = 'Updated ' + days + (days === 1 ? ' day ago' : ' days ago');
    }
  }

  return { label, stale: age >= 15 * 60 * 1000 };
}

function plural(value, singular, pluralForm) {
  return String(value) + ' ' + (Number(value) === 1 ? singular : (pluralForm || singular + 's'));
}

function getDirectionsUrl(service) {
  if (service.mapsUrl) return service.mapsUrl;
  if (service.latitude != null && service.longitude != null) {
    return 'https://www.google.com/maps/search/?api=1&query=' + service.latitude + ',' + service.longitude;
  }
  const query = [service.name, service.institutionName, service.location].filter(Boolean).join(', ').trim();
  return query ? 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(query) : '';
}

function getQueueStats(service) {
  const groups = (service.queueGroups || []).filter((group) => !group.status || group.status === 'WAITING');
  if (groups.length === 0) {
    return ['restaurant', 'clinic'].includes(categoryGroup(service.category))
      ? { people: 0, groups: 0 }
      : null;
  }
  return groups.reduce((totals, group) => ({
    people: totals.people + Number(group.partySize || 0) * Number(group.groupCount || 0),
    groups: totals.groups + Number(group.groupCount || 0),
  }), { people: 0, groups: 0 });
}

function getRestaurantFamilies(queueGroups) {
  return (queueGroups || []).filter((group) => !group.status || group.status === 'WAITING').flatMap((group) =>
    Array.from({ length: Math.max(0, Number(group.groupCount || 0)) }, (_, index) => ({
      key: String(group.id ?? 'family') + '-' + index,
      entryId: group.id,
      partySize: Number(group.partySize || 0),
      name: group.name || '',
    }))
  );
}

function nextRestaurantTableLabel(facilities) {
  const existing = new Set((facilities || []).map((facility) => String(facility.label || '').trim().toLowerCase()));
  let tableNumber = 1;
  while (existing.has(('table ' + tableNumber).toLowerCase())) tableNumber += 1;
  return 'Table ' + tableNumber;
}

function RestaurantQueueDisplay({ queueGroups }) {
  const families = getRestaurantFamilies(queueGroups);
  const totalPeople = families.reduce((sum, family) => sum + Number(family.partySize || 0), 0);
  const isEmpty = families.length === 0;
  return (
    <section className="restaurant-queue-display" aria-label="Groups currently in queue">
      <div className="graphical-status-header">
        <span className="graphical-status-title">
          {isEmpty ? <CheckCircleSvg /> : <QueueLineIcon />}
          <strong>Groups in queue</strong>
        </span>
        <span className={'graphical-pill ' + (isEmpty ? 'green' : 'amber')}>
          {isEmpty ? 'No wait line' : plural(totalPeople, 'person') + ' · ' + plural(families.length, 'group')}
        </span>
      </div>
      {isEmpty ? (
        <p className="restaurant-queue-empty">No groups currently in queue — walk right in.</p>
      ) : (
        <div className="restaurant-family-list">
          {families.map((family, index) => (
            <div className="restaurant-family" key={family.key} aria-label={'Group ' + (index + 1) + ', ' + plural(family.partySize, 'member')}>
              <span className="restaurant-family-label">Group {index + 1}</span>
              <span className="restaurant-family-people">
                {Array.from({ length: Math.min(family.partySize, 8) }, (_, memberIndex) => (
                  <span className="restaurant-person-badge" key={memberIndex}>
                    <QueuePersonSvg />
                  </span>
                ))}
                {family.partySize > 8 && <small>+{family.partySize - 8}</small>}
              </span>
              <span className="restaurant-family-size">{plural(family.partySize, 'person')}</span>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

function RestaurantCustomerOverview({
  service,
  restaurantTableTiles,
  vacantRestaurantTableCount,
  restaurantSeats,
}) {
  const hasTables = restaurantTableTiles.length > 0;
  return (
    <>
      <div className="restaurant-kpi-grid" aria-label="Restaurant quick availability summary">
        <div className={'restaurant-kpi-card ' + (hasTables && vacantRestaurantTableCount > 0 ? 'open' : 'busy')}>
          <span className="restaurant-kpi-label"><TableDiningSvg /> Tables free</span>
          <strong>{hasTables ? vacantRestaurantTableCount + ' of ' + restaurantTableTiles.length : 'Not reported'}</strong>
          <small>{hasTables ? (vacantRestaurantTableCount > 0 ? 'Ready to seat' : 'Currently full') : 'Ask host desk'}</small>
        </div>
        <div className={'restaurant-kpi-card ' + (restaurantSeats > 0 ? 'open' : 'busy')}>
          <span className="restaurant-kpi-label"><ChairSeatSvg /> Seats available</span>
          <strong>{hasTables ? plural(restaurantSeats, 'seat') : 'Not reported'}</strong>
          <small>{hasTables ? 'Open across tables' : 'Live count pending'}</small>
        </div>
        <div className={'restaurant-kpi-card ' + (service.waitingTimeMinutes === 0 ? 'open' : 'neutral')}>
          <span className="restaurant-kpi-label"><ClockWaitSvg /> Estimated wait</span>
          <strong>{formatWait(service.waitingTimeMinutes)}</strong>
          <small>{service.waitingTimeMinutes != null ? 'Updated by host' : 'Based on queue'}</small>
        </div>
      </div>

      {hasTables ? (
        <>
          <div className="restaurant-table-legend" aria-label="Table status legend">
            <span><i className="vacant-dot" /> Vacant</span>
            <span><i className="occupied-dot" /> Filled</span>
          </div>
          <div className="restaurant-table-map" aria-label="Restaurant table availability">
            {restaurantTableTiles.map((table) => (
              <RestaurantTableDiagram table={table} key={table.key} />
            ))}
          </div>
        </>
      ) : (
        <div className="facility-summary"><span>Table availability not reported</span></div>
      )}

      <RestaurantQueueDisplay queueGroups={service.queueGroups} />
    </>
  );
}

function GraphicalQueueSummary({ queue, singular, pluralWord }) {
  const isEmpty = Boolean(queue && queue.people === 0);
  const label = queue
    ? (isEmpty ? 'Queue is empty' : plural(queue.people, singular, pluralWord) + ' in queue')
    : 'Queue information not reported';
  const visibleCount = queue ? Math.min(queue.people, 12) : 0;
  const overflowCount = queue ? Math.max(0, queue.people - 12) : 0;

  return (
    <div className={'queue-result' + (isEmpty ? ' queue-empty-result' : '')}>
      <div className="graphical-status-header">
        <span className="graphical-status-title">
          {isEmpty ? <CheckCircleSvg /> : <QueueLineIcon />}
          <strong>{label}</strong>
        </span>
        {queue && (
          <span className={'graphical-pill ' + (isEmpty ? 'green' : 'amber')}>
            {isEmpty ? 'No wait line' : 'Waiting line'}
          </span>
        )}
      </div>
      {visibleCount > 0 && (
        <div className="graphical-icon-strip" aria-label={label}>
          {Array.from({ length: visibleCount }, (_, index) => (
            <span
              className="graphical-person-chip"
              key={index}
              title={singular.charAt(0).toUpperCase() + singular.slice(1) + ' ' + (index + 1)}
            >
              <QueuePersonSvg />
            </span>
          ))}
          {overflowCount > 0 && (
            <span className="graphical-overflow-chip">+{overflowCount} more</span>
          )}
        </div>
      )}
    </div>
  );
}

function normalizeDoctorsList(list) {
  return (Array.isArray(list) ? list : [])
    .map((doc) => ({
      name: String(doc?.name ?? '').trim(),
      specialization: String(doc?.specialization ?? '').trim(),
    }))
    .filter((doc) => doc.name || doc.specialization);
}

function GraphicalDoctorsCapacity({ availableDoctors, doctors = [] }) {
  const hasCount = availableDoctors != null;
  const namedDoctors = normalizeDoctorsList(doctors).filter((doc) => doc.name);
  const visibleCount = hasCount ? Math.min(Math.max(0, availableDoctors), 10) : 0;
  const overflowCount = hasCount ? Math.max(0, availableDoctors - 10) : 0;

  return (
    <div className="capacity-result">
      <div className="graphical-status-header">
        <span className="graphical-status-title">
          <DoctorSvg />
          <strong>Available doctors</strong>
        </span>
        <span className={'graphical-pill ' + (availableDoctors === 0 ? 'amber' : 'green')}>
          {hasCount ? plural(availableDoctors, 'doctor') : 'Not reported'}
        </span>
      </div>
      {namedDoctors.length > 0 ? (
        <>
          {hasCount && availableDoctors === 0 && (
            <span className="graphical-empty-note">No doctors currently on duty.</span>
          )}
          <div className="graphical-doctor-roster" aria-label="Clinic doctors">
            {namedDoctors.map((doc, index) => (
              <div className="graphical-doctor-detail-card" key={doc.name + '-' + index}>
                <span className="graphical-doctor-avatar" aria-hidden="true">
                  <DoctorSvg />
                </span>
                <div className="graphical-doctor-detail-text">
                  <strong>{doc.name}</strong>
                  {doc.specialization ? (
                    <small>{doc.specialization}</small>
                  ) : null}
                </div>
              </div>
            ))}
          </div>
        </>
      ) : visibleCount > 0 ? (
        <div className="graphical-icon-strip" aria-label={plural(availableDoctors, 'available doctor')}>
          {Array.from({ length: visibleCount }, (_, index) => (
            <span className="graphical-doctor-chip" key={index}>
              <DoctorSvg />
              <span>Dr. {index + 1}</span>
            </span>
          ))}
          {overflowCount > 0 && (
            <span className="graphical-overflow-chip green">+{overflowCount} more</span>
          )}
        </div>
      ) : hasCount && availableDoctors === 0 ? (
        <span className="graphical-empty-note">No doctors currently on duty.</span>
      ) : null}
    </div>
  );
}

function GraphicalBarberCapacity({ availableBarbers }) {
  const free = Math.max(0, Number(availableBarbers || 0));
  const visibleCount = Math.min(free, 10);
  const overflowCount = Math.max(0, free - 10);

  return (
    <div className="capacity-result">
      <div className="graphical-status-header">
        <span className="graphical-status-title">
          <BarberStationSvg />
          <strong>Available barbers</strong>
        </span>
        <span className={'graphical-pill ' + (free > 0 ? 'green' : 'amber')}>
          {formatBarberCount(free)}
        </span>
      </div>
      {visibleCount > 0 ? (
        <div className="graphical-icon-strip" aria-label={plural(free, 'available barber')}>
          {Array.from({ length: visibleCount }, (_, index) => (
            <span className="graphical-chair-chip free" key={index}>
              <BarberStationSvg />
              <span>Barber {index + 1}</span>
            </span>
          ))}
          {overflowCount > 0 && (
            <span className="graphical-overflow-chip green">+{overflowCount} more</span>
          )}
        </div>
      ) : (
        <span className="graphical-empty-note">No barbers currently available.</span>
      )}
    </div>
  );
}

function BarberCountStepper({
  value,
  min = 0,
  max = 100,
  disabled = false,
  decrementLabel,
  incrementLabel,
  onStep,
  onInputChange,
}) {
  const numericValue = Number(value ?? 0);
  return (
    <div className="barber-queue-stepper">
      <button
        className="secondary-button"
        type="button"
        aria-label={decrementLabel}
        disabled={disabled || numericValue <= min}
        onClick={() => onStep(numericValue - 1)}
      >
        −1
      </button>
      <input
        type="number"
        min={min}
        max={max}
        value={value}
        onChange={(event) => onInputChange(event.target.value)}
      />
      <button
        className="secondary-button"
        type="button"
        aria-label={incrementLabel}
        disabled={disabled || numericValue >= max}
        onClick={() => onStep(numericValue + 1)}
      >
        +1
      </button>
    </div>
  );
}

function WaitEstimatePanel({ service, estimate, loading, publishing, onGenerate, onUse, onPublish }) {
  const kind = categoryGroup(service.category);
  const sourceText = kind === 'restaurant'
    ? 'Estimates a wait time from your current tables, queue, and recent visits.'
    : kind === 'clinic'
      ? 'Estimates a wait time from available doctors, queue, and recent visits.'
      : 'Estimates a wait time from open barbers, queue, and recent updates.';
  const basedOnText = kind === 'restaurant'
    ? 'Based on your current tables, queue, and recent visits.'
    : kind === 'clinic'
      ? 'Based on available doctors, queue, and recent visits.'
      : 'Based on open barbers, queue, and recent updates.';

  return (
    <div className="clinic-ai-estimate">
      <div className="clinic-ai-estimate-heading">
        <div>
          <strong>Suggested wait time</strong>
          <p>{sourceText}</p>
        </div>
        <button className="secondary-button" type="button" disabled={loading || publishing}
          onClick={onGenerate}>
          {loading ? 'Calculating…' : 'Suggest wait time'}
        </button>
      </div>
      {estimate && (
        <div className="clinic-ai-estimate-details">
          <div className="clinic-ai-estimate-result">
            {estimate.suggestedMinutes == null ? (
              <span>Not enough recent visits yet to suggest a time. Enter a wait time manually below.</span>
            ) : (
              <>
                <div>
                  <strong>{estimate.suggestedMinutes} min suggested</strong>
                  <p className="ml-estimate-message">{basedOnText}</p>
                </div>
                {kind === 'restaurant' ? (
                  <div className="restaurant-ai-actions">
                    <button className="secondary-button" type="button" disabled={publishing}
                      onClick={() => onUse(estimate.suggestedMinutes)}>
                      Use in box
                    </button>
                    <button className="primary-button" type="button" disabled={publishing}
                      onClick={() => onPublish(estimate.suggestedMinutes)}>
                      {publishing ? 'Publishing…' : 'Publish now'}
                    </button>
                  </div>
                ) : (
                  <button className="secondary-button" type="button" disabled={publishing}
                    onClick={() => onUse(estimate.suggestedMinutes)}>
                    Use suggestion
                  </button>
                )}
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function getCrowdLevelLabel(queue) {
  const count = queue?.people ?? 0;
  if (count === 0) return { label: 'Quiet / Low crowd', tone: 'open' };
  if (count <= 4) return { label: 'Light crowd', tone: 'open' };
  if (count <= 10) return { label: 'Moderate crowd', tone: 'busy' };
  return { label: 'Busy crowd', tone: 'busy' };
}

function cropMediaToDataUrl(mediaEl, naturalW, naturalH, box, quality = 0.82) {
  if (!mediaEl || !naturalW || !naturalH) return '';
  const sx = Math.max(0, Math.round(box.x * naturalW));
  const sy = Math.max(0, Math.round(box.y * naturalH));
  const sw = Math.max(20, Math.min(naturalW - sx, Math.round(box.w * naturalW)));
  const sh = Math.max(20, Math.min(naturalH - sy, Math.round(box.h * naturalH)));
  const maxOutWidth = 760;
  const scale = sw > maxOutWidth ? maxOutWidth / sw : 1;
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(sw * scale));
  canvas.height = Math.max(1, Math.round(sh * scale));
  const ctx = canvas.getContext('2d');
  ctx.drawImage(mediaEl, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL('image/jpeg', quality);
}

const CCTV_SNAPSHOT_INTERVAL_SECONDS = 5;
const DEFAULT_CCTV_CROP_BOX = { x: 0.1, y: 0.15, w: 0.8, h: 0.7 };

function CctvAutoSnapshotRunner({
  serviceId,
  feed,
  renderHiddenVideo,
  onRegisterVideo,
  onSavePlaybackTime,
  onRestorePlaybackTime,
  onCaptureTick,
  onCountdownTick,
}) {
  const captureRef = useRef(onCaptureTick);
  const countdownTickRef = useRef(onCountdownTick);

  useEffect(() => {
    captureRef.current = onCaptureTick;
    countdownTickRef.current = onCountdownTick;
  }, [onCaptureTick, onCountdownTick]);

  useEffect(() => {
    if (!feed?.autoActive || feed.paused || !feed.videoUrl) return undefined;
    let remaining = CCTV_SNAPSHOT_INTERVAL_SECONDS;
    countdownTickRef.current?.(serviceId, remaining);
    const timer = window.setInterval(() => {
      remaining -= 1;
      if (remaining <= 0) {
        remaining = CCTV_SNAPSHOT_INTERVAL_SECONDS;
        captureRef.current?.(serviceId);
      }
      countdownTickRef.current?.(serviceId, remaining);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [serviceId, feed?.autoActive, feed?.paused, feed?.videoUrl]);

  if (!renderHiddenVideo || !feed?.autoActive || feed.paused || !feed.videoUrl) {
    return null;
  }

  return (
    <video
      ref={(el) => onRegisterVideo(serviceId, el, 'hidden')}
      src={feed.videoUrl}
      autoPlay
      loop
      muted
      playsInline
      onLoadedMetadata={(event) => onRestorePlaybackTime(serviceId, event.currentTarget)}
      onTimeUpdate={(event) => onSavePlaybackTime(serviceId, event.currentTarget.currentTime)}
      style={{
        position: 'fixed',
        bottom: 0,
        right: 0,
        width: '2px',
        height: '2px',
        opacity: 0.01,
        pointerEvents: 'none',
      }}
      aria-hidden="true"
    />
  );
}

function CameraCrowdPanel({
  service,
  feed,
  countdown,
  freshnessClock,
  onLoadVideoFile,
  onClearVideoFeed,
  onCropChange,
  onToggleAutoSnapshots,
  onToggleBlurFaces,
  onCaptureNow,
  onTogglePlayback,
  onRemovePublished,
  onRegisterVideo,
  onSavePlaybackTime,
  onRestorePlaybackTime,
  onVideoLoadedData,
}) {
  const [dragStart, setDragStart] = useState(null);
  const cropStageRef = useRef(null);

  const videoSourceUrl = feed?.videoUrl || '';
  const cropBox = feed?.cropBox || DEFAULT_CCTV_CROP_BOX;
  const videoAutoActive = Boolean(feed?.autoActive);
  const videoPaused = Boolean(feed?.paused);
  const blurFacesEnabled = feed?.blurFaces !== false;
  const lastFacesBlurred = Boolean(feed?.lastFacesBlurred);
  const lastBlurredPeople = feed?.lastBlurredPeople ?? null;
  const publishingView = Boolean(feed?.publishing);
  const panelError = feed?.error || '';
  const videoCountdown = countdown ?? CCTV_SNAPSHOT_INTERVAL_SECONDS;

  function pointerPoint(event) {
    const stage = cropStageRef.current;
    if (!stage) return null;
    const rect = stage.getBoundingClientRect();
    if (!rect.width || !rect.height) return null;
    const x = Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width));
    const y = Math.max(0, Math.min(1, (event.clientY - rect.top) / rect.height));
    return { x, y };
  }

  function handleCropPointerDown(event) {
    const pt = pointerPoint(event);
    if (!pt) return;
    event.currentTarget.setPointerCapture?.(event.pointerId);
    setDragStart(pt);
  }

  function handleCropPointerMove(event) {
    if (!dragStart) return;
    const pt = pointerPoint(event);
    if (!pt) return;
    const x = Math.min(dragStart.x, pt.x);
    const y = Math.min(dragStart.y, pt.y);
    const w = Math.max(0.08, Math.min(1 - x, Math.abs(pt.x - dragStart.x)));
    const h = Math.max(0.08, Math.min(1 - y, Math.abs(pt.y - dragStart.y)));
    onCropChange(service.id, { x, y, w, h });
  }

  function handleCropPointerUp() {
    setDragStart(null);
  }

  const publishedFreshness = service.crowdCameraUpdatedAt
    ? getUpdateFreshness(service.crowdCameraUpdatedAt, freshnessClock).label
    : null;

  return (
    <div className="camera-crowd-panel">
      <div className="camera-crowd-heading">
        <div>
          <strong>Waiting-area CCTV vision</strong>
          <p>Load a CCTV / demo video and select the waiting area. Snapshots update the customer view every {CCTV_SNAPSHOT_INTERVAL_SECONDS} seconds.</p>
        </div>
        <div className="camera-crowd-controls">
          <label className={'primary-button camera-upload-label' + (publishingView ? ' disabled' : '')}>
            Load CCTV Video
            <input
              type="file"
              accept="video/*"
              disabled={publishingView}
              onChange={(event) => {
                const selected = event.target.files?.[0];
                event.target.value = '';
                if (selected) onLoadVideoFile(service, selected);
              }}
            />
          </label>
        </div>
      </div>

      {panelError && <p className="camera-crowd-error" role="alert">{panelError}</p>}

      {videoSourceUrl && (
        <div className="camera-zone-workflow">
          <p className="camera-zone-instruction">
            <strong>Select waiting zone:</strong> Drag on the looping video to cover only the crowd waiting area. A snapshot is published every {CCTV_SNAPSHOT_INTERVAL_SECONDS} seconds.
          </p>
          <div
            ref={cropStageRef}
            className="cctv-crop-stage"
            onPointerDown={handleCropPointerDown}
            onPointerMove={handleCropPointerMove}
            onPointerUp={handleCropPointerUp}
            onPointerCancel={handleCropPointerUp}
          >
            <video
              ref={(el) => onRegisterVideo(service.id, el, 'visible')}
              src={videoSourceUrl}
              autoPlay={!videoPaused}
              loop
              muted
              playsInline
              onLoadedMetadata={(event) => onRestorePlaybackTime(service.id, event.currentTarget)}
              onLoadedData={() => onVideoLoadedData(service.id)}
              onTimeUpdate={(event) => onSavePlaybackTime(service.id, event.currentTarget.currentTime)}
              className="cctv-source-image"
            />
            <div
              className="cctv-crop-box"
              style={{
                left: (cropBox.x * 100) + '%',
                top: (cropBox.y * 100) + '%',
                width: (cropBox.w * 100) + '%',
                height: (cropBox.h * 100) + '%',
              }}
            >
              <span>Selected crowd area</span>
            </div>
          </div>
          <div className="camera-apply-row">
            <button
              className={videoAutoActive ? 'remove-button' : 'primary-button'}
              type="button"
              disabled={publishingView}
              onClick={() => onToggleAutoSnapshots(service.id)}
            >
              {videoAutoActive
                ? 'Stop ' + CCTV_SNAPSHOT_INTERVAL_SECONDS + 's snapshots'
                : 'Start ' + CCTV_SNAPSHOT_INTERVAL_SECONDS + 's snapshots'}
            </button>
            <button
              className="secondary-button"
              type="button"
              disabled={publishingView}
              onClick={() => onCaptureNow(service.id)}
            >
              {publishingView ? 'Publishing…' : 'Capture snapshot now'}
            </button>
            <button className="secondary-button" type="button" onClick={() => onTogglePlayback(service.id)}>
              {videoPaused ? 'Play video' : 'Pause video'}
            </button>
            <button
              className="secondary-button"
              type="button"
              onClick={() => onCropChange(service.id, DEFAULT_CCTV_CROP_BOX)}
            >
              Reset area
            </button>
            <button className="secondary-button" type="button" onClick={() => onClearVideoFeed(service.id)}>
              Close video
            </button>
            <label className="checkbox-label">
              <input
                type="checkbox"
                checked={blurFacesEnabled}
                onChange={() => onToggleBlurFaces(service.id)}
              />
              Blur faces automatically (privacy)
            </label>
            {videoAutoActive && (
              <span className="availability-badge open">
                Auto-updating every {CCTV_SNAPSHOT_INTERVAL_SECONDS}s · Next in {videoPaused ? 'paused' : videoCountdown + 's'}
              </span>
            )}
            {lastFacesBlurred && (
              <span className="availability-badge open">
                {lastBlurredPeople > 0
                  ? 'Privacy: ' + plural(lastBlurredPeople, 'face') + ' blurred'
                  : 'Privacy blur active'}
              </span>
            )}
          </div>
        </div>
      )}

      {service.crowdCameraImage && (
        <div className="camera-published-box">
          <div className="camera-published-meta">
            <span className="availability-badge open">Live waiting-area view shown to customers</span>
            {publishedFreshness && <small>{publishedFreshness}</small>}
          </div>
          <img
            src={service.crowdCameraImage}
            alt={service.name + ' shared waiting area view'}
            className="camera-preview-image"
          />
          <div>
            <button
              className="remove-button"
              type="button"
              disabled={publishingView}
              onClick={() => onRemovePublished(service.id)}
            >
              {publishingView ? 'Removing…' : 'Remove camera view'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

function getAvailableDoctorCount(service) {
  if (service.doctorCount != null) return Number(service.doctorCount);
  const legacyFacilities = service.facilities || [];
  if (legacyFacilities.length === 0) return null;
  return legacyFacilities.reduce((total, facility) => total + Number(facility.availableUnits || 0), 0);
}

function countVacantRestaurantSeats(facilities) {
  return (facilities || []).reduce(
    (sum, facility) => sum
      + (Array.isArray(facility.seatVacant) && facility.seatVacant.length === Number(facility.capacityPerUnit || 0)
        ? facility.seatVacant.filter(Boolean).length
        : Number(facility.availableUnits || 0) * Number(facility.capacityPerUnit || 0)),
    0
  );
}

function getRestaurantTableTiles(facilities) {
  let nextTableNumber = 1;
  return (facilities || []).flatMap((facility, facilityIndex) => {
    const totalUnits = Math.max(0, Number(facility.totalUnits || 0));
    return Array.from({ length: totalUnits }, (_, unitIndex) => {
      const tableNumber = nextTableNumber++;
      return {
        key: String(facility.id ?? facilityIndex) + '-' + unitIndex,
        facility,
        unitIndex,
        label: totalUnits > 1 ? (facility.label || 'Table') + ' ' + (unitIndex + 1) : facility.label || 'Table ' + tableNumber,
        seats: Number(facility.capacityPerUnit || 0),
        vacant: unitIndex < Number(facility.availableUnits || 0),
        seatVacant: Array.isArray(facility.seatVacant) && facility.seatVacant.length === Number(facility.capacityPerUnit || 0)
          ? facility.seatVacant
          : Array(Number(facility.capacityPerUnit || 0)).fill(unitIndex < Number(facility.availableUnits || 0)),
      };
    });
  });
}

function RestaurantTableDiagram({ table, provider = false, busy = false, onSeatToggle, onToggleTable }) {
  const topCount = Math.ceil(table.seatVacant.length / 2);
  const rows = [table.seatVacant.slice(0, topCount), table.seatVacant.slice(topCount)];
  const vacantCount = table.seatVacant.filter(Boolean).length;
  const filledCount = table.seatVacant.length - vacantCount;
  let bottomStart = topCount;
  const renderSeat = (seatIndex) => {
    const vacant = table.seatVacant[seatIndex];
    const label = table.label + ', seat ' + (seatIndex + 1) + ', ' + (vacant ? 'vacant' : 'filled');
    return provider ? (
      <button
        className={'restaurant-seat ' + (vacant ? 'vacant' : 'filled')}
        type="button"
        key={seatIndex}
        disabled={busy || table.facility.totalUnits !== 1}
        onClick={() => onSeatToggle(table, seatIndex)}
        aria-label={label + '. Tap to mark ' + (vacant ? 'filled' : 'vacant')}
        title={'Seat ' + (seatIndex + 1) + ': ' + (vacant ? 'Vacant' : 'Filled')}
      >{seatIndex + 1}</button>
    ) : (
      <span className={'restaurant-seat ' + (vacant ? 'vacant' : 'filled')} key={seatIndex}
        role="img" aria-label={label} title={'Seat ' + (seatIndex + 1) + ': ' + (vacant ? 'Vacant' : 'Filled')}>
        {seatIndex + 1}
      </span>
    );
  };

  return (
    <div className="restaurant-table-diagram" aria-label={table.label + ' seating layout'}>
      <div className="restaurant-seat-row">{rows[0].map((_, index) => renderSeat(index))}</div>
      <div className="restaurant-table-surface">
        <strong>{table.label}</strong>
        <span>{plural(table.seats, 'seat')}</span>
      </div>
      <div className="restaurant-seat-row">
        {rows[1].map(() => {
          const index = bottomStart++;
          return renderSeat(index);
        })}
      </div>
      <small>{vacantCount} vacant · {filledCount} filled</small>
      {provider && table.facility.totalUnits === 1 && onToggleTable && (
        <div className="restaurant-table-quick-actions">
          <button
            className="restaurant-table-pill fill"
            type="button"
            disabled={busy || filledCount === table.seatVacant.length}
            title="Mark all seats at this table filled"
            onClick={() => onToggleTable(table, false)}
          >
            Fill
          </button>
          <button
            className="restaurant-table-pill clear"
            type="button"
            disabled={busy || vacantCount === table.seatVacant.length}
            title="Mark all seats at this table vacant"
            onClick={() => onToggleTable(table, true)}
          >
            Clear
          </button>
        </div>
      )}
    </div>
  );
}

function App() {
  const [services, setServices] = useState([]);
  const [myServices, setMyServices] = useState([]);
  const [providerUser, setProviderUser] = useState(null);
  const [authReady, setAuthReady] = useState(false);
  const [authMode, setAuthMode] = useState('login');
  const [showResetPlaceholder, setShowResetPlaceholder] = useState(false);
  const [authEmail, setAuthEmail] = useState('');
  const [authPassword, setAuthPassword] = useState('');
  const [authConfirmPassword, setAuthConfirmPassword] = useState('');
  const [showAuthPassword, setShowAuthPassword] = useState(false);
  const [showAuthConfirmPassword, setShowAuthConfirmPassword] = useState(false);
  const [accountSettingsOpen, setAccountSettingsOpen] = useState(false);
  const [newAccountEmail, setNewAccountEmail] = useState('');
  const [emailCurrentPassword, setEmailCurrentPassword] = useState('');
  const [passwordCurrentPassword, setPasswordCurrentPassword] = useState('');
  const [newAccountPassword, setNewAccountPassword] = useState('');
  const [confirmAccountPassword, setConfirmAccountPassword] = useState('');
  const [deleteAccountPassword, setDeleteAccountPassword] = useState('');
  const [showEmailCurrentPassword, setShowEmailCurrentPassword] = useState(false);
  const [showPasswordCurrentPassword, setShowPasswordCurrentPassword] = useState(false);
  const [showNewAccountPassword, setShowNewAccountPassword] = useState(false);
  const [showConfirmAccountPassword, setShowConfirmAccountPassword] = useState(false);
  const [showDeleteAccountPassword, setShowDeleteAccountPassword] = useState(false);
  const [accountSettingsSaving, setAccountSettingsSaving] = useState(false);
  const [editingProfileId, setEditingProfileId] = useState(null);
  const [profileSavingId, setProfileSavingId] = useState(null);
  const [csrfToken, setCsrfToken] = useState('');
  const [view, setView] = useState('discover');
  const [providerCategory, setProviderCategory] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('');
  const [selectedListingId, setSelectedListingId] = useState(null);
  const [businessSearch, setBusinessSearch] = useState('');
  const [openOnly, setOpenOnly] = useState(false);
  const [userLocation, setUserLocation] = useState(null);
  const [locatingUser, setLocatingUser] = useState(false);
  const [sortBy, setSortBy] = useState('wait');
  const [showMap, setShowMap] = useState(true);
  const [openStatusSavingId, setOpenStatusSavingId] = useState(null);
  const [serviceAiEstimates, setServiceAiEstimates] = useState({});
  const [providerInsights, setProviderInsights] = useState({});
  const [visitInsights, setVisitInsights] = useState({});
  const [visitInsightsLoadingId, setVisitInsightsLoadingId] = useState(null);
  const [mapsLocationSavingId, setMapsLocationSavingId] = useState(null);
  const [mapsLocationModalServiceId, setMapsLocationModalServiceId] = useState(null);
  const [createMapsLinkModalOpen, setCreateMapsLinkModalOpen] = useState(false);
  const [providerInsightsLoadingId, setProviderInsightsLoadingId] = useState(null);
  const [serviceAiLoadingId, setServiceAiLoadingId] = useState(null);
  const [waitEstimatePublishingId, setWaitEstimatePublishingId] = useState(null);
  const [tableStatusSavingId, setTableStatusSavingId] = useState(null);
  const [barberAvailabilitySavingId, setBarberAvailabilitySavingId] = useState(null);
  const [queueSavingId, setQueueSavingId] = useState(null);
  const [familySizeInputs, setFamilySizeInputs] = useState({});
  const [groupNameInputs, setGroupNameInputs] = useState({});
  const [restaurantTableSavingId, setRestaurantTableSavingId] = useState(null);
  const [newRestaurantTableSeats, setNewRestaurantTableSeats] = useState('4');
  const [restaurantTableModalServiceId, setRestaurantTableModalServiceId] = useState(null);
  const [form, setForm] = useState(emptyForm);
  const [drafts, setDrafts] = useState({});
  const [loading, setLoading] = useState(true);
  const [freshnessClock, setFreshnessClock] = useState(() => Date.now());
  const [cctvFeeds, setCctvFeeds] = useState({});
  const [cctvCountdowns, setCctvCountdowns] = useState({});
  const cctvVideoSlotsRef = useRef({});
  const cctvPlaybackTimeRef = useRef({});
  const cctvFeedsRef = useRef(cctvFeeds);
  const cctvPublishBusyRef = useRef({});
  const cctvAutoStartedUrlRef = useRef({});
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  useEffect(() => {
    cctvFeedsRef.current = cctvFeeds;
  }, [cctvFeeds]);
  const customerCategories = getServiceCategories();
  const categoryServices = selectedCategory
    ? services.filter((service) => matchesCategory(service, selectedCategory))
    : [];
  const normalizedSearch = businessSearch.trim().toLowerCase();
  const visibleServices = categoryServices
    .filter((service) =>
      (service.name + ' ' + (service.institutionName || '') + ' ' + service.location)
        .toLowerCase()
        .includes(normalizedSearch)
        && (!openOnly || service.openNow === true)
    )
    .map((service) => ({
      ...service,
      distanceKm:
        userLocation && service.latitude != null && service.longitude != null
          ? haversineDistanceKm(
              userLocation.latitude,
              userLocation.longitude,
              Number(service.latitude),
              Number(service.longitude)
            )
          : null,
    }))
    .sort((a, b) => {
      if (sortBy === 'distance') {
        const distA = a.distanceKm ?? Number.POSITIVE_INFINITY;
        const distB = b.distanceKm ?? Number.POSITIVE_INFINITY;
        if (distA !== distB) return distA - distB;
      } else if (sortBy === 'queue') {
        const queueA = getQueueStats(a)?.people ?? Number.POSITIVE_INFINITY;
        const queueB = getQueueStats(b)?.people ?? Number.POSITIVE_INFINITY;
        if (queueA !== queueB) return queueA - queueB;
      } else if (sortBy === 'recent') {
        const timeA = a.updatedAt ? new Date(a.updatedAt).getTime() : 0;
        const timeB = b.updatedAt ? new Date(b.updatedAt).getTime() : 0;
        if (timeA !== timeB) return timeB - timeA;
      }
      const waitA = a.waitingTimeMinutes ?? Number.POSITIVE_INFINITY;
      const waitB = b.waitingTimeMinutes ?? Number.POSITIVE_INFINITY;
      if (selectedCategory === 'faculty') {
        const openA = a.openNow === true ? 0 : 1;
        const openB = b.openNow === true ? 0 : 1;
        if (openA !== openB) return openA - openB;
      }
      return waitA - waitB;
    });
  const mappedVisibleCount = visibleServices.filter(
    (service) => service.latitude != null && service.longitude != null
  ).length;
  const scrollToServiceCard = useCallback((serviceId) => {
    const el = document.getElementById('service-card-' + serviceId);
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }, []);
  const isDetailCategory = ['restaurant', 'clinic', 'barber'].includes(selectedCategory);
  const handleSelectService = useCallback((serviceId) => {
    if (isDetailCategory) {
      setSelectedListingId(serviceId);
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    scrollToServiceCard(serviceId);
  }, [isDetailCategory, scrollToServiceCard]);
  const selectedListing = isDetailCategory && selectedListingId != null
    ? visibleServices.find((item) => item.id === selectedListingId)
      || (() => {
        const match = services.find((item) => item.id === selectedListingId);
        if (!match) return null;
        return {
          ...match,
          distanceKm:
            userLocation && match.latitude != null && match.longitude != null
              ? haversineDistanceKm(
                  userLocation.latitude,
                  userLocation.longitude,
                  Number(match.latitude),
                  Number(match.longitude)
                )
              : null,
        };
      })()
    : null;
  function detectCustomerLocation() {
    if (!navigator.geolocation) {
      setError('Your browser does not support location access. Choose an area preset instead.');
      return;
    }
    setLocatingUser(true);
    setError('');
    navigator.geolocation.getCurrentPosition(
      (position) => {
        setUserLocation({
          latitude: Number(position.coords.latitude.toFixed(6)),
          longitude: Number(position.coords.longitude.toFixed(6)),
          label: 'Your current location',
        });
        setSortBy('distance');
        setLocatingUser(false);
        setNotice('Location detected. Distances updated.');
      },
      () => {
        setLocatingUser(false);
        setError('Could not access GPS location. You can pick an area preset below.');
      },
      { enableHighAccuracy: true, timeout: 8000 }
    );
  }
  const selectedCategoryLabel = customerCategories.find((category) => category.id === selectedCategory)?.label || 'services';
  async function loadServices({ silent = false } = {}) {
    try {
      const response = await fetch(API_URL, { credentials: 'include', cache: 'no-store' });
      if (!response.ok) throw new Error('Could not load services.');
      const data = await response.json();
      if (!silent) setError('');
      setServices(data);
      setFreshnessClock(Date.now());
    } catch {
      if (!silent) setError('Could not reach WaitLess. Check that the backend is running.');
    } finally {
      if (!silent) setLoading(false);
    }
  }

  async function refreshCsrfToken() {
    const response = await fetch(AUTH_URL + '/csrf', { credentials: 'include' });
    if (!response.ok) throw new Error('Could not initialize secure sign-in.');
    const csrf = await response.json();
    setCsrfToken(csrf.token);
    return csrf.token;
  }

  async function loadMyServices() {
    const response = await fetch(API_URL + '/mine', { credentials: 'include' });
    if (response.status === 401) {
      setProviderUser(null);
      setMyServices([]);
      return [];
    }
    if (!response.ok) throw new Error(await readError(response, 'Could not load your business listing.'));
    const owned = await response.json();
    setMyServices(owned);
    return owned;
  }

  useEffect(() => {
    let cancelled = false;
    async function initializeApp() {
      try {
        const servicesResponse = await fetch(API_URL, { credentials: 'include' });
        if (!servicesResponse.ok) throw new Error('Could not load services.');
        const listed = await servicesResponse.json();
        if (!cancelled) setServices(listed);
      } catch {
        if (!cancelled) setError('Could not reach WaitLess. Check that the backend is running.');
      } finally {
        if (!cancelled) setLoading(false);
      }

      try {
        await refreshCsrfToken();
        const response = await fetch(AUTH_URL + '/me', { credentials: 'include' });
        const account = await response.json();
        if (!cancelled) setProviderUser(account.authenticated ? account : null);
        if (account.authenticated) await loadMyServices();
      } catch {
        if (!cancelled) setProviderUser(null);
      } finally {
        if (!cancelled) setAuthReady(true);
      }
    }
    initializeApp();
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setFreshnessClock(Date.now());
      if (view === 'discover') {
        loadServices({ silent: true });
      }
    }, CCTV_SNAPSHOT_INTERVAL_SECONDS * 1000);
    return () => window.clearInterval(timer);
  }, [view]);

  useEffect(() => {
    if (!notice) return undefined;
    const timer = window.setTimeout(() => setNotice(''), 4500);
    return () => window.clearTimeout(timer);
  }, [notice]);

  async function submitProviderAuth(event) {
    event.preventDefault();
    setError('');
    setNotice('');
    if (authMode === 'register' && authPassword !== authConfirmPassword) {
      setError('The passwords do not match. Please check and try again.');
      return;
    }
    try {
      let token = csrfToken;
      if (!token) token = await refreshCsrfToken();

      if (authMode === 'register') {
        const registration = await fetch(AUTH_URL + '/register', {
          method: 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json', 'X-CSRF-TOKEN': token },
          body: JSON.stringify({ email: authEmail, password: authPassword }),
        });
        if (!registration.ok) throw new Error(await readError(registration, 'Could not create the account.'));
      }

      const response = await fetch(AUTH_URL + '/login', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json', 'X-CSRF-TOKEN': token },
        body: JSON.stringify({ email: authEmail, password: authPassword }),
      });
      if (!response.ok) throw new Error(await readError(response, 'Could not sign in.'));
      const account = await response.json();
      setProviderUser(account);
      setAuthPassword('');
      setAuthConfirmPassword('');
      setShowAuthPassword(false);
      setShowAuthConfirmPassword(false);
      setProviderCategory('');
      await refreshCsrfToken();
      const owned = await loadMyServices();
      setNotice(owned.length ? 'Signed in to your business.' : 'Account ready. Add your business listing.');
    } catch (requestError) {
      setError(requestError.message);
    }
  }

  async function signOutProvider() {
    setError('');
    setNotice('');
    try {
      let token = csrfToken;
      if (!token) token = await refreshCsrfToken();
      const response = await fetch(AUTH_URL + '/logout', {
        method: 'POST',
        credentials: 'include',
        headers: { 'X-CSRF-TOKEN': token },
      });
      if (!response.ok) throw new Error('Could not sign out.');
      setProviderUser(null);
      setMyServices([]);
      setProviderCategory('');
      setAuthPassword('');
      setAuthConfirmPassword('');
      setShowAuthPassword(false);
      setShowAuthConfirmPassword(false);
      setAccountSettingsOpen(false);
      setNewAccountEmail('');
      setEmailCurrentPassword('');
      setPasswordCurrentPassword('');
      setNewAccountPassword('');
      setConfirmAccountPassword('');
      await refreshCsrfToken();
      setNotice('You are signed out.');
    } catch (requestError) {
      setError(requestError.message);
    }
  }

  async function updateProviderEmail(event) {
    event.preventDefault();
    setError('');
    setNotice('');
    setAccountSettingsSaving(true);
    try {
      let token = csrfToken;
      if (!token) token = await refreshCsrfToken();
      const response = await fetch(AUTH_URL + '/account/email', {
        method: 'PATCH',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json', 'X-CSRF-TOKEN': token },
        body: JSON.stringify({ currentPassword: emailCurrentPassword, newEmail: newAccountEmail }),
      });
      if (!response.ok) throw new Error(await readError(response, 'Could not update the email address.'));
      const account = await response.json();
      setProviderUser(account);
      setNewAccountEmail('');
      setEmailCurrentPassword('');
      setShowEmailCurrentPassword(false);
      setNotice('Your account email was updated.');
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setAccountSettingsSaving(false);
    }
  }

  async function updateProviderPassword(event) {
    event.preventDefault();
    setError('');
    setNotice('');
    if (newAccountPassword !== confirmAccountPassword) {
      setError('The new passwords do not match.');
      return;
    }
    setAccountSettingsSaving(true);
    try {
      let token = csrfToken;
      if (!token) token = await refreshCsrfToken();
      const response = await fetch(AUTH_URL + '/account/password', {
        method: 'PATCH',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json', 'X-CSRF-TOKEN': token },
        body: JSON.stringify({ currentPassword: passwordCurrentPassword, newPassword: newAccountPassword }),
      });
      if (!response.ok) throw new Error(await readError(response, 'Could not update the password.'));
      await response.json();
      setPasswordCurrentPassword('');
      setNewAccountPassword('');
      setConfirmAccountPassword('');
      setShowPasswordCurrentPassword(false);
      setShowNewAccountPassword(false);
      setShowConfirmAccountPassword(false);
      setNotice('Your account password was updated.');
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setAccountSettingsSaving(false);
    }
  }

  function closeAccountSettings() {
    setAccountSettingsOpen(false);
    setNewAccountEmail('');
    setEmailCurrentPassword('');
    setPasswordCurrentPassword('');
    setNewAccountPassword('');
    setConfirmAccountPassword('');
    setDeleteAccountPassword('');
    setShowEmailCurrentPassword(false);
    setShowPasswordCurrentPassword(false);
    setShowNewAccountPassword(false);
    setShowConfirmAccountPassword(false);
    setShowDeleteAccountPassword(false);
  }

  async function deleteProviderAccount(event) {
    event.preventDefault();
    setError('');
    setNotice('');
    if (!deleteAccountPassword) {
      setError('Enter your current password to delete your account.');
      return;
    }
    const confirmed = window.confirm(
      'Permanently delete your account and your listed business/cabin? This cannot be undone.'
    );
    if (!confirmed) return;

    setAccountSettingsSaving(true);
    try {
      let token = csrfToken;
      if (!token) token = await refreshCsrfToken();
      const response = await fetch(AUTH_URL + '/account', {
        method: 'DELETE',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json', 'X-CSRF-TOKEN': token },
        body: JSON.stringify({ currentPassword: deleteAccountPassword }),
      });
      if (!response.ok) throw new Error(await readError(response, 'Could not delete the account.'));
      setProviderUser(null);
      setMyServices([]);
      setProviderCategory('');
      setEditingProfileId(null);
      closeAccountSettings();
      await refreshCsrfToken();
      await loadServices();
      setNotice('Your account and listing were permanently deleted.');
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setAccountSettingsSaving(false);
    }
  }
  function chooseProviderCategory(categoryId) {
    setProviderCategory(categoryId);
    setForm(createProviderForm(categoryId));
  }
  function updateForm(event) {
    setForm((current) => ({ ...current, [event.target.name]: event.target.value }));
  }

  function updateFormRow(collection, index, field, value) {
    setForm((current) => ({
      ...current,
      [collection]: current[collection].map((row, rowIndex) =>
        rowIndex === index ? { ...row, [field]: value } : row
      ),
    }));
  }

  function baseDraft(service) {
    return {
      name: service.name || '',
      location: service.location || '',
      waitingTimeMinutes: service.waitingTimeMinutes ?? '',
      doctorCount: getAvailableDoctorCount(service) ?? 0,
      doctors: (service.doctors || []).map((doc) => ({
        name: doc.name || '',
        specialization: doc.specialization || '',
      })),
      facilities: categoryGroup(service.category) === 'barber' && !(service.facilities || []).length
        ? [emptyFacility('barber')]
        : service.facilities || [],
      mapsUrl: service.mapsUrl || "",
      institutionName: service.institutionName || '',
      offerMessage: service.offerMessage || '',
      latitude: service.latitude ?? '',
      longitude: service.longitude ?? '',
      queueGroups: categoryGroup(service.category) === 'barber'
        ? [{ partySize: 1, groupCount: getQueueStats(service)?.people ?? 0 }]
        : service.queueGroups || [],
    };
  }

  function draftFor(service) {
    return drafts[service.id] || baseDraft(service);
  }

  function updateDraftRow(service, collection, index, field, value) {
    const existing = draftFor(service);
    setDrafts((current) => ({
      ...current,
      [service.id]: {
        ...existing,
        [collection]: existing[collection].map((row, rowIndex) =>
          rowIndex === index ? { ...row, [field]: value } : row
        ),
      },
    }));
  }

  function updateDraftWait(service, value) {
    setDrafts((current) => ({
      ...current,
      [service.id]: { ...draftFor(service), waitingTimeMinutes: value },
    }));
  }

  function updateDraftDoctorCount(service, value) {
    setDrafts((current) => ({
      ...current,
      [service.id]: { ...draftFor(service), doctorCount: value },
    }));
  }

  function addDraftDoctor(service) {
    const existing = draftFor(service);
    if ((existing.doctors || []).length >= 50) return;
    setDrafts((current) => ({
      ...current,
      [service.id]: {
        ...existing,
        doctors: [...(existing.doctors || []), { name: '', specialization: '' }],
      },
    }));
  }

  function updateDraftDoctor(service, index, field, value) {
    const existing = draftFor(service);
    setDrafts((current) => ({
      ...current,
      [service.id]: {
        ...existing,
        doctors: (existing.doctors || []).map((doc, docIndex) =>
          docIndex === index ? { ...doc, [field]: value } : doc
        ),
      },
    }));
  }

  function removeDraftDoctor(service, index) {
    const existing = draftFor(service);
    setDrafts((current) => ({
      ...current,
      [service.id]: {
        ...existing,
        doctors: (existing.doctors || []).filter((_, docIndex) => docIndex !== index),
      },
    }));
  }

  async function addService(event) {
    event.preventDefault();
    setError('');
    setNotice('');

    let nextTableNumber = 1;
    const submittedFacilities = providerCategory === 'restaurant'
      ? form.facilities.flatMap((tableType) => {
        const tableCount = Number(tableType.totalUnits);
        const vacantCount = Number(tableType.availableUnits);
        return Array.from({ length: tableCount }, (_, tableIndex) => ({
          label: 'Table ' + nextTableNumber++,
          capacityPerUnit: Number(tableType.capacityPerUnit),
          totalUnits: 1,
          availableUnits: tableIndex < vacantCount ? 1 : 0,
          canCombine: false,
          seatVacant: Array(Number(tableType.capacityPerUnit)).fill(tableIndex < vacantCount),
        }));
      })
      : (providerCategory === 'clinic' || providerCategory === 'faculty') ? []
      : providerCategory === 'barber' ? [emptyFacility('barber')]
      : form.facilities.map((facility) => ({
        ...facility,
        label: facility.label.trim(),
        capacityPerUnit: Number(facility.capacityPerUnit),
        totalUnits: Number(facility.totalUnits),
        availableUnits: Number(facility.availableUnits),
      }));

    const parsedLat = form.latitude === '' || form.latitude == null ? null : Number(form.latitude);
    const parsedLng = form.longitude === '' || form.longitude == null ? null : Number(form.longitude);

    const payload = {
      name: form.name.trim(),
      category: form.category.trim(),
      institutionName: providerCategory === 'faculty' ? (form.institutionName || '').trim() || null : null,
      location: form.location.trim(),
      latitude: Number.isFinite(parsedLat) ? parsedLat : null,
      longitude: Number.isFinite(parsedLng) ? parsedLng : null,
      mapsUrl: form.mapsUrl.trim(),
      offerMessage: providerCategory === 'faculty' ? (form.offerMessage || '').trim() || null : null,
      waitingTimeMinutes: (providerCategory === 'restaurant' || providerCategory === 'faculty' || providerCategory === 'clinic' || providerCategory === 'barber')
        ? null
        : Number(form.waitingTimeMinutes),
      doctorCount: null,
      openNow: (providerCategory === 'clinic' || providerCategory === 'barber') ? null : form.openNow,
      active: true,
      facilities: submittedFacilities,
      queueGroups: form.queueGroups.map((group) => ({
        partySize: Number(group.partySize),
        groupCount: Number(group.groupCount),
      })),
    };

    try {
      const response = await fetch(API_URL, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json', 'X-CSRF-TOKEN': csrfToken },
        body: JSON.stringify(payload),
      });
      if (!response.ok) throw new Error(await readError(response, 'Could not add the service.'));
      setForm(createProviderForm(providerCategory));
      setNotice('Your service is now listed.');
      await loadServices();
      await loadMyServices();
    } catch (requestError) {
      setError(requestError.message);
    }
  }

  async function generateServiceWaitEstimate(service) {
    setServiceAiLoadingId(service.id);
    setError('');
    try {
      const response = await fetch(API_URL + '/' + service.id + '/ai-wait-estimate', {
        credentials: 'include',
      });
      if (!response.ok) throw new Error(await readError(response, 'Could not generate a wait estimate.'));
      const estimate = await response.json();
      setServiceAiEstimates((current) => ({ ...current, [service.id]: estimate }));
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setServiceAiLoadingId(null);
    }
  }

  async function saveMapsLocation(service) {
    const draft = draftFor(service);
    const mapsUrl = String(draft.mapsUrl || '').trim();
    if (mapsUrl && !isGoogleMapsUrl(mapsUrl)) {
      setError('Paste an HTTPS link copied from Google Maps.');
      return;
    }
    const rawLat = draft.latitude;
    const rawLng = draft.longitude;
    const hasLat = rawLat !== '' && rawLat != null;
    const hasLng = rawLng !== '' && rawLng != null;
    if (hasLat !== hasLng) {
      setError('Provide both latitude and longitude, or clear the map pin.');
      return;
    }
    const latitude = hasLat ? Number(rawLat) : null;
    const longitude = hasLng ? Number(rawLng) : null;
    if (hasLat && (!Number.isFinite(latitude) || latitude < -90 || latitude > 90
        || !Number.isFinite(longitude) || longitude < -180 || longitude > 180)) {
      setError('Enter valid coordinates (latitude -90 to 90, longitude -180 to 180).');
      return;
    }

    setMapsLocationSavingId(service.id);
    setError('');
    setNotice('');
    try {
      let token = csrfToken;
      if (!token) token = await refreshCsrfToken();
      const response = await fetch(API_URL + '/' + service.id + '/maps-location', {
        method: 'PATCH',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json', 'X-CSRF-TOKEN': token },
        body: JSON.stringify({ mapsUrl: mapsUrl || null, latitude, longitude }),
      });
      if (!response.ok) throw new Error(await readError(response, 'Could not save the business location.'));
      setNotice(latitude != null || mapsUrl ? 'Business map location saved.' : 'Map location cleared.');
      setMapsLocationModalServiceId(null);
      await loadServices();
      await loadMyServices();
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setMapsLocationSavingId(null);
    }
  }

  async function loadVisitInsights(service) {
    setVisitInsightsLoadingId(service.id);
    setError('');
    try {
      const response = await fetch(API_URL + '/' + service.id + '/visit-insights', {
        credentials: 'include',
      });
      if (!response.ok) throw new Error(await readError(response, 'Could not analyze visit times.'));
      const insights = await response.json();
      setVisitInsights((current) => ({ ...current, [service.id]: insights }));
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setVisitInsightsLoadingId(null);
    }
  }

  async function loadProviderInsights(service) {
    setProviderInsightsLoadingId(service.id);
    setError('');
    try {
      const response = await fetch(API_URL + '/' + service.id + '/provider-insights', {
        credentials: 'include',
      });
      if (!response.ok) throw new Error(await readError(response, 'Could not load provider insights.'));
      const insights = await response.json();
      setProviderInsights((current) => ({ ...current, [service.id]: insights }));
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setProviderInsightsLoadingId(null);
    }
  }

  async function publishRestaurantWaitEstimate(service, minutes) {
    if (!(await ensureServiceOpenForLiveUpdate(service))) return;
    const isClear = minutes === null || minutes === '' || String(minutes).trim() === '';
    const parsedMinutes = isClear ? null : Math.round(Number(minutes));
    if (!isClear && (Number.isNaN(parsedMinutes) || parsedMinutes < 0 || parsedMinutes > 240)) {
      setError('Wait time must be between 0 and 240 minutes.');
      return;
    }
    setWaitEstimatePublishingId(service.id);
    setError('');
    setNotice('');
    try {
      let token = csrfToken;
      if (!token) token = await refreshCsrfToken();
      const response = await fetch(API_URL + '/' + service.id + '/wait-time', {
        method: 'PATCH',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json', 'X-CSRF-TOKEN': token },
        body: JSON.stringify({ waitingTimeMinutes: parsedMinutes }),
      });
      if (!response.ok) throw new Error(await readError(response, 'Could not update the wait time.'));
      setDrafts((current) => {
        const next = { ...current };
        delete next[service.id];
        return next;
      });
      setNotice(
        parsedMinutes === null
          ? 'Wait time cleared for ' + service.name + '.'
          : 'Wait time updated to ' + parsedMinutes + ' min for ' + service.name + '.'
      );
      await loadServices();
      await loadMyServices();
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setWaitEstimatePublishingId(null);
    }
  }

  async function saveService(service) {
    if (!(await ensureServiceOpenForLiveUpdate(service))) return;
    const draft = draftFor(service);
    const isClinic = categoryGroup(service.category) === 'clinic';
    const rawWait = draft.waitingTimeMinutes;
    const isBlankWait = rawWait === null || rawWait === '' || String(rawWait).trim() === '';
    const parsedWait = isBlankWait ? null : Math.round(Number(rawWait));
    if (!isBlankWait && (Number.isNaN(parsedWait) || parsedWait < 0 || parsedWait > 240)) {
      setError('Wait time must be between 0 and 240 minutes.');
      return;
    }
    setError('');
    setNotice('');
    const payload = {
      ...service,
      waitingTimeMinutes: parsedWait,
      doctorCount: categoryGroup(service.category) === 'clinic' ? Number(draft.doctorCount) : service.doctorCount,
      facilities: (categoryGroup(service.category) === 'restaurant'
        ? service.facilities || []
        : draft.facilities || []).map((facility) => {
        const availableUnits = Number(facility.availableUnits);
        return {
          ...facility,
          capacityPerUnit: Number(facility.capacityPerUnit),
          totalUnits: categoryGroup(service.category) === 'barber'
            ? Math.max(1, availableUnits)
            : Number(facility.totalUnits),
          availableUnits,
        };
      }),
      queueGroups: (categoryGroup(service.category) === 'clinic' || categoryGroup(service.category) === 'restaurant'
        ? service.queueGroups || []
        : draft.queueGroups || []).map((group) => ({
        ...group,
        partySize: Number(group.partySize),
        groupCount: Number(group.groupCount),
      })),
    };

    let submittedDoctors = [];
    if (isClinic) {
      submittedDoctors = normalizeDoctorsList(draft.doctors);
      const missingName = submittedDoctors.find((doc) => !doc.name && doc.specialization);
      if (missingName) {
        setError('Enter a doctor name for every specialization you add.');
        return;
      }
      const tooLong = submittedDoctors.find(
        (doc) => doc.name.length > 120 || doc.specialization.length > 120
      );
      if (tooLong) {
        setError('Doctor name and specialization must each be 120 characters or fewer.');
        return;
      }
    }

    try {
      let token = csrfToken;
      if (!token) token = await refreshCsrfToken();
      const response = await fetch(
        API_URL + '/' + service.id + (isClinic ? '/clinic-details' : ''),
        {
        method: isClinic ? 'PATCH' : 'PUT',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json', 'X-CSRF-TOKEN': token },
        body: JSON.stringify(isClinic
          ? {
              doctorCount: Number(draft.doctorCount),
              waitingTimeMinutes: parsedWait,
              doctors: submittedDoctors,
            }
          : payload),
      });
      if (!response.ok) throw new Error(await readError(response, 'Could not update the service.'));
      setDrafts((current) => {
        const next = { ...current };
        delete next[service.id];
        return next;
      });
      setNotice(service.name + ' was updated.');
      await loadServices();
      await loadMyServices();
    } catch (requestError) {
      setError(requestError.message);
    }
  }

  async function saveProfileDetails(event, service) {
    event.preventDefault();
    const draft = draftFor(service);
    const isFaculty = categoryGroup(service.category) === 'faculty';
    const name = String(draft.name || '').trim();
    const location = String(draft.location || '').trim();
    const institutionName = String(draft.institutionName || '').trim();
    if (!name || name.length > 120) {
      setError('Enter a valid name (1 to 120 characters).');
      return;
    }
    if (!location || location.length > 200) {
      setError('Enter a valid location (1 to 200 characters).');
      return;
    }
    if (isFaculty && (!institutionName || institutionName.length > 120)) {
      setError('Enter a University / College name (1 to 120 characters).');
      return;
    }

    setProfileSavingId(service.id);
    setError('');
    setNotice('');
    try {
      let token = csrfToken;
      if (!token) token = await refreshCsrfToken();
      const response = await fetch(API_URL + '/' + service.id + '/profile', {
        method: 'PATCH',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json', 'X-CSRF-TOKEN': token },
        body: JSON.stringify({
          name,
          location,
          institutionName: institutionName || null,
        }),
      });
      if (!response.ok) throw new Error(await readError(response, 'Could not update profile details.'));
      setEditingProfileId(null);
      setDrafts((current) => {
        const next = { ...current };
        delete next[service.id];
        return next;
      });
      setNotice('Profile details updated.');
      await loadServices();
      await loadMyServices();
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setProfileSavingId(null);
    }
  }

  async function saveFacultyStatus(service, nextOpenState = null) {
    const draft = draftFor(service);
    const statusNote = String(draft.offerMessage || '').trim();
    const institutionName = String(draft.institutionName || '').trim();
    if (institutionName.length > 120) {
      setError('University / College name must be 120 characters or fewer.');
      return;
    }
    if (statusNote.length > 240) {
      setError('Status message must be 240 characters or fewer.');
      return;
    }
    setOpenStatusSavingId(service.id);
    setError('');
    setNotice('');
    try {
      let token = csrfToken;
      if (!token) token = await refreshCsrfToken();
      const response = await fetch(API_URL + '/' + service.id + '/faculty-status', {
        method: 'PATCH',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json', 'X-CSRF-TOKEN': token },
        body: JSON.stringify({
          openNow: nextOpenState ?? service.openNow,
          statusNote: statusNote || null,
          institutionName: institutionName || null,
        }),
      });
      if (!response.ok) throw new Error(await readError(response, 'Could not update cabin availability.'));
      setDrafts((current) => {
        const next = { ...current };
        delete next[service.id];
        return next;
      });
      setNotice(service.name + ' availability updated.');
      await loadServices();
      await loadMyServices();
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setOpenStatusSavingId(null);
    }
  }

  function omitServiceKey(setter, serviceId) {
    setter((current) => {
      if (!(serviceId in current)) return current;
      const next = { ...current };
      delete next[serviceId];
      return next;
    });
  }

  async function toggleOpenStatus(service) {
    const nextOpenState = service.openNow !== true;
    setOpenStatusSavingId(service.id);
    setError('');
    setNotice('');
    try {
      let token = csrfToken;
      if (!token) token = await refreshCsrfToken();
      const response = await fetch(
        API_URL + '/' + service.id + '/open-status?openNow=' + nextOpenState,
        {
          method: 'PATCH',
          credentials: 'include',
          headers: { 'X-CSRF-TOKEN': token },
        }
      );
      if (!response.ok) throw new Error(await readError(response, 'Could not update open status.'));
      omitServiceKey(setDrafts, service.id);
      if (!nextOpenState) {
        clearCctvVideoFeed(service.id);
        omitServiceKey(setServiceAiEstimates, service.id);
        omitServiceKey(setProviderInsights, service.id);
        omitServiceKey(setVisitInsights, service.id);
        omitServiceKey(setFamilySizeInputs, service.id);
        omitServiceKey(setGroupNameInputs, service.id);
      }
      setNotice(
        service.name + (nextOpenState ? ' is marked open.' : ' is marked closed and reset to default details.')
      );
      await loadServices();
      await loadMyServices();
      return true;
    } catch (requestError) {
      setError(requestError.message);
      return false;
    } finally {
      setOpenStatusSavingId(null);
    }
  }

  async function ensureServiceOpenForLiveUpdate(service) {
    if (service.openNow === true) return true;
    const shouldOpen = window.confirm(
      service.name + " is currently marked closed. Open it now before publishing queue or availability updates?"
    );
    if (!shouldOpen) return false;
    return await toggleOpenStatus(service);
  }

  function updateCctvFeed(serviceId, patch) {
    setCctvFeeds((current) => {
      const existing = current[serviceId];
      if (!existing) return current;
      const nextPatch = typeof patch === 'function' ? patch(existing) : patch;
      return {
        ...current,
        [serviceId]: {
          ...existing,
          ...nextPatch,
        },
      };
    });
  }

  function registerCctvVideo(serviceId, el, slot) {
    const slots = cctvVideoSlotsRef.current[serviceId] || { visible: null, hidden: null };
    slots[slot] = el || null;
    cctvVideoSlotsRef.current[serviceId] = slots;
  }

  function getActiveCctvVideo(serviceId) {
    const slots = cctvVideoSlotsRef.current[serviceId];
    if (!slots) return null;
    return view === 'provider'
      ? (slots.visible || slots.hidden)
      : (slots.hidden || slots.visible);
  }

  function saveCctvPlaybackTime(serviceId, currentTime) {
    if (Number.isFinite(currentTime)) {
      cctvPlaybackTimeRef.current[serviceId] = currentTime;
    }
  }

  function restoreCctvPlaybackTime(serviceId, videoEl) {
    const saved = cctvPlaybackTimeRef.current[serviceId];
    if (saved && Number.isFinite(videoEl.duration) && videoEl.duration > 0) {
      videoEl.currentTime = saved % videoEl.duration;
    }
  }

  function handleCctvCountdownTick(serviceId, remaining) {
    setCctvCountdowns((current) => (
      current[serviceId] === remaining ? current : { ...current, [serviceId]: remaining }
    ));
  }

  function loadCctvVideoFile(service, file) {
    const previousUrl = cctvFeedsRef.current[service.id]?.videoUrl;
    if (previousUrl) URL.revokeObjectURL(previousUrl);
    const nextUrl = URL.createObjectURL(file);
    cctvPlaybackTimeRef.current[service.id] = 0;
    cctvAutoStartedUrlRef.current[service.id] = '';
    setCctvCountdowns((current) => ({ ...current, [service.id]: CCTV_SNAPSHOT_INTERVAL_SECONDS }));
    setCctvFeeds((current) => ({
      ...current,
      [service.id]: {
        videoUrl: nextUrl,
        cropBox: DEFAULT_CCTV_CROP_BOX,
        autoActive: false,
        paused: false,
        blurFaces: true,
        lastFacesBlurred: false,
        lastBlurredPeople: null,
        publishing: false,
        error: '',
      },
    }));
  }

  function clearCctvVideoFeed(serviceId) {
    const previousUrl = cctvFeedsRef.current[serviceId]?.videoUrl;
    if (previousUrl) URL.revokeObjectURL(previousUrl);
    delete cctvPlaybackTimeRef.current[serviceId];
    delete cctvAutoStartedUrlRef.current[serviceId];
    delete cctvPublishBusyRef.current[serviceId];
    setCctvCountdowns((current) => {
      if (!(serviceId in current)) return current;
      const copy = { ...current };
      delete copy[serviceId];
      return copy;
    });
    setCctvFeeds((current) => {
      if (!(serviceId in current)) return current;
      const copy = { ...current };
      delete copy[serviceId];
      return copy;
    });
  }

  function updateCctvCropBox(serviceId, nextCropBox) {
    updateCctvFeed(serviceId, { cropBox: nextCropBox });
  }

  async function publishCctvSnapshot(serviceId, imageDataUrlOrNull, { silentNotice = false, skipOpenPrompt = false } = {}) {
    const targetService = myServices.find((item) => item.id === serviceId)
      || services.find((item) => item.id === serviceId);
    if (!targetService || cctvPublishBusyRef.current[serviceId]) return false;

    if (imageDataUrlOrNull) {
      if (skipOpenPrompt) {
        if (targetService.openNow !== true) return false;
      } else if (!(await ensureServiceOpenForLiveUpdate(targetService))) {
        return false;
      }
    }

    cctvPublishBusyRef.current[serviceId] = true;
    updateCctvFeed(serviceId, { publishing: true, error: '' });
    try {
      let token = csrfToken;
      if (!token) token = await refreshCsrfToken();
      const blurFaces = Boolean(imageDataUrlOrNull) && cctvFeedsRef.current[serviceId]?.blurFaces !== false;
      const response = await fetch(API_URL + '/' + serviceId + '/crowd-camera', {
        method: 'PATCH',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json', 'X-CSRF-TOKEN': token },
        body: JSON.stringify({ imageDataUrl: imageDataUrlOrNull, blurFaces }),
      });
      if (!response.ok) throw new Error(await readError(response, 'Could not update the waiting-area camera view.'));
      const saved = await response.json().catch(() => null);
      if (imageDataUrlOrNull) {
        updateCctvFeed(serviceId, {
          lastFacesBlurred: Boolean(saved?.facesBlurred),
          lastBlurredPeople: saved?.facesBlurred ? Number(saved?.blurredPeople ?? 0) : null,
        });
      } else {
        updateCctvFeed(serviceId, { lastFacesBlurred: false, lastBlurredPeople: null });
      }
      if (!silentNotice) {
        setNotice(
          imageDataUrlOrNull
            ? (saved?.facesBlurred
              ? 'Waiting-area CCTV view published for ' + targetService.name + ' (faces blurred automatically).'
              : 'Waiting-area CCTV view published for ' + targetService.name + '.')
            : 'Waiting-area CCTV view removed for ' + targetService.name + '.'
        );
      }
      await Promise.all([loadServices({ silent: true }), loadMyServices()]);
      return true;
    } catch (requestError) {
      updateCctvFeed(serviceId, { error: requestError.message });
      return false;
    } finally {
      cctvPublishBusyRef.current[serviceId] = false;
      updateCctvFeed(serviceId, { publishing: false });
    }
  }

  async function captureAndPublishCctvFrame(serviceId, { silentNotice = false, skipOpenPrompt = false, retryCount = 0 } = {}) {
    const feed = cctvFeedsRef.current[serviceId];
    if (!feed || !feed.videoUrl) return false;
    const vid = getActiveCctvVideo(serviceId);
    if (!vid || !vid.videoWidth || !vid.videoHeight || vid.readyState < 2) {
      if (retryCount < 2) {
        window.setTimeout(() => {
          captureAndPublishCctvFrame(serviceId, { silentNotice, skipOpenPrompt, retryCount: retryCount + 1 });
        }, 250);
        return false;
      }
      if (!silentNotice) {
        updateCctvFeed(serviceId, { error: 'Video frame is still loading. Wait a moment and try again.' });
      }
      return false;
    }
    saveCctvPlaybackTime(serviceId, vid.currentTime);
    const croppedUrl = cropMediaToDataUrl(
      vid,
      vid.videoWidth,
      vid.videoHeight,
      feed.cropBox || DEFAULT_CCTV_CROP_BOX
    );
    if (!croppedUrl) return false;
    return publishCctvSnapshot(serviceId, croppedUrl, { silentNotice, skipOpenPrompt });
  }

  async function handleCctvVideoLoadedData(serviceId) {
    const feed = cctvFeedsRef.current[serviceId];
    if (!feed || !feed.videoUrl) return;
    if (cctvAutoStartedUrlRef.current[serviceId] === feed.videoUrl) return;
    cctvAutoStartedUrlRef.current[serviceId] = feed.videoUrl;
    const ok = await captureAndPublishCctvFrame(serviceId, { silentNotice: false, skipOpenPrompt: false });
    if (ok) {
      setCctvCountdowns((current) => ({ ...current, [serviceId]: CCTV_SNAPSHOT_INTERVAL_SECONDS }));
      updateCctvFeed(serviceId, { autoActive: true, paused: false, error: '' });
    } else {
      updateCctvFeed(serviceId, (existing) => ({
        error: existing.error || ('Open the business or click Start ' + CCTV_SNAPSHOT_INTERVAL_SECONDS + 's snapshots to begin auto-updating.'),
      }));
    }
  }

  async function toggleCctvAutoSnapshots(serviceId) {
    const feed = cctvFeedsRef.current[serviceId];
    if (!feed) return;
    if (feed.autoActive) {
      updateCctvFeed(serviceId, { autoActive: false });
      setCctvCountdowns((current) => ({ ...current, [serviceId]: CCTV_SNAPSHOT_INTERVAL_SECONDS }));
      return;
    }
    const vid = getActiveCctvVideo(serviceId);
    if (vid && vid.paused) {
      vid.play().catch(() => {});
    }
    updateCctvFeed(serviceId, { paused: false, error: '' });
    const ok = await captureAndPublishCctvFrame(serviceId, { silentNotice: false, skipOpenPrompt: false });
    if (ok) {
      setCctvCountdowns((current) => ({ ...current, [serviceId]: CCTV_SNAPSHOT_INTERVAL_SECONDS }));
      updateCctvFeed(serviceId, { autoActive: true, paused: false });
    }
  }

  function toggleCctvPlayback(serviceId) {
    const vid = getActiveCctvVideo(serviceId);
    const feed = cctvFeedsRef.current[serviceId];
    if (!vid || !feed) return;
    if (vid.paused) {
      vid.play().catch(() => {});
      updateCctvFeed(serviceId, { paused: false });
    } else {
      vid.pause();
      updateCctvFeed(serviceId, { paused: true });
    }
  }

  function toggleCctvBlurFaces(serviceId) {
    updateCctvFeed(serviceId, (existing) => ({
      blurFaces: existing.blurFaces === false,
      lastFacesBlurred: false,
      lastBlurredPeople: null,
    }));
  }

  async function toggleRestaurantSeat(service, table, seatIndex) {
    if (!(await ensureServiceOpenForLiveUpdate(service))) return;
    const facility = table.facility;
    const nextVacant = !table.seatVacant[seatIndex];
    setTableStatusSavingId(facility.id);
    setError('');
    setNotice('');
    try {
      let token = csrfToken;
      if (!token) token = await refreshCsrfToken();
      const response = await fetch(
        API_URL + '/' + service.id + '/facilities/' + facility.id + '/seats/' + seatIndex
          + '/availability?vacant=' + nextVacant,
        { method: 'PATCH', credentials: 'include', headers: { 'X-CSRF-TOKEN': token } }
      );
      if (!response.ok) throw new Error(await readError(response, 'Could not update this seat.'));
      setNotice(table.label + ', seat ' + (seatIndex + 1) + ' is marked ' + (nextVacant ? 'vacant.' : 'filled.'));
      await loadServices();
      await loadMyServices();
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setTableStatusSavingId(null);
    }
  }

  async function setTableSeats(service, table, vacant) {
    if (!vacant && !(await ensureServiceOpenForLiveUpdate(service))) return;
    const facility = table.facility;
    setTableStatusSavingId(facility.id);
    setError('');
    setNotice('');
    try {
      let token = csrfToken;
      if (!token) token = await refreshCsrfToken();
      const response = await fetch(
        API_URL + '/' + service.id + '/facilities/' + facility.id + '/seats/all?vacant=' + vacant,
        { method: 'PATCH', credentials: 'include', headers: { 'X-CSRF-TOKEN': token } }
      );
      if (!response.ok) throw new Error(await readError(response, 'Could not update this table.'));
      setNotice(table.label + ' marked ' + (vacant ? 'vacant.' : 'filled.'));
      await loadServices();
      await loadMyServices();
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setTableStatusSavingId(null);
    }
  }

  async function adjustBarberQueue(service, nextCount) {
    const clampedCount = Math.max(0, Math.min(200, nextCount));
    if (!(await ensureServiceOpenForLiveUpdate(service))) return;
    setQueueSavingId(service.id);
    setError('');
    setNotice('');
    try {
      let token = csrfToken;
      if (!token) token = await refreshCsrfToken();
      const response = await fetch(API_URL + '/' + service.id + '/barber-queue', {
        method: 'PATCH',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json', 'X-CSRF-TOKEN': token },
        body: JSON.stringify({ queueCount: clampedCount }),
      });
      if (!response.ok) throw new Error(await readError(response, 'Could not update the barber queue.'));
      setDrafts((current) => {
        const existing = current[service.id] || baseDraft(service);
        return {
          ...current,
          [service.id]: {
            ...existing,
            queueGroups: [{ partySize: 1, groupCount: clampedCount }],
          },
        };
      });
      setNotice(
        clampedCount === 0
          ? service.name + ' queue cleared.'
          : service.name + ' queue updated to ' + plural(clampedCount, 'person') + '.'
      );
      await loadServices();
      await loadMyServices();
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setQueueSavingId(null);
    }
  }

  async function adjustBarberAvailability(service, nextAvailableRaw) {
    const nextAvailable = Math.max(0, Math.min(100, Math.round(Number(nextAvailableRaw) || 0)));
    const nextTotal = Math.max(1, nextAvailable);
    if (!(await ensureServiceOpenForLiveUpdate(service))) return;

    const existingDraft = draftFor(service);
    const baseFacility = existingDraft.facilities[0] || emptyFacility('barber');
    const updatedFacility = {
      ...baseFacility,
      capacityPerUnit: Number(baseFacility.capacityPerUnit || 1),
      totalUnits: nextTotal,
      availableUnits: nextAvailable,
    };
    const nextFacilities = [updatedFacility, ...(existingDraft.facilities || []).slice(1)].map((facility) => ({
      ...facility,
      capacityPerUnit: Number(facility.capacityPerUnit),
      totalUnits: Number(facility.totalUnits),
      availableUnits: Number(facility.availableUnits),
    }));

    setBarberAvailabilitySavingId(service.id);
    setError('');
    setNotice('');
    try {
      let token = csrfToken;
      if (!token) token = await refreshCsrfToken();
      const response = await fetch(API_URL + '/' + service.id, {
        method: 'PUT',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json', 'X-CSRF-TOKEN': token },
        body: JSON.stringify({
          ...service,
          facilities: nextFacilities,
          queueGroups: (service.queueGroups || []).map((group) => ({
            ...group,
            partySize: Number(group.partySize),
            groupCount: Number(group.groupCount),
          })),
        }),
      });
      if (!response.ok) throw new Error(await readError(response, 'Could not update barbershop availability.'));
      const savedService = await response.json().catch(() => null);
      const syncedFacilities = savedService?.facilities?.length ? savedService.facilities : nextFacilities;
      setDrafts((current) => {
        const latest = current[service.id] || baseDraft(service);
        return {
          ...current,
          [service.id]: {
            ...latest,
            facilities: syncedFacilities,
          },
        };
      });
      setNotice(
        service.name + ': ' + plural(nextAvailable, 'barber') + ' available now.'
      );
      await Promise.all([loadServices(), loadMyServices()]);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBarberAvailabilitySavingId(null);
    }
  }

  async function updateAllRestaurantTables(service, vacant) {
    if (!vacant && !(await ensureServiceOpenForLiveUpdate(service))) return;
    const confirmed = window.confirm(
      vacant
        ? 'Mark every seat at ' + service.name + ' vacant? This updates what customers see. Queue groups remain listed; mark the business closed separately if it is closing.'
        : 'Mark every table and seat at ' + service.name + ' filled? This updates what customers see.'
    );
    if (!confirmed) return;

    const action = vacant ? 'clear' : 'fill';
    const savingKey = action + '-' + service.id;
    setRestaurantTableSavingId(savingKey);
    setError('');
    setNotice('');
    try {
      let token = csrfToken;
      if (!token) token = await refreshCsrfToken();
      const response = await fetch(API_URL + '/' + service.id + '/tables/' + action, {
        method: 'PATCH',
        credentials: 'include',
        headers: { 'X-CSRF-TOKEN': token },
      });
      if (!response.ok) {
        throw new Error(await readError(response, 'Could not update all restaurant tables.'));
      }
      const result = await response.json();
      setNotice(
        vacant
          ? result.tablesMarkedVacant + ' tables marked vacant.'
          : result.tablesMarkedFilled + ' tables marked filled.'
      );
      await loadServices();
      await loadMyServices();
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setRestaurantTableSavingId(null);
    }
  }
  async function changeRestaurantQueue(service, action, entryId = null, entryKind = 'group') {
    const adding = action === 'add';
    if (adding && !(await ensureServiceOpenForLiveUpdate(service))) return;
    const familySize = Number(familySizeInputs[service.id] ?? 1);
    const groupName = String(groupNameInputs[service.id] || '').trim();
    if (adding && entryKind === 'group' && (!Number.isInteger(familySize) || familySize < 1 || familySize > 30)) {
      setError('Enter a group size between 1 and 30 people.');
      return;
    }
    if (adding && (!groupName || groupName.length > 60)) {
      setError('Enter a ' + (entryKind === 'patient' ? 'patient' : 'group') + ' name to call.');
      return;
    }
    setQueueSavingId(service.id);
    setError('');
    setNotice('');
    try {
      let token = csrfToken;
      if (!token) token = await refreshCsrfToken();
      const response = await fetch(
        adding
          ? API_URL + '/' + service.id + '/queue'
          : API_URL + '/' + service.id + '/queue/' + entryId + '/status',
        {
          method: adding ? 'POST' : 'PATCH',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json', 'X-CSRF-TOKEN': token },
          ...(adding
            ? { body: JSON.stringify({ name: groupName, partySize: entryKind === 'patient' ? 1 : familySize }) }
            : { body: JSON.stringify({ status: action === 'start' ? 'IN_SERVICE' : 'LEFT' }) }),
        }
      );
      if (!response.ok) throw new Error(await readError(response, 'Could not update the queue.'));
      const entryLabel = entryKind === 'patient' ? 'Patient' : 'Group';
      setNotice(adding
        ? entryLabel + ' added to the queue.'
        : entryLabel + (action === 'start' ? ' marked as started.' : ' marked as left.'));
      if (adding) {
        setFamilySizeInputs((current) => ({ ...current, [service.id]: 1 }));
        setGroupNameInputs((current) => ({ ...current, [service.id]: '' }));
      }
      await loadServices();
      await loadMyServices();
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setQueueSavingId(null);
    }
  }

  async function addRestaurantTable(service, seatCount) {
    const capacityPerUnit = Number(seatCount);
    if (!Number.isInteger(capacityPerUnit) || capacityPerUnit < 1 || capacityPerUnit > 30) {
      setError('Enter a seat count from 1 to 30.');
      return;
    }
    setRestaurantTableSavingId('new-' + service.id);
    setError('');
    setNotice('');
    try {
      let token = csrfToken;
      if (!token) token = await refreshCsrfToken();
      const response = await fetch(API_URL + '/' + service.id + '/facilities', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json', 'X-CSRF-TOKEN': token },
        body: JSON.stringify({
          label: nextRestaurantTableLabel(service.facilities),
          capacityPerUnit,
        }),
      });
      if (!response.ok) throw new Error(await readError(response, 'Could not add this table.'));
      setRestaurantTableModalServiceId(null);
      setNotice('Table added.');
      await loadServices();
      await loadMyServices();
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setRestaurantTableSavingId(null);
    }
  }

  async function removeRestaurantTable(service, facility) {
    setRestaurantTableSavingId(facility.id);
    setError('');
    setNotice('');
    try {
      let token = csrfToken;
      if (!token) token = await refreshCsrfToken();
      const response = await fetch(API_URL + '/' + service.id + '/facilities/' + facility.id, {
        method: 'DELETE',
        credentials: 'include',
        headers: { 'X-CSRF-TOKEN': token },
      });
      if (!response.ok) throw new Error(await readError(response, 'Could not remove this table.'));
      setNotice(facility.label + ' was removed.');
      await loadServices();
      await loadMyServices();
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setRestaurantTableSavingId(null);
    }
  }

  return (
    <div className="app-shell">
      <header className="topbar">
        <a className="brand" href="#top">WaitLess<span>.</span></a>
        <nav className="nav-tabs" aria-label="Main navigation">
          <button className={view === 'discover' ? 'nav-tab selected' : 'nav-tab'} onClick={() => { setView('discover'); loadServices({ silent: true }); }}>Find a service</button>
          <button className={view === 'provider' ? 'nav-tab selected' : 'nav-tab'} onClick={() => { setView('provider'); setSelectedListingId(null); }}>Provider dashboard</button>
        </nav>
      </header>

      <main id="top">
        {view === 'discover' ? (
          <>
            {selectedListing ? (
              <section className="listings-section restaurant-detail-page" aria-label={selectedListing.name + ' details'}>
                <div className="restaurant-detail-topbar">
                  <button
                    className="secondary-button"
                    type="button"
                    onClick={() => setSelectedListingId(null)}
                  >
                    {selectedCategory === 'clinic'
                      ? '← Back to Clinics'
                      : selectedCategory === 'barber'
                        ? '← Back to Barber Shops'
                        : '← Back to Restaurants'}
                  </button>
                  <button className="refresh-button" type="button" onClick={loadServices}>
                    Refresh details
                  </button>
                </div>
                {(() => {
                  const service = selectedListing;
                  const detailKind = categoryGroup(service.category);
                  const queue = getQueueStats(service);
                  const availableDoctors = detailKind === 'clinic' ? getAvailableDoctorCount(service) : null;
                  const allFacilities = service.facilities || [];
                  const freeBarberChairs = detailKind === 'barber'
                    ? allFacilities.reduce((sum, facility) => sum + Number(facility.availableUnits || 0), 0)
                    : 0;
                  const restaurantTableTiles = detailKind === 'restaurant' ? getRestaurantTableTiles(allFacilities) : [];
                  const vacantRestaurantTableCount = restaurantTableTiles.filter((table) => table.vacant).length;
                  const restaurantSeats = detailKind === 'restaurant' ? countVacantRestaurantSeats(allFacilities) : 0;
                  const freshness = getUpdateFreshness(service.updatedAt, freshnessClock);
                  return (
                    <article className="service-card restaurant-detail-card" id={'service-card-' + service.id}>
                      <div className="card-topline">
                        <span className="category-chip">{service.category}</span>
                        <div className="card-status-badges">
                          <span className={'open-status-badge ' + (service.openNow === true ? 'open' : service.openNow === false ? 'closed' : 'unreported')}>
                            {service.openNow === true ? 'Open now' : service.openNow === false ? 'Closed now' : 'Status not updated'}
                          </span>
                          {service.openNow === true && (
                            <span className={queue && queue.people === 0 ? 'availability-badge open' : 'availability-badge'}>
                              {queue ? (queue.people === 0 ? 'No queue' : 'Queue active') : 'Queue not reported'}
                            </span>
                          )}
                        </div>
                      </div>
                      <h2>{service.name}</h2>
                      <div className="service-location-row">
                        <p className="location">
                          {service.location}
                          {service.distanceKm != null && (
                            <span className="distance-pill">{formatDistance(service.distanceKm)}</span>
                          )}
                        </p>
                        {getDirectionsUrl(service) && (
                          <a className="customer-map-pin-button"
                            href={getDirectionsUrl(service)}
                            target="_blank"
                            rel="noopener noreferrer"
                            aria-label={'Directions to ' + service.name}
                            title={service.mapsUrl ? 'Open in Google Maps' : 'Open location in Google Maps'}>
                            <LocationPinIcon />
                          </a>
                        )}
                      </div>

                      {service.openNow === true ? (
                        detailKind === 'restaurant' ? (
                          <RestaurantCustomerOverview
                            service={service}
                            restaurantTableTiles={restaurantTableTiles}
                            vacantRestaurantTableCount={vacantRestaurantTableCount}
                            restaurantSeats={restaurantSeats}
                          />
                        ) : (
                        <>
                          <GraphicalQueueSummary
                            queue={queue}
                            singular={detailKind === 'clinic' ? 'patient' : 'person'}
                            pluralWord={detailKind === 'clinic' ? 'patients' : 'people'}
                          />

                          {detailKind === 'clinic' ? (
                            <GraphicalDoctorsCapacity
                              availableDoctors={availableDoctors}
                              doctors={service.doctors || []}
                            />
                          ) : (
                            <GraphicalBarberCapacity availableBarbers={freeBarberChairs} />
                          )}

                          <div className="wait-time-result">
                            <span className="wait-time-label">
                              <ClockWaitSvg />
                              {detailKind === 'clinic' ? 'Expected wait time' : 'Estimated wait'}
                            </span>
                            <strong>{formatWait(service.waitingTimeMinutes)}</strong>
                          </div>
                        </>
                        )
                      ) : (
                        <p className="closed-service-note">
                          {service.openNow === false
                            ? 'This place is closed right now. Check back later for updated queue information.'
                            : 'Queue and availability appear when the provider marks this place open.'}
                        </p>
                      )}

                      {service.openNow === true && service.crowdCameraImage && (
                        <section className="customer-crowd-camera" aria-label="Waiting area CCTV view">
                          <div className="customer-crowd-camera-header">
                            <div>
                              <h4>Waiting-area CCTV view</h4>
                              <p>Selected waiting zone shared so you can see the crowd level directly (auto-refreshes every {CCTV_SNAPSHOT_INTERVAL_SECONDS}s).</p>
                            </div>
                            <div className="customer-crowd-camera-badges">
                              <span className="availability-badge open">Live · {CCTV_SNAPSHOT_INTERVAL_SECONDS}s</span>
                              <span className={'availability-badge ' + getCrowdLevelLabel(queue).tone}>
                                {getCrowdLevelLabel(queue).label}
                              </span>
                            </div>
                          </div>
                          <img
                            key={service.crowdCameraUpdatedAt || service.id}
                            src={service.crowdCameraImage}
                            alt={service.name + ' waiting area view'}
                            className="customer-crowd-camera-img"
                          />
                          <div className="customer-crowd-camera-footer">
                            <small className="customer-crowd-camera-time">
                              {service.crowdCameraUpdatedAt
                                ? 'Snapshot at ' + new Date(service.crowdCameraUpdatedAt).toLocaleTimeString() + ' · ' + getUpdateFreshness(service.crowdCameraUpdatedAt, freshnessClock).label
                                : 'Live waiting-area snapshot'}
                              {' · No video stored · Auto-clears on close'}
                            </small>
                            <button className="text-button" type="button" onClick={() => loadServices()}>
                              Refresh snapshot
                            </button>
                          </div>
                        </section>
                      )}

                      <section className="visit-insights-panel">
                        <div className="visit-insights-heading">
                          <div>
                            <h4>Find a good time to visit</h4>
                            <p>See when this place is usually quieter or busier.</p>
                          </div>
                          <button className="secondary-button" type="button"
                            disabled={visitInsightsLoadingId === service.id}
                            onClick={() => loadVisitInsights(service)}>
                            {visitInsightsLoadingId === service.id ? 'Analyzing…' : visitInsights[service.id] ? 'Refresh times' : 'Analyze visit times'}
                          </button>
                        </div>
                        {visitInsights[service.id] && (
                          <div className="visit-insights-results">
                            <p>{visitInsights[service.id].message}</p>
                            {(visitInsights[service.id].quietPeriods.length > 0 || visitInsights[service.id].busyPeriods.length > 0) && (
                              <div className="visit-time-columns">
                                <div>
                                  <strong>Usually quieter</strong>
                                  {visitInsights[service.id].quietPeriods.length > 0 ? (
                                    visitInsights[service.id].quietPeriods.slice(0, 2).map((period) => (
                                      <span key={'quiet-' + period.period}>{period.period} · avg queue {period.averageQueue}</span>
                                    ))
                                  ) : <span>No repeated quiet periods yet</span>}
                                </div>
                                <div>
                                  <strong>Often busier</strong>
                                  {visitInsights[service.id].busyPeriods.length > 0 ? (
                                    visitInsights[service.id].busyPeriods.slice(0, 2).map((period) => (
                                      <span key={'busy-' + period.period}>{period.period} · avg queue {period.averageQueue}</span>
                                    ))
                                  ) : <span>No repeated busy periods yet</span>}
                                </div>
                              </div>
                            )}
                          </div>
                        )}
                      </section>

                      {service.latitude != null && service.longitude != null && (
                        <section className="restaurant-detail-map" aria-label={detailKind === 'clinic' ? 'Clinic location map' : detailKind === 'barber' ? 'Barber shop location map' : 'Restaurant location map'}>
                          <h4>Location on map</h4>
                          <DiscoveryMap
                            services={[service]}
                            userLocation={userLocation}
                            getQueueStats={getQueueStats}
                            formatWait={formatWait}
                            formatDistance={formatDistance}
                          />
                        </section>
                      )}

                      <p className={'updated' + (freshness.stale ? ' stale' : '')}
                        title={service.updatedAt ? new Date(service.updatedAt).toLocaleString() : undefined}>
                        {freshness.label}
                        {freshness.stale && <strong> · May be outdated</strong>}
                      </p>
                    </article>
                  );
                })()}
              </section>
            ) : (
            <>
            <section className="hero">
              <p className="eyebrow">YOUR TIME MATTERS</p>
              <h1>What service<br /><span>do you need?</span></h1>
              <p className="hero-copy">Choose a restaurant, clinic, barber shop, or faculty cabin, then check live availability before you travel.</p>
            </section>

            <section className="listings-section">
              <div className="section-heading">
                <div>
                  <p className="eyebrow">CHOOSE A SERVICE</p>
                  <h2>{selectedCategory ? selectedCategoryLabel : 'Browse service types'}</h2>
                </div>
                {selectedCategory && (
                  <button className="refresh-button" onClick={loadServices}>Refresh listings</button>
                )}
              </div>

              <div className="service-category-picker">
                <h3>Select a category</h3>
                <div className="service-category-options">
                  {customerCategories.map((category) => {
                    const count = services.filter((service) => matchesCategory(service, category.id)).length;
                    return (
                      <button
                        className={selectedCategory === category.id ? 'service-category-option active' : 'service-category-option'}
                        key={category.id}
                        type="button"
                        onClick={() => {
                          setSelectedCategory(category.id);
                          setSelectedListingId(null);
                          setBusinessSearch('');
                          if (category.id === 'faculty' && (sortBy === 'queue' || sortBy === 'wait')) {
                            setSortBy('wait');
                          }
                        }}
                        aria-pressed={selectedCategory === category.id}
                      >
                        <span className="service-category-icon" aria-hidden="true">{category.icon}</span>
                        <span className="service-category-name">{category.label}</span>
                        <span className="service-category-count">{count} {count === 1 ? 'place' : 'places'}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {selectedCategory && (
                <div className="service-search-panel">
                  <div className="service-search">
                    <label htmlFor="business-search">
                      {selectedCategory === 'faculty'
                        ? 'Search faculty cabins by professor, university/college, or department'
                        : 'Search ' + selectedCategoryLabel.toLowerCase() + ' by name or area'}
                    </label>
                    <input
                      id="business-search"
                      type="search"
                      value={businessSearch}
                      onChange={(event) => setBusinessSearch(event.target.value)}
                      placeholder={selectedCategory === 'faculty'
                        ? 'Type professor, university/college, or department'
                        : 'Type a business name or location'}
                    />
                    <div className="search-filters-row">
                      <label className="open-filter">
                        <input type="checkbox" checked={openOnly}
                          onChange={(event) => setOpenOnly(event.target.checked)} />
                        {selectedCategory === 'faculty' ? 'Show available in cabin only' : 'Show open places only'}
                      </label>
                      <label className="sort-select-label">
                        Sort by
                        <select value={sortBy} onChange={(event) => setSortBy(event.target.value)}>
                          <option value="wait">{selectedCategory === 'faculty' ? 'Available first' : 'Shortest wait'}</option>
                          <option value="distance">Nearest first</option>
                          {selectedCategory !== 'faculty' && <option value="queue">Smallest queue</option>}
                          <option value="recent">Recently updated</option>
                        </select>
                      </label>
                      <button className="secondary-button" type="button" onClick={() => setShowMap((shown) => !shown)}>
                        {showMap ? 'Hide map' : 'Show OpenStreetMap'}
                      </button>
                    </div>
                  </div>
                  <div className="location-bar">
                    <button className="secondary-button" type="button" disabled={locatingUser} onClick={detectCustomerLocation}>
                      {locatingUser ? 'Detecting location…' : '📍 Use my location'}
                    </button>
                    <div className="area-presets" aria-label="Quick area presets">
                      <span>Or pick area:</span>
                      {DEMO_AREAS.map((area) => (
                        <button
                          key={area.id}
                          type="button"
                          className={userLocation?.label === area.label ? 'area-chip active' : 'area-chip'}
                          onClick={() => {
                            setUserLocation(area);
                            setSortBy('distance');
                          }}
                        >
                          {area.label}
                        </button>
                      ))}
                      {userLocation && (
                        <button type="button" className="text-button" onClick={() => setUserLocation(null)}>
                          Clear
                        </button>
                      )}
                    </div>
                  </div>
                  {userLocation && (
                    <p className="location-active-note">
                      Showing distances from <strong>{userLocation.label}</strong>
                    </p>
                  )}
                </div>
              )}

              {selectedCategory && showMap && visibleServices.length > 0 && (
                <section className="discovery-map-section" aria-label="Nearby businesses map">
                  <div className="discovery-map-header">
                    <div>
                      <h3>Nearby map (OpenStreetMap)</h3>
                      <p>
                        {mappedVisibleCount > 0
                          ? mappedVisibleCount + ' of ' + visibleServices.length + ' listed ' + selectedCategoryLabel.toLowerCase() + ' pinned on map.'
                          : 'No coordinates pinned for these listings yet. Providers can drop a map pin in Provider dashboard.'}
                      </p>
                    </div>
                    <div className="map-legend">
                      {selectedCategory === 'faculty' ? (
                        <>
                          <span><i className="pin-dot open" /> In cabin</span>
                          <span><i className="pin-dot closed" /> Not in cabin</span>
                        </>
                      ) : (
                        <>
                          <span><i className="pin-dot open" /> No queue</span>
                          <span><i className="pin-dot busy" /> Queue active</span>
                          <span><i className="pin-dot closed" /> Closed</span>
                        </>
                      )}
                    </div>
                  </div>
                  <DiscoveryMap
                    services={visibleServices}
                    userLocation={userLocation}
                    getQueueStats={getQueueStats}
                    formatWait={formatWait}
                    formatDistance={formatDistance}
                    onSelectService={handleSelectService}
                  />
                </section>
              )}

              {selectedCategory && visibleServices.length >= 2 && (
                <section className="comparison-table-section" aria-label="Quick queue comparison">
                  <div className="comparison-table-header">
                    <h3>Compare {selectedCategoryLabel.toLowerCase()} at a glance</h3>
                    <span>Click any row to view full details</span>
                  </div>
                  <div className="comparison-table-wrap">
                    <table className="comparison-table">
                      <thead>
                        <tr>
                          <th>{selectedCategory === 'faculty' ? 'Faculty & Cabin' : 'Business'}</th>
                          <th>Status</th>
                          {selectedCategory === 'faculty' ? (
                            <th>Plan / Note</th>
                          ) : (
                            <>
                              <th>
                                {selectedCategory === 'restaurant'
                                  ? 'Tables'
                                  : selectedCategory === 'clinic'
                                    ? 'Doctors Available'
                                    : 'Barbers Available'}
                              </th>
                              <th>Queue</th>
                              <th>Estimated Wait</th>
                            </>
                          )}
                          <th>Distance</th>
                          <th>Updated</th>
                        </tr>
                      </thead>
                      <tbody>
                        {visibleServices.map((service) => {
                          const queue = getQueueStats(service);
                          const freshness = getUpdateFreshness(service.updatedAt, freshnessClock);
                          const allFacilities = service.facilities || [];
                          const restaurantTiles = selectedCategory === 'restaurant'
                            ? getRestaurantTableTiles(allFacilities)
                            : [];
                          const vacantTables = restaurantTiles.filter((table) => table.vacant).length;
                          const availableDoctors = selectedCategory === 'clinic'
                            ? getAvailableDoctorCount(service)
                            : null;
                          const freeBarbers = selectedCategory === 'barber'
                            ? allFacilities.reduce((sum, facility) => sum + Number(facility.availableUnits || 0), 0)
                            : 0;
                          const availabilitySummary = selectedCategory === 'restaurant'
                            ? (service.openNow === true
                              ? (restaurantTiles.length > 0 ? vacantTables + ' / ' + restaurantTiles.length + ' vacant' : 'Not listed')
                              : '—')
                            : selectedCategory === 'clinic'
                              ? (service.openNow === true
                                ? (availableDoctors == null ? 'Not reported' : plural(availableDoctors, 'doctor'))
                                : '—')
                              : (service.openNow === true
                                ? (allFacilities.length > 0 ? formatBarberCount(freeBarbers) : 'Not reported')
                                : '—');
                          return (
                            <tr key={'cmp-' + service.id} onClick={() => handleSelectService(service.id)}>
                              <td>
                                <strong>{service.name}</strong>
                                <small>{service.institutionName ? service.institutionName + ' · ' + service.location : service.location}</small>
                              </td>
                              <td>
                                <span className={'open-status-badge ' + (service.openNow === true ? 'open' : service.openNow === false ? 'closed' : 'unreported')}>
                                  {selectedCategory === 'faculty'
                                    ? (service.openNow === true ? 'In cabin' : service.openNow === false ? 'Not in cabin' : 'Unreported')
                                    : (service.openNow === true ? 'Open' : service.openNow === false ? 'Closed' : 'Unreported')}
                                </span>
                              </td>
                              {selectedCategory === 'faculty' ? (
                                <td>{service.offerMessage || 'No note shared'}</td>
                              ) : (
                                <>
                                  <td>{availabilitySummary}</td>
                                  <td>
                                    {service.openNow === true && queue
                                      ? plural(queue.people, 'person', 'people')
                                      : '—'}
                                  </td>
                                  <td>{service.openNow === true ? formatWait(service.waitingTimeMinutes) : 'Closed'}</td>
                                </>
                              )}
                              <td>{service.distanceKm != null ? formatDistance(service.distanceKm) : '—'}</td>
                              <td className={freshness.stale ? 'stale-cell' : ''}>{freshness.label.replace('Updated ', '')}</td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </section>
              )}

              {!selectedCategory && (
                <p className="selection-prompt">Choose a service type to find a place you have in mind.</p>
              )}

              {loading && <p className="status-message">Loading services…</p>}
              {!loading && selectedCategory && services.length === 0 && (
                <div className="empty-state">
                  <h3>No services listed yet</h3>
                  <p>Providers can add a service and share their current queue.</p>
                  <button className="primary-button" onClick={() => setView('provider')}>Add the first listing</button>
                </div>
              )}
              {!loading && selectedCategory && services.length > 0 && categoryServices.length === 0 && (
                <div className="empty-state category-empty-state">
                  <h3>No {selectedCategoryLabel.toLowerCase()} listed yet</h3>
                  <p>Try another service type or check back later.</p>
                </div>
              )}
              {!loading && selectedCategory && categoryServices.length > 0 && visibleServices.length === 0 && (
                <div className="empty-state category-empty-state">
                  <h3>{openOnly ? 'No open places match this search' : 'No matching place found'}</h3>
                  <p>{openOnly ? 'Try turning off “Show open places only” or search another area.' : 'Check the spelling or search by a nearby area.'}</p>
                </div>
              )}

              {isDetailCategory ? (
                <div className="restaurant-list" aria-label={selectedCategory === 'clinic' ? 'Clinics list' : selectedCategory === 'barber' ? 'Barber shops list' : 'Restaurants list'}>
                  {visibleServices.map((service) => {
                    const isCompactRow = selectedCategory === 'clinic' || selectedCategory === 'barber';
                    const queue = getQueueStats(service);
                    const allFacilities = service.facilities || [];
                    const restaurantTableTiles = isCompactRow ? [] : getRestaurantTableTiles(allFacilities);
                    const vacantRestaurantTableCount = restaurantTableTiles.filter((table) => table.vacant).length;
                    const restaurantSeats = isCompactRow ? 0 : allFacilities.reduce(
                      (sum, facility) => sum
                        + (Array.isArray(facility.seatVacant) && facility.seatVacant.length === Number(facility.capacityPerUnit || 0)
                          ? facility.seatVacant.filter(Boolean).length
                          : Number(facility.availableUnits || 0) * Number(facility.capacityPerUnit || 0)),
                      0
                    );
                    const freshness = getUpdateFreshness(service.updatedAt, freshnessClock);
                    return (
                      <article
                        className="service-card restaurant-list-card"
                        id={'service-card-' + service.id}
                        key={service.id}
                        role="button"
                        tabIndex={0}
                        onClick={() => handleSelectService(service.id)}
                        onKeyDown={(event) => {
                          if (event.key === 'Enter' || event.key === ' ') {
                            event.preventDefault();
                            handleSelectService(service.id);
                          }
                        }}
                      >
                        <div className="restaurant-list-main">
                          {!isCompactRow && (
                            <div className="card-topline">
                              <span className="category-chip">{service.category}</span>
                              <div className="card-status-badges">
                                <span className={'open-status-badge ' + (service.openNow === true ? 'open' : service.openNow === false ? 'closed' : 'unreported')}>
                                  {service.openNow === true ? 'Open now' : service.openNow === false ? 'Closed now' : 'Status not updated'}
                                </span>
                                {service.openNow === true && (
                                  <span className={queue && queue.people === 0 ? 'availability-badge open' : 'availability-badge'}>
                                    {queue ? (queue.people === 0 ? 'No queue' : plural(queue.people, 'person', 'people') + ' waiting') : 'Queue not reported'}
                                  </span>
                                )}
                              </div>
                            </div>
                          )}
                          {isCompactRow ? (
                            <div className="clinic-list-title-row">
                              <h3>{service.name}</h3>
                              <span className={'open-status-badge ' + (service.openNow === true ? 'open' : service.openNow === false ? 'closed' : 'unreported')}>
                                {service.openNow === true ? 'Open now' : service.openNow === false ? 'Closed now' : 'Status not updated'}
                              </span>
                            </div>
                          ) : (
                            <h3>{service.name}</h3>
                          )}
                          <p className="location">
                            {service.location}
                            {service.distanceKm != null && (
                              <span className="distance-pill">{formatDistance(service.distanceKm)}</span>
                            )}
                          </p>
                          {!isCompactRow && (
                            <div className="restaurant-list-summary">
                              {service.openNow === true ? (
                                <>
                                  <span>
                                    {restaurantTableTiles.length > 0
                                      ? vacantRestaurantTableCount + ' of ' + restaurantTableTiles.length + ' tables vacant · ' + restaurantSeats + ' seats free'
                                      : 'Tables not listed'}
                                  </span>
                                  {service.waitingTimeMinutes != null && (
                                    <span>{formatWait(service.waitingTimeMinutes)}</span>
                                  )}
                                </>
                              ) : (
                                <span>Currently closed</span>
                              )}
                              <span className={freshness.stale ? 'stale-text' : ''}>{freshness.label}</span>
                            </div>
                          )}
                        </div>
                        <div className="restaurant-list-actions">
                          {getDirectionsUrl(service) && (
                            <a
                              className="customer-map-pin-button"
                              href={getDirectionsUrl(service)}
                              target="_blank"
                              rel="noopener noreferrer"
                              aria-label={'Directions to ' + service.name}
                              title={service.mapsUrl ? 'Open in Google Maps' : 'Open location in Google Maps'}
                              onClick={(event) => event.stopPropagation()}
                            >
                              <LocationPinIcon />
                            </a>
                          )}
                          <span className="restaurant-open-details-cta">
                            {isCompactRow ? 'View details →' : 'View tables & details →'}
                          </span>
                        </div>
                      </article>
                    );
                  })}
                </div>
              ) : (
              <div className="service-grid">
                {visibleServices.map((service) => {
                  const queue = getQueueStats(service);
                  const serviceKind = categoryGroup(service.category);
                  const availableDoctors = serviceKind === 'clinic' ? getAvailableDoctorCount(service) : null;
                  const waitingSingular = serviceKind === 'clinic' ? 'patient' : 'person';
                  const waitingPlural = serviceKind === 'clinic' ? 'patients' : 'people';
                  const openFacilities = (service.facilities || []).filter(
                    (facility) => Number(facility.availableUnits || 0) > 0
                  );
                  const allFacilities = service.facilities || [];
                  const restaurantTableTiles = serviceKind === 'restaurant'
                    ? getRestaurantTableTiles(allFacilities)
                    : [];
                  const vacantRestaurantTableCount = restaurantTableTiles.filter((table) => table.vacant).length;
                  const freeBarberChairs = allFacilities.reduce(
                    (sum, facility) => sum + Number(facility.availableUnits || 0), 0
                  );
                  const restaurantSeats = countVacantRestaurantSeats(allFacilities);
                  const facilityLabels = openFacilities.map((facility) =>
                    plural(
                      facility.availableUnits,
                      (facility.label || 'unit').replace(/s$/, '') || 'unit'
                    )
                  ).join(' · ');

                  return (
                    <article className="service-card" id={'service-card-' + service.id} key={service.id}>
                      <div className="card-topline">
                        <span className="category-chip">{service.category}</span>
                        <div className="card-status-badges">
                          <span className={'open-status-badge ' + (service.openNow === true ? 'open' : service.openNow === false ? 'closed' : 'unreported')}>
                            {serviceKind === 'faculty'
                              ? (service.openNow === true ? 'In cabin' : service.openNow === false ? 'Not in cabin' : 'Status not updated')
                              : (service.openNow === true ? 'Open now' : service.openNow === false ? 'Closed now' : 'Status not updated')}
                          </span>
                          {serviceKind !== 'faculty' && service.openNow === true && (
                            <span className={queue && queue.people === 0 ? 'availability-badge open' : 'availability-badge'}>
                              {queue ? (queue.people === 0 ? 'No queue' : 'Queue active') : 'Queue not reported'}
                            </span>
                          )}
                        </div>
                      </div>
                      <h3>{service.name}</h3>
                      {service.institutionName && (
                        <p className="institution-subtitle">{service.institutionName}</p>
                      )}
                      <div className="service-location-row">
                        <p className="location">
                          {service.location}
                          {service.distanceKm != null && (
                            <span className="distance-pill">{formatDistance(service.distanceKm)}</span>
                          )}
                        </p>
                        {getDirectionsUrl(service) && (
                          <a className="customer-map-pin-button"
                            href={getDirectionsUrl(service)}
                            target="_blank"
                            rel="noopener noreferrer"
                            aria-label={'Directions to ' + service.name}
                            title={service.mapsUrl ? 'Open in Google Maps' : 'Open location in Google Maps'}>
                            <LocationPinIcon />
                          </a>
                        )}
                      </div>

                      {serviceKind === 'faculty' ? (
                        <>
                          <div className={service.openNow === true ? 'capacity-result' : 'closed-service-note'}>
                            <strong>
                              {service.openNow === true
                                ? 'Available in cabin right now'
                                : service.openNow === false
                                  ? 'Not in cabin right now'
                                  : 'Cabin availability not updated yet'}
                            </strong>
                          </div>
                          <div className="faculty-plan-box">
                            <strong>Schedule / plan note</strong>
                            <p>{service.offerMessage || 'No schedule note shared yet.'}</p>
                          </div>
                        </>
                      ) : service.openNow === true ? (
                        serviceKind === 'restaurant' ? (
                          <RestaurantCustomerOverview
                            service={service}
                            restaurantTableTiles={restaurantTableTiles}
                            vacantRestaurantTableCount={vacantRestaurantTableCount}
                            restaurantSeats={restaurantSeats}
                          />
                        ) : (
                        <>
                          <GraphicalQueueSummary
                            queue={queue}
                            singular={waitingSingular}
                            pluralWord={waitingPlural}
                          />

                          {serviceKind === 'clinic' ? (
                            <GraphicalDoctorsCapacity
                              availableDoctors={availableDoctors}
                              doctors={service.doctors || []}
                            />
                          ) : serviceKind === 'barber' ? (
                            <GraphicalBarberCapacity availableBarbers={freeBarberChairs} />
                          ) : openFacilities.length > 0 ? (
                            <div className="capacity-result">
                              <strong>
                                {categoryGroup(service.category) === 'restaurant'
                                  ? String(restaurantSeats) + ' seats available'
                                  : 'Available now'}
                              </strong>
                              <span>{facilityLabels}</span>
                            </div>
                          ) : (
                            <div className="facility-summary"><span>Availability not reported</span></div>
                          )}
                          <div className="wait-time-result">
                            <span className="wait-time-label">
                              <ClockWaitSvg />
                              {serviceKind === 'clinic' ? 'Expected wait time' : 'Estimated wait'}
                            </span>
                            <strong>{formatWait(service.waitingTimeMinutes)}</strong>
                          </div>
                        </>
                        )
                      ) : (
                        <p className="closed-service-note">
                          {service.openNow === false
                            ? 'This place is closed right now. Check back later for updated queue information.'
                            : 'Queue and availability appear when the provider marks this place open.'}
                        </p>
                      )}

                      {serviceKind !== 'faculty' && (
                      <section className="visit-insights-panel">
                        <div className="visit-insights-heading">
                          <div>
                            <h4>Find a good time to visit</h4>
                            <p>See when this place is usually quieter or busier.</p>
                          </div>
                          <button className="secondary-button" type="button"
                            disabled={visitInsightsLoadingId === service.id}
                            onClick={() => loadVisitInsights(service)}>
                            {visitInsightsLoadingId === service.id ? 'Analyzing…' : visitInsights[service.id] ? 'Refresh times' : 'Analyze visit times'}
                          </button>
                        </div>
                        {visitInsights[service.id] && (
                          <div className="visit-insights-results">
                            <p>{visitInsights[service.id].message}</p>
                            {(visitInsights[service.id].quietPeriods.length > 0 || visitInsights[service.id].busyPeriods.length > 0) && (
                              <div className="visit-time-columns">
                                <div>
                                  <strong>Usually quieter</strong>
                                  {visitInsights[service.id].quietPeriods.length > 0 ? (
                                    visitInsights[service.id].quietPeriods.slice(0, 2).map((period) => (
                                      <span key={'quiet-' + period.period}>{period.period} · avg queue {period.averageQueue}</span>
                                    ))
                                  ) : <span>No repeated quiet periods yet</span>}
                                </div>
                                <div>
                                  <strong>Often busier</strong>
                                  {visitInsights[service.id].busyPeriods.length > 0 ? (
                                    visitInsights[service.id].busyPeriods.slice(0, 2).map((period) => (
                                      <span key={'busy-' + period.period}>{period.period} · avg queue {period.averageQueue}</span>
                                    ))
                                  ) : <span>No repeated busy periods yet</span>}
                                </div>
                              </div>
                            )}
                          </div>
                        )}
                      </section>
                      )}
                      {(() => {
                        const freshness = getUpdateFreshness(service.updatedAt, freshnessClock);
                        return (
                          <p className={'updated' + (freshness.stale ? ' stale' : '')}
                            title={service.updatedAt ? new Date(service.updatedAt).toLocaleString() : undefined}>
                            {freshness.label}
                            {freshness.stale && <strong> · May be outdated</strong>}
                          </p>
                        );
                      })()}
                    </article>
                  );
                })}
              </div>
              )}
            </section>
            </>
            )}
          </>
        ) : (
          <section className="provider-section">
            <p className="eyebrow">FOR SERVICE PROVIDERS</p>
            <h1>Keep your<br /><span>queue visible.</span></h1>
            <p className="hero-copy">Share your current availability and queue so customers can decide before they travel.</p>
            {!authReady ? (
              <p className="status-message auth-status">Checking provider sign-in…</p>
            ) : !providerUser ? (
              <form className="provider-auth-card" onSubmit={submitProviderAuth}>
                <h2>{authMode === 'login' ? 'Provider sign in' : 'Create provider account'}</h2>
                <p>{authMode === 'login' ? 'Sign in to manage your business.' : 'Create an account for your business. One business listing is allowed per account.'}</p>
                <label>Email
                  <input type="email" autoComplete="email" value={authEmail}
                    onChange={(event) => setAuthEmail(event.target.value)} required />
                </label>
                <label>Password
                  <span className="password-input-wrap">
                    <input type={showAuthPassword ? 'text' : 'password'}
                      autoComplete={authMode === 'login' ? 'current-password' : 'new-password'}
                      minLength="8" value={authPassword}
                      onChange={(event) => setAuthPassword(event.target.value)} required />
                    <PasswordVisibilityButton visible={showAuthPassword} fieldName="password"
                      onClick={() => setShowAuthPassword((visible) => !visible)} />
                  </span>
                </label>
                {authMode === 'register' && (
                  <label>Confirm password
                    <span className="password-input-wrap">
                      <input type={showAuthConfirmPassword ? 'text' : 'password'}
                        autoComplete="new-password" minLength="8"
                        value={authConfirmPassword}
                        onChange={(event) => setAuthConfirmPassword(event.target.value)} required />
                      <PasswordVisibilityButton visible={showAuthConfirmPassword} fieldName="confirmation password"
                        onClick={() => setShowAuthConfirmPassword((visible) => !visible)} />
                    </span>
                  </label>
                )}
                {authMode === 'login' && (
                  <>
                    <button className="forgot-password-link" type="button"
                      onClick={() => setShowResetPlaceholder((shown) => !shown)}>
                      Forgot password?
                    </button>
                    {showResetPlaceholder && (
                      <p className="forgot-password-note" role="status">
                        Password reset by email is not set up yet. Please contact the WaitLess project administrator for help.
                      </p>
                    )}
                  </>
                )}
                <button className="primary-button" type="submit">
                  {authMode === 'login' ? 'Sign in' : 'Create account'}
                </button>
                <button className="auth-toggle" type="button" onClick={() => {
                  setAuthMode(authMode === 'login' ? 'register' : 'login');
                  setShowResetPlaceholder(false);
                  setAuthConfirmPassword('');
                  setShowAuthPassword(false);
                  setShowAuthConfirmPassword(false);
                  setError('');
                  setNotice('');
                }}>
                  {authMode === 'login' ? 'New to WaitLess? Create an account' : 'Already have an account? Sign in'}
                </button>
              </form>
            ) : (
              <>
                <div className="provider-session-banner">
                  <span>Signed in as <strong>{providerUser.email}</strong></span>
                  <div className="provider-session-actions">
                    <button className="secondary-button" type="button"
                      onClick={() => accountSettingsOpen ? closeAccountSettings() : setAccountSettingsOpen(true)}>
                      {accountSettingsOpen ? 'Close account settings' : 'Account settings'}
                    </button>
                    <button className="secondary-button" type="button" onClick={signOutProvider}>Sign out</button>
                  </div>
                </div>
                {accountSettingsOpen && (
                  <section className="provider-account-settings">
                    <div className="account-settings-heading">
                      <div>
                        <h2>Account settings</h2>
                        <p>Change the email or password you use to sign in.</p>
                      </div>
                      <button className="account-settings-close" type="button" aria-label="Close account settings"
                        onClick={closeAccountSettings}>×</button>
                    </div>
                    <div className="account-settings-grid">
                      <form className="account-settings-form" onSubmit={updateProviderEmail}>
                        <h3>Change email</h3>
                        <label>New email address
                          <input type="email" autoComplete="email" maxLength="254" required
                            value={newAccountEmail} disabled={accountSettingsSaving}
                            onChange={(event) => setNewAccountEmail(event.target.value)} />
                        </label>
                        <label>Current password
                          <span className="password-input-wrap">
                            <input type={showEmailCurrentPassword ? 'text' : 'password'}
                              autoComplete="current-password" required
                              value={emailCurrentPassword} disabled={accountSettingsSaving}
                              onChange={(event) => setEmailCurrentPassword(event.target.value)} />
                            <PasswordVisibilityButton visible={showEmailCurrentPassword} fieldName="current password"
                              onClick={() => setShowEmailCurrentPassword((visible) => !visible)} />
                          </span>
                        </label>
                        <button className="primary-button" type="submit" disabled={accountSettingsSaving}>
                          {accountSettingsSaving ? 'Saving…' : 'Update email'}
                        </button>
                      </form>
                      <form className="account-settings-form" onSubmit={updateProviderPassword}>
                        <h3>Change password</h3>
                        <label>Current password
                          <span className="password-input-wrap">
                            <input type={showPasswordCurrentPassword ? 'text' : 'password'}
                              autoComplete="current-password" required
                              value={passwordCurrentPassword} disabled={accountSettingsSaving}
                              onChange={(event) => setPasswordCurrentPassword(event.target.value)} />
                            <PasswordVisibilityButton visible={showPasswordCurrentPassword} fieldName="current password"
                              onClick={() => setShowPasswordCurrentPassword((visible) => !visible)} />
                          </span>
                        </label>
                        <label>New password
                          <span className="password-input-wrap">
                            <input type={showNewAccountPassword ? 'text' : 'password'}
                              autoComplete="new-password" minLength="8" maxLength="72" required
                              value={newAccountPassword} disabled={accountSettingsSaving}
                              onChange={(event) => setNewAccountPassword(event.target.value)} />
                            <PasswordVisibilityButton visible={showNewAccountPassword} fieldName="new password"
                              onClick={() => setShowNewAccountPassword((visible) => !visible)} />
                          </span>
                        </label>
                        <label>Confirm new password
                          <span className="password-input-wrap">
                            <input type={showConfirmAccountPassword ? 'text' : 'password'}
                              autoComplete="new-password" minLength="8" maxLength="72" required
                              value={confirmAccountPassword} disabled={accountSettingsSaving}
                              onChange={(event) => setConfirmAccountPassword(event.target.value)} />
                            <PasswordVisibilityButton visible={showConfirmAccountPassword} fieldName="password confirmation"
                              onClick={() => setShowConfirmAccountPassword((visible) => !visible)} />
                          </span>
                        </label>
                        <button className="primary-button" type="submit" disabled={accountSettingsSaving}>
                          {accountSettingsSaving ? 'Saving…' : 'Update password'}
                        </button>
                      </form>
                    </div>
                    <form className="account-danger-zone" onSubmit={deleteProviderAccount}>
                      <div className="account-danger-copy">
                        <h3>Delete account</h3>
                        <p>Permanently remove your provider account and your listed service or cabin.</p>
                      </div>
                      <div className="account-danger-controls">
                        <label>Confirm current password
                          <span className="password-input-wrap">
                            <input type={showDeleteAccountPassword ? 'text' : 'password'}
                              autoComplete="current-password" required
                              value={deleteAccountPassword} disabled={accountSettingsSaving}
                              onChange={(event) => setDeleteAccountPassword(event.target.value)} />
                            <PasswordVisibilityButton visible={showDeleteAccountPassword} fieldName="current password"
                              onClick={() => setShowDeleteAccountPassword((visible) => !visible)} />
                          </span>
                        </label>
                        <button className="danger-button" type="submit" disabled={accountSettingsSaving}>
                          {accountSettingsSaving ? 'Deleting…' : 'Delete account'}
                        </button>
                      </div>
                    </form>
                  </section>
                )}
                {myServices.length === 0 && (
                  <>


            {!providerCategory ? (
              <div className="provider-category-picker">
                <h2>What type of service do you provide?</h2>
                <p>Choose a category to see the right setup form.</p>
                <div className="service-category-options">
                  {SERVICE_CATEGORIES.map((category) => (
                    <button
                      className="service-category-option"
                      key={category.id}
                      type="button"
                      onClick={() => chooseProviderCategory(category.id)}
                    >
                      <span className="service-category-icon" aria-hidden="true">{category.icon}</span>
                      <span className="service-category-name">{category.label}</span>
                      <span className="service-category-count">Set up listing</span>
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <>
                <button className="back-button" type="button" onClick={() => setProviderCategory('')}>
                  ← Choose another service type
                </button>
                <form className="provider-form" onSubmit={addService}>
                  <div className="provider-form-title">
                    <span className="service-category-icon" aria-hidden="true">
                      {SERVICE_CATEGORIES.find((category) => category.id === providerCategory)?.icon}
                    </span>
                    <div>
                      <p className="eyebrow">NEW LISTING</p>
                      <h2>{providerCategoryName(providerCategory)} details</h2>
                    </div>
                  </div>

                  {providerCategory === 'faculty' && (
                    <label>University / College name
                      <input name="institutionName" maxLength="120" value={form.institutionName} onChange={updateForm}
                        placeholder="e.g. Jamia Millia Islamia" required />
                    </label>
                  )}
                  <label>{providerCategory === 'faculty' ? 'Faculty / Professor name' : 'Business name'}
                    <input name="name" value={form.name} onChange={updateForm}
                      placeholder={providerCategory === 'faculty' ? 'e.g. Prof. Jahiruddin' : undefined} required />
                  </label>
                  <label>{providerCategory === 'faculty' ? 'Department & cabin / room' : 'Area or location'}
                    <input name="location" value={form.location} onChange={updateForm}
                      placeholder={providerCategory === 'faculty' ? 'e.g. Dept. of Computer Science, Cabin 204' : undefined} required />
                  </label>
                  {providerCategory !== 'clinic' && providerCategory !== 'barber' && (
                    <>
                      <button className="provider-map-location-button" type="button"
                        onClick={() => setCreateMapsLinkModalOpen(true)}>
                        <LocationPinIcon />
                        {form.latitude !== '' && form.longitude !== ''
                          ? 'Edit map pin & location link'
                          : 'Set map pin & Google Maps location'}
                      </button>
                      {createMapsLinkModalOpen && (
                        <GoogleMapsLinkModal
                          title="Set business map pin"
                          value={form.mapsUrl}
                          latitude={form.latitude}
                          longitude={form.longitude}
                          onChange={(mapsUrl) => setForm((current) => ({ ...current, mapsUrl }))}
                          onCoordsChange={(latitude, longitude) =>
                            setForm((current) => ({ ...current, latitude, longitude }))
                          }
                          onClose={() => setCreateMapsLinkModalOpen(false)}
                          onSave={() => {
                            if (form.mapsUrl && !isGoogleMapsUrl(form.mapsUrl.trim())) {
                              setError('Paste an HTTPS link copied from Google Maps.');
                              return;
                            }
                            const hasLat = form.latitude !== '' && form.latitude != null;
                            const hasLng = form.longitude !== '' && form.longitude != null;
                            if (hasLat !== hasLng) {
                              setError('Provide both latitude and longitude, or clear the map pin.');
                              return;
                            }
                            setCreateMapsLinkModalOpen(false);
                            setError('');
                          }}
                        />
                      )}
                      <label className="checkbox-label provider-open-toggle">
                        <input type="checkbox" checked={form.openNow}
                          onChange={(event) => setForm((current) => ({ ...current, openNow: event.target.checked }))} />
                        {providerCategory === 'faculty' ? 'Currently in cabin' : 'Currently open'}
                      </label>
                    </>
                  )}


                  {providerCategory === 'faculty' ? (
                    <div className="editor-section faculty-details-section">
                      <div className="editor-heading">
                        <div>
                          <h3>Schedule &amp; availability note</h3>
                          <p>Let students know when you are available or your plan for the day (no queue tracking).</p>
                        </div>
                      </div>
                      <label>Plan or message for students (optional)
                        <textarea
                          name="offerMessage"
                          rows="3"
                          maxLength="240"
                          value={form.offerMessage}
                          onChange={updateForm}
                          placeholder="e.g. Available in cabin till 4:00 PM for project discussions."
                        />
                      </label>
                      <div className="faculty-preset-chips">
                        {FACULTY_NOTE_PRESETS.map((preset) => (
                          <button
                            key={preset}
                            type="button"
                            className="area-chip"
                            onClick={() => setForm((current) => ({ ...current, offerMessage: preset }))}
                          >
                            {preset}
                          </button>
                        ))}
                      </div>
                    </div>
                  ) : (providerCategory === 'clinic' || providerCategory === 'barber') ? null : (
                  <div className="editor-section">
                    <div className="editor-heading">
                      <div>
                        <h3>Table sizes and availability</h3>
                        <p>Add each table size, then enter how many are in the restaurant and vacant now.</p>
                      </div>
                      <button className="secondary-button" type="button" onClick={() =>
                        setForm((current) => ({ ...current, facilities: [...current.facilities, emptyFacility(providerCategory)] }))
                      }>Add table size</button>
                    </div>
                    {form.facilities.map((facility, index) => (
                      <div className="facility-edit-row" key={index}>
                        <label>Seats per table
                          <input type="number" min="1" value={facility.capacityPerUnit} required
                            onChange={(event) => updateFormRow('facilities', index, 'capacityPerUnit', event.target.value)} />
                        </label>
                        <label>Number of tables
                          <input type="number" min="0" value={facility.totalUnits} required
                            onChange={(event) => updateFormRow('facilities', index, 'totalUnits', event.target.value)} />
                        </label>
                        <label>Vacant now
                          <input type="number" min="0" max={facility.totalUnits} value={facility.availableUnits} required
                            onChange={(event) => updateFormRow('facilities', index, 'availableUnits', event.target.value)} />
                        </label>
                        {form.facilities.length > 1 && (
                          <button className="remove-button" type="button" onClick={() =>
                            setForm((current) => ({ ...current, facilities: current.facilities.filter((_, rowIndex) => rowIndex !== index) }))
                          }>Remove</button>
                        )}
                      </div>
                    ))}
                  </div>
                  )}

                  <input type="hidden" name="category" value={form.category} />
                  <button className="primary-button" type="submit">Publish listing</button>
                </form>
              </>
            )}
                  </>
                )}
              </>
            )}
            {myServices.length > 0 && (
            <section className="manage-listings">
              <h2>Update your listings</h2>
              {myServices.length === 0 && <p>No listings to update yet.</p>}
              {myServices.map((service) => {
                const draft = draftFor(service);
                const savedBase = baseDraft(service);
                const isFaculty = categoryGroup(service.category) === 'faculty';
                const hasUnsavedChanges = isFaculty
                  ? (draft.offerMessage || '') !== (savedBase.offerMessage || '')
                  : String(draft.waitingTimeMinutes ?? '') !== String(savedBase.waitingTimeMinutes ?? '')
                  || (categoryGroup(service.category) === 'clinic' && (
                    Number(draft.doctorCount ?? 0) !== Number(savedBase.doctorCount ?? 0)
                    || JSON.stringify(normalizeDoctorsList(draft.doctors))
                      !== JSON.stringify(normalizeDoctorsList(savedBase.doctors))
                  ))
                  || (categoryGroup(service.category) === 'barber' && (
                    Number(draft.facilities?.[0]?.availableUnits ?? 0) !== Number(savedBase.facilities?.[0]?.availableUnits ?? 0)
                    || Number(draft.queueGroups?.[0]?.groupCount ?? 0) !== Number(savedBase.queueGroups?.[0]?.groupCount ?? 0)
                  ));
                const providerQueue = getQueueStats(service);
                const clinicPatients = categoryGroup(service.category) === 'clinic'
                  ? getRestaurantFamilies(service.queueGroups)
                  : [];
                const serviceEstimate = serviceAiEstimates[service.id];
                return (
                  <article className="manage-card" key={service.id}>
                    <div className="manage-card-heading">
                      <div>
                        <h3>{service.name}</h3>
                        {isFaculty ? (
                          <>
                            <p className="location">{service.location}</p>
                            {service.institutionName && (
                              <p className="institution-subtitle">{service.institutionName}</p>
                            )}
                          </>
                        ) : (
                          <p className="location">
                            {service.category}
                            {service.institutionName ? ' · ' + service.institutionName : ''}
                            {' · ' + service.location}
                          </p>
                        )}
                      </div>
                      <button
                        className="secondary-button"
                        type="button"
                        onClick={() => setEditingProfileId(editingProfileId === service.id ? null : service.id)}
                      >
                        {editingProfileId === service.id ? 'Close profile' : 'Edit profile'}
                      </button>
                    </div>
                    {editingProfileId === service.id && (
                      <form className="manage-profile-form" onSubmit={(event) => saveProfileDetails(event, service)}>
                        <h4>Edit profile details</h4>
                        {isFaculty && (
                          <label>University / College name
                            <input
                              type="text"
                              maxLength="120"
                              required
                              value={draft.institutionName || ''}
                              onChange={(event) => setDrafts((current) => ({
                                ...current,
                                [service.id]: { ...draftFor(service), institutionName: event.target.value },
                              }))}
                            />
                          </label>
                        )}
                        <label>{isFaculty ? 'Faculty / Professor name' : 'Business name'}
                          <input
                            type="text"
                            maxLength="120"
                            required
                            value={draft.name || ''}
                            onChange={(event) => setDrafts((current) => ({
                              ...current,
                              [service.id]: { ...draftFor(service), name: event.target.value },
                            }))}
                          />
                        </label>
                        <label>{isFaculty ? 'Department & cabin / room' : 'Area or location'}
                          <input
                            type="text"
                            maxLength="200"
                            required
                            value={draft.location || ''}
                            onChange={(event) => setDrafts((current) => ({
                              ...current,
                              [service.id]: { ...draftFor(service), location: event.target.value },
                            }))}
                          />
                        </label>
                        <div className="save-actions-row">
                          <button className="primary-button" type="submit" disabled={profileSavingId === service.id}>
                            {profileSavingId === service.id ? 'Saving…' : 'Save profile'}
                          </button>
                          <button className="secondary-button" type="button" onClick={() => setEditingProfileId(null)}>
                            Cancel
                          </button>
                        </div>
                      </form>
                    )}
                    {!isFaculty && (
                      <div className="provider-customer-preview" aria-label="Live customer summary">
                        <span><strong>Customer view:</strong> {service.openNow === true ? 'Open' : service.openNow === false ? 'Closed' : 'Unreported'}</span>
                        <span>· Queue: {providerQueue ? providerQueue.people : 0}</span>
                        <span>· Wait: {formatWait(service.waitingTimeMinutes)}</span>
                        {service.latitude != null && service.longitude != null && <span>· Map pinned</span>}
                      </div>
                    )}
                    <div className="provider-open-control">
                      <span className={'open-status-badge ' + (service.openNow === true ? 'open' : service.openNow === false ? 'closed' : 'unreported')}>
                        {isFaculty
                          ? (service.openNow === true ? 'In cabin' : service.openNow === false ? 'Not in cabin' : 'Status not updated')
                          : (service.openNow === true ? 'Open now' : service.openNow === false ? 'Closed now' : 'Status not updated')}
                      </span>
                      <button className="secondary-button" type="button"
                        disabled={openStatusSavingId === service.id}
                        onClick={() => isFaculty ? saveFacultyStatus(service, service.openNow !== true) : toggleOpenStatus(service)}>
                        {openStatusSavingId === service.id
                          ? 'Saving…'
                          : isFaculty
                            ? (service.openNow === true ? 'Mark as away' : 'Mark in cabin')
                            : (service.openNow === true ? 'Mark as closed' : 'Mark as open')}
                      </button>
                    </div>
                    <button className="provider-map-location-button" type="button"
                      onClick={() => setMapsLocationModalServiceId(service.id)}>
                      <LocationPinIcon />
                      {draft.latitude !== '' && draft.latitude != null
                        ? 'Edit map pin & location link'
                        : draft.mapsUrl
                          ? 'Set map pin & edit Google Maps link'
                          : 'Set map pin & Google Maps location'}
                    </button>
                    {mapsLocationModalServiceId === service.id && (
                      <GoogleMapsLinkModal
                        title={draft.latitude !== '' && draft.latitude != null ? 'Edit map pin & location' : 'Set map pin & location'}
                        value={draft.mapsUrl || ''}
                        latitude={draft.latitude}
                        longitude={draft.longitude}
                        saving={mapsLocationSavingId === service.id}
                        onChange={(mapsUrl) => setDrafts((current) => ({
                          ...current,
                          [service.id]: { ...draftFor(service), mapsUrl },
                        }))}
                        onCoordsChange={(latitude, longitude) => setDrafts((current) => ({
                          ...current,
                          [service.id]: { ...draftFor(service), latitude, longitude },
                        }))}
                        onClose={() => setMapsLocationModalServiceId(null)}
                        onSave={() => saveMapsLocation(service)}
                      />
                    )}
                    {!isFaculty && (
                    <section className="provider-insights-panel">
                      <div className="provider-insights-heading">
                        <div>
                          <h4>Busy periods &amp; staffing</h4>
                          <p>Uses queue updates from the last 30 days to find recurring busy times.</p>
                        </div>
                        <button className="secondary-button" type="button"
                          disabled={providerInsightsLoadingId === service.id}
                          onClick={() => loadProviderInsights(service)}>
                          {providerInsightsLoadingId === service.id ? 'Analyzing…' : providerInsights[service.id] ? 'Refresh insights' : 'View insights'}
                        </button>
                      </div>
                      {providerInsights[service.id] && (
                        <div className="provider-insights-results">
                          <p className="provider-insights-message">{providerInsights[service.id].message}</p>
                          {providerInsights[service.id].busyPeriods.length > 0 && (
                            <div className="provider-busy-periods">
                              {providerInsights[service.id].busyPeriods.map((period) => (
                                <div className="provider-busy-period" key={period.period}>
                                  <strong>{period.period}</strong>
                                  <span>Average queue: {period.averageQueue} · {period.observations} updates</span>
                                </div>
                              ))}
                            </div>
                          )}
                          {providerInsights[service.id].staffingSuggestion && (
                            <p className="provider-staffing-suggestion">
                              <strong>Staffing suggestion</strong>
                              {providerInsights[service.id].staffingSuggestion}
                            </p>
                          )}
                        </div>
                      )}
                    </section>
                    )}
                    {isFaculty ? (
                      <div className="manage-editor faculty-manage-details">
                        <h4>Plan or message for students</h4>
                        <label>Availability note (optional)
                          <textarea
                            rows="3"
                            maxLength="240"
                            value={draft.offerMessage || ''}
                            placeholder="e.g. Available in cabin until 4:00 PM for project discussions."
                            onChange={(event) => setDrafts((current) => ({
                              ...current,
                              [service.id]: { ...draftFor(service), offerMessage: event.target.value },
                            }))}
                          />
                        </label>
                        <div className="faculty-preset-chips">
                          {FACULTY_NOTE_PRESETS.map((preset) => (
                            <button
                              key={preset}
                              type="button"
                              className="area-chip"
                              onClick={() => setDrafts((current) => ({
                                ...current,
                                [service.id]: { ...draftFor(service), offerMessage: preset },
                              }))}
                            >
                              {preset}
                            </button>
                          ))}
                        </div>
                        <div className="save-actions-row">
                          <button
                            className="primary-button save-button"
                            type="button"
                            disabled={openStatusSavingId === service.id}
                            onClick={() => saveFacultyStatus(service)}
                          >
                            {openStatusSavingId === service.id ? 'Saving…' : 'Save status & note'}
                          </button>
                          {hasUnsavedChanges && (
                            <span className="unsaved-changes-badge">Unsaved changes</span>
                          )}
                        </div>
                      </div>
                    ) : categoryGroup(service.category) === 'clinic' ? (
                      <div className="manage-editor clinic-manage-details">
                        <h4>Clinic details</h4>
                        <label>Available doctors in the clinic
                          <input type="number" min="0" value={draft.doctorCount}
                            onChange={(event) => updateDraftDoctorCount(service, event.target.value)} />
                        </label>
                        <div className="clinic-doctors-editor">
                          <div className="clinic-doctors-editor-header">
                            <strong>Doctors (name &amp; specialization)</strong>
                            <small>Optional — shown to visitors inside your clinic page.</small>
                          </div>
                          {(draft.doctors || []).map((doc, docIndex) => (
                            <div className="clinic-doctor-form-row" key={'doc-' + service.id + '-' + docIndex}>
                              <input
                                type="text"
                                maxLength={120}
                                placeholder="Doctor name (e.g. Dr. Ayesha Khan)"
                                aria-label={'Doctor ' + (docIndex + 1) + ' name'}
                                value={doc.name}
                                onChange={(event) => updateDraftDoctor(service, docIndex, 'name', event.target.value)}
                              />
                              <input
                                type="text"
                                maxLength={120}
                                placeholder="Specialization (e.g. General Physician)"
                                aria-label={'Doctor ' + (docIndex + 1) + ' specialization'}
                                value={doc.specialization}
                                onChange={(event) => updateDraftDoctor(service, docIndex, 'specialization', event.target.value)}
                              />
                              <button
                                type="button"
                                className="clinic-doctor-remove-btn"
                                title="Remove doctor"
                                aria-label={'Remove doctor ' + (docIndex + 1)}
                                onClick={() => removeDraftDoctor(service, docIndex)}
                              >
                                ×
                              </button>
                            </div>
                          ))}
                          <button
                            type="button"
                            className="secondary-button clinic-add-doctor-btn"
                            disabled={(draft.doctors || []).length >= 50}
                            onClick={() => addDraftDoctor(service)}
                          >
                            + Add doctor
                          </button>
                        </div>
                      </div>
                    ) : categoryGroup(service.category) === 'barber' ? (
                      <div className="manage-editor barber-manage-details">
                        <h4>Barbershop availability</h4>
                        <label>Barbers available now
                          <BarberCountStepper
                            value={draft.facilities[0]?.availableUnits ?? 0}
                            min={0}
                            max={100}
                            disabled={barberAvailabilitySavingId === service.id}
                            decrementLabel="Decrease available barbers by 1"
                            incrementLabel="Increase available barbers by 1"
                            onStep={(nextAvailable) => adjustBarberAvailability(service, nextAvailable)}
                            onInputChange={(rawValue) => updateDraftRow(service, 'facilities', 0, 'availableUnits', rawValue)}
                          />
                        </label>
                      </div>
                    ) : categoryGroup(service.category) === 'restaurant' ? (() => {
                      const tableTiles = getRestaurantTableTiles(service.facilities);
                      const vacantTables = tableTiles.filter((table) => table.vacant).length;
                      const freeSeats = countVacantRestaurantSeats(service.facilities);
                      const waitingFamilies = getRestaurantFamilies(service.queueGroups);
                      const waitingPeople = waitingFamilies.reduce((sum, family) => sum + Number(family.partySize || 0), 0);
                      const selectedPartySize = Number(familySizeInputs[service.id] ?? 1);
                      const allSeatsVacant = tableTiles.every((table) => table.seatVacant.every(Boolean));
                      const allSeatsFilled = tableTiles.every((table) => table.seatVacant.every((vacant) => !vacant));
                      const tableBusy = Boolean(restaurantTableSavingId) || tableStatusSavingId !== null;
                      return (
                        <section className="restaurant-provider-workspace" aria-label="Restaurant live management">
                          <div className="restaurant-provider-summary">
                            <span className="restaurant-summary-chip">
                              <TableDiningSvg /> {vacantTables} of {tableTiles.length} tables free
                            </span>
                            <span className="restaurant-summary-chip">
                              <ChairSeatSvg /> {plural(freeSeats, 'seat')} free
                            </span>
                            <span className={'restaurant-summary-chip' + (waitingPeople > 0 ? ' amber' : '')}>
                              <QueueLineIcon /> {plural(waitingPeople, 'person')} waiting ({plural(waitingFamilies.length, 'group')})
                            </span>
                            <span className="restaurant-summary-chip">
                              <ClockWaitSvg /> {formatWait(service.waitingTimeMinutes)}
                            </span>
                          </div>

                          <div className="restaurant-provider-columns">
                            <div className="manage-editor restaurant-manage-editor">
                              <div className="editor-heading">
                                <div>
                                  <h4>Table status</h4>
                                  <p>Tap each seat to mark it vacant or filled.</p>
                                </div>
                              </div>
                              <div className="restaurant-table-toolbar">
                                <button className="restaurant-add-table-button" type="button" disabled={tableBusy}
                                  onClick={() => {
                                    setNewRestaurantTableSeats('4');
                                    setRestaurantTableModalServiceId(service.id);
                                  }}>
                                  <span aria-hidden="true">+</span> Add a table
                                </button>
                                {tableTiles.length > 0 && (
                                  <>
                                    <button className="fill-restaurant-tables-button" type="button"
                                      disabled={tableBusy || allSeatsFilled}
                                      title={allSeatsFilled ? 'All tables and seats are already filled' : 'Mark every table and seat filled'}
                                      onClick={() => updateAllRestaurantTables(service, false)}>
                                      {restaurantTableSavingId === 'fill-' + service.id ? 'Filling…' : 'Fill all tables'}
                                    </button>
                                    <button className="clear-restaurant-tables-button" type="button"
                                      disabled={tableBusy || allSeatsVacant}
                                      title={allSeatsVacant ? 'All tables and seats are already vacant' : 'Mark every table seat vacant'}
                                      onClick={() => updateAllRestaurantTables(service, true)}>
                                      {restaurantTableSavingId === 'clear-' + service.id ? 'Clearing…' : 'Clear all tables'}
                                    </button>
                                  </>
                                )}
                              </div>
                              {restaurantTableModalServiceId === service.id && (
                                <div className="restaurant-modal-backdrop" onClick={() => setRestaurantTableModalServiceId(null)}>
                                  <section className="restaurant-add-table-modal" role="dialog" aria-modal="true"
                                    aria-labelledby="add-table-title" onClick={(event) => event.stopPropagation()}>
                                    <span className="restaurant-modal-icon" aria-hidden="true">＋</span>
                                    <h3 id="add-table-title">Add a table</h3>
                                    <p>How many seats does this table have?</p>
                                    <label>Number of seats
                                      <input autoFocus type="number" min="1" max="30"
                                        value={newRestaurantTableSeats}
                                        onChange={(event) => setNewRestaurantTableSeats(event.target.value)}
                                        onKeyDown={(event) => {
                                          if (event.key === 'Enter') addRestaurantTable(service, newRestaurantTableSeats);
                                          if (event.key === 'Escape') setRestaurantTableModalServiceId(null);
                                        }} />
                                    </label>
                                    <div className="restaurant-modal-actions">
                                      <button className="secondary-button" type="button"
                                        onClick={() => setRestaurantTableModalServiceId(null)}>Cancel</button>
                                      <button className="primary-button" type="button"
                                        disabled={restaurantTableSavingId === 'new-' + service.id}
                                        onClick={() => addRestaurantTable(service, newRestaurantTableSeats)}>
                                        {restaurantTableSavingId === 'new-' + service.id ? 'Adding…' : 'Add table'}
                                      </button>
                                    </div>
                                  </section>
                                </div>
                              )}
                              <div className="restaurant-table-legend" aria-label="Table status legend">
                                <span><i className="vacant-dot" /> Vacant</span>
                                <span><i className="occupied-dot" /> Filled</span>
                              </div>
                              <div className="restaurant-table-map provider-table-map">
                                {tableTiles.map((table) => (
                                  <div className="restaurant-table-admin-card" key={table.key}>
                                    {table.facility.totalUnits === 1 && (
                                      <button className="restaurant-table-remove-icon" type="button"
                                        aria-label={'Remove ' + table.label}
                                        title={'Remove ' + table.label}
                                        disabled={restaurantTableSavingId === table.facility.id || restaurantTableSavingId === 'clear-' + service.id || restaurantTableSavingId === 'fill-' + service.id}
                                        onClick={() => removeRestaurantTable(service, table.facility)}>
                                        ×
                                      </button>
                                    )}
                                    <RestaurantTableDiagram
                                      table={table}
                                      provider
                                      busy={tableStatusSavingId === table.facility.id || restaurantTableSavingId === table.facility.id || restaurantTableSavingId === 'clear-' + service.id || restaurantTableSavingId === 'fill-' + service.id}
                                      onSeatToggle={(selectedTable, seatIndex) => toggleRestaurantSeat(service, selectedTable, seatIndex)}
                                      onToggleTable={(selectedTable, vacant) => setTableSeats(service, selectedTable, vacant)}
                                    />
                                  </div>
                                ))}
                              </div>
                              {tableTiles.length === 0 && <p>No tables added yet.</p>}
                            </div>

                            <div className="manage-editor restaurant-queue-editor">
                              <div className="editor-heading">
                                <div>
                                  <h4>Groups in queue</h4>
                                  <p>{plural(freeSeats, 'free seat')} · {plural(waitingPeople, 'person')} waiting</p>
                                </div>
                              </div>
                              <div className="family-add-row">
                                <label>Name to call
                                  <input
                                    type="text"
                                    maxLength="60"
                                    value={groupNameInputs[service.id] ?? ''}
                                    onChange={(event) => setGroupNameInputs((current) => ({ ...current, [service.id]: event.target.value }))}
                                    onKeyDown={(event) => {
                                      if (event.key === 'Enter') {
                                        event.preventDefault();
                                        changeRestaurantQueue(service, 'add');
                                      }
                                    }}
                                    placeholder="Person's name"
                                  />
                                </label>
                                <label>People in group
                                  <input
                                    type="number"
                                    min="1"
                                    max="30"
                                    value={familySizeInputs[service.id] ?? 1}
                                    onChange={(event) => setFamilySizeInputs((current) => ({ ...current, [service.id]: event.target.value }))}
                                  />
                                </label>
                                <button className="add-family-button" type="button" aria-label="Add group to queue"
                                  title="Add group" disabled={queueSavingId === service.id}
                                  onClick={() => changeRestaurantQueue(service, 'add')}>+</button>
                              </div>
                              <div className="restaurant-party-chips" role="group" aria-label="Quick party size">
                                {[1, 2, 3, 4, 6].map((size) => (
                                  <button
                                    key={size}
                                    type="button"
                                    className={'party-size-chip' + (selectedPartySize === size ? ' selected' : '')}
                                    onClick={() => setFamilySizeInputs((current) => ({ ...current, [service.id]: size }))}
                                  >
                                    {plural(size, 'person')}
                                  </button>
                                ))}
                              </div>
                              <div className="provider-family-list">
                                {waitingFamilies.map((family, index) => (
                                  <div className="provider-family-entry" key={family.key}>
                                    <span><strong>{family.name || 'Group ' + (index + 1)}</strong> · {plural(family.partySize, 'person')}</span>
                                    <div className="queue-entry-actions">
                                      <button className="secondary-button" type="button" disabled={queueSavingId === service.id}
                                        onClick={() => changeRestaurantQueue(service, 'start', family.entryId)}>
                                        {queueSavingId === service.id ? 'Updating…' : 'Start service'}
                                      </button>
                                      <button className="remove-button" type="button" disabled={queueSavingId === service.id}
                                        onClick={() => changeRestaurantQueue(service, 'left', family.entryId)}>
                                        Mark left
                                      </button>
                                    </div>
                                  </div>
                                ))}
                                {waitingFamilies.length === 0 && <p className="restaurant-queue-empty">No groups currently in queue.</p>}
                              </div>
                              <WaitEstimatePanel
                                service={service}
                                estimate={serviceEstimate}
                                loading={serviceAiLoadingId === service.id}
                                publishing={waitEstimatePublishingId === service.id}
                                onGenerate={() => generateServiceWaitEstimate(service)}
                                onUse={(minutes) => updateDraftWait(service, minutes)}
                                onPublish={(minutes) => publishRestaurantWaitEstimate(service, minutes)}
                              />
                              <div className="restaurant-wait-editor">
                                <label htmlFor={`restaurant-wait-${service.id}`}>
                                  Wait time shown to customers (minutes)
                                  <input
                                    id={`restaurant-wait-${service.id}`}
                                    type="number"
                                    min="0"
                                    max="240"
                                    placeholder="e.g. 15"
                                    value={draft.waitingTimeMinutes ?? ''}
                                    onChange={(event) => updateDraftWait(service, event.target.value)}
                                  />
                                </label>
                                <div className="restaurant-wait-actions">
                                  <button
                                    className="primary-button save-button"
                                    type="button"
                                    disabled={waitEstimatePublishingId === service.id || String(draft.waitingTimeMinutes ?? '').trim() === ''}
                                    onClick={() => publishRestaurantWaitEstimate(service, draft.waitingTimeMinutes)}
                                  >
                                    {waitEstimatePublishingId === service.id ? 'Saving…' : 'Save wait time'}
                                  </button>
                                  {service.waitingTimeMinutes != null && (
                                    <button
                                      className="secondary-button"
                                      type="button"
                                      disabled={waitEstimatePublishingId === service.id}
                                      onClick={() => publishRestaurantWaitEstimate(service, null)}
                                    >
                                      Clear
                                    </button>
                                  )}
                                  {hasUnsavedChanges && (
                                    <span className="unsaved-changes-badge">Unsaved changes</span>
                                  )}
                                </div>
                              </div>
                            </div>
                          </div>
                        </section>
                      );
                    })() : (
                    <div className="manage-editor">
                      <h4>Facilities</h4>
                      {(draft.facilities || []).map((facility, index) => (
                        <div className="manage-row manage-facility-row" key={facility.id || index}>
                          <label>Facility name
                            <input value={facility.label} onChange={(event) => updateDraftRow(service, 'facilities', index, 'label', event.target.value)} />
                          </label>
                          <label>People per unit
                            <input type="number" min="1" value={facility.capacityPerUnit}
                              onChange={(event) => updateDraftRow(service, 'facilities', index, 'capacityPerUnit', event.target.value)} />
                          </label>
                          <label>Total units
                            <input type="number" min="0" value={facility.totalUnits}
                              onChange={(event) => updateDraftRow(service, 'facilities', index, 'totalUnits', event.target.value)} />
                          </label>
                          <label>Free now
                            <input type="number" min="0" max={facility.totalUnits} value={facility.availableUnits}
                              onChange={(event) => updateDraftRow(service, 'facilities', index, 'availableUnits', event.target.value)} />
                          </label>
                          <label className="checkbox-label">
                            <input type="checkbox" checked={facility.canCombine}
                              onChange={(event) => updateDraftRow(service, 'facilities', index, 'canCombine', event.target.checked)} />
                            Units can combine
                          </label>
                          <button className="remove-button" type="button" onClick={() => {
                            const next = draft.facilities.filter((_, rowIndex) => rowIndex !== index);
                            setDrafts((current) => ({ ...current, [service.id]: { ...draft, facilities: next } }));
                          }}>Remove</button>
                        </div>
                      ))}
                      <button className="secondary-button" type="button" onClick={() => {
                        const next = [...(draft.facilities || []), emptyFacility(categoryGroup(service.category))];
                        setDrafts((current) => ({ ...current, [service.id]: { ...draft, facilities: next } }));
                      }}>Add facility</button>
                    </div>
                    )}
                    {isFaculty || categoryGroup(service.category) === 'restaurant' ? null : categoryGroup(service.category) === 'clinic' ? (
                      <div className="manage-editor clinic-queue-editor">
                        <div className="editor-heading">
                          <div>
                            <h4>Patients in queue</h4>
                            <p>Add each patient by name as they register.</p>
                          </div>
                        </div>
                        <div className="family-add-row">
                          <label>Name to call
                            <input type="text" maxLength="60" placeholder="Patient's name"
                              value={groupNameInputs[service.id] ?? ''}
                              onChange={(event) => setGroupNameInputs((current) => ({ ...current, [service.id]: event.target.value }))} />
                          </label>
                          <button className="add-family-button" type="button" aria-label="Add patient to queue"
                            title="Add patient" disabled={queueSavingId === service.id}
                            onClick={() => changeRestaurantQueue(service, 'add', null, 'patient')}>+</button>
                        </div>
                        <div className="provider-family-list">
                          {clinicPatients.map((patient) => (
                            <div className="provider-family-entry" key={patient.key}>
                              <span><strong>{patient.name || 'Name not recorded'}</strong></span>
                              <div className="queue-entry-actions">
                                <button className="secondary-button" type="button" disabled={queueSavingId === service.id}
                                  onClick={() => changeRestaurantQueue(service, 'start', patient.entryId, 'patient')}>
                                  {queueSavingId === service.id ? 'Updating…' : 'Start service'}
                                </button>
                                <button className="remove-button" type="button" disabled={queueSavingId === service.id}
                                  onClick={() => changeRestaurantQueue(service, 'left', patient.entryId, 'patient')}>
                                  Mark left
                                </button>
                              </div>
                            </div>
                          ))}
                          {clinicPatients.length === 0 && <p className="restaurant-queue-empty">No patients currently in queue.</p>}
                        </div>
                      </div>
                    ) : (
                      <div className="manage-editor">
                        <h4>People in queue</h4>
                        <label>Number of people in queue
                          {categoryGroup(service.category) === 'barber' ? (
                            <BarberCountStepper
                              value={draft.queueGroups[0]?.groupCount ?? 0}
                              min={0}
                              max={200}
                              disabled={queueSavingId === service.id}
                              decrementLabel="Decrease queue count by 1"
                              incrementLabel="Increase queue count by 1"
                              onStep={(nextCount) => adjustBarberQueue(service, nextCount)}
                              onInputChange={(rawValue) => updateDraftRow(service, 'queueGroups', 0, 'groupCount', rawValue)}
                            />
                          ) : (
                            <input type="number" min="0" value={draft.queueGroups[0]?.groupCount ?? 0}
                              onChange={(event) => updateDraftRow(service, 'queueGroups', 0, 'groupCount', event.target.value)} />
                          )}
                        </label>
                      </div>
                    )}
                    {!isFaculty && categoryGroup(service.category) !== 'restaurant' && (
                      <>
                        {['clinic', 'barber'].includes(categoryGroup(service.category)) && (
                          <WaitEstimatePanel
                            service={service}
                            estimate={serviceEstimate}
                            loading={serviceAiLoadingId === service.id}
                            publishing={false}
                            onGenerate={() => generateServiceWaitEstimate(service)}
                            onUse={(minutes) => updateDraftWait(service, minutes)}
                            onPublish={() => {}}
                          />
                        )}
                        <label>{categoryGroup(service.category) === 'clinic' ? 'Expected wait time (minutes)' : 'Estimated wait (minutes)'}
                          <input type="number" min="0" max="240" placeholder="e.g. 15"
                            value={draft.waitingTimeMinutes ?? ''}
                            onChange={(event) => updateDraftWait(service, event.target.value)} />
                        </label>
                        <div className="save-actions-row">
                          <button className="primary-button save-button" onClick={() => saveService(service)}>Save update</button>
                          {service.waitingTimeMinutes != null && (
                            <button
                              className="secondary-button"
                              type="button"
                              disabled={waitEstimatePublishingId === service.id}
                              onClick={() => publishRestaurantWaitEstimate(service, null)}
                            >
                              {waitEstimatePublishingId === service.id ? 'Clearing…' : 'Clear wait'}
                            </button>
                          )}
                          {hasUnsavedChanges && (
                            <span className="unsaved-changes-badge">Unsaved changes</span>
                          )}
                        </div>
                      </>
                    )}
                    {!isFaculty && (
                      <CameraCrowdPanel
                        service={service}
                        feed={cctvFeeds[service.id]}
                        countdown={cctvCountdowns[service.id]}
                        freshnessClock={freshnessClock}
                        onLoadVideoFile={loadCctvVideoFile}
                        onClearVideoFeed={clearCctvVideoFeed}
                        onCropChange={updateCctvCropBox}
                        onToggleAutoSnapshots={toggleCctvAutoSnapshots}
                        onToggleBlurFaces={toggleCctvBlurFaces}
                        onCaptureNow={(id) => captureAndPublishCctvFrame(id, { silentNotice: false })}
                        onTogglePlayback={toggleCctvPlayback}
                        onRemovePublished={(id) => publishCctvSnapshot(id, null, { silentNotice: false })}
                        onRegisterVideo={registerCctvVideo}
                        onSavePlaybackTime={saveCctvPlaybackTime}
                        onRestorePlaybackTime={restoreCctvPlaybackTime}
                        onVideoLoadedData={handleCctvVideoLoadedData}
                      />
                    )}
                  </article>
                );
              })}
            </section>
            )}
          </section>
        )}

      </main>
      {Object.entries(cctvFeeds).map(([serviceIdKey, feed]) => (
        <CctvAutoSnapshotRunner
          key={serviceIdKey}
          serviceId={Number(serviceIdKey)}
          feed={feed}
          renderHiddenVideo={view !== 'provider'}
          onRegisterVideo={registerCctvVideo}
          onSavePlaybackTime={saveCctvPlaybackTime}
          onRestorePlaybackTime={restoreCctvPlaybackTime}
          onCaptureTick={(id) => captureAndPublishCctvFrame(id, { silentNotice: true, skipOpenPrompt: true })}
          onCountdownTick={handleCctvCountdownTick}
        />
      ))}
      {(error || notice) && (
        <div className="toast-stack" aria-live="polite">
          {error && (
            <div className="toast-banner error" role="alert">
              <span>{error}</span>
              <button type="button" aria-label="Dismiss error" onClick={() => setError('')}>×</button>
            </div>
          )}
          {notice && (
            <div className="toast-banner success" role="status">
              <span>{notice}</span>
              <button type="button" aria-label="Dismiss notice" onClick={() => setNotice('')}>×</button>
            </div>
          )}
        </div>
      )}
      <footer>WaitLess · Find time for what matters.</footer>
    </div>
  );
}

export default App;
