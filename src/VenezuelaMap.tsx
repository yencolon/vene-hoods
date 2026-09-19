import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent as RPointerEvent,
} from "react";
import {
  downloadPng,
  downloadSvg,
  type ExportFormat,
  type MapSnapshot,
  type OutputSpec,
} from "./exportMap";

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

// `land` fills the state polygons; `bg` is everything around them. Keeping the
// two close but not identical is what makes Country mode readable — with no
// internal borders drawn, that contrast is the only thing left to show the
// country's outline.
type Palette = {
  name: string;
  bg: string;
  land: string;
  line: string;
  dot: string;
};
const DEFAULT_PALETTE: Palette = {
  name: "Midnight",
  bg: "#000000",
  land: "#1a1a1a",
  line: "#ffffff",
  dot: "#ffffff",
};
const PALETTES: Palette[] = [
  DEFAULT_PALETTE,
  {
    name: "Flag",
    bg: "#00247d",
    land: "#001a5c",
    line: "#fcd116",
    dot: "#ffffff",
  },
  {
    name: "Blueprint",
    bg: "#0b2545",
    land: "#123a63",
    line: "#8ecae6",
    dot: "#ffd166",
  },
  {
    name: "Paper",
    bg: "#f5efe6",
    land: "#e8ddcc",
    line: "#2f2a26",
    dot: "#b23a48",
  },
  {
    name: "Jungle",
    bg: "#0d1f17",
    land: "#143024",
    line: "#6fcf97",
    dot: "#f2f7f5",
  },
  {
    name: "Mono",
    bg: "#ffffff",
    land: "#efefef",
    line: "#111111",
    dot: "#111111",
  },
];

// Every physical size is listed portrait; the ⇄ control flips it. `px` sizes
// are exact pixel outputs for listings and social posts, where DPI is only
// metadata.
type ExportSize = { id: string; label: string; group: string } & (
  | { kind: "screen"; scale: number }
  // Always held in inches (DPI is per inch); `unit` is only how it's shown.
  | { kind: "print"; wIn: number; hIn: number; unit: "in" | "cm" }
  | { kind: "px"; pxW: number; pxH: number }
);

const CM_PER_IN = 2.54;

const print = (
  id: string,
  label: string,
  group: string,
  wIn: number,
  hIn: number,
): ExportSize => ({ id, label, group, kind: "print", wIn, hIn, unit: "in" });

const metric = (
  id: string,
  group: string,
  wCm: number,
  hCm: number,
): ExportSize => ({
  id,
  label: `${wCm}×${hCm} cm`,
  group,
  kind: "print",
  wIn: wCm / CM_PER_IN,
  hIn: hCm / CM_PER_IN,
  unit: "cm",
});

/** Trims float noise: 40/2.54*2.54 comes back as 40.00000000000001. */
const fmtSize = (n: number) => String(Math.round(n * 100) / 100);

