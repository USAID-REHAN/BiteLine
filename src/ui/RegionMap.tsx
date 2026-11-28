import 'leaflet/dist/leaflet.css';
import { useEffect } from 'react';
import { CircleMarker, MapContainer, Polyline, TileLayer, Tooltip, useMap } from 'react-leaflet';
import type { LatLng } from '../core/types';

export interface MapDot extends LatLng {
  id: string;
  label: string;
  color: string;
  radius?: number;
  /** Outline colour; defaults to white. */
  ring?: string;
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

function Fit({ points, fitKey }: { points: LatLng[]; fitKey: string }) {
  const map = useMap();
  useEffect(() => {
    // The container may have been sized after Leaflet measured it (tabs, frames).
    const id = window.setTimeout(() => {
      map.invalidateSize();
      if (points.length === 1) map.setView([points[0].lat, points[0].lng], 12);
      else if (points.length > 1) {
        map.fitBounds(points.map((p) => [p.lat, p.lng] as [number, number]), { padding: [36, 36], maxZoom: 13 });
      }
    }, 60);
    return () => window.clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fitKey, map]);
  return null;
}

/** OpenStreetMap with our dots and lines. If tiles cannot load, the dots still tell the story. */
export default function RegionMap({
  dots, lines = [], fit, fitKey, className = '',
}: {
  dots: MapDot[];
  lines?: MapLine[];
  fit: LatLng[];
  fitKey: string;
  className?: string;
}) {
  return (
    <div dir="ltr" className={`overflow-hidden ${className}`}>
      <MapContainer center={[33.6, 72.85]} zoom={9} scrollWheelZoom={false} className="h-full w-full" attributionControl>
        <TileLayer attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' url="https://tile.openstreetmap.org/{z}/{x}/{y}.png" />
        <Fit points={fit} fitKey={fitKey} />
        {lines.map((l) => (
          <Polyline
            key={l.id}
            positions={l.points}
            pathOptions={{
              color: l.color,
              weight: l.weight ?? 5,
              opacity: 0.9,
              dashArray: l.dashed ? '6 10' : undefined,
              className: l.animate ? 'route-line' : undefined,
            }}
          />
        ))}
        {dots.map((d) => (
          <CircleMarker
            key={d.id}
            center={[d.lat, d.lng]}
            radius={d.radius ?? 7}
            pathOptions={{ color: d.ring ?? '#ffffff', weight: 2, fillColor: d.color, fillOpacity: d.opacity ?? 1 }}
            eventHandlers={d.onClick ? { click: d.onClick } : undefined}
          >
            <Tooltip direction="top" offset={[0, -6]} permanent={d.permanent}>
              {d.label}
            </Tooltip>
          </CircleMarker>
        ))}
      </MapContainer>
    </div>
  );
}
