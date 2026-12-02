import { useEffect, useMemo, useRef, useState } from "react";
import L from "leaflet";
import { Compass, Layers, LocateFixed, Map as MapIcon } from "lucide-react";
import type {
  ComplaintNetworkContextResponse,
  ParsedNetworkModel,
  ScenarioResult,
} from "@/services/networkIntelligenceApi";
import type {
  Facility,
  Junction,
  Pipeline,
  Pump,
  Reservoir,
  Valve,
} from "@/types/aquapilot";
import type { SelectedAsset } from "@/components/network/NetworkSchematic";
import type { SelectedNetworkElement } from "@/components/network/HydraulicNetworkMap";

export type TileStyle = "osm" | "dark" | "satellite";

export interface GeoLocalityOption {
  id: string;
  label: string;
  city: string;
  minLat: number;
  maxLat: number;
  minLng: number;
  maxLng: number;
}

export const GEO_LOCALITIES: GeoLocalityOption[] = [
  {
    id: "mysuru-central",
    label: "Mysuru — Central Corridor",
    city: "Mysuru",
    minLat: 12.293,
    maxLat: 12.323,
    minLng: 76.622,
    maxLng: 76.672,
  },
  {
    id: "mysuru-south",
    label: "Mysuru — South Ring & Kuvempunagar",
    city: "Mysuru",
    minLat: 12.266,
    maxLat: 12.294,
    minLng: 76.618,
    maxLng: 76.668,
  },
  {
    id: "bengaluru-indiranagar",
    label: "Bengaluru — Indiranagar",
    city: "Bengaluru",
    minLat: 12.966,
    maxLat: 12.990,
    minLng: 77.624,
    maxLng: 77.660,
  },
  {
    id: "mandya-town",
    label: "Mandya — Town Distribution",
    city: "Mandya",
    minLat: 12.511,
    maxLat: 12.536,
    minLng: 76.881,
    maxLng: 76.916,
  },
  {
    id: "hassan-urban",
    label: "Hassan — Urban Zone",
    city: "Hassan",
    minLat: 12.993,
    maxLat: 13.020,
    minLng: 76.084,
    maxLng: 76.121,
  },
];

export interface GeoMapLayerVisibility {
  pipes: boolean;
  junctions: boolean;
  valves: boolean;
  pumps: boolean;
  reservoirs: boolean;
  facilities: boolean;
  labels: boolean;
}

export const DEFAULT_GEO_LAYERS: GeoMapLayerVisibility = {
  pipes: true,
  junctions: true,
  valves: true,
  pumps: true,
  reservoirs: true,
  facilities: true,
  labels: true,
};

const TILE_CONFIG: Record<
  TileStyle,
  { label: string; url: string; attribution: string; className?: string }
> = {
  osm: {
    label: "OpenStreetMap",
    url: "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png",
    attribution: "&copy; OpenStreetMap contributors",
  },
  dark: {
    label: "Dark Civic",
    url: "https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png",
    attribution: "&copy; OpenStreetMap &copy; CARTO",
  },
  satellite: {
    label: "Satellite",
    url: "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
    attribution: "Tiles &copy; Esri",
  },
};

function looksLikeLatLng(pts: { x: number; y: number }[]): boolean {
  if (pts.length === 0) return false;
  return pts.every(
    (p) =>
      Math.abs(p.x) <= 180 &&
      Math.abs(p.y) <= 90 &&
      Math.abs(p.x) > 10 &&
      Math.abs(p.y) > 5 &&
      p.y < 85 &&
      !(p.x > 80 && p.y > 45),
  );
}