const EXPORT_SIZES: ExportSize[] = [
  { id: "1x", label: "Screen 1×", group: "Screen", kind: "screen", scale: 1 },
  { id: "2x", label: "Screen 2×", group: "Screen", kind: "screen", scale: 2 },
  { id: "4x", label: "Screen 4×", group: "Screen", kind: "screen", scale: 4 },

  print("a6", "A6", "ISO paper", 4.13, 5.83),
  print("a5", "A5", "ISO paper", 5.83, 8.27),
  print("a4", "A4", "ISO paper", 8.27, 11.69),
  print("a3", "A3", "ISO paper", 11.69, 16.54),
  print("a2", "A2", "ISO paper", 16.54, 23.39),
  print("a1", "A1", "ISO paper", 23.39, 33.11),
  print("a0", "A0", "ISO paper", 33.11, 46.81),

  print("letter", "Letter", "US paper", 8.5, 11),
  print("legal", "Legal", "US paper", 8.5, 14),
  print("tabloid", "Tabloid", "US paper", 11, 17),

  print("4x6", '4×6"', "Photo print", 4, 6),
  print("5x7", '5×7"', "Photo print", 5, 7),
  print("8x10", '8×10"', "Photo print", 8, 10),
  print("11x14", '11×14"', "Photo print", 11, 14),

  print("12x16", '12×16"', "Poster", 12, 16),
  print("12x18", '12×18"', "Poster", 12, 18),
  print("16x20", '16×20"', "Poster", 16, 20),
  print("18x24", '18×24"', "Poster", 18, 24),
  print("20x30", '20×30"', "Poster", 20, 30),
  print("24x36", '24×36"', "Poster", 24, 36),
  print("27x40", '27×40"', "Poster", 27, 40),

  metric("13x18cm", "Metric", 13, 18),
  metric("21x30cm", "Metric", 21, 30),
  metric("30x40cm", "Metric", 30, 40),
  metric("40x50cm", "Metric", 40, 50),
  metric("50x70cm", "Metric", 50, 70),
  metric("60x80cm", "Metric", 60, 80),
  metric("70x100cm", "Metric", 70, 100),

  print("8sq", '8×8"', "Square", 8, 8),
  print("12sq", '12×12"', "Square", 12, 12),
  print("20sq", '20×20"', "Square", 20, 20),

  { id: "ig-sq", label: "1080²", group: "Web", kind: "px", pxW: 1080, pxH: 1080 },
  { id: "ig-p", label: "1080×1350", group: "Web", kind: "px", pxW: 1080, pxH: 1350 },
  { id: "ig-s", label: "1080×1920", group: "Web", kind: "px", pxW: 1080, pxH: 1920 },
  { id: "2k-sq", label: "2048²", group: "Web", kind: "px", pxW: 2048, pxH: 2048 },
];

const SIZE_GROUPS = [...new Set(EXPORT_SIZES.map((s) => s.group))];

const DPIS = [72, 150, 300, 600];

// Chrome tops out around 268M pixels of canvas backing store and other browsers
// are stricter, so past this the PNG is refused up front rather than failing
// somewhere inside toBlob(). SVG has no such ceiling.
const MAX_PNG_PIXELS = 120_000_000;

// Largest rect of the requested aspect that fits inside the current view,
// centred. Print sheets rarely match the window's shape, so the export gets
// cropped to the sheet — and the crop is drawn on screen so it can be composed.
function exportRegion(view: View, aspect: number): View {
  const viewAspect = view.w / view.h;
  const w = aspect > viewAspect ? view.w : view.h * aspect;
  const h = aspect > viewAspect ? view.w / aspect : view.h;
  return {
    x: view.x + (view.w - w) / 2,
    y: view.y + (view.h - h) / 2,
    w,
    h,
  };
}

function clamp(n: number, min: number, max: number) {
  return Math.min(max, Math.max(min, n));
}

// Labels are the single most expensive thing on this map. Measured in Chrome
// with the full 11.8k-place dataset, the cost of one viewBox change (i.e. one
// frame of a pan) scales with the number of <text> nodes on screen:
//
//     11836 labels ≈ 730ms      1200 labels ≈ 176ms      300 labels ≈ 40ms
//     11836 dots   ≈  16ms
//
// No structural trick avoids this — flattening the wrapper <g>, hoisting
// font-size, `text-rendering: optimizeSpeed`, collapsing dots into a single
// <path> and panning via CSS transform were all measured and were all neutral
// or worse. Drawing fewer labels is the only lever, so the map keeps a budget
// of the highest-ranked places in view and drops the rest.
const LABEL_BUDGETS = [300, 800, 2000, 0] as const; // 0 = no cap
const BUDGET_LABEL: Record<number, string> = {
  300: "300",
  800: "800",
  2000: "2000",
  0: "All",
};
const KIND_RANK: Record<Kind, number> = {
  capital: 0,
  city: 1,
  town: 2,
  village: 3,
  hamlet: 4,
};

type Projected = { p: Place; x: number; y: number };
type Bounds = { minX: number; minY: number; maxX: number; maxY: number };

// Cull with a 50% margin so small pans don't churn the DOM, and snap the origin
// to a quarter-viewport grid so the culled set keeps a stable identity until
// you've actually panned a meaningful distance. The snap can only ever grow the
// region (quarter < half margin), so nothing on screen is missed.
function cullBounds(view: View): Bounds {
  const qw = view.w / 4;
  const qh = view.h / 4;
  const qx = Math.floor(view.x / qw) * qw;
  const qy = Math.floor(view.y / qh) * qh;
  return {
    minX: qx - view.w * 0.5,
    maxX: qx + view.w * 1.5,
    minY: qy - view.h * 0.5,
    maxY: qy + view.h * 1.5,
  };
}

