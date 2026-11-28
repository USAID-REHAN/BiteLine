import 'leaflet/dist/leaflet.css';
import { useEffect } from 'react';
import { CircleMarker, MapContainer, Polyline, TileLayer, Tooltip, useMap, useMapEvents } from 'react-leaflet';
import type { LatLng } from '../core/types';

export interface MapDot extends LatLng {
  id: string;
  label: string;
  color: string;
  radius?: number;
  /** Outline colour; defaults to white. */
  ring?: string;
  ringWidth?: number;
  ringOpacity?: number;
  /** Fill opacity. */
  opacity?: number;
  permanent?: boolean;
  onClick?: () => void;
}

export interface MapLine {
  id: string;
  points: [number, number][];
  color: string;
  weight?: number;
  dashed?: boolean;
  /** Draw once from start to end. */
  animate?: boolean;
}

function Fit({ points, fitKey, maxZoom }: { points: LatLng[]; fitKey: string; maxZoom: number }) {
  const map = useMap();
  useEffect(() => {
    // The container may have been sized after Leaflet measured it (tabs, frames).
    const id = window.setTimeout(() => {
      map.invalidateSize();
      if (points.length === 1) map.setView([points[0].lat, points[0].lng], 12);
      else if (points.length > 1) {
        map.fitBounds(points.map((p) => [p.lat, p.lng] as [number, number]), { padding: [40, 40], maxZoom });
      }
    }, 60);
    return () => window.clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fitKey, map]);
  return null;
}

/** Lets someone set their position by tapping the map. */
function Picker({ onPick }: { onPick: (p: LatLng) => void }) {
  useMapEvents({ click: (e) => onPick({ lat: e.latlng.lat, lng: e.latlng.lng }) });
  return null;
}

/**
 * OpenStreetMap with our dots and lines. The tiles are toned down in CSS so the data leads:
 * 'roads' keeps streets readable for someone travelling, 'quiet' is nearly grey for dashboards.
 * If tiles cannot load, the dots still tell the story.
 */
export default function RegionMap({
  dots, lines = [], fit, fitKey, className = '', tone = 'roads', maxZoom = 13, onPick,
}: {
  /** Called with the point when the map itself is tapped. */
  onPick?: (p: LatLng) => void;
  dots: MapDot[];
  lines?: MapLine[];
  fit: LatLng[];
  fitKey: string;
  className?: string;
  tone?: 'roads' | 'quiet';
  maxZoom?: number;
}) {
  return (
    <div dir="ltr" className={`map-${tone} overflow-hidden ${className}`}>
      <MapContainer center={[33.6, 72.85]} zoom={9} scrollWheelZoom={false} className="h-full w-full" attributionControl>
        <TileLayer attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' url="https://tile.openstreetmap.org/{z}/{x}/{y}.png" />
        <Fit points={fit} fitKey={fitKey} maxZoom={maxZoom} />
        {onPick && <Picker onPick={onPick} />}
        {lines.map((l) => (
          <Polyline
            key={l.id}
            positions={l.points}
            pathOptions={{
              color: l.color,
              weight: l.weight ?? 5,
              opacity: 0.92,
              lineCap: 'round',
              dashArray: l.dashed ? '4 9' : undefined,
              className: l.animate ? 'route-line' : undefined,
            }}
          />
        ))}
        {dots.map((d) => (
          <CircleMarker
            key={d.id}
            center={[d.lat, d.lng]}
            radius={d.radius ?? 7}
            pathOptions={{ color: d.ring ?? '#ffffff', weight: d.ringWidth ?? 2.5, opacity: d.ringOpacity ?? 1, fillColor: d.color, fillOpacity: d.opacity ?? 1 }}
            eventHandlers={d.onClick ? { click: d.onClick } : undefined}
          >
            <Tooltip direction="top" offset={[0, -8]} permanent={d.permanent}>
              {d.label}
            </Tooltip>
          </CircleMarker>
        ))}
      </MapContainer>
    </div>
  );
}
