// Code map viewer for the playground.
//
// A WebGL2 port of the nlp-ui CodeMap widget (iced + custom wgpu shaders).
// The tile rendering matches the original tiles.wgsl; the activation pass
// reproduces model::activate_into_cpu and the detector overlay reproduces
// activate_detectors + draw_histogram, so the web viewer renders exactly
// what the desktop application renders for the same data.
//
// Word activation: encoder.js ports the nlp-ui word encoder — a query word
// is tokenized against the exported token statistics and turned into a set
// of 128-bit selection codes, exactly like the desktop application.
import { encodeWord, parseAlphabet, parseTokens } from "./encoder.js";

const MAX_SELECTION = 64;
const MIN_SCALING = 1.0;
const MAX_SCALING = 50.0;
const MIN_CIRCLE_PX = 14.0; // Hide circles whose effective screen radius is smaller

// Wheel zoom: deltas are accumulated in "lines" units (one wheel notch is
// about one line) and converted exponentially, 2^lines * WHEEL_ZOOM_PER_LINE.
// 0.22 => ~1.16x per notch, so the full zoom range takes ~20 notches.
const WHEEL_ZOOM_PER_LINE = 0.22;

// Discrete transform changes (wheel detents, drag-zoom frames, recenter)
// are eased over ZOOM_ANIM_MS instead of snapping. If a transition cannot
// hold ZOOM_ANIM_MIN_FPS, eased zooms are disabled for the session and the
// instant behavior is restored.
const ZOOM_ANIM_MS = 180;
const ZOOM_ANIM_MIN_FPS = 25;

// Frame gaps above this are stalls (backgrounded tab, machine freeze), not
// slow rendering: skip the fallback measurement when they occur.
const ZOOM_ANIM_MAX_FRAME_GAP = 250;

// A wheel event delivering at least this many lines is a detent (classic
// mouse wheel); smaller deltas come from trackpads and smooth wheels.
const WHEEL_DETENT_LINES = 0.5;

// Touch interaction: a touch is a tap when it is short and stationary;
// travelling fingers pan, two fingers pinch. A held finger acts as a right
// click and clears the selection.
const TOUCH_TAP_MS = 300;
const TOUCH_SLOP_PX = 8;
const TOUCH_LONG_PRESS_MS = 550;

const VIEW_MODE_MIXED = 0;
const VIEW_MODE_CODES = 1;
const VIEW_MODE_ENERGIES = 2;

// Loading stage keys -> human-readable download category names, in the
// order the stages are actually loaded.
const STAGE_LABELS = {
  map: "Metadata",
  tiles: "Map colors and energies",
  activation: "Code space vectors",
  detectors: "Detector hierarchy",
  labels: "Code space labels",
  tokens: "Alphabet and tokens",
};

// Must match nlp-ui code_map.rs layer_color
const LAYER_COLORS = [
  [128, 128, 128], // < 0.5
  [255, 0, 0],     // >= 0.5
  [255, 128, 0],   // >= 0.6
  [0, 255, 0],     // >= 0.7
  [0, 255, 255],   // >= 0.75
  [0, 0, 255],     // >= 0.8
  [255, 0, 255],   // >= 0.85
];

// Muted variants used for the always-on detector circles (detector_color_rgb)
const DETECTOR_COLORS = [
  [128, 128, 128],
  [128, 0, 0],
  [128, 64, 0],
  [0, 128, 0],
  [0, 128, 200],
  [0, 0, 200],
  [128, 0, 128],
];

function easeOutCubic(t) {
  return 1 - Math.pow(1 - t, 3);
}

function layerColorIndex(layer) {
  if (layer >= 0.85) return 6;
  if (layer >= 0.8) return 5;
  if (layer >= 0.75) return 4;
  if (layer >= 0.7) return 3;
  if (layer >= 0.6) return 2;
  if (layer >= 0.5) return 1;
  return 0;
}

// ---------------------------------------------------------------------------
// Shaders
// ---------------------------------------------------------------------------

const VERT_FULLSCREEN = `#version 300 es
void main() {
  // Fullscreen triangle, same trick as tiles.wgsl vs_main
  vec2 pos = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  gl_Position = vec4(pos * 2.0 - 1.0, 0.0, 1.0);
}
`;

// Activation pass: for every cell compute the activation of the selection and
// write the composite tile texture (hue, saturation, activation * value) and
// the raw activation value. Semantics follow model::activate_into_cpu.
const FRAG_ACTIVATE = `#version 300 es
precision highp float;
precision highp int;
precision highp usampler2D;

uniform usampler2D uCodes;
uniform sampler2D uTiles;
uniform uvec4 uSelection[${MAX_SELECTION}];
uniform int uSelectionLen;
uniform float uCutoff;
uniform float uEnergyCutoff;

layout(location = 0) out vec4 oComposite;
layout(location = 1) out float oActivation;

int popcount32(uint x) {
  // Portable population count (GLSL ES bitCount is unavailable on some
  // WebGL2 implementations).
  uint v = x - ((x >> 1) & 0x55555555u);
  v = (v & 0x33333333u) + ((v >> 2) & 0x33333333u);
  v = (v + (v >> 4)) & 0x0f0f0f0fu;
  return int((v * 0x01010101u) >> 24);
}

int popcount4(uvec4 v) {
  return popcount32(v.x) + popcount32(v.y) + popcount32(v.z) + popcount32(v.w);
}

void main() {
  ivec2 cell = ivec2(gl_FragCoord.xy);
  vec4 tile = texelFetch(uTiles, cell, 0);
  float v = tile.b; // value holds energy / max_energy

  float a = 0.0;
  if (uSelectionLen > 0) {
    uvec4 code = texelFetch(uCodes, cell, 0);
    int nx = popcount4(code);
    if (nx > 0 && v >= uEnergyCutoff) {
      float best = 0.0;
      for (int i = 0; i < uSelectionLen; ++i) {
        uvec4 sel = uSelection[i];
        int ny = popcount4(sel);
        int s = popcount4(code & sel);
        // bits::correlation: s / sqrt(nx * ny)
        float sim = float(s) * inversesqrt(float(nx) * float(ny));
        if (sim >= uCutoff) {
          float act = sim * v;
          if (act >= uEnergyCutoff && act > best) {
            best = act;
          }
        }
      }
      a = best;
    }
  }

  // With no selection the tiles are passed through with factor 1.0, matching
  // render.rs make_color(hsv, 1.0) for the inactive map.
  float factor = uSelectionLen == 0 ? 1.0 : a;
  oComposite = vec4(tile.r, tile.g, factor * v, 0.0);
  oActivation = a;
}
`;

// Map pass: port of tiles.wgsl fs_main. Samples the composite texture.
const FRAG_MAP = `#version 300 es
precision highp float;

uniform vec2 uViewportOffset;
uniform vec2 uTranslation;
uniform vec2 uTileSize;
uniform float uScaling;
uniform int uViewMode;
uniform float uEnergyCutoff;
uniform vec2 uCanvasSize;
uniform sampler2D uTiles;

out vec4 outColor;

vec3 hsv2rgb(vec3 c) {
  const vec4 K = vec4(1.0, 2.0 / 3.0, 1.0 / 3.0, 3.0);
  vec3 p = abs(fract(c.xxx + K.xyz) * 6.0 - K.www);
  return c.z * mix(K.xxx, clamp(p - K.xxx, vec3(0.0), vec3(1.0)), c.y);
}

void main() {
  // gl_FragCoord is bottom-up, the original works top-down
  vec2 screen = vec2(gl_FragCoord.x, uCanvasSize.y - gl_FragCoord.y);
  vec2 pix = screen - uViewportOffset;
  vec2 cell = (pix - uTranslation * uScaling) / uTileSize;
  vec2 dim = vec2(textureSize(uTiles, 0));
  if (any(lessThan(cell, vec2(0.0))) || any(greaterThanEqual(cell, dim))) {
    // Checkerboard anchored to the SCREEN, not the map: pix goes negative
    // around the centered map square, which corrupts the pattern.
    uvec2 p = uvec2(screen / 16.0);
    float c = float((p.x ^ p.y) & 1u);
    outColor = vec4(vec3(c * 0.01), 1.0);
    return;
  }

  vec3 hsv = texture(uTiles, cell / dim).rgb;

  if (hsv.z == 0.0) {
    outColor = vec4(vec3(0.0), 1.0);
    return;
  }

  if (uViewMode == ${VIEW_MODE_ENERGIES}) {
    hsv.y = 0.0;
  } else if (uViewMode == ${VIEW_MODE_CODES}) {
    hsv.z = 1.0;
  }

  if (hsv.z < uEnergyCutoff) {
    outColor = vec4(vec3(0.0), 1.0);
    return;
  }

  // The original converts to linear here (pow 2.2) because the wgpu target
  // is sRGB-encoded. A WebGL canvas expects sRGB output, so the color goes
  // out as computed: the net result is identical.
  outColor = vec4(hsv2rgb(hsv), 1.0);
}
`;

// Detector circles and activation arcs, one instanced quad per figure.
// Instance layout (10 floats): cx, cy, radius, r, g, b, a, start, end, width
// Angles are in radians, drawn counter-clockwise from `start` to `end`.
const VERT_DETECTORS = `#version 300 es
layout(location = 0) in vec2 aCorner;
layout(location = 1) in vec2 iCenter;
layout(location = 2) in float iRadius;
layout(location = 3) in vec4 iColor;
layout(location = 4) in vec2 iArc;   // start, end
layout(location = 5) in float iWidth;

uniform vec2 uTileSize;
uniform vec2 uTranslation;
uniform float uScaling;
uniform vec2 uCanvasSize;
uniform vec2 uViewportOffset;

out vec2 vLocal;       // px offset from the circle center
flat out float vRadiusPx;
flat out vec4 vColor;
flat out vec2 vArc;
flat out float vWidth;

void main() {
  float radiusPx = iRadius * uTileSize.x;
  float extentPx = radiusPx + iWidth;
  vLocal = aCorner * extentPx;
  vRadiusPx = radiusPx;
  vColor = iColor;
  vArc = iArc;
  vWidth = iWidth;

  vec2 world = iCenter + aCorner * extentPx / uTileSize.x;
  vec2 pix = world * uTileSize + uTranslation * uScaling + uViewportOffset;
  // Top-down pixel coordinates
  vec2 clip = pix / uCanvasSize * 2.0 - 1.0;
  gl_Position = vec4(clip.x, -clip.y, 0.0, 1.0);
}
`;

const FRAG_DETECTORS = `#version 300 es
precision highp float;

in vec2 vLocal;
flat in float vRadiusPx;
flat in vec4 vColor;
flat in vec2 vArc;
flat in float vWidth;

out vec4 outColor;

void main() {
  float dist = length(vLocal);
  float d = abs(dist - vRadiusPx);
  float ring = 1.0 - smoothstep(vWidth * 0.5 - 0.75, vWidth * 0.5 + 0.75, d);
  if (ring <= 0.0) {
    discard;
  }

  // Arc mask: keep the counter-clockwise sweep from start to end
  float span = vArc.y - vArc.x;
  if (span < 6.283184) {
    float angle = atan(vLocal.y, vLocal.x);
    float rel = mod(angle - vArc.x, 6.283184);
    if (rel > span) {
      discard;
    }
  }

  outColor = vec4(vColor.rgb, vColor.a * ring);
}
`;

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

