const canvas = document.getElementById("meshCanvas");
const ctx = canvas.getContext("2d");

const COLS = 11;
const ROWS = 11;
const nodes = [];
const springs = [];
const triangles = [];
const springMap = new Map();

let collapseLevel = 0;
let initialized = false;
let currentArea = 0;

function createMesh() {
  nodes.length = 0;
  springs.length = 0;
  triangles.length = 0;
  springMap.clear();

  for (let y = 0; y < ROWS; y++) {
    for (let x = 0; x < COLS; x++) {
      nodes.push({
        gridX: x,
        gridY: y,
        jitterX: (Math.random() - 0.5) * 0.7,
        jitterY: (Math.random() - 0.5) * 0.7,
        x: 0,
        y: 0,
        vx: 0,
        vy: 0,
        anchorX: 0,
        anchorY: 0,
        pinned: y === 0 || y === ROWS - 1 || x === 0 || x === COLS - 1,
      });
    }
  }

  const idx = (x, y) => y * COLS + x;

  for (let y = 0; y < ROWS - 1; y++) {
    for (let x = 0; x < COLS - 1; x++) {
      const tl = idx(x, y);
      const tr = idx(x + 1, y);
      const bl = idx(x, y + 1);
      const br = idx(x + 1, y + 1);

      if (Math.random() > 0.5) {
        addTriangle(tl, tr, br);
        addTriangle(tl, br, bl);
      } else {
        addTriangle(tl, tr, bl);
        addTriangle(tr, br, bl);
      }
    }
  }

  initialized = true;
  handleResize(true);
  refreshTriangles();
}

function addTriangle(a, b, c) {
  triangles.push({
    a,
    b,
    c,
    tint: 0.35 + Math.random() * 0.6,
  });
  addSpring(a, b);
  addSpring(b, c);
  addSpring(c, a);
}

function addSpring(a, b) {
  const key = a < b ? `${a}-${b}` : `${b}-${a}`;
  if (springMap.has(key)) return;
  const spring = {
    a,
    b,
    restLength: 0,
    targetLength: 0,
    broken: false,
  };
  springMap.set(key, spring);
  springs.push(spring);
}

function isEdgeBroken(a, b) {
  const key = a < b ? `${a}-${b}` : `${b}-${a}`;
  const spring = springMap.get(key);
  return !spring || spring.broken;
}

function refreshTriangles() {
  triangles.forEach((tri) => {
    let brokenEdges = 0;
    if (isEdgeBroken(tri.a, tri.b)) brokenEdges++;
    if (isEdgeBroken(tri.b, tri.c)) brokenEdges++;
    if (isEdgeBroken(tri.c, tri.a)) brokenEdges++;
    tri.detached = brokenEdges >= 2;
  });
}

function handleResize(isInit = false) {
  const width = window.innerWidth;
  const height = window.innerHeight;
  canvas.width = width;
  canvas.height = height;
  const area = Math.max(1, width * height);

  nodes.forEach((node) => {
    const tx = node.gridX / (COLS - 1);
    const ty = node.gridY / (ROWS - 1);
    node.anchorX = tx * width + (node.jitterX * width) / COLS;
    node.anchorY = ty * height + (node.jitterY * height) / ROWS;
    if (isInit) {
      node.x = node.anchorX;
      node.y = node.anchorY;
      node.vx = 0;
      node.vy = 0;
    }
  });

  springs.forEach((spring) => {
    const a = nodes[spring.a];
    const b = nodes[spring.b];
    const dx = a.anchorX - b.anchorX;
    const dy = a.anchorY - b.anchorY;
    const len = Math.hypot(dx, dy) || 0.0001;
    spring.targetLength = len;
    if (!spring.restLength || isInit) {
      spring.restLength = len;
    }
  });

  if (initialized && !isInit && currentArea > 0) {
    if (area < currentArea - 1) {
      const shrinkRatio = (currentArea - area) / currentArea;
      collapseLevel = Math.min(1, collapseLevel + shrinkRatio * 5);
      sprayImpulse(shrinkRatio);
      damageSprings(shrinkRatio);
    } else if (area > currentArea + 1) {
      const growRatio = (area - currentArea) / area;
      collapseLevel = Math.max(0, collapseLevel - growRatio * 4);
      healSprings(growRatio);
    }
  }

  currentArea = area;
}

