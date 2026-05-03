import {
  useEffect,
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

function makeProject(b: ReturnType<typeof bbox>): Project {
  const centerLat = (b.minY + b.maxY) / 2;
  const kx = Math.cos((centerLat * Math.PI) / 180);
  const dx = (b.maxX - b.minX) * kx;
  const dy = b.maxY - b.minY;
  const scale = Math.min((W - 2 * PAD) / dx, (H - 2 * PAD) / dy);
  const offX = (W - dx * scale) / 2;
  const offY = (H - dy * scale) / 2;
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
const MIN_W = W * 0.0005; // ~2000× zoom in
const MAX_W = W * 4;

function clampZoom(w: number) {
  return Math.min(MAX_W, Math.max(MIN_W, w));
}

export default function VenezuelaMap() {
  const [fc, setFc] = useState<StateFC | null>(null);
  const [extraPlaces, setExtraPlaces] = useState<Place[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [view, setView] = useState<View>(INITIAL_VIEW);
  const [mode, setMode] = useState<"states" | "country" | "none">("states");
  const [markers, setMarkers] = useState<"auto" | "dots" | "names">("auto");
  const [selected, setSelected] = useState<string | null>(null);
  const [labelSize, setLabelSize] = useState(BASE_FS);
  const [dotSize, setDotSize] = useState(DOT_R);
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
        const newW = clampZoom(v.w * factor);
        const newH = newW * (H / W);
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
      const newW = clampZoom(v.w * factor);
      const newH = newW * (H / W);
      const cx = v.x + v.w / 2;
      const cy = v.y + v.h / 2;
      return { x: cx - newW / 2, y: cy - newH / 2, w: newW, h: newH };
    });
  }

  if (error) return <p role="alert">Could not load map: {error}</p>;
  if (!fc) return <p>Loading map…</p>;

  const project = makeProject(bbox(fc));
  const k = view.w / W;

  // Capitals override any matching place (same name) so we don't draw two dots
  // for, e.g., Cumaná.
  const capitalNames = new Set(CAPITALS.map((c) => c.name));
  const allPlaces: Place[] = [
    ...CAPITALS,
    ...extraPlaces.filter((p) => !capitalNames.has(p.name)),
  ];

  const placesToShow = selected
    ? allPlaces.filter((p) => p.state && norm(p.state) === norm(selected))
    : allPlaces;

  // Project once and remember which places fall inside the current viewport so
  // the density calculation below isn't biased by everything off-screen.
  const projected = placesToShow.map((p) => {
    const [x, y] = project(p.lon, p.lat);
    const inView =
      x >= view.x &&
      x <= view.x + view.w &&
      y >= view.y &&
      y <= view.y + view.h;
    return { p, x, y, inView };
  });
  const visibleCount = projected.reduce((n, q) => n + (q.inView ? 1 : 0), 0);

  // Auto font size: full size up to TARGET_COUNT, then 1/sqrt scale, floored.
  const autoFs =
    visibleCount <= TARGET_COUNT
      ? labelSize
      : Math.max(MIN_FS, labelSize * Math.sqrt(TARGET_COUNT / visibleCount));
  const labelFs = markers === "names" ? labelSize : autoFs;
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
          const [x, y] = project(lon, lat);
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
      }
    }
    const aspect = W / H;
    const padFactor = 1.15;
    const bw = (maxX - minX) * padFactor;
    const bh = (maxY - minY) * padFactor;
    // Pick the smallest viewW that contains the bbox and matches the SVG aspect.
    const viewW = clampZoom(Math.max(bw, bh * aspect));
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
    setView(INITIAL_VIEW);
    setSelected(null);
  }

  return (
    <div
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
        <button
          type="button"
          onClick={() =>
            setMode((m) =>
              m === "states" ? "country" : m === "country" ? "none" : "states",
            )
          }
          title="Cycle: state borders / country silhouette / no map"
        >
          Map:{" "}
          {mode === "states"
            ? "States"
            : mode === "country"
              ? "Country"
              : "Off"}
        </button>
        <button
          type="button"
          onClick={() =>
            setMarkers((m) =>
              m === "auto" ? "dots" : m === "dots" ? "names" : "auto",
            )
          }
          title="Cycle: auto reveal by zoom / always dots / always names"
        >
          Markers:{" "}
          {markers === "auto" ? "Auto" : markers === "dots" ? "Dots" : "Names"}
        </button>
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
          {fc.features.map((f) => (
            <path
              key={f.properties.NAME_1}
              d={pathFor(f, project)}
              className={
                selected && selected !== f.properties.NAME_1 ? "is-other" : ""
              }
              onClick={() => selectState(f.properties.NAME_1)}
            />
          ))}
        </g>
        <g className="ve-places">
          {projected.map(({ p, x, y }) => (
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