async function fetchWithProgress(url, onProgress, expectedSize) {
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`${url}: ${response.status} ${response.statusText}`);
  }

  // The CDN serves pre-compressed variants, so Content-Length is the
  // compressed size while the streamed body yields decompressed bytes.
  // meta.json carries the true uncompressed sizes for the progress bar;
  // only the strict size check is meaningful with the expected size.
  const total = expectedSize || Number(response.headers.get("Content-Length")) || 0;
  const strict = expectedSize != null;
  const fraction = total ? (n) => Math.min(1, n / total) : () => 0;
  if (!response.body) {
    onProgress?.(1);
    return new Uint8Array(await response.arrayBuffer());
  }

  const reader = response.body.getReader();
  const chunks = [];
  let received = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    received += value.length;
    onProgress?.(fraction(received), received, total);
  }
  if (strict && total && received !== total) {
    throw new Error(`${url}: expected ${total} bytes, received ${received}`);
  }

  const result = new Uint8Array(received);
  let offset = 0;
  for (const chunk of chunks) {
    result.set(chunk, offset);
    offset += chunk.length;
  }
  return result;
}

function compileShader(gl, type, source) {
  const shader = gl.createShader(type);
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    const log = gl.getShaderInfoLog(shader);
    gl.deleteShader(shader);
    throw new Error(`shader compile failed: ${log}`);
  }
  return shader;
}

function linkProgram(gl, vertexSource, fragmentSource) {
  const program = gl.createProgram();
  gl.attachShader(program, compileShader(gl, gl.VERTEX_SHADER, vertexSource));
  gl.attachShader(program, compileShader(gl, gl.FRAGMENT_SHADER, fragmentSource));
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    const log = gl.getProgramInfoLog(program);
    gl.deleteProgram(program);
    throw new Error(`program link failed: ${log}`);
  }
  return program;
}

class Uniforms {
  constructor(gl, program) {
    this.gl = gl;
    const count = gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS);
    this.map = new Map();
    for (let i = 0; i < count; ++i) {
      const info = gl.getActiveUniform(program, i);
      // Strip the [0] suffix from arrays
      const name = info.name.replace(/\[0\]$/, "");
      this.map.set(name, gl.getUniformLocation(program, info.name));
    }
  }

  loc(name) {
    return this.map.get(name);
  }
}

function concatFloat32(dst, offset, values) {
  dst.set(values, offset);
  return offset + values.length;
}

// ---------------------------------------------------------------------------
// Viewer
// ---------------------------------------------------------------------------

export function initCodeMap(container) {
  const viewer = new CodeMap(container);
  viewer.start();
  // Debug/testing hook
  window.__codemap = viewer;
  return viewer;
}

class CodeMap {
  constructor(container) {
    this.container = container;
    // The data base is required: every applet page passes its own CDN
    // directory (e.g. https://media.daiylabs.com/playground/morph-ru/).
    // The thumbnail is optional but every applet page sets one.
    this.baseUrl = container.dataset.base;
    if (!this.baseUrl) {
      throw new Error("the code map container needs a data-base attribute");
    }
    this.thumbnail = container.dataset.thumbnail || null;

    // Transform: translation in unscaled pixels, scaling in [MIN, MAX].
    // Formulas are identical to nlp-ui CodeMap::State.
    this.transform = { translation: { x: 0, y: 0 }, scaling: 1.0 };
    this.viewMode = VIEW_MODE_MIXED;
    this.energyCutoff = 0.24;
    this.detectorsOpacity = 0.3;
    this.detectorsMinFill = 0.45;
    this.detectorsMinLayer = 0.5;
    this.detectorsMaxLayer = 1.0;

    this.meta = null;
    this.alphabet = null; // (char, position) -> ColoredCode, for word queries
    this.tokenBuckets = null; // token statistics, bucketed by 2-char prefix
    this.tilesBin = null; // raw RGBA8 bytes, used for CPU-side energy lookups
    this.codes = null; // Uint32Array, 4 words per cell
    this.labels = null; // { blob, offsets, entryIds, grid }
    this.detectors = null;

    this.selection = []; // Array of Uint32Array(4)
    this.activationDirty = false;
    this.detectorActivation = null; // arcs: Float32Array instance data
    this.histogram = null;
    this.activatedCount = 0;

    this.dirty = true; // GL scene needs re-render
    this.overlayDirty = true; // 2D overlay (hover, zoom frame) needs re-render
    this.histogramDirty = true; // histogram panel needs re-render
    this.interaction = null;
    this.zoomFrame = { x: 0, y: 0 };
    this.hover = null; // { x, y, cell, energy, label }
    this.cursor = null; // device px

    this.wheelDebt = 0;
    this.wheelAnchor = null;
    this.wheelDiscrete = false; // a detent arrived since the last flush

    // Eased zoom transition state (see ZOOM_ANIM_* above).
    this.zoomAnim = null;
    this.zoomAnimEnabled = true;

    // Touch gesture state: active fingers, pinch baseline, tap/pan and
    // long-press detection (see the touch handlers below).
    this.touches = new Map(); // pointerId -> {x, y} in device px
    this.pinch = null;        // { dist, mid } of the previous move event
    this.panLast = null;      // set while a single-finger pan is running
    this.tapStart = null;     // { x, y, time } while a tap is possible
    this.longPressTimer = 0;

    this.running = false;

    this.panels = {}; // floating panels: element, toolbar button, visibility
  }

  start() {
    // The container must be sized (70% width, square) before the intro
    // mounts, otherwise the absolutely positioned intro covers the page.
    this.container.classList.add("codemap");
    this.buildIntro();
  }

  // Intro state: show the per-applet thumbnail with an Open button; the
  // heavy data files are fetched from the CDN only once the user asks for
  // them. The thumbnail comes from the data-thumbnail attribute on the
  // container (both applet pages set it).
  buildIntro() {
    const intro = document.createElement("div");
    intro.className = "codemap-intro";
    if (this.thumbnail) {
      intro.style.setProperty(
        "--codemap-thumbnail",
        `url("${new URL(this.thumbnail, document.baseURI).href}")`,
      );
    }

    const button = document.createElement("button");
    button.type = "button";
    button.className = "codemap-open";
    button.textContent = "Open";
    button.addEventListener(
      "click",
      () => {
        intro.remove();
        this.buildDom();
        this.initGl();
        this.bindEvents();
        this.running = true;
        requestAnimationFrame(this.frame.bind(this));
        this.load().catch((error) => this.showError(error));
      },
      { once: true },
    );

    intro.append(button);
    this.container.append(intro);
  }

  buildDom() {
    this.container.classList.add("codemap");

    this.glCanvas = document.createElement("canvas");
    this.overlayCanvas = document.createElement("canvas");
    this.overlayCanvas.className = "codemap-overlay";
    this.container.append(this.glCanvas, this.overlayCanvas);

    // Controls
    const controls = document.createElement("div");
    controls.className = "codemap-controls";
    controls.innerHTML = `
      <div class="codemap-header">
        <div class="codemap-handle">Controls</div>
        <button type="button" class="codemap-panel-close">×</button>
      </div>
      <label>Mode
        <select>
          <option value="0" selected>Mixed</option>
          <option value="1">Codes</option>
          <option value="2">Energies</option>
        </select>
      </label>
      <label>Cutoff <input type="range" min="0" max="0.6" step="0.01" value="0.24"></label>
      <label>Detectors <input type="range" min="0" max="1" step="0.05" value="${this.detectorsOpacity}"></label>
    `; // Clear selection / fullscreen moved to the toolbar
    const [modeSelect, cutoffInput, opacityInput] =
      controls.querySelectorAll(":scope > label select, :scope > label input");
    modeSelect.addEventListener("change", () => {
      this.viewMode = Number(modeSelect.value);
      this.dirty = true;
    });
    cutoffInput.addEventListener("input", () => {
      this.energyCutoff = Number(cutoffInput.value);
      this.activationDirty = true;
      this.dirty = true;
    });
    opacityInput.addEventListener("input", () => {
      this.detectorsOpacity = Number(opacityInput.value);
      this.dirty = true;
    });

    // Esc already exits the native fullscreen; keep the toolbar button in
    // sync and recenter the view when leaving fullscreen (middle click).
    document.addEventListener("fullscreenchange", () => {
      const fullscreen = document.fullscreenElement === this.container;
      if (this.fullscreenButton) {
        this.fullscreenButton.classList.toggle("active", fullscreen);
      }
      if (!fullscreen) this.recenterView();
    });
    document.addEventListener("keydown", (event) => {
      if (
        event.key === "Escape" &&
        document.fullscreenElement === this.container
      ) {
        document.exitFullscreen();
      }
    });
    this.container.append(controls);
    this.makeDraggable(controls, controls.querySelector(".codemap-handle"));
    this.registerPanel("controls", controls, true);

    // Selection status
    this.selectionEl = document.createElement("div");
    this.selectionEl.className = "codemap-selection";
    this.selectionEl.style.display = "none";
    this.container.append(this.selectionEl);

    // Word activation panel
    this.buildWordPanel();

    // Histogram panel
    const histogramPanel = document.createElement("div");
    histogramPanel.className = "codemap-histogram";
    histogramPanel.innerHTML = `
      <div class="codemap-header">
        <div class="codemap-handle">Output code</div>
        <button type="button" class="codemap-panel-close">×</button>
      </div>
      <canvas></canvas>
    `;
    this.histogramPanel = histogramPanel;
    this.histogramCanvas = histogramPanel.querySelector("canvas");
    this.container.append(histogramPanel);
    this.makeDraggable(histogramPanel, histogramPanel.querySelector(".codemap-handle"));
    this.makeResizable(histogramPanel, "right", 10);
    this.registerPanel("histogram", histogramPanel, false);
    // Track panel width changes (resize grip) to re-fit the canvas
    new ResizeObserver(() => {
      this.sizeHistogramCanvas(window.devicePixelRatio || 1);
      this.histogramDirty = true;
    }).observe(histogramPanel);

    this.layoutDefaultPanels();

    // Toolbar with the panel toggle buttons
    this.buildToolbar();

    // Progress
    this.buildProgress();
  }

  // Register a floating panel: visibility state + close button. Only the
  // controls panel is visible by default.
  registerPanel(name, el, visible) {
    this.panels[name] = { el, button: null, visible };
    el.style.display = visible ? "" : "none";
    el.querySelector(".codemap-panel-close")
      .addEventListener("click", () => this.togglePanel(name, false));
  }

  // Default panel layout (as in the desktop application): Output code
  // spans from the controls panel to the right edge of the container, the
  // Word panel sits below the controls, left-aligned with them. Both are
  // hidden until toggled; the positions are set up front so they open
  // into place. Panels the user has dragged or resized keep their
  // placement. Re-run when the container changes size (window resize,
  // fullscreen) so untouched panels adapt.
  layoutDefaultPanels() {
    const rem = parseFloat(getComputedStyle(this.container).fontSize);
    const containerRect = this.container.getBoundingClientRect();
    const controlsRect = this.panels.controls.el.getBoundingClientRect();
    const controlsLeft = controlsRect.left - containerRect.left;
    const controlsRight = controlsRect.right - containerRect.left;

    const histogram = this.panels.histogram.el;
    if (!histogram.dragged) {
      histogram.style.right = "auto";
      histogram.style.left = `${controlsRight + 2 * rem}px`;
      // The desktop keeps the output panel about half the window wide and
      // clear of the screen edge, not stretched across the remainder.
      histogram.style.width = `${Math.max(
        160, Math.min(720, 0.5 * containerRect.width),
      )}px`;
    }

    const word = this.panels.word.el;
    if (!word.dragged) {
      word.style.left = `${controlsLeft}px`;
      word.style.top = `${controlsRect.bottom - containerRect.top + 1.5 * rem}px`;
      word.style.bottom = "auto";
    }
  }

  // Show/hide a panel and keep its toolbar button in sync.
  togglePanel(name, visible = !this.panels[name].visible) {
    const panel = this.panels[name];
    panel.visible = visible;
    panel.el.style.display = visible ? "" : "none";
    if (panel.button) panel.button.classList.toggle("active", visible);
    if (visible && name === "histogram") {
      this.histogramDirty = true;
      this.sizeHistogramCanvas(window.devicePixelRatio || 1);
    }
    if (visible && name === "word") this.drawWordBarcodes();
  }