// `projected` arrives sorted by KIND_RANK, so stopping at the budget keeps the
// most significant places and drops hamlets first.
function selectPlaces(projected: Projected[], b: Bounds, budget: number) {
  const out: Projected[] = [];
  for (const q of projected) {
    if (q.x < b.minX || q.x > b.maxX || q.y < b.minY || q.y > b.maxY) continue;
    out.push(q);
    if (budget > 0 && out.length >= budget) break;
  }
  return out;
}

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

// A typed/stepped companion to the range sliders. While the field has focus it
// shows exactly what was typed, so a partial entry like "1" on its way to "12"
// isn't yanked up to the minimum mid-keystroke; the value handed to the map is
// always clamped.
function NumberField({
  value,
  min,
  max,
  step,
  label,
  onChange,
}: {
  value: number;
  min: number;
  max: number;
  step: number;
  label: string;
  onChange: (n: number) => void;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <input
      type="number"
      className="ve-num"
      min={min}
      max={max}
      step={step}
      aria-label={label}
      value={draft ?? String(value)}
      onChange={(e) => {
        setDraft(e.target.value);
        const n = Number(e.target.value);
        if (e.target.value !== "" && Number.isFinite(n)) {
          onChange(clamp(n, min, max));
        }
      }}
      onBlur={() => setDraft(null)}
    />
  );
}

