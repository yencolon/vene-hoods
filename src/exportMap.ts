// Standalone export of whatever is currently framed on screen.
//
// The on-screen map is styled entirely through App.css classes. An SVG pulled
// out of the document loses all of that (an `<img>` renders SVG in an isolated
// context with no access to the page's stylesheets), so the export rebuilds the
// markup from the same data with every paint attribute written inline.

export type ExportFormat = "png" | "svg";

/** Pixel size of the output, plus the physical size it claims to be. */
export type OutputSpec = {
  pxW: number;
  pxH: number;
  dpi: number;
  /**
   * Physical size, in whichever unit the preset is defined in — a 40×50 cm
   * sheet is written as cm so it lands on exactly 50, not 49.9999 after a
   * round trip through inches. Absent for pixel-defined exports.
   */
  physical?: { w: number; h: number; unit: "in" | "cm" };
};

export type MapSnapshot = {
  /** The region to export, in map user units — the crop rect, not the view. */
  view: { x: number; y: number; w: number; h: number };
  /**
   * User units per screen px for the *on-screen* view. Stroke widths and font
   * sizes are expressed in these units so the export keeps the same relative
   * weight as the screen, whatever the output resolution.
   */
  k: number;
  statePaths: { name: string; d: string }[];
  places: { name: string; x: number; y: number }[];
  mode: "states" | "country" | "none";
  markers: "auto" | "dots";
  /** Resolved on-screen label size in px (after the density auto-shrink). */
  labelSize: number;
  dotSize: number;
  colors: { bg: string; land: string; line: string; dot: string };
  selected: string | null;
};

const FONT_STACK = 'system-ui, "Segoe UI", Roboto, sans-serif';

const num = (v: number) => String(Math.round(v * 1000) / 1000);

const esc = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

export function buildSvg(s: MapSnapshot, spec: OutputSpec): string {
  const { view, k, colors } = s;
  const out: string[] = [];

  // Physical units where we have them, so the file opens at the right size in
  // Illustrator/Inkscape instead of being interpreted as pixels.
  const [outW, outH] = spec.physical
    ? [
        `${num(spec.physical.w)}${spec.physical.unit}`,
        `${num(spec.physical.h)}${spec.physical.unit}`,
      ]
    : [String(spec.pxW), String(spec.pxH)];

  out.push(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${outW}" height="${outH}" ` +
      `viewBox="${num(view.x)} ${num(view.y)} ${num(view.w)} ${num(view.h)}">`,
  );
  out.push(
    `<rect x="${num(view.x)}" y="${num(view.y)}" width="${num(view.w)}" ` +
      `height="${num(view.h)}" fill="${colors.bg}"/>`,
  );

  if (s.mode !== "none") {
    // On screen the strokes use `vector-effect: non-scaling-stroke`, i.e. 1
    // screen px at any zoom. In an exported file that "px" would become one
    // output-image pixel, so a 4× render would draw quarter-thickness
    // hairlines. Convert to explicit user units instead: 1 screen px = k units.
    const stroke =
      s.mode === "country"
        ? "" // country mode drops the internal borders and shows a silhouette
        : ` stroke="${colors.line}" stroke-width="${num(k)}" stroke-linejoin="round"`;
    out.push(`<g fill="${colors.land}"${stroke}>`);
    for (const p of s.statePaths) {
      const dim = s.selected && s.selected !== p.name ? ` opacity="0.25"` : "";
      out.push(`<path d="${p.d}"${dim}/>`);
    }
    out.push(`</g>`);
  }

  if (s.markers === "dots") {
    out.push(`<g fill="${colors.dot}">`);
    const r = num(s.dotSize * k);
    for (const p of s.places) {
      out.push(`<circle cx="${num(p.x)}" cy="${num(p.y)}" r="${r}"/>`);
    }
    out.push(`</g>`);
  } else {
    out.push(
      `<g font-family='${FONT_STACK}' font-size="${num(s.labelSize * k)}" ` +
        `font-weight="500" text-anchor="middle" dominant-baseline="middle" ` +
        `fill="${colors.dot}" stroke="${colors.bg}" stroke-width="${num(3 * k)}" ` +
        `stroke-linejoin="round" paint-order="stroke">`,
    );
    for (const p of s.places) {
      out.push(
        `<text x="${num(p.x)}" y="${num(p.y)}">${esc(p.name)}</text>`,
      );
    }
    out.push(`</g>`);
  }

  out.push(`</svg>`);
  return out.join("");
}

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(bytes: Uint8Array) {
  let c = 0xffffffff;
  for (const b of bytes) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/**
 * canvas.toBlob() writes no physical-size metadata, so print software falls
 * back to 72 DPI and a 5400px-wide export opens as a 75-inch poster. Splice a
 * pHYs chunk in after IHDR so the file states its real resolution.
 */
function withPngDpi(
  bytes: Uint8Array<ArrayBuffer>,
  dpi: number,
): Uint8Array<ArrayBuffer> {
  const isPng =
    bytes.length > 33 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    String.fromCharCode(bytes[12], bytes[13], bytes[14], bytes[15]) === "IHDR";
  // Never risk corrupting the image over metadata — if it isn't the layout we
  // expect, hand back the original bytes untouched.
  if (!isPng) return bytes;

  const insertAt = 8 + 4 + 4 + 13 + 4; // signature + IHDR (length, type, data, crc)
  const ppm = Math.round(dpi / 0.0254); // pixels per metre
  const chunk = new Uint8Array(21); // length(4) + type(4) + data(9) + crc(4)
  const dv = new DataView(chunk.buffer);
  dv.setUint32(0, 9);
  chunk.set([0x70, 0x48, 0x59, 0x73], 4); // "pHYs"
  dv.setUint32(8, ppm);
  dv.setUint32(12, ppm);
  chunk[16] = 1; // unit specifier: metre
  dv.setUint32(17, crc32(chunk.subarray(4, 17)));

  const out = new Uint8Array(bytes.length + chunk.length);
  out.set(bytes.subarray(0, insertAt), 0);
  out.set(chunk, insertAt);
  out.set(bytes.subarray(insertAt), insertAt + chunk.length);
  return out;
}

function triggerDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function loadImage(src: string) {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("the map could not be rasterised"));
    img.src = src;
  });
}

export function downloadSvg(
  s: MapSnapshot,
  spec: OutputSpec,
  filename: string,
) {
  triggerDownload(
    new Blob([buildSvg(s, spec)], { type: "image/svg+xml;charset=utf-8" }),
    filename,
  );
}

export async function downloadPng(
  s: MapSnapshot,
  spec: OutputSpec,
  filename: string,
) {
  const { pxW, pxH } = spec;
  const url = URL.createObjectURL(
    new Blob([buildSvg(s, spec)], { type: "image/svg+xml;charset=utf-8" }),
  );
  try {
    const img = await loadImage(url);
    const canvas = document.createElement("canvas");
    canvas.width = pxW;
    canvas.height = pxH;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("this browser has no 2D canvas");
    ctx.fillStyle = s.colors.bg;
    ctx.fillRect(0, 0, pxW, pxH);
    ctx.drawImage(img, 0, 0, pxW, pxH);
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, "image/png"),
    );
    // A null blob here almost always means the canvas exceeded the browser's
    // maximum backing-store size at this resolution.
    if (!blob) throw new Error(`${pxW}×${pxH} is too large for this browser`);
    const tagged = withPngDpi(new Uint8Array(await blob.arrayBuffer()), spec.dpi);
    triggerDownload(new Blob([tagged], { type: "image/png" }), filename);
  } finally {
    URL.revokeObjectURL(url);
  }
}