  // Vertical toolbar in the top-left corner: one toggle button per panel.
  buildToolbar() {
    const icons = {
      controls: `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3.2"/><path d="M19.4 15a1.7 1.7 0 0 0 .34 1.87l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.7 1.7 0 0 0-1.87-.34 1.7 1.7 0 0 0-1 1.55V21a2 2 0 1 1-4 0v-.09a1.7 1.7 0 0 0-1-1.55 1.7 1.7 0 0 0-1.87.34l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.7 1.7 0 0 0 .34-1.87 1.7 1.7 0 0 0-1.55-1H3a2 2 0 1 1 0-4h.09a1.7 1.7 0 0 0 1.55-1 1.7 1.7 0 0 0-.34-1.87l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.7 1.7 0 0 0 1.87.34h.01a1.7 1.7 0 0 0 1-1.55V3a2 2 0 1 1 4 0v.09a1.7 1.7 0 0 0 1 1.55 1.7 1.7 0 0 0 1.87-.34l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.7 1.7 0 0 0-.34 1.87v.01a1.7 1.7 0 0 0 1.55 1H21a2 2 0 1 1 0 4h-.09a1.7 1.7 0 0 0-1.55 1z"/></svg>`,
      histogram: `<svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor"><rect x="2" y="6" width="2" height="12"/><rect x="5.5" y="6" width="1" height="12"/><rect x="8" y="6" width="3" height="12"/><rect x="12.5" y="6" width="1.5" height="12"/><rect x="15.5" y="6" width="2.5" height="12"/><rect x="19.5" y="6" width="1" height="12"/><rect x="21.5" y="6" width="1" height="12"/></svg>`,
      word: `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M3 5h12"/><path d="M9 5v10"/><path d="M18.5 5v14"/><path d="M17 5h3"/><path d="M17 19h3"/></svg>`,
      clear: `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7h16"/><path d="M9 7V5h6v2"/><path d="M6 7l1 13h10l1-13"/><path d="M10 11v6"/><path d="M14 11v6"/></svg>`,
      fullscreen: `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 9V4h5"/><path d="M15 4h5v5"/><path d="M20 15v5h-5"/><path d="M9 20H4v-5"/></svg>`,
    };

    const toolbar = document.createElement("div");
    toolbar.className = "codemap-toolbar";
    for (const name of ["controls", "histogram", "word"]) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "codemap-tool" + (this.panels[name].visible ? " active" : "");
      button.innerHTML = icons[name];
      button.addEventListener("click", () => this.togglePanel(name));
      toolbar.append(button);
      this.panels[name].button = button;
    }

    // Action buttons: clear selection and fullscreen
    const clearButton = document.createElement("button");
    clearButton.type = "button";
    clearButton.className = "codemap-tool";
    clearButton.innerHTML = icons.clear;
    clearButton.addEventListener("click", () => this.setSelection([]));
    toolbar.append(clearButton);

    this.fullscreenButton = document.createElement("button");
    this.fullscreenButton.type = "button";
    this.fullscreenButton.className = "codemap-tool";
    this.fullscreenButton.innerHTML = icons.fullscreen;
    this.fullscreenButton.addEventListener("click", () => this.toggleFullscreen());
    toolbar.append(this.fullscreenButton);