function buildGeoProjector(
  pts: { x: number; y: number }[],
  locality: GeoLocalityOption,
  forceLocalityProjection: boolean,
) {
  const centerLat = (locality.minLat + locality.maxLat) / 2;
  const centerLng = (locality.minLng + locality.maxLng) / 2;
  if (pts.length === 0) {
    return () => [centerLat, centerLng] as [number, number];
  }
  if (!forceLocalityProjection && looksLikeLatLng(pts)) {
    return (x: number, y: number) => [y, x] as [number, number];
  }
  const xs = pts.map((p) => p.x);
  const ys = pts.map((p) => p.y);
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);
  const spanX = Math.max(maxX - minX, 1e-5);
  const spanY = Math.max(maxY - minY, 1e-5);

  return (x: number, y: number) => {
    const nx = (x - minX) / spanX;
    // Invert vertical axis when coordinates are non-WGS84 screen coordinates
    const ny = looksLikeLatLng(pts) ? (y - minY) / spanY : 1 - (y - minY) / spanY;
    const lat = locality.minLat + ny * (locality.maxLat - locality.minLat);
    const lng = locality.minLng + nx * (locality.maxLng - locality.minLng);
    return [lat, lng] as [number, number];
  };
}

interface EpanetGeoProps {
  mode: "epanet";
  model: ParsedNetworkModel;
  scenario: ScenarioResult | null;
  selectedElement: SelectedNetworkElement | null;
  onSelectElement: (sel: SelectedNetworkElement) => void;
  suspectedPipeId?: string | null;
  complaintContext?: ComplaintNetworkContextResponse | null;
  pumps?: Pump[];
  layers?: GeoMapLayerVisibility;
  localityId?: string;
  showLabels?: boolean;
  heightClassName?: string;
}

interface DemoGeoProps {
  mode: "demo";
  pipelines: Pipeline[];
  junctions: Junction[];
  reservoirs: Reservoir[];
  valves: Valve[];
  pumps?: Pump[];
  facilities: Facility[];
  selectedAsset: SelectedAsset | null;
  onSelectAsset: (asset: SelectedAsset) => void;
  highlightPipeIds?: string[];
  layers?: GeoMapLayerVisibility;
  localityId?: string;
  showLabels?: boolean;
  heightClassName?: string;
}

export type GeoNetworkMapProps = EpanetGeoProps | DemoGeoProps;

