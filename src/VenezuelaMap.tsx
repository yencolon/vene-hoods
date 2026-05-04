import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as RPointerEvent,
} from "react";

type Ring = [number, number][];
type Polygon = Ring[];
type Geometry =
  | { type: "Polygon"; coordinates: Polygon }
  | { type: "MultiPolygon"; coordinates: Polygon[] };

type StateFeature = {
  type: "Feature";
  properties: { NAME_1: string };
  geometry: Geometry;
};

type StateFC = { type: "FeatureCollection"; features: StateFeature[] };

type Kind = "capital" | "city" | "town" | "village" | "hamlet";
const ALL_KINDS: Kind[] = ["capital", "city", "town", "village", "hamlet"];
const KIND_LABEL: Record<Kind, string> = {
  capital: "Capitals",
  city: "Cities",
  town: "Towns",
  village: "Villages",
  hamlet: "Hamlets",
};
type Place = {
  name: string;
  lon: number;
  lat: number;
  kind: Kind;
  state?: string;
};

const CAPITALS: Place[] = [
  {
    name: "Puerto Ayacucho",
    lon: -67.6225,
    lat: 5.6627,
    kind: "capital",
    state: "Amazonas",
  },
  {
    name: "Barcelona",
    lon: -64.6804,
    lat: 10.1364,
    kind: "capital",
    state: "Anzoátegui",
  },
  {
    name: "San Fernando",
    lon: -67.4711,
    lat: 7.8939,
    kind: "capital",
    state: "Apure",
  },
  {
    name: "Maracay",
    lon: -67.5958,
    lat: 10.2469,
    kind: "capital",
    state: "Aragua",
  },
  {
    name: "Barinas",
    lon: -70.2079,
    lat: 8.6231,
    kind: "capital",
    state: "Barinas",
  },
  {
    name: "Ciudad Bolívar",
    lon: -63.5497,
    lat: 8.1227,
    kind: "capital",
    state: "Bolívar",
  },
  {
    name: "Valencia",
    lon: -68.0078,
    lat: 10.162,
    kind: "capital",
    state: "Carabobo",
  },
  {
    name: "San Carlos",
    lon: -68.5856,
    lat: 9.6539,
    kind: "capital",
    state: "Cojedes",
  },
  {
    name: "Tucupita",
    lon: -62.0494,
    lat: 9.0589,
    kind: "capital",
    state: "DeltaAmacuro",
  },
  {
    name: "Caracas",
    lon: -66.9036,
    lat: 10.4806,
    kind: "capital",
    state: "DistritoCapital",
  },
  {
    name: "Coro",
    lon: -69.6755,
    lat: 11.4047,
    kind: "capital",
    state: "Falcón",
  },
  {
    name: "San Juan de los Morros",
    lon: -67.3536,
    lat: 9.9036,
    kind: "capital",
    state: "Guárico",
  },
  {
    name: "Barquisimeto",
    lon: -69.3556,
    lat: 10.0697,
    kind: "capital",
    state: "Lara",
  },
  {
    name: "Mérida",
    lon: -71.1561,
    lat: 8.5897,
    kind: "capital",
    state: "Mérida",
  },
  {
    name: "Los Teques",
    lon: -67.0361,
    lat: 10.3431,
    kind: "capital",
    state: "Miranda",
  },
  {
    name: "Maturín",
    lon: -63.1839,
    lat: 9.7479,
    kind: "capital",
    state: "Monagas",
  },
  {
    name: "La Asunción",
    lon: -63.8628,
    lat: 11.0339,
    kind: "capital",
    state: "NuevaEsparta",
  },
  {
    name: "Guanare",
    lon: -69.7547,
    lat: 9.0444,
    kind: "capital",
    state: "Portuguesa",
  },
  {
    name: "Cumaná",
    lon: -64.1672,
    lat: 10.4538,
    kind: "capital",
    state: "Sucre",
  },
  {
    name: "San Cristóbal",
    lon: -72.225,
    lat: 7.7669,
    kind: "capital",
    state: "Táchira",
  },
  {
    name: "Trujillo",
    lon: -70.4333,
    lat: 9.3667,
    kind: "capital",
    state: "Trujillo",
  },
  {
    name: "La Guaira",
    lon: -66.9341,
    lat: 10.6011,
    kind: "capital",
    state: "Vargas",
  },
  {
    name: "San Felipe",
    lon: -68.7411,
    lat: 10.3372,
    kind: "capital",
    state: "Yaracuy",
  },
  {
    name: "Maracaibo",
    lon: -71.6125,
    lat: 10.6427,
    kind: "capital",
    state: "Zulia",
  },
];