    this.container.append(toolbar);
  }

  // The loading overlay; rebuilt fresh on Retry.
  buildProgress() {
    this.progressEl = document.createElement("div");
    this.progressEl.className = "codemap-progress";
    this.progressEl.innerHTML = `
      <div>Downloading… 0%</div>
      <div class="codemap-progress-track"><div class="codemap-progress-bar"></div></div>
      <div class="codemap-stages"></div>
    `;
    this.progressBar = this.progressEl.querySelector(".codemap-progress-bar");
    this.progressText = this.progressEl.querySelector("div");
    this.stagesEl = this.progressEl.querySelector(".codemap-stages");
    this.renderStages();
    this.container.append(this.progressEl);
  }

  // All category bullets exist from the start, so the layout never jumps.
  renderStages() {
    for (const name of Object.keys(STAGE_LABELS)) {
      const el = document.createElement("span");
      el.className = "stage pending";
      el.dataset.stage = name;
      el.textContent = STAGE_LABELS[name];
      this.stagesEl.append(el);
    }
  }

  // Word activation: text input -> tokens -> selection codes, with a
  // history of previously queried words and their codes (like nlp-ui).
  buildWordPanel() {
    const panel = document.createElement("div");
    panel.className = "codemap-word";
    panel.innerHTML = `
      <div class="codemap-header">
        <div class="codemap-handle">Word</div>
        <button type="button" class="codemap-panel-close">×</button>
      </div>
      <input type="text" placeholder="query word…" spellcheck="false">
      <label>Accent
        <select>
          <option value="both" selected>Both</option>
          <option value="prefix">Prefix</option>
          <option value="suffix">Suffix</option>
          <option value="fragment">Fragment</option>
          <option value="full">Full</option>
        </select>
      </label>
      <div class="codemap-word-history"></div>
    `;
    const input = panel.querySelector("input");
    const modeSelect = panel.querySelector("select");
    const historyEl = panel.querySelector(".codemap-word-history");
    this.wordHistoryEl = historyEl;

    const submit = () => {
      const word = input.value;
      const mode = modeSelect.value;
      if (!word.trim() || !this.alphabet) return;
      if (this.activateWord(word, mode)) {
        input.value = "";
      }
    };
    input.addEventListener("keydown", (event) => {
      if (event.key === "Enter") {
        event.preventDefault();
        submit();
      }
    });

    this.container.append(panel);
    this.makeDraggable(panel, panel.querySelector(".codemap-handle"));
    this.makeResizable(panel, "right", 14);
    this.makeResizable(panel, "left", 14);
    this.makeResizable(panel, "bottom", 8);
    this.registerPanel("word", panel, false);

    // Barcodes are drawn at device resolution; redraw them when the panel
    // is resized so only the bar spacing changes, not their thickness.
    this.wordBarcodes = [];
    this.barcodeObserver = new ResizeObserver(() => this.drawWordBarcodes());
    this.barcodeObserver.observe(panel);
  }

  // Resize a floating panel by dragging an edge grip.
  // edge: "right" | "left" adjusts the width, "bottom" the height.
  // `minRem` is the minimal size in rem.
  makeResizable(panel, edge, minRem) {
    const grip = document.createElement("div");
    grip.className = `codemap-resize-grip ${edge}`;
    panel.append(grip);

    grip.addEventListener("pointerdown", (event) => {
      event.preventDefault();
      event.stopPropagation();
      panel.dragged = true; // a resized panel keeps its geometry
      const rect = panel.getBoundingClientRect();
      const containerRect = this.container.getBoundingClientRect();
      const startX = event.clientX;
      const startY = event.clientY;
      const startWidth = rect.width;
      const startHeight = rect.height;
      const rootFont = parseFloat(getComputedStyle(document.documentElement).fontSize);
      const min = minRem * rootFont;
      const maxWidth = this.container.clientWidth * 0.95;
      const maxHeight = this.container.clientHeight * 0.95;
      grip.setPointerCapture(event.pointerId);

      const move = (e) => {
        // Pure deltas from the drag start, so the size follows the pointer
        // exactly regardless of where the grip was grabbed.
        if (edge === "bottom") {
          // Bottom-anchored: dragging the grip up increases the height
          const height = Math.max(
            min,
            Math.min(startHeight + (startY - e.clientY), maxHeight),
          );
          panel.style.height = `${height}px`;
        } else if (edge === "left") {
          // Fix the right edge and grow leftwards
          panel.style.left = "auto";
          panel.style.right = `${containerRect.right - rect.right}px`;
          const width = Math.max(
            min,
            Math.min(startWidth + (startX - e.clientX),
                     rect.right - containerRect.left, maxWidth),
          );
          panel.style.width = `${width}px`;
        } else {
          const width = Math.max(
            min,
            Math.min(startWidth + (e.clientX - startX), maxWidth),
          );
          panel.style.width = `${width}px`;
        }
      };
      const up = () => {
        grip.removeEventListener("pointermove", move);
        grip.removeEventListener("pointerup", up);
      };
      grip.addEventListener("pointermove", move);
      grip.addEventListener("pointerup", up);
    });
  }

  activateWord(word, mode) {
    if (!this.alphabet || !this.tokenBuckets) return false;
    const codes = encodeWord(word, mode, this.alphabet, this.tokenBuckets);
    if (codes.length === 0) {
      this.wordHistoryEl.querySelector(".codemap-word-note")?.remove();
      const note = document.createElement("div");
      note.className = "codemap-word-note";
      note.textContent = `No tokens for “${word}”`;
      this.wordHistoryEl.prepend(note);
      return false;
    }

    // The history barcode is drawn from the activation histogram once the
    // composite pass produces it (like nlp-ui Message::DetectorsActivated).
    this.pendingWord = { word, codes };
    this.setSelection(codes);
    return true;
  }

  // nlp-ui: histogram slots in reverse order, colored by the detector layer
  // where the ratio beats the fill limit, black otherwise.
  pushWordHistory(word, codes) {
    // Drop a duplicate of the same word
    this.wordHistoryEl
      .querySelectorAll(`[data-word="${CSS.escape(word)}"]`)
      .forEach((el) => el.remove());

    const row = document.createElement("div");
    row.className = "codemap-word-row";
    row.dataset.word = word;

    const label = document.createElement("span");
    label.className = "codemap-word-label";
    label.textContent = word;

    const barcode = document.createElement("canvas");
    barcode.className = "codemap-word-barcode";
    // Inline sizing so the barcode geometry never depends on external CSS
    barcode.style.width = "100%";
    barcode.style.height = "0.75rem";

    const fillLimit = [...this.histogram]
      .map((slot) => slot.ratio)
      .sort((a, b) => b - a)[50] ?? 0;

    const colors = this.histogram.map(({ ratio, layer }) => {
      if (ratio <= Math.max(fillLimit, this.detectorsMinFill)) return null;
      return LAYER_COLORS[layerColorIndex(layer)];
    });

    row.append(label, barcode);
    row.addEventListener("click", () => this.setSelection(codes));

    this.wordHistoryEl.prepend(row);
    this.wordBarcodes.push({ canvas: barcode, colors });
    this.drawWordBarcodes();
  }

  // Redraw every history barcode at the current panel width and device
  // pixel ratio. Slot colors are fixed; only the spacing follows the width.
  drawWordBarcodes() {
    if (!this.wordBarcodes) return;
    const dpr = window.devicePixelRatio || 1;
    const slots = 256;
    for (const { canvas, colors } of this.wordBarcodes) {
      if (!canvas.isConnected) continue;
      const cssWidth = canvas.clientWidth || canvas.parentElement?.clientWidth || 0;
      if (cssWidth === 0) continue;
      const width = Math.round(cssWidth * dpr);
      // Fixed 0.75rem CSS height, resolved from the root font size: never
      // read the layout height back, or the canvas aspect ratio feeds into
      // itself and the barcode grows on every redraw.
      const cssHeight = 0.75 * parseFloat(
        getComputedStyle(document.documentElement).fontSize,
      );
      const height = Math.round(cssHeight * dpr);
      if (canvas.width !== width) canvas.width = width;
      if (canvas.height !== height) canvas.height = height;

      const ctx = canvas.getContext("2d");
      const slotWidth = width / slots;
      // nlp-ui draws bar = slot width minus a 1px gap, at least 1px
      const barWidth = Math.max(1, slotWidth - dpr);
      ctx.fillStyle = "#000";
      ctx.fillRect(0, 0, width, height);
      for (let index = 0; index < slots; ++index) {
        const color = colors[slots - 1 - index]; // histogram.iter().rev()
        if (!color) continue;
        ctx.fillStyle = `rgb(${color[0]},${color[1]},${color[2]})`;
        ctx.fillRect(index * slotWidth, 0, barWidth, height);
      }
    }
  }

  toggleFullscreen() {
    if (document.fullscreenElement === this.container) {
      document.exitFullscreen();
    } else {
      this.container.requestFullscreen();
    }
  }

  // Reset the view to the default centered state (same as a middle click).
  recenterView() {
    this.beginTransformAnimation({ translation: { x: 0, y: 0 }, scaling: 1.0 });
  }

  // Drag a floating panel by its handle bar.
  makeDraggable(panel, handle) {
    if (!handle) return;
    handle.style.cursor = "grab";
    handle.addEventListener("pointerdown", (event) => {
      event.preventDefault();
      event.stopPropagation();
      panel.dragged = true; // keep the user's placement on re-layout
      const containerRect = this.container.getBoundingClientRect();
      const panelRect = panel.getBoundingClientRect();

      // Switch to explicit left/top so the panel can move freely; drop the
      // opposite anchors so the box does not stretch between them
      panel.style.left = `${panelRect.left - containerRect.left}px`;
      panel.style.top = `${panelRect.top - containerRect.top}px`;
      panel.style.right = "auto";
      panel.style.bottom = "auto";

      const offX = event.clientX - panelRect.left;
      const offY = event.clientY - panelRect.top;
      handle.setPointerCapture(event.pointerId);
      handle.style.cursor = "grabbing";

      const move = (e) => {
        const x = e.clientX - containerRect.left - offX;
        const y = e.clientY - containerRect.top - offY;
        panel.style.left = `${Math.max(0, Math.min(x, containerRect.width - panel.offsetWidth))}px`;
        panel.style.top = `${Math.max(0, Math.min(y, containerRect.height - panel.offsetHeight))}px`;
      };
      const up = () => {
        handle.style.cursor = "grab";
        handle.removeEventListener("pointermove", move);
        handle.removeEventListener("pointerup", up);
      };
      handle.addEventListener("pointermove", move);
      handle.addEventListener("pointerup", up);
    });
  }

  showError(error) {
    console.error(error);
    const el = document.createElement("div");
    el.className = "codemap-error";
    el.innerHTML = `
      <div>Failed to load the code map: ${error.message ?? error}</div>
      <button type="button">Retry</button>
    `;
    el.querySelector("button").addEventListener("click", () => {
      el.remove();
      this.progressEl.remove();
      this.buildProgress();
      this.load().catch((e) => this.showError(e));
    });
    this.container.append(el);
    this.progressEl.remove();
  }

  // A space exported without detectors (meta detector_count 0): hide the
  // controls that only affect the detector overlay. Applied right after
  // meta.json is loaded, before any stage fetches begin.
  applyDetectorAvailability() {
    if ((this.meta.detector_count ?? 1) !== 0) return;
    const controls = this.panels.controls?.el;
    if (controls) {
      const label = [...controls.querySelectorAll("label")].find((label) =>
        label.textContent.trim().startsWith("Detectors"),
      );
      label?.remove();
    }
    const button = this.panels.histogram?.button;
    if (button) button.remove();
  }

  stage(name) {
    const label = STAGE_LABELS[name] ?? name;
    const el = this.stagesEl.querySelector(`[data-stage="${name}"]`);
    return {
      active: () => {
        el.classList.remove("pending");
        el.classList.add("active");
        el.textContent = label;
      },
      loaded: () => {
        el.classList.remove("active");
        el.classList.add("loaded");
        el.textContent = label;
      },
    };
  }

  async load() {
    const base = this.baseUrl;

    // Retry support: completed stages keep their parsed data on the viewer,
    // so a retry refetches only the files that failed.
    const metaStage = this.stage("map");
    if (this.meta) {
      metaStage.loaded();
    } else {
      metaStage.active();
      const metaResponse = await fetch(`${base}meta.json`);
      this.meta = await metaResponse.json();
      metaStage.loaded();
    }
    const { width, height } = this.meta;
    this.energyCutoff = this.meta.energy_cutoff;
    this.detectorsMinFill = this.meta.detectors_min_fill;
    this.detectorsMinLayer = this.meta.detectors_min_layer;
    this.detectorsMaxLayer = this.meta.detectors_max_layer;
    this.applyDetectorAvailability();

    // The progress bar tracks the total across all pending files: sum the
    // expected sizes once, then accumulate received bytes per file.
    const sizes = this.meta.sizes ?? {};
    const files = ["tiles.bin", "codes.bin", "detectors.bin", "labels.bin", "tokens.txt", "alphabet.bin"];
    this.progressTotal = files.reduce((sum, f) => sum + (sizes[f] || 0), 0);
    this.progressReceived = {};
    this.progressKnown = {};

    // Callback factory for fetchWithProgress: reports global byte progress.
    // When meta.json does not carry a size for a file, the Content-Length
    // fallback (compressed size) is used, so the denominator grows as files
    // are discovered and the percent is clamped at 100.
    const trackProgress = (file) => (fraction, received, total) => {
      this.progressReceived[file] = total ? received : 0;
      this.progressKnown[file] = Math.max(this.progressKnown[file] || 0, total || 0);
      const known = files.reduce(
        (sum, f) => sum + Math.max(sizes[f] || 0, this.progressKnown[f] || 0), 0);
      const done = files.reduce((sum, f) => sum + (this.progressReceived[f] || 0), 0);
      const percent = known ? Math.min(100, Math.round((done / known) * 100)) : 0;
      this.progressBar.style.width = `${percent}%`;
      this.progressText.textContent = `Downloading… ${percent}%`;
    };

    // Run one stage, skipping the fetch if its data is already parsed.
    // Completed files count towards the progress bar from the start.
    const runStage = async (key, fileNames, hasData, fetchAndParse) => {
      const stage = this.stage(key);
      const names = Array.isArray(fileNames) ? fileNames : [fileNames];
      if (!hasData) {
        // A stage whose files are all missing or zero-size is absent from
        // the CDN (e.g. a space exported without detectors): skip the fetch.
        if (names.every((file) => !sizes[file])) hasData = true;
      }
      if (hasData) {
        for (const file of names) {
          this.progressReceived[file] = sizes[file] || 0;
        }
        stage.loaded();
        return;
      }
      stage.active();
      await fetchAndParse();
      stage.loaded();
    };

    // Tiles: the map becomes visible and navigable here.
    await runStage("tiles", "tiles.bin", this.tilesBin != null, async () => {
      this.tilesBin = await fetchWithProgress(
        `${base}tiles.bin`, trackProgress("tiles.bin"), sizes["tiles.bin"],
      );
      this.tilesTexture = this.uploadTiles(this.tilesBin, width, height);
      this.initComposite(width, height);
      this.dirty = true;
    });

    // Codes: enables click activation.
    await runStage("activation", "codes.bin", this.codes != null, async () => {
      const codesBin = await fetchWithProgress(
        `${base}codes.bin`, trackProgress("codes.bin"), sizes["codes.bin"],
      );
      this.codes = new Uint32Array(codesBin.buffer, codesBin.byteOffset, codesBin.byteLength / 4);
      this.codesTexture = this.uploadCodes(this.codes, width, height);
    });

    // Detectors: circles and arcs.
    await runStage("detectors", "detectors.bin", this.detectors != null, async () => {
      const detectorsBin = await fetchWithProgress(
        `${base}detectors.bin`,
        trackProgress("detectors.bin"),
        sizes["detectors.bin"],
      );
      this.detectors = this.parseDetectors(detectorsBin);
      this.buildDetectorIndex();
      this.dirty = true;
    });

    // Labels: hover text.
    await runStage("labels", "labels.bin", this.labels != null, async () => {
      const labelsBin = await fetchWithProgress(
        `${base}labels.bin`, trackProgress("labels.bin"), sizes["labels.bin"],
      );
      this.labels = this.parseLabels(labelsBin);
    });

    // Alphabet and token statistics: enable word activation queries.
    await runStage("tokens", ["tokens.txt", "alphabet.bin"], this.alphabet != null, async () => {
      const [alphabetBin, tokensText] = await Promise.all([
        fetchWithProgress(
          `${base}alphabet.bin`, trackProgress("alphabet.bin"), sizes["alphabet.bin"],
        ),
        fetchWithProgress(
          `${base}tokens.txt`, trackProgress("tokens.txt"), sizes["tokens.txt"],
        ).then((bytes) => new TextDecoder().decode(bytes)),
      ]);
      this.alphabet = parseAlphabet(alphabetBin);
      this.tokenBuckets = parseTokens(tokensText);
    });

    // The viewer is fully usable: reveal the panels per their visibility.
    for (const { el, visible } of Object.values(this.panels)) {
      el.style.display = visible ? "" : "none";
    }

    this.progressEl.remove();
  }

  // -------------------------------------------------------------------------
  // WebGL
  // -------------------------------------------------------------------------

  initGl() {
    const gl = this.glCanvas.getContext("webgl2", {
      alpha: false,
      antialias: false,
      depth: false,
      stencil: false,
      preserveDrawingBuffer: false,
      powerPreference: "high-performance",
    });
    if (!gl) {
      throw new Error("WebGL2 is not available in this browser");
    }
    this.gl = gl;

    const maxTextureSize = gl.getParameter(gl.MAX_TEXTURE_SIZE);
    const required = this.meta?.width ?? 0;
    if (required > maxTextureSize) {
      throw new Error(
        `map width ${required} exceeds the maximum texture size ${maxTextureSize}`,
      );
    }

    this.programActivate = linkProgram(gl, VERT_FULLSCREEN, FRAG_ACTIVATE);
    this.uniformsActivate = new Uniforms(gl, this.programActivate);
    this.programMap = linkProgram(gl, VERT_FULLSCREEN, FRAG_MAP);
    this.uniformsMap = new Uniforms(gl, this.programMap);
    this.programDetectors = linkProgram(gl, VERT_DETECTORS, FRAG_DETECTORS);
    this.uniformsDetectors = new Uniforms(gl, this.programDetectors);

    // Fullscreen triangle needs no VAO input, but detectors do.
    this.quadVao = gl.createVertexArray();
    this.detectorVao = gl.createVertexArray();
    gl.bindVertexArray(this.detectorVao);

    // Shared quad corners: two triangles covering the full quad
    // (-1,-1) (1,-1) (1,1)  +  (-1,-1) (1,1) (-1,1)
    const corners = new Float32Array([
      -1, -1,  1, -1,  1, 1,
      -1, -1,  1, 1,  -1, 1,
    ]);
    const cornerBuffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, cornerBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, corners, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.vertexAttribDivisor(0, 0);

    // Instance buffer: 10 floats per figure, filled per frame
    this.instanceCapacity = 1024;
    this.instanceData = new Float32Array(this.instanceCapacity * 10);
    this.instanceBuffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.instanceBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, this.instanceData.byteLength, gl.DYNAMIC_DRAW);

    const stride = 40;
    const layout = [
      [1, 2, 0],  // iCenter
      [2, 1, 8],  // iRadius
      [3, 4, 12], // iColor
      [4, 2, 28], // iArc
      [5, 1, 36], // iWidth
    ];
    for (const [location, size, offset] of layout) {
      gl.enableVertexAttribArray(location);
      gl.vertexAttribPointer(location, size, gl.FLOAT, false, stride, offset);
      gl.vertexAttribDivisor(location, 1);
    }
    gl.bindVertexArray(null);

    // Selection uniform array storage
    this.selectionUniform = new Uint32Array(MAX_SELECTION * 4);
  }

  initComposite(width, height) {
    const gl = this.gl;

    this.compositeTexture = this.createTexture(width, height, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE);
    this.activationTexture = this.createTexture(width, height, gl.R8, gl.RED, gl.UNSIGNED_BYTE);

    this.activationFbo = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.activationFbo);
    gl.framebufferTexture2D(
      gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.compositeTexture, 0);
    gl.framebufferTexture2D(
      gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT1, gl.TEXTURE_2D, this.activationTexture, 0);
    gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1]);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);

    // RGBA readback: Firefox rejects RED reads from an R8 attachment
    this.activationReadback = new Uint8Array(width * height * 4);
    this.compositeDirty = true;
  }

  createTexture(width, height, internalFormat, format, type) {
    const gl = this.gl;
    const texture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texImage2D(gl.TEXTURE_2D, 0, internalFormat, width, height, 0, format, type, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return texture;
  }

  uploadTiles(bytes, width, height) {
    const gl = this.gl;
    const texture = this.createTexture(width, height, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE);
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, bytes);
    return texture;
  }

  uploadCodes(words, width, height) {
    const gl = this.gl;
    // One RGBA32UI texel per cell holds the 4 u32 words of a 128-bit code.
    const texture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texImage2D(
      gl.TEXTURE_2D, 0, gl.RGBA32UI, width, height, 0, gl.RGBA_INTEGER, gl.UNSIGNED_INT, words,
    );
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return texture;
  }

  resize() {
    const rect = this.container.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    const width = Math.max(1, Math.round(rect.width * dpr));
    const height = Math.max(1, Math.round(rect.height * dpr));
    if (this.glCanvas.width !== width || this.glCanvas.height !== height) {
      this.glCanvas.width = width;
      this.glCanvas.height = height;
      this.overlayCanvas.width = width;
      this.overlayCanvas.height = height;
      // A running zoom transition was computed for the old viewport; snap
      // it to its destination rather than re-deriving it.
      if (this.zoomAnim) {
        this.transform.scaling = this.zoomAnim.toScaling;
        this.transform.translation = { ...this.zoomAnim.toTranslation };
        this.zoomAnim = null;
      }
      // Panels placed by default follow the new container size (user
      // placements are kept).
      this.layoutDefaultPanels();
      this.dirty = true;
      this.overlayDirty = true;
    }
    this.cssWidth = rect.width;
    this.cssHeight = rect.height;

    // Center the (square) map in the viewport: the offset of the map square
    // inside the canvas. Zero for a square container.
    const size = Math.min(width, height);
    this.mapOffset = {
      x: Math.round((width - size) / 2),
      y: Math.round((height - size) / 2),
    };
    this.sizeHistogramCanvas(dpr);
  }

  // Size the histogram panel canvas to the panel's inner width.
  sizeHistogramCanvas(dpr) {
    if (!this.histogramPanel || this.histogramPanel.style.display === "none") return;
    // The panel is content-sized; give it an explicit width once to break
    // the circular dependency between the panel and canvas sizes. After
    // that the width belongs to the resize grip.
    const maxWidth = Math.min(Math.round(this.container.clientWidth * 0.6), 720);
    if (!this.histogramPanel.style.width) {
      this.histogramPanel.style.width = `${maxWidth}px`;
    }
    const canvas = this.histogramCanvas;
    const cssWidth = Math.max(160, this.histogramPanel.clientWidth - 2);
    const cssHeight = 105;
    if (canvas.width !== Math.round(cssWidth * dpr) || canvas.height !== Math.round(cssHeight * dpr)) {
      canvas.width = Math.round(cssWidth * dpr);
      canvas.height = Math.round(cssHeight * dpr);
      canvas.style.width = `${cssWidth}px`;
      canvas.style.height = `${cssHeight}px`;
      this.histogramDirty = true;
    }
  }

  tileSize() {
    // Identical to code_map.rs: scaling * size / dim, per axis
    const size = Math.min(this.glCanvas.width, this.glCanvas.height);
    return [
      (this.transform.scaling * size) / this.meta.width,
      (this.transform.scaling * size) / this.meta.height,
    ];
  }

  // -------------------------------------------------------------------------
  // Render loop
  // -------------------------------------------------------------------------

  frame() {
    if (!this.running) return;
    requestAnimationFrame(this.frame.bind(this));
    this.resize();

    if (this.wheelDebt !== 0 && this.meta) {
      const lines = Math.max(-6, Math.min(6, this.wheelDebt));
      const discrete = this.wheelDiscrete;
      this.wheelDebt = 0;
      this.wheelDiscrete = false;
      const cursor = this.wheelAnchor ?? {
        x: this.glCanvas.width / 2,
        y: this.glCanvas.height / 2,
      };
      if (discrete) {
        // Wheel detents get an eased transition; retargets bake the
        // interpolated state first, so rapid notches never jump.
        const target = this.wheelTargetTransform(lines, cursor, this.transform);
        if (target) this.beginTransformAnimation(target);
      } else {
        // Smooth input (trackpads) never animates; drop any transition.
        this.zoomAnim = null;
        this.applyWheelZoom(lines, cursor);
      }
    }

    if (this.zoomAnim) {
      const now = performance.now();
      this.zoomAnim.frames += 1;
      this.zoomAnim.last = now;
      this.stepZoomAnim(now);
      this.dirty = true;
    }

    this.redraw();

    this.drawOverlay();
  }

  // Render the pending state synchronously. Called from the rAF loop and
  // directly on selection changes: a click must update the map even when
  // the browser throttles the animation loop for an unfocused window.
  redraw() {
    if (!this.tilesTexture) return;

    if (this.compositeDirty) {
      this.renderActivation();
      this.compositeDirty = false;
      this.dirty = true;
    }

    if (this.histogram) {
      this.drawHistogramPanel();
    } else if (this.histogramPanel) {
      // No active selection: blank the histogram canvas
      const canvas = this.histogramCanvas;
      const ctx = canvas.getContext("2d");
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      this.histogramDirty = false;
    }

    if (this.dirty) {
      this.renderMap();
      this.renderDetectors();
      this.dirty = false;
    }
  }

  // Only redraw the 2D overlay when something changed: an unconditional
  // clearRect would dirty the canvas every frame and keep the GPU busy.
  drawOverlay() {
    if (!this.overlayDirty) return;
    this.overlayDirty = false;
    const canvas = this.overlayCanvas;
    const ctx = canvas.getContext("2d");
    const dpr = window.devicePixelRatio || 1;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    if (this.interaction === "zoom-frame" || this.zoomFrameActive()) {
      this.drawZoomFrame(ctx);
    }

    this.drawHover(ctx);
  }

  renderActivation() {
    const gl = this.gl;
    const { width, height } = this.meta;

    gl.bindFramebuffer(gl.FRAMEBUFFER, this.activationFbo);
    gl.viewport(0, 0, width, height);
    gl.disable(gl.BLEND);

    // Selection uniform
    const len = Math.min(this.selection.length, MAX_SELECTION);
    for (let i = 0; i < len; ++i) {
      this.selectionUniform.set(this.selection[i], i * 4);
    }

    gl.useProgram(this.programActivate);
    const u = this.uniformsActivate;
    gl.uniform1i(u.loc("uSelectionLen"), len);
    gl.uniform4uiv(u.loc("uSelection"), this.selectionUniform);
    gl.uniform1f(u.loc("uCutoff"), this.meta.cutoff);
    gl.uniform1f(u.loc("uEnergyCutoff"), this.energyCutoff);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.tilesTexture);
    gl.uniform1i(u.loc("uTiles"), 0);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.codesTexture);
    gl.uniform1i(u.loc("uCodes"), 1);

    gl.bindVertexArray(this.quadVao);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    // Read back activation values for the CPU-side detector pass
    gl.pixelStorei(gl.PACK_ALIGNMENT, 1);
    gl.readBuffer(gl.COLOR_ATTACHMENT1);
    gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, this.activationReadback);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.readBuffer(gl.BACK);
    gl.activeTexture(gl.TEXTURE0);

    if (len > 0 && this.detectors) {
      this.computeDetectorActivation();
    } else {
      this.detectorActivation = null;
      this.histogram = null;
      this.histogramDirty = true;
      this.activatedCount = 0;
    }
  }

  renderMap() {
    const gl = this.gl;
    const [tileWidth, tileHeight] = this.tileSize();

    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, this.glCanvas.width, this.glCanvas.height);
    gl.disable(gl.BLEND);

    gl.useProgram(this.programMap);
    const u = this.uniformsMap;
    const offset = this.mapOffset ?? { x: 0, y: 0 };
    gl.uniform2f(u.loc("uViewportOffset"), offset.x, offset.y);
    gl.uniform2f(u.loc("uTranslation"), this.transform.translation.x, this.transform.translation.y);
    gl.uniform2f(u.loc("uTileSize"), tileWidth, tileHeight);
    gl.uniform1f(u.loc("uScaling"), this.transform.scaling);
    gl.uniform1i(u.loc("uViewMode"), this.viewMode);
    gl.uniform1f(u.loc("uEnergyCutoff"), this.energyCutoff);
    gl.uniform2f(u.loc("uCanvasSize"), this.glCanvas.width, this.glCanvas.height);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.compositeTexture);
    gl.uniform1i(u.loc("uTiles"), 0);

    gl.bindVertexArray(this.quadVao);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  renderDetectors() {
    if (!this.detectors) return;
    const gl = this.gl;
    const [tileWidth, tileHeight] = this.tileSize();

    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);

    gl.useProgram(this.programDetectors);
    const u = this.uniformsDetectors;
    const offset = this.mapOffset ?? { x: 0, y: 0 };
    gl.uniform2f(u.loc("uViewportOffset"), offset.x, offset.y);
    gl.uniform2f(u.loc("uTileSize"), tileWidth, tileHeight);
    gl.uniform2f(u.loc("uTranslation"), this.transform.translation.x, this.transform.translation.y);
    gl.uniform1f(u.loc("uScaling"), this.transform.scaling);
    gl.uniform2f(u.loc("uCanvasSize"), this.glCanvas.width, this.glCanvas.height);

    // Base circles
    if (this.detectorsOpacity > 0) {
      const count = this.gatherDetectors();
      if (count > 0) {
        this.drawInstances(count);
      }
    }

    // Activation arcs
    if (this.detectorActivation && this.detectorActivation.length > 0) {
      gl.bindBuffer(gl.ARRAY_BUFFER, this.instanceBuffer);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.detectorActivation);
      gl.bindVertexArray(this.detectorVao);
      gl.drawArraysInstanced(
        gl.TRIANGLES, 0, 6, this.detectorActivation.length / 10,
      );
    }

    gl.disable(gl.BLEND);
    gl.bindVertexArray(null);
  }

  drawInstances(count) {
    const gl = this.gl;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.instanceBuffer);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.instanceData, 0, count * 10);
    gl.bindVertexArray(this.detectorVao);
    gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, count);
  }

  // Collect circles visible in the viewport into the instance buffer.
  // A circle is drawn only when its effective screen radius is at least
  // MIN_CIRCLE_PX: when zoomed out only the large high-layer receptors pass,
  // on deep zoom the small blue-violet detectors appear.
  gatherDetectors() {
    const d = this.detectors;
    if (!d) return 0;
    const [tileWidth, tileHeight] = this.tileSize();
    const { translation, scaling } = this.transform;
    const canvasWidth = this.glCanvas.width;
    const canvasHeight = this.glCanvas.height;

    // Viewport in tile coordinates (matches the shader mapping, including
    // the centered map square offset)
    const off = this.mapOffset ?? { x: 0, y: 0 };
    const cell0x = ((0 - off.x) - translation.x * scaling) / tileWidth;
    const cell0y = ((0 - off.y) - translation.y * scaling) / tileHeight;
    const cell1x = ((canvasWidth - off.x) - translation.x * scaling) / tileWidth;
    const cell1y = ((canvasHeight - off.y) - translation.y * scaling) / tileHeight;

    const opacity = this.detectorsOpacity;

    let count = 0;
    const capacity = this.instanceCapacity;
    const data = this.instanceData;
    const cx = d.cx, cy = d.cy, radius = d.radius, layer = d.layer;

    for (let i = 0; i < d.count; ++i) {
      const l = layer[i];
      if (l < this.detectorsMinLayer || l > this.detectorsMaxLayer) continue;

      const r = radius[i];
      if (r * tileWidth < MIN_CIRCLE_PX) continue;

      const x = cx[i], y = cy[i];
      if (x + r < cell0x || x - r > cell1x || y + r < cell0y || y - r > cell1y) continue;

      const colorIndex = layerColorIndex(l);
      if (count === capacity) {
        this.growInstances();
      }
      let o = count * 10;
      data[o++] = x;
      data[o++] = y;
      data[o++] = r;
      const base = DETECTOR_COLORS[colorIndex];
      data[o++] = base[0] / 255;
      data[o++] = base[1] / 255;
      data[o++] = base[2] / 255;
      data[o++] = opacity;
      data[o++] = 0;
      data[o++] = Math.PI * 2;
      data[o++] = 1;
      count += 1;
    }

    return count;
  }

  growInstances() {
    this.instanceCapacity *= 2;
    const data = new Float32Array(this.instanceCapacity * 10);
    data.set(this.instanceData);
    this.instanceData = data;
    this.gl.bindBuffer(this.gl.ARRAY_BUFFER, this.instanceBuffer);
    this.gl.bufferData(this.gl.ARRAY_BUFFER, data.byteLength, this.gl.DYNAMIC_DRAW);
  }

  // -------------------------------------------------------------------------
  // Detector index (uniform grid, replaces the desktop R-tree)
  // -------------------------------------------------------------------------

  parseDetectors(buffer) {
    const recordSize = 56;
    const count = Math.floor(buffer.byteLength / recordSize);
    const view = new DataView(buffer.buffer, buffer.byteOffset, buffer.byteLength);

    const cx = new Float32Array(count);
    const cy = new Float32Array(count);
    const radius = new Float32Array(count);
    const fill = new Uint32Array(count);
    const energy = new Float32Array(count);
    const layer = new Float32Array(count);
    const tz = new Uint16Array(count); // mask.trailing_zeros for the histogram

    for (let i = 0; i < count; ++i) {
      const o = i * recordSize;
      cy[i] = view.getFloat32(o, true);
      cx[i] = view.getFloat32(o + 4, true);
      radius[i] = view.getFloat32(o + 8, true);
      fill[i] = view.getUint32(o + 12, true);
      energy[i] = view.getFloat32(o + 16, true);
      layer[i] = view.getFloat32(o + 20, true);
      // Mask: 4 x u64 little-endian; trailing zero bit index
      let trailing = 256;
      for (let w = 0; w < 8; ++w) {
        const word = view.getUint32(o + 24 + w * 4, true);
        if (word !== 0) {
          trailing = w * 32 + countTrailingZeros32(word);
          break;
        }
      }
      tz[i] = trailing === 256 ? 0 : trailing;
    }

    return { count, cx, cy, radius, fill, energy, layer, tz };
  }

  // Uniform grid over detector AABBs: a tile queries the detectors whose
  // receptive circle covers it.
  buildDetectorIndex() {
    const d = this.detectors;
    const cellSize = 16;
    const gridWidth = Math.ceil(this.meta.width / cellSize) + 1;
    const gridHeight = Math.ceil(this.meta.height / cellSize) + 1;
    const bucketCount = gridWidth * gridHeight;
    const buckets = new Array(bucketCount);

    for (let i = 0; i < d.count; ++i) {
      const r = d.radius[i];
      const x0 = Math.max(0, Math.floor((d.cx[i] - r) / cellSize));
      const x1 = Math.min(gridWidth - 1, Math.floor((d.cx[i] + r) / cellSize));
      const y0 = Math.max(0, Math.floor((d.cy[i] - r) / cellSize));
      const y1 = Math.min(gridHeight - 1, Math.floor((d.cy[i] + r) / cellSize));
      for (let y = y0; y <= y1; ++y) {
        for (let x = x0; x <= x1; ++x) {
          const bucket = y * gridWidth + x;
          (buckets[bucket] ??= []).push(i);
        }
      }
    }

    // Flatten into typed arrays for fast queries
    let total = 0;
    for (const bucket of buckets) total += bucket?.length ?? 0;
    const offsets = new Uint32Array(bucketCount + 1);
    for (let i = 0; i < bucketCount; ++i) {
      offsets[i + 1] = offsets[i] + (buckets[i]?.length ?? 0);
    }
    const items = new Uint32Array(total);
    let cursor = 0;
    for (let i = 0; i < bucketCount; ++i) {
      for (const index of buckets[i] ?? []) items[cursor++] = index;
    }

    this.detectorIndex = { cellSize, gridWidth, gridHeight, offsets, items };
  }

  detectorsAt(cellX, cellY) {
    const index = this.detectorIndex;
    if (!index) return [];
    const gridX = Math.floor(cellX / index.cellSize);
    const gridY = Math.floor(cellY / index.cellSize);
    if (gridX < 0 || gridY < 0 || gridX >= index.gridWidth || gridY >= index.gridHeight) {
      return [];
    }
    const bucket = gridY * index.gridWidth + gridX;
    return index.items.subarray(index.offsets[bucket], index.offsets[bucket + 1]);
  }

  // -------------------------------------------------------------------------
  // Detector activation (CPU port of model::activate_detectors)
  // -------------------------------------------------------------------------

  computeDetectorActivation() {
    const { width, height } = this.meta;
    const activation = this.activationReadback;
    const tiles = this.tilesBin;
    const d = this.detectors;
    const maxEnergy = this.meta.max_energy;
    const minFill = this.detectorsMinFill;
    const minLayer = this.detectorsMinLayer;
    const maxLayer = this.detectorsMaxLayer;

    // note: receptor energy was exported pre-divided? No: receptor.energy is
    // the raw sum of tile energies inside the circle, so accumulate raw
    // activation values: activation = a_byte / 255 (already similarity*v).
    const energyAcc = new Float64Array(d.count);
    const fillAcc = new Uint32Array(d.count);

    const byteCutoff = Math.max(1, Math.round(this.energyCutoff * 255));
    for (let y = 0; y < height; ++y) {
      const row = y * width * 4;
      for (let x = 0; x < width; ++x) {
        const a = activation[(y * width + x) * 4];
        if (a < byteCutoff) continue;

        const aFloat = a / 255;
        // Reverse of activation = similarity * energy / max_energy:
        const v = tiles[row + x * 4 + 2] / 255;
        const similarity = (aFloat * maxEnergy) / (v * maxEnergy);

        for (const detector of this.detectorsAt(x, y)) {
          if (d.layer[detector] > similarity) continue;
          if (d.layer[detector] < minLayer || d.layer[detector] > maxLayer) continue;
          // The grid index is AABB-based; verify the tile is really inside
          // the receptive circle (matches rstar contains_point).
          const ddx = y - d.cy[detector];
          const ddy = x - d.cx[detector];
          const r = d.radius[detector];
          if (ddx * ddx + ddy * ddy > r * r) continue;
          energyAcc[detector] += aFloat;
          fillAcc[detector] += 1;
        }
      }
    }

    // Collect ratios and the per-slot histogram
    const histogram = new Array(256).fill(null).map(() => ({ ratio: 0, layer: 0 }));
    const arcs = [];
    for (let i = 0; i < d.count; ++i) {
      if (energyAcc[i] === 0) continue;
      // Raw ratio, unclamped, exactly like the desktop (histogram slots can
      // exceed 1); the drawn arc angle is clamped at upload time.
      const ratio = energyAcc[i] / d.energy[i];
      const slot = d.tz[i];
      if (ratio > histogram[slot].ratio) {
        histogram[slot].ratio = ratio;
        histogram[slot].layer = d.layer[i];
      }
      if (ratio >= minFill) {
        arcs.push(i, ratio);
      }
    }

    this.detectorActivationData = arcs;
    this.histogram = histogram;
    this.histogramDirty = true;
    this.uploadArcs(arcs);

    // A word query just activated: record it in the history with its
    // histogram barcode.
    if (this.pendingWord) {
      const { word, codes } = this.pendingWord;
      this.pendingWord = null;
      this.pushWordHistory(word, codes);
    }
  }

  uploadArcs(arcs) {
    const d = this.detectors;
    const count = arcs.length / 2;
    this.activatedCount = count;
    const data = new Float32Array(count * 10);
    let o = 0;
    for (let i = 0; i < count; ++i) {
      const detector = arcs[i * 2];
      const ratio = arcs[i * 2 + 1];
      const color = LAYER_COLORS[layerColorIndex(d.layer[detector])];
      data[o++] = d.cx[detector];
      data[o++] = d.cy[detector];
      data[o++] = d.radius[detector];
      data[o++] = color[0] / 255;
      data[o++] = color[1] / 255;
      data[o++] = color[2] / 255;
      data[o++] = 1.0;
      data[o++] = -Math.PI / 2;
      // Progress arc from 12 o'clock clockwise; full circle = 100%.
      data[o++] = -Math.PI / 2 + Math.PI * 2 * Math.min(ratio, 1.0);
      data[o++] = 2.0;
    }
    if (data.length > this.instanceCapacity * 10) {
      while (this.instanceCapacity * 10 < data.length) this.growInstances();
    }
    this.detectorActivation = data;
    this.dirty = true;
  }

  // -------------------------------------------------------------------------
  // Labels
  // -------------------------------------------------------------------------

  parseLabels(buffer) {
    const view = new DataView(buffer.buffer, buffer.byteOffset, buffer.byteLength);
    let pos = 0;
    const readVarint = () => {
      let result = 0, shift = 0;
      for (;;) {
        const byte = view.getUint8(pos++);
        result |= (byte & 0x7f) << shift;
        if ((byte & 0x80) === 0) return result >>> 0;
        shift += 7;
      }
    };

    const stringCount = readVarint();
    // Strings stay in the raw buffer; offsets allow lazy UTF-8 decoding.
    const starts = new Uint32Array(stringCount);
    const ends = new Uint32Array(stringCount);
    const decoder = new TextDecoder();
    for (let i = 0; i < stringCount; ++i) {
      const length = readVarint();
      starts[i] = pos; // content starts right after the length byte
      pos += length;
      ends[i] = pos;
    }
    const blob = buffer.subarray(0, pos); // only the table part

    const entryCount = readVarint();
    const entryIds = new Uint32Array(entryCount);
    for (let i = 0; i < entryCount; ++i) entryIds[i] = readVarint();

    const { width, height } = this.meta;
    const grid = new Uint32Array(width * height);
    for (let i = 0; i < grid.length; ++i) grid[i] = readVarint();

    return {
      blob,
      starts,
      ends,
      entryIds,
      grid,
      decode: (stringId) => {
        if (stringId === 0 || stringId >= starts.length) return null;
        return decoder.decode(blob.subarray(starts[stringId], ends[stringId]));
      },
    };
  }

  labelAt(x, y) {
    if (!this.labels) return null;
    const entryIndex = this.labels.grid[y * this.meta.width + x];
    if (entryIndex === 0 || entryIndex >= this.labels.entryIds.length) return null;
    return this.labels.decode(this.labels.entryIds[entryIndex]);
  }

  codeAt(x, y) {
    if (!this.codes) return null;
    const offset = (y * this.meta.width + x) * 4;
    const code = new Uint32Array(4);
    code.set(this.codes.subarray(offset, offset + 4));
    return code;
  }

  setSelection(selection) {
    this.selection = selection.slice(-MAX_SELECTION);
    this.selectionDirty();
  }

  pushSelection(code) {
    this.selection.push(code);
    if (this.selection.length > MAX_SELECTION) this.selection.shift();
    this.selectionDirty();
  }

  selectionDirty() {
    this.compositeDirty = true;
    this.updateSelectionUi();
    this.redraw();
  }

  updateSelectionUi() {
    if (this.selection.length === 0) {
      this.selectionEl.style.display = "none";
      return;
    }
    this.selectionEl.style.display = "";
    this.selectionEl.textContent = `Selected: ${this.selection.length}`;
  }

  // -------------------------------------------------------------------------
  // Overlay (2D canvas): hover, zoom frame
  // -------------------------------------------------------------------------

  zoomFrameActive() {
    return this.interaction === "zoom-frame";
  }

  drawZoomFrame(ctx) {
    const start = this.zoomFrameStart;
    const frame = this.zoomFrame;
    if (!start) return;

    const css = this.deviceToCss(1);
    ctx.strokeStyle = "#fff";
    ctx.lineWidth = 1;
    ctx.setLineDash([10, 5]);
    ctx.strokeRect(start.x / css, start.y / css, frame.x / css, frame.y / css);
    ctx.setLineDash([]);

    const [tileWidth, tileHeight] = this.tileSize();
    const frameTilesX = Math.abs(frame.x) / tileWidth;
    const frameTilesY = Math.abs(frame.y) / tileHeight;

    ctx.fillStyle = "#fff";
    ctx.font = "13px system-ui, sans-serif";
    const cornerX = (start.x + frame.x) / css;
    const cornerY = (start.y + frame.y) / css;
    ctx.fillText(
      `${frameTilesX.toFixed(1)} × ${frameTilesY.toFixed(1)}`, cornerX + 4, cornerY - 8,
    );
    ctx.fillText(`${(frameTilesX * frameTilesY).toFixed(1)}`, cornerX + 4, cornerY + 8);
  }

  deviceToCss() {
    // device px -> css px factor
    return window.devicePixelRatio || 1;
  }

  // Port of code_map.rs draw_histogram, rendered into its own panel and
  // scaled to fit the panel width. Redrawn only when the histogram changed
  // or the canvas was resized. Visibility is owned by the panel registry.
  drawHistogramPanel() {
    if (this.histogramPanel.style.display === "none") return;
    if (!this.histogramDirty) return;
    this.histogramDirty = false;

    const canvas = this.histogramCanvas;
    const ctx = canvas.getContext("2d");
    const dpr = window.devicePixelRatio || 1;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    const histogram = this.histogram;
    const len = histogram.length;

    const sorted = histogram
      .map((slot) => slot.ratio)
      .sort((a, b) => b - a);
    const fillLimit = sorted[72] ?? 0; // embedding_max_saturation

    const cssWidth = canvas.width / dpr;
    const cssHeight = canvas.height / dpr;
    const labelsWidth = 44;
    const x0 = 4;
    const slotWidth = (cssWidth - labelsWidth - x0 * 2) / len;
    const barWidth = Math.max(1, slotWidth * 0.85);

    const top = 8;
    const barMax = cssHeight - top - 28; // room for the presence strip
    const baseline = top + barMax;

    // baseline
    ctx.strokeStyle = "#fff";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(x0, baseline);
    ctx.lineTo(x0 + len * slotWidth, baseline);
    ctx.stroke();

    // min fill cutoff
    ctx.strokeStyle = "rgb(100, 100, 100)";
    ctx.beginPath();
    ctx.moveTo(x0, baseline - this.detectorsMinFill * barMax);
    ctx.lineTo(x0 + len * slotWidth, baseline - this.detectorsMinFill * barMax);
    ctx.stroke();

    // fill limit
    ctx.strokeStyle = "rgb(0, 128, 0)";
    ctx.beginPath();
    ctx.moveTo(x0, baseline - fillLimit * barMax);
    ctx.lineTo(x0 + len * slotWidth, baseline - fillLimit * barMax);
    ctx.stroke();

    let bitCount = 0;
    for (let index = 0; index < len; ++index) {
      const slot = len - 1 - index; // histogram.iter().rev()
      const value = Math.min(histogram[slot].ratio, 1);
      const barHeight = Math.max(1, Math.floor(value * barMax));

      ctx.fillStyle = "#fff";
      ctx.fillRect(x0 + index * slotWidth, baseline - barHeight, barWidth, barHeight);

      if (histogram[slot].ratio > Math.max(fillLimit, this.detectorsMinFill)) {
        bitCount += 1;
        const color = LAYER_COLORS[layerColorIndex(histogram[slot].layer)];
        ctx.fillStyle = `rgb(${color[0]},${color[1]},${color[2]})`;
        ctx.fillRect(x0 + index * slotWidth, baseline + 5, barWidth, 9);
      }
    }

    // labels
    ctx.fillStyle = "#fff";
    ctx.font = "12px system-ui, sans-serif";
    ctx.fillText(`${bitCount}/${this.activatedCount}`, cssWidth - labelsWidth + 6, baseline - 4);
    ctx.fillStyle = "rgb(0, 128, 0)";
    ctx.fillText(
      fillLimit.toFixed(2), cssWidth - labelsWidth + 6, baseline - this.detectorsMinFill * barMax + 4,
    );
  }

  drawHover(ctx) {
    const css = 1 / this.deviceToCss();

    if (this.hoverLabel && this.hoverCell) {
      const width = this.cssWidth;
      const height = this.cssHeight;
      ctx.fillStyle = "rgba(77, 77, 77, 0.7)";
      ctx.fillRect(0, height - 25, width, 25);
      ctx.fillStyle = "#fff";
      ctx.font = "13px system-ui, sans-serif";
      ctx.fillText(this.hoverLabel, 5, height - 9);
    }

    if (this.hoverEnergy != null && this.cursor) {
      ctx.fillStyle = "#fff";
      ctx.font = "13px system-ui, sans-serif";
      ctx.fillText(this.hoverEnergy.toFixed(2), this.cursor.x * css + 10, this.cursor.y * css + 16);
    }
  }

  // -------------------------------------------------------------------------
  // Interaction: port of CodeMap::update()
  // -------------------------------------------------------------------------

  bindEvents() {
    const canvas = this.glCanvas;
    canvas.addEventListener("pointerdown", (e) => this.onPointerDown(e));
    canvas.addEventListener("pointermove", (e) => this.onPointerMove(e));
    canvas.addEventListener("pointerup", (e) => this.onPointerUp(e));
    canvas.addEventListener("pointercancel", (e) => {
      // The browser took the gesture away (or the touch was interrupted):
      // retire the finger like a lift, minus the tap.
      if (e.pointerType === "touch") this.onTouchUp(e, true);
    });
    canvas.addEventListener("wheel", (e) => this.onWheel(e), { passive: false });
    canvas.addEventListener("contextmenu", (e) => e.preventDefault());
    canvas.addEventListener("pointerleave", () => {
      this.cursor = null;
      this.hoverLabel = null;
      this.hoverEnergy = null;
      this.overlayDirty = true;
    });
    canvas.style.cursor = "crosshair";
  }

  eventPoint(event) {
    const rect = this.glCanvas.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    return {
      x: (event.clientX - rect.left) * dpr,
      y: (event.clientY - rect.top) * dpr,
    };
  }

  onPointerDown(event) {
    if (!this.meta) return;
    // A grab interrupts any running zoom transition.
    this.zoomAnim = null;
    this.glCanvas.setPointerCapture(event.pointerId);
    if (event.pointerType === "touch") {
      this.onTouchDown(event);
      return;
    }
    if (event.button === 1) event.preventDefault();
    const point = this.eventPoint(event);

    if (event.button === 0) {
      this.interaction = "left-pressed";
      this.pressPosition = point;
      this.zoomFrame = { x: 0, y: 0 };
    } else if (event.button === 1) {
      this.recenterView();
    } else if (event.button === 2) {
      this.interaction = "right-pressed";
      this.pressPosition = point;
      this.panTranslation = { ...this.transform.translation };
    }
  }

  onPointerMove(event) {
    if (!this.meta) return;
    if (event.pointerType === "touch") {
      this.onTouchMove(event);
      return;
    }
    const cursor = this.eventPoint(event);
    this.cursor = cursor;
    this.overlayDirty = true;

    switch (this.interaction) {
      case "left-pressed": {
        if (distance(cursor, this.pressPosition) > 5) {
          this.interaction = "zoom-frame";
          this.zoomFrameStart = this.pressPosition;
          this.zoomFrame = { x: 0, y: 0 };
        }
        break;
      }

      case "zoom-frame": {
        this.zoomFrame = {
          x: cursor.x - this.zoomFrameStart.x,
          y: cursor.y - this.zoomFrameStart.y,
        };
        break;
      }

      case "right-pressed": {
        this.interaction = "panning";
        break;
      }

      case "panning": {
        const scaling = this.transform.scaling;
        this.transform.translation = {
          x: this.panTranslation.x + (cursor.x - this.pressPosition.x) / scaling,
          y: this.panTranslation.y + (cursor.y - this.pressPosition.y) / scaling,
        };
        this.dirty = true;
        break;
      }

      default: {
        this.updateHover(cursor);
        return;
      }
    }
  }

  onPointerUp(event) {
    if (!this.meta) return;
    if (event.pointerType === "touch") {
      this.onTouchUp(event);
      return;
    }
    const cursor = this.eventPoint(event);
    // Retire the zoom frame (and any other interaction visuals) right away:
    // the overlay is repaint-on-dirty, so without this the dashed rectangle
    // would linger over the zoom animation and after it.
    this.overlayDirty = true;

    if (event.button === 2) {
      if (this.interaction === "right-pressed") {
        // A right click without panning clears the selection
        this.setSelection([]);
      }
      this.interaction = null;
      return;
    }

    if (event.button === 0) {
      if (this.interaction === "zoom-frame") {
        this.applyZoomFrame();
      } else if (this.interaction === "left-pressed") {
        this.selectTile(cursor);
      }
      this.interaction = null;
    }
  }

  // -------------------------------------------------------------------------
  // Touch gestures: tap = left click, slide = pan, pinch = zoom,
  // long-press = right click (clears selection). No zoom frame.
  // -------------------------------------------------------------------------

  pinchBaseline() {
    const [a, b] = [...this.touches.values()];
    return {
      dist: Math.hypot(b.x - a.x, b.y - a.y),
      mid: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
    };
  }

  clearLongPress() {
    if (this.longPressTimer) {
      clearTimeout(this.longPressTimer);
      this.longPressTimer = 0;
    }
  }

  onTouchDown(event) {
    const point = this.eventPoint(event);
    this.touches.set(event.pointerId, point);

    // Touch has no hover: drop any stale overlay readout.
    this.cursor = null;
    this.hoverLabel = null;
    this.hoverEnergy = null;
    this.overlayDirty = true;

    if (this.touches.size > 1) {
      // Extra finger cancels any pending tap or long-press; two fingers
      // start a pinch, three or more are ignored until the count drops.
      this.tapStart = null;
      this.panLast = null;
      this.clearLongPress();
      this.pinch = this.touches.size === 2 ? this.pinchBaseline() : null;
      return;
    }

    this.panLast = null;
    this.tapStart = { x: point.x, y: point.y, time: performance.now() };
    // Long-press = right click: a stationary finger clears the selection.
    this.longPressTimer = setTimeout(() => {
      this.longPressTimer = 0;
      this.tapStart = null; // consumed: the lift must not select
      if (navigator.vibrate) navigator.vibrate(10);
      this.setSelection([]);
    }, TOUCH_LONG_PRESS_MS);
  }

  onTouchMove(event) {
    if (!this.touches.has(event.pointerId)) return; // stale or foreign touch
    const point = this.eventPoint(event);
    this.touches.set(event.pointerId, point);

    if (this.touches.size >= 2) {
      if (!this.pinch) return; // 3+ fingers: not a gesture we handle
      const [a, b] = [...this.touches.values()];
      const dist = Math.hypot(b.x - a.x, b.y - a.y);
      const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };

      // Zoom about the midpoint, then follow its displacement: pinch and
      // two-finger drag compose into one continuous gesture.
      if (dist > 0 && this.pinch.dist > 0) {
        const oldScaling = this.transform.scaling;
        const newScaling = Math.min(
          Math.max(oldScaling * (dist / this.pinch.dist), MIN_SCALING),
          MAX_SCALING,
        );
        const offset = this.mapOffset ?? { x: 0, y: 0 };
        const anchorX = mid.x - offset.x;
        const anchorY = mid.y - offset.y;
        this.transform.translation = {
          x: this.transform.translation.x - anchorX / oldScaling + anchorX / newScaling,
          y: this.transform.translation.y - anchorY / oldScaling + anchorY / newScaling,
        };
        this.transform.scaling = newScaling;
        this.transform.translation.x += (mid.x - this.pinch.mid.x) / newScaling;
        this.transform.translation.y += (mid.y - this.pinch.mid.y) / newScaling;
        this.dirty = true;
      }
      this.pinch = { dist, mid };
      return;
    }

    // Single finger: an in-progress pan continues incrementally.
    if (this.panLast) {
      this.transform.translation = {
        x: this.transform.translation.x + (point.x - this.panLast.x) / this.transform.scaling,
        y: this.transform.translation.y + (point.y - this.panLast.y) / this.transform.scaling,
      };
      this.panLast = point;
      this.dirty = true;
      return;
    }

    // Still a tap candidate until the finger travels past the slop.
    if (this.tapStart && distance(point, this.tapStart) > TOUCH_SLOP_PX) {
      this.tapStart = null;
      this.clearLongPress();
      this.panLast = point;
    }
  }

  onTouchUp(event, cancelled = false) {
    this.clearLongPress();
    const point = this.eventPoint(event);

    // A quick, stationary single-finger touch is a tap = left click.
    if (
      !cancelled &&
      this.tapStart &&
      performance.now() - this.tapStart.time <= TOUCH_TAP_MS &&
      distance(point, this.tapStart) <= TOUCH_SLOP_PX
    ) {
      this.selectTile(point);
    }

    this.touches.delete(event.pointerId);
    this.tapStart = null;
    if (this.touches.size === 2) {
      // Three fingers dropped to two: re-baseline the pinch.
      this.pinch = this.pinchBaseline();
      this.panLast = null;
    } else if (this.touches.size === 1) {
      // A pinch that lost a finger continues as a single-finger pan.
      this.pinch = null;
      this.panLast = { ...this.touches.values().next().value };
    } else {
      this.pinch = null;
      this.panLast = null;
    }
    this.overlayDirty = true;
  }

  onWheel(event) {
    if (!this.meta) return;
    event.preventDefault();

    // Normalize the delta to iced's ScrollDelta::Lines units and accumulate
    // it; the zoom is applied once per frame in frame(), so devices that
    // emit many events per detent (smooth wheels, trackpads) behave the
    // same as a classic detent-per-event mouse. Discrete detents are
    // flagged so frame() can play an eased transition instead of snapping.
    const lines =
      event.deltaMode === 0 ? -event.deltaY / 100 :
      event.deltaMode === 1 ? -event.deltaY / 3 :
      -event.deltaY / 100;
    this.wheelDebt += lines;
    if (Math.abs(lines) >= WHEEL_DETENT_LINES) this.wheelDiscrete = true;
    // Anchor in map px (the map square is centered in the viewport)
    const offset = this.mapOffset ?? { x: 0, y: 0 };
    const point = this.eventPoint(event);
    this.wheelAnchor = { x: point.x - offset.x, y: point.y - offset.y };
  }

  // Compute the transform after a wheel step without mutating any state.
  // Returns null when the step is clamped away entirely.
  wheelTargetTransform(lines, cursor, base) {
    const oldScaling = base.scaling;
    const newScaling = Math.min(
      Math.max(oldScaling * Math.pow(2, lines * WHEEL_ZOOM_PER_LINE), MIN_SCALING),
      MAX_SCALING,
    );
    if (newScaling === oldScaling) return null;

    // Keep the cell under the cursor anchored (identical to the desktop:
    // translation -= cursor * (new - old) / (new * old))
    return {
      scaling: newScaling,
      translation: {
        x: base.translation.x - cursor.x / oldScaling + cursor.x / newScaling,
        y: base.translation.y - cursor.y / oldScaling + cursor.y / newScaling,
      },
    };
  }

  applyWheelZoom(lines, cursor) {
    const target = this.wheelTargetTransform(lines, cursor, this.transform);
    if (!target) return;
    this.transform.scaling = target.scaling;
    this.transform.translation = target.translation;
    this.dirty = true;
  }

  // Start (or retarget) an eased transition from the current transform to
  // the given target. Used by wheel detents, the drag-zoom frame and the
  // recentering; interrupted instantly by a pointer grab.
  beginTransformAnimation(target) {
    // Performance fallback: once a transition failed to hold the minimum
    // frame rate, snap every later transition instantly.
    if (!this.zoomAnimEnabled) {
      this.transform.scaling = target.scaling;
      this.transform.translation = { ...target.translation };
      this.zoomAnim = null;
      this.dirty = true;
      return;
    }

    // Nothing to animate.
    if (
      target.scaling === this.transform.scaling &&
      target.translation.x === this.transform.translation.x &&
      target.translation.y === this.transform.translation.y
    ) {
      return;
    }

    // Bake the current interpolated state of an active transition first.
    if (this.zoomAnim) this.stepZoomAnim(performance.now());

    const start = performance.now();
    // Reciprocal scaling k = 1/s is the natural variable for the anchor
    // relation (translation -= cursor * (k - k0)), so any endpoint pair is
    // connected by a pure zoom about A: walking that line keeps the anchor
    // pinned on screen for the whole transition and still lands exactly on
    // the target. A degenerates to a straight-line pan when k1 == k0.
    const k0 = 1 / this.transform.scaling;
    const k1 = 1 / target.scaling;
    const purePan = k1 === k0;
    this.zoomAnim = {
      fromScaling: this.transform.scaling,
      fromTranslation: { ...this.transform.translation },
      toScaling: target.scaling,
      toTranslation: { ...target.translation },
      purePan,
      k0,
      k1: purePan ? 1 : k1, // guard the pow() below; unused when purePan
      anchorX: purePan ? 0 : (target.translation.x - this.transform.translation.x) / (k1 - k0),
      anchorY: purePan ? 0 : (target.translation.y - this.transform.translation.y) / (k1 - k0),
      start,
      last: start, // timestamp of the most recent frame()
      frames: 0,
    };
    this.dirty = true;
  }

  // Advance the eased zoom transition to the given time. Called once per
  // frame (from frame()) and on retarget bakes. Reciprocal scaling
  // interpolates geometrically (constant perceived zoom speed) and the
  // translation follows the anchor line derived from it, so the zoom center
  // stays fixed along the whole path instead of the endpoints-only fit a
  // linear lerp would give.
  stepZoomAnim(now) {
    const anim = this.zoomAnim;
    if (!anim) return;
    const t = Math.min((now - anim.start) / ZOOM_ANIM_MS, 1);
    const e = easeOutCubic(t);

    if (anim.purePan) {
      // Pure pan (or no-op): scaling is constant, path is a straight line.
      this.transform.scaling = anim.toScaling;
      this.transform.translation = {
        x: anim.fromTranslation.x + (anim.toTranslation.x - anim.fromTranslation.x) * e,
        y: anim.fromTranslation.y + (anim.toTranslation.y - anim.fromTranslation.y) * e,
      };
    } else {
      const k = anim.k0 * Math.pow(anim.k1 / anim.k0, e);
      this.transform.scaling = 1 / k;
      this.transform.translation = {
        x: anim.fromTranslation.x + anim.anchorX * (k - anim.k0),
        y: anim.fromTranslation.y + anim.anchorY * (k - anim.k0),
      };
    }

    if (t >= 1) {
      // Fallback measurement: if the transition could not hold a
      // reasonable frame rate, disable eased zooms for the session. A
      // long gap since the previous frame means the tab was backgrounded
      // (or the machine briefly froze), which says nothing about the GPU:
      // skip the measurement in that case.
      if (now - anim.last <= ZOOM_ANIM_MAX_FRAME_GAP) {
        const fps = anim.frames / ((now - anim.start) / 1000);
        if (fps < ZOOM_ANIM_MIN_FPS) this.zoomAnimEnabled = false;
      }
      this.zoomAnim = null;
    }
  }

  applyZoomFrame() {
    const start = this.zoomFrameStart;
    const frame = this.zoomFrame;
    let adjusted = { ...start };
    if (frame.x < 0) adjusted.x -= Math.abs(frame.x);
    if (frame.y < 0) adjusted.y -= Math.abs(frame.y);

    // Convert to map px: the map square is centered in the viewport
    const offset = this.mapOffset ?? { x: 0, y: 0 };
    adjusted = { x: adjusted.x - offset.x, y: adjusted.y - offset.y };

    const scaling = this.transform.scaling;

    // Zoom so the frame content fills the whole canvas viewport. On the
    // square page canvas this equals the desktop's square map region, but
    // fullscreen windows are wide: fitting the centered square would leave
    // the result floating inside it with dead space around the edges.
    const target = {
      translation: {
        x: this.transform.translation.x - adjusted.x / scaling,
        y: this.transform.translation.y - adjusted.y / scaling,
      },
      scaling: scaling * Math.min(
        this.glCanvas.width / Math.abs(frame.x),
        this.glCanvas.height / Math.abs(frame.y),
      ),
    };
    target.scaling = Math.min(Math.max(target.scaling, MIN_SCALING), MAX_SCALING);

    // Land the frame's top-left content at the canvas origin rather than
    // the map square's: absorb the square's centering offset (zero on a
    // square canvas).
    target.translation.x -= offset.x / target.scaling;
    target.translation.y -= offset.y / target.scaling;

    // Center the non-limiting axis: a tall narrow frame becomes a vertical
    // band centered on the screen (its height fills it), a wide thin frame
    // a horizontal band centered vertically. The limiting dimension fills
    // its axis exactly and stays put.
    const spanX = target.scaling * Math.abs(frame.x) / scaling;
    const spanY = target.scaling * Math.abs(frame.y) / scaling;
    if (spanX < this.glCanvas.width) {
      target.translation.x += (this.glCanvas.width - spanX) / (2 * target.scaling);
    }
    if (spanY < this.glCanvas.height) {
      target.translation.y += (this.glCanvas.height - spanY) / (2 * target.scaling);
    }

    this.beginTransformAnimation(target);
  }

  selectTile(cursor) {
    const cell = this.pickCell(cursor);
    if (!cell) return;
    const code = this.codeAt(cell.x, cell.y);
    if (!code || (code[0] === 0 && code[1] === 0 && code[2] === 0 && code[3] === 0)) return;
    this.pushSelection(code);
  }

  pickCell(cursor) {
    // cursor is in device px; convert to map px (the map square is centered)
    const offset = this.mapOffset ?? { x: 0, y: 0 };
    const px = cursor.x - offset.x;
    const py = cursor.y - offset.y;
    const [tileWidth, tileHeight] = this.tileSize();
    const { translation, scaling } = this.transform;
    const x = Math.trunc((px - translation.x * scaling) / tileWidth);
    const y = Math.trunc((py - translation.y * scaling) / tileHeight);
    if (x < 0 || y < 0 || x >= this.meta.width || y >= this.meta.height) return null;
    return { x, y };
  }

  updateHover(cursor) {
    const cell = this.pickCell(cursor);
    if (!cell) {
      this.hoverLabel = null;
      this.hoverEnergy = null;
      return;
    }

    // Base energy of the tile (activation readback applies on top when active)
    const v = this.tilesBin[(cell.y * this.meta.width + cell.x) * 4 + 2];
    if (v === 0) {
      this.hoverLabel = null;
      this.hoverEnergy = null;
      return;
    }

    this.hoverCell = cell;
    this.hoverLabel = this.labelAt(cell.x, cell.y) ?? null;
    this.hoverEnergy = this.selection.length > 0 && this.activationReadback
      ? this.activationReadback[(cell.y * this.meta.width + cell.x) * 4] / 255
      : v / 255;
  }
}

function distance(a, b) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function countTrailingZeros32(value) {
  return value === 0 ? 32 : 31 - Math.clz32(value & -value);
}
