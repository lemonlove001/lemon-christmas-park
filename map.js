const clamp = (value, low, high) => Math.min(high, Math.max(low, value));
const MAX_ZOOM = 4;
const MAX_INITIAL_ZOOM = 1.8;
const PINCH_MIN_DISTANCE = 8;
const centerOf = ([a, b]) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
const distanceOf = ([a, b]) => Math.max(PINCH_MIN_DISTANCE, Math.hypot(a.x - b.x, a.y - b.y));

export function mountMap({ map, onLocation, onMascot }) {
  const viewport = document.querySelector("#map-viewport");
  const plane = document.querySelector("#map-plane");
  const zoomIn = document.querySelector('[data-zoom="in"]');
  const zoomOut = document.querySelector('[data-zoom="out"]');
  const status = document.querySelector("#map-status");
  const points = new Map();
  let zoom = 1;
  let left = 0;
  let top = 0;
  let width = 0;
  let height = 0;
  let viewportWidth = 0;
  let viewportHeight = 0;
  let gestureStart;
  let dragged = false;

  const image = new Image(map.width, map.height);
  image.alt = "雪境全景，從拱門進入，沿著中央聖誕樹周圍的步道前往各園區";
  image.src = "./" + map.image;
  image.draggable = false;
  image.className = "map-art";
  plane.append(image);

  for (const location of map.locations) {
    const [x, y, w, h] = location.bounds;
    const [signX, signY] = location.sign;
    const button = document.createElement("button");
    button.type = "button";
    button.className = "map-hotspot";
    button.dataset.location = location.scene;
    button.dataset.effect = location.effect ?? "";
    button.style.cssText = `left:${x}%;top:${y}%;width:${w}%;height:${h}%;--sign-x:${signX}%;--sign-y:${signY}%`;
    button.setAttribute("aria-label", location.name + (location.status === "preparing" ? "，籌備中" : ""));
    const effect = document.createElement("span");
    effect.className = "place-effect";
    effect.setAttribute("aria-hidden", "true");
    effect.textContent = { sparkle:"✧", music:"♫", book:"✦", glow:"", smoke:"", ribbon:"⋈" }[location.effect] ?? "";
    const label = document.createElement("span");
    label.className = "place-sign";
    label.textContent = location.name;
    button.append(effect, label);
    button.addEventListener("click", () => onLocation(location));
    plane.append(button);
  }

  const mascot = document.createElement("button");
  mascot.type = "button";
  mascot.className = "map-mascot";
  mascot.style.cssText = `left:${map.mascot.x}%;top:${map.mascot.y}%`;
  mascot.setAttribute("aria-label", "和小序說話");
  mascot.innerHTML = '<span class="mascot-art" aria-hidden="true"></span><span class="mascot-name">小序</span>';
  mascot.addEventListener("click", onMascot);
  plane.append(mascot);

  function constrain(offset, contentSize, frameSize) {
    if (contentSize <= frameSize) return (frameSize - contentSize) / 2;
    return clamp(offset, frameSize - contentSize, 0);
  }

  function draw() {
    left = constrain(left, width * zoom, viewportWidth);
    top = constrain(top, height * zoom, viewportHeight);
    plane.style.width = width + "px";
    plane.style.height = height + "px";
    plane.style.transform = `translate(${left}px, ${top}px) scale(${zoom})`;
    plane.style.setProperty("--sign-scale", 1 / Math.max(1, zoom / 1.16));
    plane.style.setProperty("--map-mascot-scale", 1 / zoom);
    zoomOut.disabled = zoom <= 1.001;
    zoomIn.disabled = zoom >= MAX_ZOOM - 0.001;
  }

  function resize() {
    const newWidth = viewport.clientWidth;
    const newHeight = viewport.clientHeight;
    if (!newWidth || !newHeight || (newWidth === viewportWidth && newHeight === viewportHeight)) return;
    const centerX = width ? (viewportWidth / 2 - left) / (width * zoom) : .5;
    const centerY = height ? (viewportHeight / 2 - top) / (height * zoom) : .5;
    const firstView = !viewportWidth;
    viewportWidth = newWidth;
    viewportHeight = newHeight;
    // Preserve the artwork ratio and use the same scale for every hotspot.
    const fit = Math.min(viewportWidth / map.width, viewportHeight / map.height);
    width = map.width * fit;
    height = map.height * fit;
    if (firstView) zoom = clamp(viewportHeight / height, 1, MAX_INITIAL_ZOOM);
    left = viewportWidth / 2 - centerX * width * zoom;
    top = viewportHeight / 2 - centerY * height * zoom;
    draw();
    if (firstView) announceZoom();
  }

  function setZoom(value, from, to = from) {
    const nextZoom = clamp(value, 1, MAX_ZOOM);
    const ratio = nextZoom / zoom;
    left = to.x - (from.x - left) * ratio;
    top = to.y - (from.y - top) * ratio;
    zoom = nextZoom;
    draw();
  }

  function announceZoom() {
    status.textContent = zoom <= 1.001 ? "已顯示完整地圖" : `地圖縮放 ${Math.round(zoom * 100)}%`;
  }

  function stepZoom(direction) {
    const midpoint = { x: viewportWidth / 2, y: viewportHeight / 2 };
    const value = direction === "reset" ? 1 : zoom * (direction === "in" ? 1.4 : 1 / 1.4);
    setZoom(value, midpoint);
    announceZoom();
  }

  function point(event) {
    const box = viewport.getBoundingClientRect();
    return { x: event.clientX - box.left, y: event.clientY - box.top };
  }

  function startDrag() {
    dragged = true;
    viewport.classList.add("is-dragging");
    for (const id of points.keys()) viewport.setPointerCapture(id);
  }

  viewport.addEventListener("pointerdown", (event) => {
    if (event.button !== 0 || points.size >= 2) return;
    const start = point(event);
    if (!points.size) {
      gestureStart = start;
      dragged = false;
    }
    points.set(event.pointerId, start);
    if (points.size === 2) startDrag();
  });

  viewport.addEventListener("pointermove", (event) => {
    if (!points.has(event.pointerId)) return;
    const next = point(event);
    const previous = points.get(event.pointerId);
    const before = Array.from(points.values());
    if (!dragged && Math.hypot(next.x - gestureStart.x, next.y - gestureStart.y) > 6) startDrag();
    points.set(event.pointerId, next);
    if (!dragged) return;
    if (points.size === 2) {
      const after = Array.from(points.values());
      setZoom(zoom * distanceOf(after) / distanceOf(before), centerOf(before), centerOf(after));
      return;
    }
    left += next.x - previous.x;
    top += next.y - previous.y;
    draw();
  });

  function endPointer(event) {
    if (!points.delete(event.pointerId) || points.size) return;
    viewport.classList.remove("is-dragging");
    if (dragged) announceZoom();
  }
  window.addEventListener("pointerup", endPointer);
  window.addEventListener("pointercancel", endPointer);
  viewport.addEventListener("lostpointercapture", (event) => {
    if (event.target === viewport) endPointer(event);
  });
  viewport.addEventListener("click", (event) => {
    if (dragged && event.detail > 0) {
      event.preventDefault();
      event.stopPropagation();
    }
  }, { capture: true });
  viewport.addEventListener("wheel", (event) => {
    if (event.ctrlKey || event.metaKey) return;
    event.preventDefault();
    setZoom(zoom * Math.exp(-event.deltaY * .002), point(event));
  }, { passive: false });
  viewport.addEventListener("keydown", (event) => {
    if (event.target !== viewport) return;
    const offsets = { ArrowLeft:[60,0], ArrowRight:[-60,0], ArrowUp:[0,60], ArrowDown:[0,-60] };
    const direction = { "+":"in", "=":"in", "-":"out", "0":"reset", Home:"reset" }[event.key];
    if (direction) {
      event.preventDefault();
      stepZoom(direction);
    } else if (offsets[event.key]) {
      event.preventDefault();
      left += offsets[event.key][0];
      top += offsets[event.key][1];
      draw();
    }
  });
  viewport.addEventListener("focusin", (event) => {
    if (!event.target.matches("button:focus-visible")) return;
    const target = event.target.getBoundingClientRect();
    const frame = viewport.getBoundingClientRect();
    const x = (target.left + target.right) / 2 - frame.left;
    const y = (target.top + target.bottom) / 2 - frame.top;
    left += clamp(x, 36, frame.width - 36) - x;
    top += clamp(y, 36, frame.height - 36) - y;
    draw();
  });
  for (const button of document.querySelectorAll("[data-zoom]")) {
    button.addEventListener("click", () => stepZoom(button.dataset.zoom));
  }
  new ResizeObserver(resize).observe(viewport);
  resize();
}