const norm = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();

// In auto/names markers mode, every place is labeled. To keep dense areas
// readable, the on-screen font size shrinks as the number of places visible in
// the current viewport grows — at TARGET_COUNT or fewer it stays at BASE_FS,
// and from there it scales as 1/sqrt(count) so total label area stays roughly
// constant. Below MIN_FS we floor it (otherwise text vanishes when fully zoomed
// out across all 12k places).
const BASE_FS = 11; // px on screen at low density
const MIN_FS = 1; // px on screen — floor when wildly dense
const TARGET_COUNT = 40; // count at which font size = BASE_FS
const DOT_R = 0.5; // px on screen — same tiny dot for every place

const W = 900;
const H = 700;
const PAD = 24;

type Project = (lon: number, lat: number) => [number, number];

function polygonsOf(g: Geometry): Polygon[] {
  return g.type === "Polygon" ? [g.coordinates] : g.coordinates;
}

function bbox(fc: StateFC) {
  let minX = Infinity,
    minY = Infinity,
    maxX = -Infinity,
    maxY = -Infinity;
  for (const f of fc.features) {
    for (const poly of polygonsOf(f.geometry)) {
      for (const ring of poly) {
        for (const [x, y] of ring) {
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
      }
    }
  }
  return { minX, minY, maxX, maxY };
}

function makeProject(
  b: ReturnType<typeof bbox>,
  w: number,
  h: number,
): Project {
  const centerLat = (b.minY + b.maxY) / 2;
  const kx = Math.cos((centerLat * Math.PI) / 180);
  const dx = (b.maxX - b.minX) * kx;
  const dy = b.maxY - b.minY;
  const scale = Math.min((w - 2 * PAD) / dx, (h - 2 * PAD) / dy);
  const offX = (w - dx * scale) / 2;
  const offY = (h - dy * scale) / 2;
  return (lon, lat) => [
    offX + (lon - b.minX) * kx * scale,
    offY + (b.maxY - lat) * scale,
  ];
}

function pathFor(f: StateFeature, project: Project) {
  let d = "";
  for (const poly of polygonsOf(f.geometry)) {
    for (const ring of poly) {
      for (let i = 0; i < ring.length; i++) {
        const [x, y] = project(ring[i][0], ring[i][1]);
        d += (i === 0 ? "M" : "L") + x.toFixed(1) + "," + y.toFixed(1);
      }
      d += "Z";
    }
  }
  return d;
}

type View = { x: number; y: number; w: number; h: number };
const INITIAL_VIEW: View = { x: 0, y: 0, w: W, h: H };

function clampZoom(w: number, minW: number, maxW: number) {
  return Math.min(maxW, Math.max(minW, w));
}

export default function VenezuelaMap() {
  const [fc, setFc] = useState<StateFC | null>(null);
  const [extraPlaces, setExtraPlaces] = useState<Place[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [view, setView] = useState<View>(INITIAL_VIEW);
  const [containerSize, setContainerSize] = useState({ w: W, h: H });
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const initializedRef = useRef(false);
  const [mode, setMode] = useState<"states" | "country" | "none">("states");
  const [markers, setMarkers] = useState<"auto" | "dots">("auto");
  const [selected, setSelected] = useState<string | null>(null);
  const [labelSize, setLabelSize] = useState(BASE_FS);
  const [dotSize, setDotSize] = useState(DOT_R);
  const [kindFilter, setKindFilter] = useState<Set<Kind>>(
    () => new Set(ALL_KINDS),
  );
  const svgRef = useRef<SVGSVGElement | null>(null);
  const dragRef = useRef<{
    x: number;
    y: number;
    vx: number;
    vy: number;
    pointerId: number;
    captured: boolean;
  } | null>(null);

  useEffect(() => {
    const wrap = wrapRef.current;
    if (!wrap) return;
    const ro = new ResizeObserver((entries) => {
      const { width, height } = entries[0].contentRect;
      if (width < 1 || height < 1) return;
      setContainerSize({ w: width, h: height });
      if (!initializedRef.current) {
        initializedRef.current = true;
        setView({ x: 0, y: 0, w: width, h: height });
      }
    });
    ro.observe(wrap);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    fetch("/venezuela-states.json")
      .then((r) => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        return r.json() as Promise<StateFC>;
      })
      .then(setFc)
      .catch((e: unknown) =>
        setError(e instanceof Error ? e.message : "failed"),
      );
  }, []);

  useEffect(() => {
    fetch("/places.json")
      .then((r) => (r.ok ? (r.json() as Promise<Place[]>) : []))
      .then(setExtraPlaces)
      .catch(() => setExtraPlaces([]));
  }, []);

  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const rect = svg.getBoundingClientRect();
      const px = (e.clientX - rect.left) / rect.width;
      const py = (e.clientY - rect.top) / rect.height;
      const factor = Math.exp(e.deltaY * 0.0015);
      setView((v) => {
        const minW = containerSize.w * 0.0005;
        const maxW = containerSize.w * 4;
        const newW = clampZoom(v.w * factor, minW, maxW);
        const newH = newW * (containerSize.h / containerSize.w);
        const mx = v.x + px * v.w;
        const my = v.y + py * v.h;
        return {
          x: mx - (mx - v.x) * (newW / v.w),
          y: my - (my - v.y) * (newH / v.h),
          w: newW,
          h: newH,
        };
      });
    };
    svg.addEventListener("wheel", onWheel, { passive: false });
    return () => {
      svg.removeEventListener("wheel", onWheel);
    };
  }, [fc]);

  function onPointerDown(e: RPointerEvent<SVGSVGElement>) {
    if (!svgRef.current) return;
    dragRef.current = {
      x: e.clientX,
      y: e.clientY,
      vx: view.x,
      vy: view.y,
      pointerId: e.pointerId,
      captured: false,
    };
  }
  function onPointerMove(e: RPointerEvent<SVGSVGElement>) {
    const drag = dragRef.current;
    const svg = svgRef.current;
    if (!drag || !svg) return;
    const dist = Math.hypot(e.clientX - drag.x, e.clientY - drag.y);
    // Only start panning once the pointer has clearly moved — otherwise quick
    // taps would steal the click event from the state path under the cursor.
    if (!drag.captured && dist < 4) return;
    if (!drag.captured) {
      svg.setPointerCapture(drag.pointerId);
      drag.captured = true;
    }
    const rect = svg.getBoundingClientRect();
    const dx = ((e.clientX - drag.x) / rect.width) * view.w;
    const dy = ((e.clientY - drag.y) / rect.height) * view.h;
    setView({ ...view, x: drag.vx - dx, y: drag.vy - dy });
  }
  function onPointerUp(e: RPointerEvent<SVGSVGElement>) {
    const drag = dragRef.current;
    dragRef.current = null;
    if (drag?.captured) {
      svgRef.current?.releasePointerCapture(e.pointerId);
    }
  }

  function zoomBy(factor: number) {
    setView((v) => {
      const minW = containerSize.w * 0.0005;
      const maxW = containerSize.w * 4;
      const newW = clampZoom(v.w * factor, minW, maxW);
      const newH = newW * (containerSize.h / containerSize.w);
      const cx = v.x + v.w / 2;
      const cy = v.y + v.h / 2;
      return { x: cx - newW / 2, y: cy - newH / 2, w: newW, h: newH };
    });
  }

  // Memoize all geometry that doesn't depend on `view`. These are the heavy
  // computations (12k projections, 25 polygon path strings) — pinning them via
  // useMemo means panning and zooming don't redo them.
  const bboxFc = useMemo(() => (fc ? bbox(fc) : null), [fc]);
  const project = useMemo(
    () =>
      bboxFc ? makeProject(bboxFc, containerSize.w, containerSize.h) : null,
    [bboxFc, containerSize.w, containerSize.h],
  );
  const allPlaces = useMemo<Place[]>(() => {
    const capitalNames = new Set(CAPITALS.map((c) => c.name));
    return [
      ...CAPITALS,
      ...extraPlaces.filter((p) => !capitalNames.has(p.name)),
    ];
  }, [extraPlaces]);
  const placesToShow = useMemo(
    () =>
      (selected
        ? allPlaces.filter((p) => p.state && norm(p.state) === norm(selected))
        : allPlaces
      ).filter((p) => kindFilter.has(p.kind)),
    [allPlaces, selected, kindFilter],
  );
  const statePaths = useMemo(
    () =>
      fc && project
        ? fc.features.map((f) => ({
            name: f.properties.NAME_1,
            d: pathFor(f, project),
          }))
        : [],
    [fc, project],
  );
  const projectedPlaces = useMemo(() => {
    if (!project) return [];
    return placesToShow.map((p) => {
      const [x, y] = project(p.lon, p.lat);
      return { p, x, y };
    });
  }, [placesToShow, project]);

  function toggleKind(kind: Kind) {
    setKindFilter((prev) => {
      const next = new Set(prev);
      if (next.has(kind)) next.delete(kind);
      else next.add(kind);
      return next;
    });
  }

  if (error) return <p role="alert">Could not load map: {error}</p>;
  if (!fc) return <p>Loading map…</p>;

  const k = view.w / containerSize.w;

  // Viewport-cull with a 50% margin in each direction. Off-screen places stay
  // rendered for small pans (no DOM churn) but huge swaths of the country
  // outside the view never reach the DOM.
  const cullMin = view.x - view.w * 0.5;
  const cullMaxX = view.x + view.w * 1.5;
  const cullMinY = view.y - view.h * 0.5;
  const cullMaxY = view.y + view.h * 1.5;
  const visiblePlaces = projectedPlaces.filter(
    (q) =>
      q.x >= cullMin && q.x <= cullMaxX && q.y >= cullMinY && q.y <= cullMaxY,
  );

  // Density estimate from total filtered count and zoom only — independent of
  // the current pan position, so dragging doesn't keep mutating fontSize on
  // every visible label (the previous in-viewport count did exactly that).
  const estCount = Math.max(1, placesToShow.length * k * k);
  const autoFs =
    estCount <= TARGET_COUNT
      ? labelSize
      : Math.max(MIN_FS, labelSize * Math.sqrt(TARGET_COUNT / estCount));
  const labelFs = autoFs;
  const showAsDot = markers === "dots";

  function selectState(name: string) {
    const feature = fc!.features.find((f) => f.properties.NAME_1 === name);
    if (!feature) return;
    let minX = Infinity,
      minY = Infinity,
      maxX = -Infinity,
      maxY = -Infinity;
    for (const poly of polygonsOf(feature.geometry)) {
      for (const ring of poly) {
        for (const [lon, lat] of ring) {
          const [x, y] = project!(lon, lat);
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
      }
    }
    const aspect = containerSize.w / containerSize.h;
    const padFactor = 1.15;
    const bw = (maxX - minX) * padFactor;
    const bh = (maxY - minY) * padFactor;
    const minW = containerSize.w * 0.0005;
    const maxW = containerSize.w * 4;
    const viewW = clampZoom(Math.max(bw, bh * aspect), minW, maxW);
    const viewH = viewW / aspect;
    setView({
      x: (minX + maxX) / 2 - viewW / 2,
      y: (minY + maxY) / 2 - viewH / 2,
      w: viewW,
      h: viewH,
    });
    setSelected(name);
  }

  function resetView() {
    setView({ x: 0, y: 0, w: containerSize.w, h: containerSize.h });
    setSelected(null);
  }

  return (
    <div
      ref={wrapRef}
      className={`ve-wrap${
        mode === "country" ? " is-country" : mode === "none" ? " is-empty" : ""
      }`}
    >
      <div className="ve-controls" role="group" aria-label="Map controls">
        <button type="button" onClick={() => zoomBy(0.8)} aria-label="Zoom in">
          +
        </button>
        <button
          type="button"
          onClick={() => zoomBy(1.25)}
          aria-label="Zoom out"
        >
          −
        </button>
        <button type="button" onClick={resetView}>
          {selected ? "Show all" : "Reset"}
        </button>
        <div className="ve-btn-group" role="group" aria-label="Map style">
          <button
            type="button"
            className={mode === "states" ? "is-active" : ""}
            onClick={() => setMode("states")}
          >
            States
          </button>
          <button
            type="button"
            className={mode === "country" ? "is-active" : ""}
            onClick={() => setMode("country")}
          >
            Country
          </button>
          <button
            type="button"
            className={mode === "none" ? "is-active" : ""}
            onClick={() => setMode("none")}
          >
            Off
          </button>
        </div>
        <div className="ve-btn-group" role="group" aria-label="Markers style">
          <button
            type="button"
            className={markers === "auto" ? "is-active" : ""}
            onClick={() => setMarkers("auto")}
          >
            Auto
          </button>
          <button
            type="button"
            className={markers === "dots" ? "is-active" : ""}
            onClick={() => setMarkers("dots")}
          >
            Dots
          </button>
        </div>
        <div className="ve-btn-group" role="group" aria-label="Filter by kind">
          {ALL_KINDS.map((kind) => (
            <button
              key={kind}
              type="button"
              className={kindFilter.has(kind) ? "is-active" : ""}
              aria-pressed={kindFilter.has(kind)}
              onClick={() => toggleKind(kind)}
            >
              {KIND_LABEL[kind]}
            </button>
          ))}
        </div>
        <label className="ve-range">
          Label
          <input
            type="range"
            min={4}
            max={24}
            step={1}
            value={labelSize}
            onChange={(e) => setLabelSize(Number(e.target.value))}
          />
          <span>{labelSize}</span>
        </label>
        <label className="ve-range">
          Dot
          <input
            type="range"
            min={0.2}
            max={4}
            step={0.1}
            value={dotSize}
            onChange={(e) => setDotSize(Number(e.target.value))}
          />
          <span>{dotSize.toFixed(1)}</span>
        </label>
      </div>
      <svg
        ref={svgRef}
        viewBox={`${view.x} ${view.y} ${view.w} ${view.h}`}
        className="ve-map"
        role="img"
        aria-label="Mapa de Venezuela con sus capitales"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
      >
        <g className="ve-states">
          {statePaths.map(({ name, d }) => (
            <path
              key={name}
              d={d}
              className={selected && selected !== name ? "is-other" : ""}
              onClick={() => selectState(name)}
            />
          ))}
        </g>
        <g className="ve-places">
          {visiblePlaces.map(({ p, x, y }) => (
            <g
              key={`${p.kind}:${p.name}:${p.lon},${p.lat}`}
              transform={`translate(${x.toFixed(1)} ${y.toFixed(1)})`}
            >
              {showAsDot ? (
                <circle r={dotSize * k} />
              ) : (
                <text style={{ fontSize: labelFs * k }}>{p.name}</text>
              )}
            </g>
          ))}
        </g>
      </svg>
    </div>
  );
}