// Split out so the 300–12k place nodes live behind their own memo boundary.
// Panning changes `view` every frame, but as long as the culled set and the
// marker geometry are unchanged this returns the very same element tree, and
// React skips reconciling the subtree entirely.
function Places({
  projected,
  view,
  budget,
  showAsDot,
  labelFs,
  dotSize,
  k,
}: {
  projected: Projected[];
  view: View;
  budget: number;
  showAsDot: boolean;
  labelFs: number;
  dotSize: number;
  k: number;
}) {
  const { minX, minY, maxX, maxY } = cullBounds(view);
  // Dots are cheap enough to draw in full; only labels need the budget.
  const cap = showAsDot ? 0 : budget;
  const list = useMemo(
    () => selectPlaces(projected, { minX, minY, maxX, maxY }, cap),
    [projected, minX, minY, maxX, maxY, cap],
  );
  return useMemo(
    () => (
      <g className="ve-places">
        {/* Dots and labels are deliberately shaped differently. Measured in
            Chrome, circles are much cheaper flat (cx/cy, no wrapper), while
            text is much cheaper inside a translated <g> than with x/y on the
            element — so each takes the form that benchmarked faster. */}
        {list.map(({ p, x, y }) =>
          showAsDot ? (
            <circle
              key={`${p.kind}:${p.name}:${p.lon},${p.lat}`}
              cx={x.toFixed(1)}
              cy={y.toFixed(1)}
              r={dotSize * k}
            />
          ) : (
            <g
              key={`${p.kind}:${p.name}:${p.lon},${p.lat}`}
              transform={`translate(${x.toFixed(1)} ${y.toFixed(1)})`}
            >
              <text style={{ fontSize: labelFs * k }}>{p.name}</text>
            </g>
          ),
        )}
      </g>
    ),
    [list, showAsDot, labelFs, dotSize, k],
  );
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
  const [labelBudget, setLabelBudget] = useState<number>(LABEL_BUDGETS[0]);
  const [dotSize, setDotSize] = useState(DOT_R);
  const [kindFilter, setKindFilter] = useState<Set<Kind>>(
    () => new Set(ALL_KINDS),
  );
  const [bgColor, setBgColor] = useState(DEFAULT_PALETTE.bg);
  const [landColor, setLandColor] = useState(DEFAULT_PALETTE.land);
  const [lineColor, setLineColor] = useState(DEFAULT_PALETTE.line);
  const [dotColor, setDotColor] = useState(DEFAULT_PALETTE.dot);
  const [sizeId, setSizeId] = useState<string>("2x");
  const [dpi, setDpi] = useState(300);
  const [landscape, setLandscape] = useState(true);
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);
  const dragRef = useRef<{
    x: number;
    y: number;
    vx: number;
    vy: number;
    vw: number;
    vh: number;
    rectW: number;
    rectH: number;
    pointerId: number;
    captured: boolean;
  } | null>(null);
  const panRafRef = useRef<number | null>(null);
  const pendingPanRef = useRef<{ x: number; y: number } | null>(null);

  useEffect(
    () => () => {
      if (panRafRef.current !== null) cancelAnimationFrame(panRafRef.current);
    },
    [],
  );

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
    // Depends on `fc` because the wrapper isn't rendered until the map data
    // arrives — on mount this component returns "Loading map…" and wrapRef is
    // still null, so a mount-only effect would observe nothing and leave
    // containerSize pinned at its placeholder forever.
  }, [fc]);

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
    const svg = svgRef.current;
    if (!svg) return;
    // Zoom can't change mid-drag, so the viewport size and the element rect are
    // both constant for the life of the gesture — measure once instead of
    // forcing a layout read on every move.
    const rect = svg.getBoundingClientRect();
    dragRef.current = {
      x: e.clientX,
      y: e.clientY,
      vx: view.x,
      vy: view.y,
      vw: view.w,
      vh: view.h,
      rectW: rect.width,
      rectH: rect.height,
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
    // Pointer events fire far faster than the map can redraw, so coalesce them
    // to at most one view update per frame.
    pendingPanRef.current = { x: e.clientX, y: e.clientY };
    if (panRafRef.current !== null) return;
    panRafRef.current = requestAnimationFrame(() => {
      panRafRef.current = null;
      const d = dragRef.current;
      const pt = pendingPanRef.current;
      if (!d || !pt) return;
      const dx = ((pt.x - d.x) / d.rectW) * d.vw;
      const dy = ((pt.y - d.y) / d.rectH) * d.vh;
      setView((v) => ({ ...v, x: d.vx - dx, y: d.vy - dy }));
    });
  }
  function onPointerUp(e: RPointerEvent<SVGSVGElement>) {
    const drag = dragRef.current;
    const pt = pendingPanRef.current;
    // Land on the exact final position rather than wherever the last frame
    // happened to stop.
    if (drag?.captured && pt) {
      const dx = ((pt.x - drag.x) / drag.rectW) * drag.vw;
      const dy = ((pt.y - drag.y) / drag.rectH) * drag.vh;
      setView((v) => ({ ...v, x: drag.vx - dx, y: drag.vy - dy }));
    }
    if (panRafRef.current !== null) {
      cancelAnimationFrame(panRafRef.current);
      panRafRef.current = null;
    }
    dragRef.current = null;
    pendingPanRef.current = null;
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
  const projectedPlaces = useMemo<Projected[]>(() => {
    if (!project) return [];
    return placesToShow
      .map((p) => {
        const [x, y] = project(p.lon, p.lat);
        return { p, x, y };
      })
      // Rank order is what makes the label budget meaningful: whatever gets cut
      // is always the least significant places in view.
      .sort((a, b) => KIND_RANK[a.p.kind] - KIND_RANK[b.p.kind]);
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

  const showAsDot = markers === "dots";

  // Density estimate from total filtered count and zoom only — independent of
  // the current pan position, so dragging doesn't keep mutating fontSize on
  // every visible label (the previous in-viewport count did exactly that).
  // Capped by the label budget: past that point extra places are dropped rather
  // than drawn, so they shouldn't go on shrinking the ones that do get drawn.
  const inView = placesToShow.length * k * k;
  const estCount = Math.max(
    1,
    !showAsDot && labelBudget > 0 ? Math.min(inView, labelBudget) : inView,
  );
  const labelFs =
    estCount <= TARGET_COUNT
      ? labelSize
      : Math.max(MIN_FS, labelSize * Math.sqrt(TARGET_COUNT / estCount));

  const size = EXPORT_SIZES.find((s) => s.id === sizeId) ?? EXPORT_SIZES[1];
  const swap = <T,>(a: T, b: T): [T, T] => (landscape ? [b, a] : [a, b]);
  let output: OutputSpec;
  // Physical size as the chosen preset expresses it — cm presets read back in
  // cm rather than in their inch equivalent.
  let physical: string;
  if (size.kind === "print") {
    const [wIn, hIn] = swap(size.wIn, size.hIn);
    const cm = size.unit === "cm";
    const w = fmtSize(cm ? wIn * CM_PER_IN : wIn);
    const h = fmtSize(cm ? hIn * CM_PER_IN : hIn);
    output = {
      pxW: Math.round(wIn * dpi),
      pxH: Math.round(hIn * dpi),
      dpi,
      physical: { w: Number(w), h: Number(h), unit: size.unit },
    };
    physical = ` · ${w}×${h} ${size.unit}`;
  } else if (size.kind === "px") {
    const [pxW, pxH] = swap(size.pxW, size.pxH);
    output = { pxW, pxH, dpi };
    physical = "";
  } else {
    output = {
      pxW: Math.round(containerSize.w * size.scale),
      pxH: Math.round(containerSize.h * size.scale),
      dpi,
    };
    physical = ` · ${(output.pxW / dpi).toFixed(1)}×${(
      output.pxH / dpi
    ).toFixed(1)} in`;
  }
  const region = exportRegion(view, output.pxW / output.pxH);
  // Screen-relative exports match the window's shape, and a fixed size can
  // happen to as well — either way there's nothing cropped to point at.
  const cropped = region.w < view.w - 0.5 || region.h < view.h - 0.5;
  const swappable =
    size.kind === "print"
      ? size.wIn !== size.hIn
      : size.kind === "px" && size.pxW !== size.pxH;
  const pngTooBig = output.pxW * output.pxH > MAX_PNG_PIXELS;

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

  function applyPalette(p: Palette) {
    setBgColor(p.bg);
    setLandColor(p.land);
    setLineColor(p.line);
    setDotColor(p.dot);
  }

  // Exports the region marked on screen: same filters, same colors, same zoom,
  // cropped to the chosen sheet's aspect and rendered at its pixel size.
  async function download(format: ExportFormat) {
    setExportError(null);
    const snapshot: MapSnapshot = {
      view: region,
      k,
      statePaths,
      // Same selection the screen is showing — cullBounds/selectPlaces are
      // pure, so this reproduces exactly what <Places> rendered.
      places: selectPlaces(
        projectedPlaces,
        cullBounds(view),
        showAsDot ? 0 : labelBudget,
      ).map(({ p, x, y }) => ({ name: p.name, x, y })),
      mode,
      markers,
      labelSize: labelFs,
      dotSize,
      colors: {
        bg: bgColor,
        land: landColor,
        line: lineColor,
        dot: dotColor,
      },
      selected,
    };
    const base = `venezuela${
      selected ? `-${norm(selected).replace(/[^a-z0-9]+/g, "-")}` : ""
    }-${size.id}${output.physical ? `-${dpi}dpi` : ""}`;
    if (format === "svg") {
      downloadSvg(snapshot, output, `${base}.svg`);
      return;
    }
    setExporting(true);
    try {
      await downloadPng(snapshot, output, `${base}.png`);
    } catch (e: unknown) {
      setExportError(
        e instanceof Error ? e.message : "the download failed",
      );
    } finally {
      setExporting(false);
    }
  }

  const theme = {
    "--ve-bg": bgColor,
    "--ve-land": landColor,
    "--ve-line": lineColor,
    "--ve-dot": dotColor,
  } as CSSProperties;

  return (
    <div
      ref={wrapRef}
      style={theme}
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
          <NumberField
            value={labelSize}
            min={4}
            max={24}
            step={1}
            label="Label size"
            onChange={setLabelSize}
          />
        </label>
        <div className="ve-panel" role="group" aria-label="Label density">
          <span>Max labels</span>
          <select
            value={labelBudget}
            aria-label="Maximum labels drawn at once"
            title="Caps how many names are drawn. Higher values get slow — every label is an SVG text node the browser must lay out on each frame."
            onChange={(e) => setLabelBudget(Number(e.target.value))}
          >
            {LABEL_BUDGETS.map((b) => (
              <option key={b} value={b}>
                {BUDGET_LABEL[b]}
              </option>
            ))}
          </select>
        </div>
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
          <NumberField
            value={dotSize}
            min={0.2}
            max={4}
            step={0.1}
            label="Dot size"
            onChange={setDotSize}
          />
        </label>
        <div className="ve-panel" role="group" aria-label="Colors">
          <label className="ve-swatch" title="Background color">
            <input
              type="color"
              value={bgColor}
              aria-label="Background color"
              onChange={(e) => setBgColor(e.target.value)}
            />
            Bg
          </label>
          <label className="ve-swatch" title="Country shape fill">
            <input
              type="color"
              value={landColor}
              aria-label="Country shape fill"
              onChange={(e) => setLandColor(e.target.value)}
            />
            Land
          </label>
          <label className="ve-swatch" title="Border color">
            <input
              type="color"
              value={lineColor}
              aria-label="Border color"
              onChange={(e) => setLineColor(e.target.value)}
            />
            Lines
          </label>
          <label className="ve-swatch" title="Dot and label color">
            <input
              type="color"
              value={dotColor}
              aria-label="Dot and label color"
              onChange={(e) => setDotColor(e.target.value)}
            />
            Dots
          </label>
        </div>
        <div className="ve-panel" role="group" aria-label="Color presets">
          {PALETTES.map((p) => (
            <button
              key={p.name}
              type="button"
              className="ve-preset"
              title={p.name}
              aria-label={`${p.name} palette`}
              style={{ background: p.bg, borderColor: p.line }}
              onClick={() => applyPalette(p)}
            >
              <span style={{ background: p.dot }} />
            </button>
          ))}
        </div>
        <div className="ve-panel" role="group" aria-label="Download">
          <select
            value={sizeId}
            aria-label="Export size"
            onChange={(e) => setSizeId(e.target.value)}
          >
            {SIZE_GROUPS.map((g) => (
              <optgroup key={g} label={g}>
                {EXPORT_SIZES.filter((s) => s.group === g).map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.label}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
          {swappable && (
            <button
              type="button"
              className="ve-swap"
              title={`${landscape ? "Landscape" : "Portrait"} — click to rotate`}
              aria-label="Swap orientation"
              onClick={() => setLandscape((v) => !v)}
            >
              ⇄
            </button>
          )}
          <select
            value={dpi}
            aria-label="Dots per inch"
            title="Written into the exported file, so print software opens it at the right physical size."
            onChange={(e) => setDpi(Number(e.target.value))}
          >
            {DPIS.map((d) => (
              <option key={d} value={d}>
                {d} DPI
              </option>
            ))}
          </select>
          <span className={`ve-dims${pngTooBig ? " is-warn" : ""}`}>
            {output.pxW}×{output.pxH} px{physical}
          </span>
          <button
            type="button"
            disabled={exporting || pngTooBig}
            title={
              pngTooBig
                ? "Too many pixels for a canvas at this size — lower the DPI or export SVG."
                : undefined
            }
            onClick={() => download("png")}
          >
            {exporting ? "…" : "PNG"}
          </button>
          <button type="button" onClick={() => download("svg")}>
            SVG
          </button>
        </div>
        {exportError && (
          <p className="ve-error" role="alert">
            Download failed: {exportError}
          </p>
        )}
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
        <Places
          projected={projectedPlaces}
          view={view}
          budget={labelBudget}
          showAsDot={showAsDot}
          labelFs={labelFs}
          dotSize={dotSize}
          k={k}
        />
        {/* Print sheets don't share the window's aspect ratio, so show what the
            export will actually keep. Screen-size exports need no guide. */}
        {cropped && (
          <g className="ve-crop" aria-hidden="true">
            <path
              className="ve-crop-shade"
              fillRule="evenodd"
              d={
                `M${view.x},${view.y}h${view.w}v${view.h}h${-view.w}Z` +
                `M${region.x},${region.y}h${region.w}v${region.h}h${-region.w}Z`
              }
            />
            <rect
              x={region.x}
              y={region.y}
              width={region.w}
              height={region.h}
              strokeDasharray={`${6 * k} ${4 * k}`}
            />
          </g>
        )}
      </svg>
    </div>
  );
}