export default function GeoNetworkMap(props: GeoNetworkMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const tileLayerRef = useRef<L.TileLayer | null>(null);
  const overlayGroupRef = useRef<L.LayerGroup | null>(null);
  const fittedKeyRef = useRef<string>("");

  const [tileStyle, setTileStyle] = useState<TileStyle>("osm");
  const [fitVersion, setFitVersion] = useState(0);

  const isJsdom =
    typeof navigator !== "undefined" &&
    navigator.userAgent.toLowerCase().includes("jsdom");

  const activeLocality = useMemo(
    () =>
      GEO_LOCALITIES.find((loc) => loc.id === props.localityId) ??
      GEO_LOCALITIES[0],
    [props.localityId],
  );

  const activeLayers: GeoMapLayerVisibility = useMemo(
    () => ({
      ...DEFAULT_GEO_LAYERS,
      ...(props.layers ?? {}),
      labels:
        props.layers?.labels ??
        props.showLabels ??
        DEFAULT_GEO_LAYERS.labels,
    }),
    [props.layers, props.showLabels],
  );

  const mapStats = useMemo(() => {
    if (props.mode === "epanet") {
      return {
        pipes: props.model.pipes.length,
        nodes: props.model.junctions.length + props.model.reservoirs.length,
        valves: props.model.valves.length,
        pumps: props.pumps?.length ?? props.model.readiness.pump_count,
        facilities: props.model.facilities.length,
        key: `epanet-${props.model.readiness.model_id}-${props.model.pipes.length}-${activeLocality.id}`,
      };
    }
    return {
      pipes: props.pipelines.length,
      nodes: props.junctions.length + props.reservoirs.length,
      valves: props.valves.length,
      pumps: props.pumps?.length ?? 0,
      facilities: props.facilities.length,
      key: `demo-${props.pipelines.length}-${props.junctions.length}-${activeLocality.id}`,
    };
  }, [props, activeLocality.id]);

  useEffect(() => {
    if (isJsdom || !containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center: [
        (activeLocality.minLat + activeLocality.maxLat) / 2,
        (activeLocality.minLng + activeLocality.maxLng) / 2,
      ],
      zoom: 14,
      zoomControl: false,
      preferCanvas: true,
    });

    L.control.zoom({ position: "bottomright" }).addTo(map);
    const overlayGroup = L.layerGroup().addTo(map);

    mapRef.current = map;
    overlayGroupRef.current = overlayGroup;

    return () => {
      map.remove();
      mapRef.current = null;
      tileLayerRef.current = null;
      overlayGroupRef.current = null;
    };
  }, [isJsdom]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (tileLayerRef.current) {
      map.removeLayer(tileLayerRef.current);
    }

    const cfg = TILE_CONFIG[tileStyle];
    const layer = L.tileLayer(cfg.url, {
      attribution: cfg.attribution,
      maxZoom: 19,
      className: cfg.className ?? "",
    });
    layer.addTo(map);
    layer.bringToBack();
    tileLayerRef.current = layer;
  }, [tileStyle]);

  useEffect(() => {
    const map = mapRef.current;
    const group = overlayGroupRef.current;
    if (!map || !group) return;

    group.clearLayers();
    const bounds = L.latLngBounds([]);

    if (props.mode === "epanet") {
      const {
        model,
        scenario,
        selectedElement,
        onSelectElement,
        suspectedPipeId,
        complaintContext,
        pumps = [],
      } = props;

      const rawMap = new Map<string, { x: number; y: number }>();
      for (const r of model.reservoirs) {
        if (r.x !== null && r.y !== null) rawMap.set(r.id, { x: r.x, y: r.y });
      }
      for (const j of model.junctions) {
        if (j.x !== null && j.y !== null) rawMap.set(j.id, { x: j.x, y: j.y });
      }

      // Keep genuine WGS84 coordinates in native locality unless user selects another city
      const forceCityProjection =
        Boolean(props.localityId) && props.localityId !== "mysuru-central";
      const project = buildGeoProjector(
        Array.from(rawMap.values()),
        activeLocality,
        forceCityProjection,
      );
      const nodeCoords = new Map<string, [number, number]>();
      for (const [id, pt] of rawMap.entries()) {
        const ll = project(pt.x, pt.y);
        nodeCoords.set(id, ll);
        bounds.extend(ll);
      }

      const pipeResMap = new Map(
        (scenario?.pipe_results ?? []).map((p) => [p.pipe_id, p]),
      );
      const nodeResMap = new Map(
        (scenario?.node_results ?? []).map((n) => [n.node_id, n]),
      );
      const facMap = new Map(model.facilities.map((f) => [f.node_id, f]));

      if (activeLayers.pipes) {
        for (const p of model.pipes) {
          const a = nodeCoords.get(p.start_node);
          const b = nodeCoords.get(p.end_node);
          if (!a || !b) continue;

          const res = pipeResMap.get(p.id);
          const effStatus = res?.effective_status ?? p.status;
          const isBurst = p.id === suspectedPipeId || effStatus === "Failed";
          const isIsolated = effStatus === "Isolated" || effStatus === "Closed";
          const isBypass =
            scenario?.scenario_id === "scenario_c" &&
            res?.flow_delta_lps !== null &&
            res?.flow_delta_lps !== undefined &&
            Math.abs(res.flow_delta_lps) > 3;
          const isSelected =
            selectedElement?.kind === "pipe" && selectedElement.id === p.id;

          const color = isBurst
            ? "#dc2626"
            : isBypass
              ? "#059669"
              : isIsolated
                ? "#64748b"
                : "#0284c7";

          if (isBurst || isSelected || isBypass) {
            L.polyline([a, b], {
              color,
              weight: isSelected ? 11 : 9,
              opacity: 0.3,
              interactive: false,
            }).addTo(group);
          }

          const line = L.polyline([a, b], {
            color,
            weight: isSelected ? 6 : isBurst ? 5 : 4,
            opacity: isIsolated ? 0.55 : 0.95,
            dashArray: isIsolated ? "6 6" : isBurst ? "8 5" : undefined,
          }).addTo(group);

          const flowLabel =
            res?.flow_lps !== null && res?.flow_lps !== undefined
              ? `${res.flow_lps.toFixed(1)} L/s`
              : "No flow data";
          line.bindTooltip(
            `<strong>Pipe ${p.id}</strong> (${effStatus})<br/>${p.start_node} → ${p.end_node}<br/>Ø ${p.diameter_mm ?? "?"} mm · ${flowLabel}`,
            { sticky: true, className: "aquapilot-map-tooltip" },
          );
          line.on("click", () => onSelectElement({ kind: "pipe", id: p.id }));
        }
      }

      if (activeLayers.valves) {
        for (const v of model.valves) {
          const a = nodeCoords.get(v.start_node);
          const b = nodeCoords.get(v.end_node);
          if (!a || !b) continue;

          const mid: [number, number] = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
          const closedValves = new Set(scenario?.closed_valve_ids ?? []);
          const openedValves = new Set(scenario?.opened_valve_ids ?? []);
          const isClosed = closedValves.has(v.id);
          const isBypass = openedValves.has(v.id);
          const isSelected =
            selectedElement?.kind === "valve" && selectedElement.id === v.id;

          const vColor = isClosed
            ? "#ef4444"
            : isBypass
              ? "#10b981"
              : "#f59e0b";

          const icon = L.divIcon({
            className: "aquapilot-div-icon",
            html: `<div style="width:${isSelected ? 16 : 12}px;height:${isSelected ? 16 : 12}px;background:${vColor};border:2px solid #07111f;transform:rotate(45deg);box-shadow:0 0 8px ${vColor}80;"></div>`,
            iconSize: [16, 16],
            iconAnchor: [8, 8],
          });

          const marker = L.marker(mid, { icon }).addTo(group);
          marker.bindTooltip(
            `<strong>Valve ${v.id}</strong> (${v.valve_type})<br/>State: ${isClosed ? "Closed" : isBypass ? "Opened Bypass" : v.status}`,
            { className: "aquapilot-map-tooltip" },
          );
          marker.on("click", () => onSelectElement({ kind: "valve", id: v.id }));
        }
      }

      if (activeLayers.pumps && pumps.length > 0) {
        const pumpProject = buildGeoProjector(
          pumps.map((pm) => ({ x: pm.x, y: pm.y })),
          activeLocality,
          true,
        );
        for (const pm of pumps) {
          const fromPos = nodeCoords.get(pm.fromNodeId);
          const toPos = nodeCoords.get(pm.toNodeId);
          const ll: [number, number] =
            fromPos && toPos
              ? [(fromPos[0] + toPos[0]) / 2, (fromPos[1] + toPos[1]) / 2]
              : pumpProject(pm.x, pm.y);
          bounds.extend(ll);
          const icon = L.divIcon({
            className: "aquapilot-div-icon",
            html: `<div style="width:18px;height:18px;border-radius:9999px;background:#8b5cf6;border:2px solid #ffffff;display:grid;place-items:center;color:#ffffff;font-size:9.5px;font-weight:800;box-shadow:0 0 10px rgba(139,92,246,0.75);">P</div>`,
            iconSize: [18, 18],
            iconAnchor: [9, 9],
          });
          L.marker(ll, { icon })
            .bindTooltip(
              `<strong>Pump ${pm.id}</strong><br/>Head Gain: +${pm.headGainM} m · ${pm.flowLps} L/s`,
              { className: "aquapilot-map-tooltip" },
            )
            .addTo(group);
        }
      }

      if (activeLayers.junctions) {
        for (const j of model.junctions) {
          const ll = nodeCoords.get(j.id);
          if (!ll) continue;

          const nr = nodeResMap.get(j.id);
          const fac = facMap.get(j.id);
          if (fac && !activeLayers.facilities && !activeLayers.junctions) continue;

          const isSelected =
            selectedElement?.kind === "junction" && selectedElement.id === j.id;

          const fill =
            nr?.status === "Critical" || nr?.status === "Unserved"
              ? "#dc2626"
              : nr?.status === "Low Pressure"
                ? "#d97706"
                : fac && activeLayers.facilities
                  ? "#0284c7"
                  : "#06b6d4";

          const circle = L.circleMarker(ll, {
            radius: isSelected ? 9 : fac && activeLayers.facilities ? 8 : 5.5,
            color: isSelected ? "#ffffff" : "#07111f",
            weight: isSelected ? 2.5 : 1.5,
            fillColor: fill,
            fillOpacity: 0.95,
          }).addTo(group);

          const pressureText =
            nr?.pressure_m !== null && nr?.pressure_m !== undefined
              ? `${nr.pressure_m.toFixed(1)} m (${nr.status})`
              : "Baseline model";
          circle.bindTooltip(
            `<strong>${fac ? `${fac.name} (${j.id})` : `Junction ${j.id}`}</strong><br/>${pressureText}`,
            { className: "aquapilot-map-tooltip" },
          );
          circle.on("click", () =>
            onSelectElement({ kind: "junction", id: j.id }),
          );

          if (activeLayers.labels && activeLayers.facilities && fac) {
            L.marker(ll, {
              interactive: false,
              icon: L.divIcon({
                className: "aquapilot-div-icon",
                html: `<span style="display:inline-block;margin-left:10px;margin-top:-6px;padding:1px 6px;border-radius:4px;background:rgba(7,17,31,0.9);border:1px solid rgba(56,189,248,0.5);color:#e2f1ff;font-size:10px;white-space:nowrap;">${fac.name}</span>`,
              }),
            }).addTo(group);
          }
        }
      }

      if (activeLayers.reservoirs) {
        for (const r of model.reservoirs) {
          const ll = nodeCoords.get(r.id);
          if (!ll) continue;
          const isSelected =
            selectedElement?.kind === "reservoir" && selectedElement.id === r.id;
          const icon = L.divIcon({
            className: "aquapilot-div-icon",
            html: `<div style="width:18px;height:18px;border-radius:4px;background:#0ea5e9;border:2px solid ${isSelected ? "#fff" : "#07111f"};display:grid;place-items:center;color:#07111f;font-size:10px;font-weight:800;box-shadow:0 0 10px rgba(14,165,233,0.65);">R</div>`,
            iconSize: [18, 18],
            iconAnchor: [9, 9],
          });
          const marker = L.marker(ll, { icon }).addTo(group);
          marker.bindTooltip(
            `<strong>${r.label || r.id}</strong><br/>Head: ${r.head_m ?? "?"} m`,
            { className: "aquapilot-map-tooltip" },
          );
          marker.on("click", () =>
            onSelectElement({ kind: "reservoir", id: r.id }),
          );
        }
      }

      if (
        complaintContext &&
        complaintContext.coordinate_match_status === "matched" &&
        complaintContext.complaint_latitude !== null &&
        complaintContext.complaint_longitude !== null
      ) {
        const cPos: [number, number] = [
          complaintContext.complaint_latitude,
          complaintContext.complaint_longitude,
        ];
        bounds.extend(cPos);
        const pinIcon = L.divIcon({
          className: "aquapilot-div-icon",
          html: `<div class="aquapilot-pulse-pin" title="Citizen Complaint Location">!</div>`,
          iconSize: [22, 22],
          iconAnchor: [11, 11],
        });
        L.marker(cPos, { icon: pinIcon })
          .bindTooltip(
            `<strong>Complaint ${complaintContext.tracking_id}</strong><br/>Near ${complaintContext.candidate_assets[0]?.asset_id ?? "network"}`,
            { className: "aquapilot-map-tooltip" },
          )
          .addTo(group);
      }
    } else {
      const {
        pipelines,
        junctions,
        reservoirs,
        valves,
        pumps = [],
        facilities,
        selectedAsset,
        onSelectAsset,
        highlightPipeIds = ["P-104"],
      } = props;

      const rawMap = new Map<string, { x: number; y: number }>();
      for (const r of reservoirs) rawMap.set(r.id, { x: r.x, y: r.y });
      for (const j of junctions) rawMap.set(j.id, { x: j.x, y: j.y });

      const project = buildGeoProjector(
        Array.from(rawMap.values()),
        activeLocality,
        true,
      );
      const nodeCoords = new Map<string, [number, number]>();
      for (const [id, pt] of rawMap.entries()) {
        const ll = project(pt.x, pt.y);
        nodeCoords.set(id, ll);
        bounds.extend(ll);
      }
      const facByNode = new Map(facilities.map((f) => [f.connectedNodeId, f]));

      if (activeLayers.pipes) {
        for (const p of pipelines) {
          const a = nodeCoords.get(p.startNodeId);
          const b = nodeCoords.get(p.endNodeId);
          if (!a || !b) continue;
          const isBurst =
            highlightPipeIds.includes(p.id) || p.status === "Suspected Burst";
          const isSelected =
            selectedAsset?.kind === "pipe" && selectedAsset.id === p.id;
          const color = isBurst
            ? "#dc2626"
            : p.status === "Isolated"
              ? "#64748b"
              : "#0284c7";

          if (isBurst || isSelected) {
            L.polyline([a, b], {
              color,
              weight: 10,
              opacity: 0.3,
              interactive: false,
            }).addTo(group);
          }

          const line = L.polyline([a, b], {
            color,
            weight: isSelected ? 6 : isBurst ? 5 : 4,
            opacity: 0.95,
            dashArray: isBurst ? "8 5" : undefined,
          }).addTo(group);

          line.bindTooltip(
            `<strong>${p.id} · ${p.name}</strong><br/>${p.diameterMm} mm ${p.material} · ${p.flowLps} L/s`,
            { sticky: true, className: "aquapilot-map-tooltip" },
          );
          line.on("click", () => onSelectAsset({ kind: "pipe", id: p.id }));
        }
      }

      if (activeLayers.valves) {
        for (const v of valves) {
          const ll = project(v.x, v.y);
          bounds.extend(ll);
          const isSelected =
            selectedAsset?.kind === "valve" && selectedAsset.id === v.id;
          const vColor =
            v.state === "Closed"
              ? "#ef4444"
              : v.state === "Throttled"
                ? "#f59e0b"
                : "#10b981";
          const icon = L.divIcon({
            className: "aquapilot-div-icon",
            html: `<div style="width:${isSelected ? 15 : 11}px;height:${isSelected ? 15 : 11}px;background:${vColor};border:2px solid #07111f;transform:rotate(45deg);box-shadow:0 0 8px ${vColor}80;"></div>`,
            iconSize: [15, 15],
            iconAnchor: [7, 7],
          });
          L.marker(ll, { icon })
            .bindTooltip(
              `<strong>Valve ${v.id}</strong> (${v.type})<br/>State: ${v.state} · Pipe ${v.pipeId}`,
              { className: "aquapilot-map-tooltip" },
            )
            .on("click", () => onSelectAsset({ kind: "valve", id: v.id }))
            .addTo(group);
        }
      }

      if (activeLayers.pumps) {
        for (const pm of pumps) {
          const ll = project(pm.x, pm.y);
          bounds.extend(ll);
          const isSelected =
            selectedAsset?.kind === "pump" && selectedAsset.id === pm.id;
          const icon = L.divIcon({
            className: "aquapilot-div-icon",
            html: `<div style="width:18px;height:18px;border-radius:9999px;background:#8b5cf6;border:2px solid ${isSelected ? "#ffffff" : "#07111f"};display:grid;place-items:center;color:#ffffff;font-size:9.5px;font-weight:800;box-shadow:0 0 10px rgba(139,92,246,0.75);">P</div>`,
            iconSize: [18, 18],
            iconAnchor: [9, 9],
          });
          L.marker(ll, { icon })
            .bindTooltip(
              `<strong>${pm.id} · ${pm.name}</strong><br/>Head Gain: +${pm.headGainM} m · ${pm.flowLps} L/s`,
              { className: "aquapilot-map-tooltip" },
            )
            .on("click", () => onSelectAsset({ kind: "pump", id: pm.id }))
            .addTo(group);
        }
      }

      if (activeLayers.junctions) {
        for (const j of junctions) {
          const ll = nodeCoords.get(j.id);
          if (!ll) continue;
          const fac = facByNode.get(j.id);
          const isSelected =
            selectedAsset?.kind === "junction" && selectedAsset.id === j.id;
          const fill =
            j.status === "Degraded" || j.status === "Suspected Burst"
              ? "#d97706"
              : fac && activeLayers.facilities
                ? "#0284c7"
                : "#06b6d4";

          const circle = L.circleMarker(ll, {
            radius: isSelected ? 9 : fac && activeLayers.facilities ? 8 : 5.5,
            color: isSelected ? "#ffffff" : "#07111f",
            weight: isSelected ? 2.5 : 1.5,
            fillColor: fill,
            fillOpacity: 0.95,
          }).addTo(group);
          circle.bindTooltip(
            `<strong>${fac ? `${fac.name} (${j.id})` : `${j.id} · ${j.label}`}</strong><br/>Pressure: ${j.pressureM} m · Zone: ${j.zone}`,
            { className: "aquapilot-map-tooltip" },
          );
          circle.on("click", () =>
            onSelectAsset({ kind: "junction", id: j.id }),
          );

          if (activeLayers.labels && activeLayers.facilities && fac) {
            L.marker(ll, {
              interactive: false,
              icon: L.divIcon({
                className: "aquapilot-div-icon",
                html: `<span style="display:inline-block;margin-left:10px;margin-top:-6px;padding:1px 6px;border-radius:4px;background:rgba(7,17,31,0.9);border:1px solid rgba(56,189,248,0.5);color:#e2f1ff;font-size:10px;white-space:nowrap;">${fac.name}</span>`,
              }),
            }).addTo(group);
          }
        }
      }

      if (activeLayers.reservoirs) {
        for (const r of reservoirs) {
          const ll = nodeCoords.get(r.id);
          if (!ll) continue;
          const isSelected =
            selectedAsset?.kind === "reservoir" && selectedAsset.id === r.id;
          const icon = L.divIcon({
            className: "aquapilot-div-icon",
            html: `<div style="width:18px;height:18px;border-radius:4px;background:#0ea5e9;border:2px solid ${isSelected ? "#fff" : "#07111f"};display:grid;place-items:center;color:#07111f;font-size:10px;font-weight:800;box-shadow:0 0 10px rgba(14,165,233,0.65);">R</div>`,
            iconSize: [18, 18],
            iconAnchor: [9, 9],
          });
          L.marker(ll, { icon })
            .bindTooltip(
              `<strong>${r.name}</strong><br/>Head: ${r.headM} m · Outflow: ${r.outflowLps} L/s`,
              { className: "aquapilot-map-tooltip" },
            )
            .on("click", () => onSelectAsset({ kind: "reservoir", id: r.id }))
            .addTo(group);
        }
      }
    }

    if (
      bounds.isValid() &&
      (fittedKeyRef.current !== mapStats.key || fitVersion > 0)
    ) {
      map.fitBounds(bounds.pad(0.16), { maxZoom: 16 });
      fittedKeyRef.current = mapStats.key;
    }
  }, [props, mapStats.key, fitVersion, activeLocality, activeLayers]);

  const heightCls = props.heightClassName ?? "h-[520px]";

  return (
    <div
      role="img"
      aria-label="Interactive EPANET Water Network Map"
      className={`relative w-full overflow-hidden rounded-lg border border-aqua-line bg-[#06101e] ${heightCls}`}
    >
      <div ref={containerRef} className="h-full w-full" />

      {isJsdom && (
        <div className="absolute inset-0 flex flex-col items-center justify-center bg-[#06101e] p-6 text-center text-xs text-aqua-muted">
          <MapIcon className="mb-2 h-8 w-8 text-aqua-cyan" />
          <p className="font-mono font-semibold text-aqua-ink">
            OpenStreetMap Network View — {activeLocality.label} ({mapStats.pipes} Pipes ·{" "}
            {mapStats.nodes} Nodes · {mapStats.valves} Valves · {mapStats.pumps} Pumps)
          </p>
        </div>
      )}

      {/* Top-Left Live Geography Pill */}
      <div className="pointer-events-none absolute left-3 top-3 z-[400] flex flex-wrap items-center gap-2">
        <span className="inline-flex items-center gap-1.5 rounded-md border border-aqua-cyan/40 bg-[#07111F]/92 px-2.5 py-1 font-mono text-[10.5px] text-aqua-cyan backdrop-blur">
          <Compass className="h-3.5 w-3.5" />
          {activeLocality.label} · {TILE_CONFIG[tileStyle].label}
        </span>
      </div>

      {/* Top-Right Basemap Style & Fit Controls */}
      <div className="absolute right-3 top-3 z-[400] flex flex-wrap items-center gap-1.5 rounded-md border border-aqua-line bg-[#07111F]/92 p-1 backdrop-blur">
        <span className="hidden items-center gap-1 px-1.5 font-mono text-[10px] text-aqua-muted sm:inline-flex">
          <Layers className="h-3 w-3" />
        </span>
        {(["osm", "dark", "satellite"] as TileStyle[]).map((styleKey) => (
          <button
            key={styleKey}
            type="button"
            onClick={() => setTileStyle(styleKey)}
            className={`rounded px-2 py-1 font-mono text-[10px] transition-colors ${
              tileStyle === styleKey
                ? "bg-aqua-cyan/20 font-semibold text-aqua-cyan"
                : "text-aqua-muted hover:text-aqua-ink"
            }`}
          >
            {TILE_CONFIG[styleKey].label}
          </button>
        ))}
        <button
          type="button"
          onClick={() => setFitVersion((v) => v + 1)}
          title="Fit map to full network"
          className="inline-flex items-center gap-1 rounded border border-aqua-line bg-aqua-panel px-2 py-1 font-mono text-[10px] text-aqua-ink hover:border-aqua-cyan/50 hover:text-aqua-cyan"
        >
          <LocateFixed className="h-3 w-3" />
          Fit
        </button>
      </div>

      {/* Bottom-Left Compact Map Legend */}
      <div className="pointer-events-none absolute bottom-3 left-3 z-[400] flex flex-wrap items-center gap-x-3 gap-y-1 rounded-md border border-aqua-line bg-[#07111F]/92 px-3 py-1.5 font-mono text-[10px] text-aqua-muted backdrop-blur">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-0.5 w-3.5 bg-sky-500" />
          Pipe
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-0.5 w-3.5 bg-red-600" />
          Suspected Burst
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-cyan-500" />
          Junction
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rotate-45 bg-amber-400" />
          Valve
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="grid h-3 w-3 place-items-center rounded-full bg-violet-500 text-[8px] font-bold text-white">
            P
          </span>
          Pump
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="grid h-3 w-3 place-items-center rounded bg-sky-500 text-[8px] font-bold text-slate-950">
            R
          </span>
          Reservoir
        </span>
      </div>
    </div>
  );
}