function damageSprings(ratio) {
  const stress = ratio * 5 + collapseLevel;
  springs.forEach((spring) => {
    if (spring.broken) return;
    const a = nodes[spring.a];
    const b = nodes[spring.b];
    const dist = Math.hypot(b.x - a.x, b.y - a.y) || 0.0001;
    const base = Math.max(spring.restLength, 0.0001);
    const strain = Math.abs(dist - spring.restLength) / base;
    const breakChance = Math.min(0.9, stress * 0.12 + strain * 0.4);
    if (Math.random() < breakChance) {
      spring.broken = true;
    }
  });
  refreshTriangles();
}

function healSprings(ratio) {
  springs.forEach((spring) => {
    if (!spring.broken) return;
    const healChance = Math.min(0.4, ratio * 0.25 * (1 - collapseLevel));
    if (Math.random() < healChance) {
      spring.broken = false;
      spring.restLength = spring.targetLength;
    }
  });
  refreshTriangles();
}

function sprayImpulse(intensity) {
  const diag = Math.hypot(canvas.width, canvas.height) || 1;
  const force = intensity * diag * 0.6;
  nodes.forEach((node) => {
    if (node.pinned) return;
    node.vx += (Math.random() - 0.5) * force;
    node.vy += (Math.random() - 0.2) * force;
  });
}

function stepSimulation() {
  springs.forEach((spring) => {
    if (spring.broken) return;
    spring.restLength +=
      (spring.targetLength - spring.restLength) *
      (0.05 + (1 - collapseLevel) * 0.1);

    const a = nodes[spring.a];
    const b = nodes[spring.b];
    let dx = b.x - a.x;
    let dy = b.y - a.y;
    let dist = Math.hypot(dx, dy) || 0.0001;
    const stiffness = 0.07 + (1 - collapseLevel) * 0.12;
    const forceMag = stiffness * (dist - spring.restLength);

    dx /= dist;
    dy /= dist;

    const fx = forceMag * dx;
    const fy = forceMag * dy;

    if (!a.pinned) {
      a.vx += fx;
      a.vy += fy;
    }
    if (!b.pinned) {
      b.vx -= fx;
      b.vy -= fy;
    }
  });

  nodes.forEach((node) => {
    const anchorPull = node.pinned
      ? 0.25
      : 0.012 + (1 - collapseLevel) * 0.08;
    const dx = node.anchorX - node.x;
    const dy = node.anchorY - node.y;
    node.vx += dx * anchorPull;
    node.vy += dy * anchorPull;

    const gravity =
      0.1 + collapseLevel * 0.9 + (node.gridY / ROWS) * 0.05;
    node.vy += gravity;

    node.vx += (Math.random() - 0.5) * 0.02 * (1 + collapseLevel * 3);
    node.vy += (Math.random() - 0.5) * 0.02 * (1 + collapseLevel * 3);

    const damping = 0.9 - collapseLevel * 0.3;
    node.vx *= node.pinned ? 0.4 : Math.max(0.5, damping);
    node.vy *= node.pinned ? 0.4 : Math.max(0.5, damping);

    if (node.pinned) {
      node.x = node.anchorX;
      node.y = node.anchorY;
    } else {
      node.x += node.vx;
      node.y += node.vy;
    }
  });
}

function render() {
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  const calmMask = Math.max(0.1, 0.85 - collapseLevel * 0.8);
  ctx.fillStyle = `rgba(233, 239, 255, ${calmMask})`;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  const stressHue = 200 - collapseLevel * 90;
  triangles.forEach((tri) => {
    const a = nodes[tri.a];
    const b = nodes[tri.b];
    const c = nodes[tri.c];
    const alpha = tri.detached
      ? 0.05
      : 0.18 + collapseLevel * 0.35;
    ctx.fillStyle = `hsla(${stressHue}, 80%, ${tri.tint * 100}%, ${alpha})`;
    ctx.strokeStyle = `hsla(${stressHue}, 90%, 75%, ${
      tri.detached ? 0.05 : 0.2 + collapseLevel * 0.4
    })`;
    ctx.lineWidth = tri.detached ? 0.4 : 0.8 + collapseLevel * 1.4;
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.lineTo(c.x, c.y);
    ctx.closePath();
    if (!tri.detached) {
      ctx.fill();
    }
    ctx.stroke();
  });

  ctx.strokeStyle = `rgba(255, 255, 255, ${0.08 + collapseLevel * 0.4})`;
  ctx.lineWidth = 0.8 + collapseLevel * 1.3;
  ctx.beginPath();
  springs.forEach((spring) => {
    if (spring.broken) return;
    const a = nodes[spring.a];
    const b = nodes[spring.b];
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
  });
  ctx.stroke();
}

function loop() {
  stepSimulation();
  render();
  requestAnimationFrame(loop);
}

createMesh();
loop();
window.addEventListener("resize", () => handleResize(false));
