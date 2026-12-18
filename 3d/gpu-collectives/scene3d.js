import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

function createRoundedBox(width, height, depth, segments, radius) {
  const geo = new THREE.BoxGeometry(1, 1, 1, segments * 2 + 1, segments * 2 + 1, segments * 2 + 1);
  const pos = geo.attributes.position;
  const norm = geo.attributes.normal;
  const v = new THREE.Vector3();
  const n = new THREE.Vector3();
  const r = Math.min(width / 2, height / 2, depth / 2, radius);
  const half = new THREE.Vector3(width / 2 - r, height / 2 - r, depth / 2 - r);
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    const sx = Math.sign(v.x), sy = Math.sign(v.y), sz = Math.sign(v.z);
    n.set(v.x - sx * 0.5 / (segments * 2 + 1), v.y - sy * 0.5 / (segments * 2 + 1), v.z - sz * 0.5 / (segments * 2 + 1));
    n.normalize();
    pos.setXYZ(i, half.x * sx + n.x * r, half.y * sy + n.y * r, half.z * sz + n.z * r);
    norm.setXYZ(i, n.x, n.y, n.z);
  }
  geo.computeVertexNormals();
  return geo;
}

function getThemePalette() {
  const dark = document.documentElement.getAttribute('data-theme') === 'dark' ||
    (!document.documentElement.getAttribute('data-theme') &&
     window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
  return dark ? {
    dark: true,
    gpuBody: 0x242235,
    gpuTop: 0x322f4a,
    gpuEdge: 0x4b466b,
    switchBox: 0x1e2c3d,
    nicBox: 0x2c243a,
    linkIdle: 0x4a4668,
    linkActive: 0x38bdf8,
    indigo: 0xb7a3ff,
    ok: 0x34d399,
    warn: 0xfbbf24,
    bad: 0xfb7185,
    cyan: 0x38bdf8,
    local: 0x5c5878
  } : {
    dark: false,
    gpuBody: 0xffffff,
    gpuTop: 0xefedf5,
    gpuEdge: 0xc9c3dc,
    switchBox: 0xdbeafe,
    nicBox: 0xf3e8ff,
    linkIdle: 0xb8b2ce,
    linkActive: 0x0369a1,
    indigo: 0x6a4fd0,
    ok: 0x0d7a5f,
    warn: 0xb45309,
    bad: 0xbe123c,
    cyan: 0x0369a1,
    local: 0x9b95b3
  };
}

export function initCollectives3D(opts) {
  const canvas = opts.canvas;
  const labelsLayer = opts.labelsLayer;
  const tooltipEl = opts.tooltipEl;
  const onSelectTransfer = opts.onSelectTransfer || function () {};
  const onHoverTransfer = opts.onHoverTransfer || function () {};

  const probe = document.createElement('canvas');
  if (!(probe.getContext('webgl2') || probe.getContext('webgl'))) {
    throw new Error('WebGL unavailable');
  }

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 160);
  camera.position.set(0, 8.8, 12.2);

  const rmMq = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
  let reducedMotion = !!(rmMq && rmMq.matches);
  if (rmMq && rmMq.addEventListener) {
    rmMq.addEventListener('change', () => {
      reducedMotion = rmMq.matches;
      controls.enableDamping = !reducedMotion;
      if (reducedMotion) camAnim = null;
      kick();
    });
  }

  const controls = new OrbitControls(camera, canvas);
  controls.enableDamping = !reducedMotion;
  controls.dampingFactor = 0.08;
  controls.minDistance = 4;
  controls.maxDistance = 32;
  controls.maxPolarAngle = Math.PI * 0.48;

  const ambLight = new THREE.AmbientLight(0xffffff, 0.85);
  scene.add(ambLight);
  const keyLight = new THREE.DirectionalLight(0xffffff, 1.35);
  keyLight.position.set(6, 12, 8);
  scene.add(keyLight);
  const rimLight = new THREE.DirectionalLight(0xa5b4fc, 0.6);
  rimLight.position.set(-8, 6, -7);
  scene.add(rimLight);

  let pal = getThemePalette();
  const collectivesGroup = new THREE.Group();
  const topoGroup = new THREE.Group();
  scene.add(collectivesGroup);
  scene.add(topoGroup);
  topoGroup.visible = false;

  const gpuGeo = createRoundedBox(1.15, 0.42, 0.82, 2, 0.08);
  const shardGeo = createRoundedBox(0.24, 0.24, 0.24, 1, 0.04);
  const barGeo = new THREE.BoxGeometry(0.11, 0.12, 0.11);

  let currentState = {
    sceneMode: 'collectives', // 'collectives' | 'topology'
    trace: null,
    round: 0,
    animU: 0.52,
    selectedTransferId: null,
    topoZoom: 'node',
    topoResult: null
  };

  let gpuPos = [];
  let rankMeshes = [];
  let linkMeshes = [];
  let packetMeshes = [];
  let labelNodes = [];
  let topoPulseMeshes = [];
  let camAnim = null;

  function clearGroup(grp) {
    while (grp.children.length) {
      const ch = grp.children.pop();
      grp.remove(ch);
    }
  }

  function clearLabels() {
    labelsLayer.innerHTML = '';
    labelNodes = [];
  }

  function addLabel(text, posVec, cls) {
    const el = document.createElement('div');
    el.className = 'lb ' + (cls || '');
    el.textContent = text;
    labelsLayer.appendChild(el);
    const node = { el, pos: posVec.clone() };
    labelNodes.push(node);
    return node;
  }

  function computeGpuPositions(N, algorithm) {
    const pos = [];
    if (algorithm === 'Ring') {
      const radius = N <= 4 ? 3.2 : N === 8 ? 4.4 : 5.8;
      for (let i = 0; i < N; i++) {
        const ang = (i / N) * Math.PI * 2 - Math.PI / 2;
        pos.push(new THREE.Vector3(Math.cos(ang) * radius, 0, Math.sin(ang) * radius));
      }
    } else {
      // Binary/Binomial tree layout: levels by trailing zeros / bit depth so Rank 0 is apex
      const h = Math.round(Math.log2(N));
      const rowCounts = {};
      const rows = [];
      for (let i = 0; i < N; i++) {
        let lvl = 0;
        if (i > 0) {
          lvl = Math.floor(Math.log2(i)) + 1;
        }
        if (!rows[lvl]) rows[lvl] = [];
        rows[lvl].push(i);
      }
      const totalLvls = rows.length;
      for (let i = 0; i < N; i++) {
        const lvl = i === 0 ? 0 : Math.floor(Math.log2(i)) + 1;
        const list = rows[lvl];
        const idx = list.indexOf(i);
        const span = Math.max(2.6, list.length * (N >= 16 ? 1.55 : 2.1));
        const x = list.length === 1 ? 0 : ((idx / (list.length - 1)) - 0.5) * span;
        const z = ((lvl / Math.max(1, totalLvls - 1)) - 0.5) * (N >= 16 ? 7.6 : 5.4);
        const y = (totalLvls - 1 - lvl) * 0.55;
        pos[i] = new THREE.Vector3(x, y, z);
      }
    }
    return pos;
  }

  function stateColor(st) {
    if (st === 'final') return pal.ok;
    if (st === 'reduced') return pal.cyan;
    if (st === 'partial') return pal.warn;
    if (st === 'empty') return pal.linkIdle;
    return pal.local;
  }

  function buildCollectivesScene() {
    clearGroup(collectivesGroup);
    clearLabels();
    rankMeshes = [];
    linkMeshes = [];
    packetMeshes = [];

    const tr = currentState.trace;
    if (!tr) return;
    const N = tr.N;
    const step = tr.steps[Math.min(currentState.round, tr.steps.length - 1)];
    gpuPos = computeGpuPositions(N, tr.algorithm);

    // Subtle floor ring/grid pad
    const floorMat = new THREE.MeshBasicMaterial({ color: pal.gpuEdge, transparent: true, opacity: pal.dark ? 0.16 : 0.25, wireframe: false });
    const floorRing = new THREE.Mesh(new THREE.RingGeometry(N >= 16 ? 5.65 : 4.25, N >= 16 ? 5.75 : 4.35, 64), floorMat);
    floorRing.rotation.x = -Math.PI / 2;
    floorRing.position.y = -0.24;
    if (tr.algorithm === 'Ring') collectivesGroup.add(floorRing);

    // GPU nodes
    const scaleNode = N >= 16 ? 0.72 : 1.0;
    for (let r = 0; r < N; r++) {
      const grp = new THREE.Group();
      grp.position.copy(gpuPos[r]);
      grp.scale.setScalar(scaleNode);

      const bodyMat = new THREE.MeshStandardMaterial({ color: pal.gpuBody, roughness: 0.42, metalness: 0.15 });
      const body = new THREE.Mesh(gpuGeo, bodyMat);
      grp.add(body);

      const edgeMat = new THREE.LineBasicMaterial({ color: pal.gpuEdge, transparent: true, opacity: 0.8 });
      const edges = new THREE.LineSegments(new THREE.EdgesGeometry(gpuGeo), edgeMat);
      grp.add(edges);

      // Shard status bars on top of GPU
      const cols = N <= 4 ? N : N <= 8 ? 4 : 8;
      const rows = Math.ceil(N / cols);
      for (let k = 0; k < N; k++) {
        const c = k % cols;
        const rw = Math.floor(k / cols);
        const barMat = new THREE.MeshStandardMaterial({
          color: stateColor(step.states[r][k]),
          roughness: 0.35,
          metalness: 0.1
        });
        const bar = new THREE.Mesh(barGeo, barMat);
        const bx = (c - (cols - 1) / 2) * 0.16;
        const bz = (rw - (rows - 1) / 2) * 0.18;
        bar.position.set(bx, 0.27, bz);
        grp.add(bar);
      }

      collectivesGroup.add(grp);
      rankMeshes.push(grp);
      addLabel('GPU ' + r, gpuPos[r].clone().add(new THREE.Vector3(0, 0.62 * scaleNode, 0)), 'gpu-lb');
    }

    // Topology links
    const edgePairs = [];
    if (tr.algorithm === 'Ring') {
      for (let r = 0; r < N; r++) {
        edgePairs.push([r, (r + 1) % N]);
      }
    } else {
      const h = Math.round(Math.log2(N));
      for (let d = 0; d < h; d++) {
        const stride = 1 << d;
        const group = stride << 1;
        for (let p = 0; p < N; p += group) {
          edgePairs.push([p, p + stride]);
        }
      }
    }

    const activeEdges = new Set();
    step.transfers.forEach(tf => {
      activeEdges.add(tf.fromRank + '->' + tf.toRank);
    });

    edgePairs.forEach(([a, b]) => {
      const isActive = activeEdges.has(a + '->' + b) || activeEdges.has(b + '->' + a);
      const pts = [gpuPos[a].clone(), gpuPos[b].clone()];
      const curve = new THREE.LineCurve3(pts[0], pts[1]);
      const tubeGeo = new THREE.TubeGeometry(curve, 8, isActive ? 0.045 : 0.025, 6, false);
      const tubeMat = new THREE.MeshBasicMaterial({
        color: isActive ? pal.linkActive : pal.linkIdle,
        transparent: true,
        opacity: isActive ? 0.85 : 0.35
      });
      const mesh = new THREE.Mesh(tubeGeo, tubeMat);
      collectivesGroup.add(mesh);
      linkMeshes.push(mesh);
    });

    // In-flight Shard Packets for this round (group multi-shard tree edges cleanly so each packet is pickable)
    const grouped = [];
    if (tr.algorithm === 'Ring') {
      step.transfers.forEach(tf => grouped.push(tf));
    } else {
      // In Tree mode, multiple shards can move on the same edge in one round; pick representative shards cleanly offset
      const byEdge = new Map();
      step.transfers.forEach(tf => {
        const key = tf.fromRank + '->' + tf.toRank;
        if (!byEdge.has(key)) byEdge.set(key, []);
        byEdge.get(key).push(tf);
      });
      byEdge.forEach(list => {
        // Show up to 2 packets per edge (first + selected if inside list) so 3D view isn't cluttered, all transfers stay selectable in inspector
        const chosen = list.find(x => x.id === currentState.selectedTransferId) || list[0];
        grouped.push(Object.assign({}, chosen, { _edgeCount: list.length }));
      });
    }

    const u = currentState.animU;
    grouped.forEach(tf => {
      const p0 = gpuPos[tf.fromRank];
      const p1 = gpuPos[tf.toRank];
      const mid = p0.clone().lerp(p1, 0.5);
      mid.y += tr.algorithm === 'Ring' ? 0.72 : 0.55;
      const curve = new THREE.QuadraticBezierCurve3(p0, mid, p1);
      const pt = curve.getPoint(u);

      const isSel = tf.id === currentState.selectedTransferId;
      const col = isSel ? pal.indigo : (tf.op === 'add' ? pal.warn : pal.ok);
      const mat = new THREE.MeshStandardMaterial({
        color: col,
        emissive: col,
        emissiveIntensity: isSel ? 0.65 : 0.28,
        roughness: 0.25,
        metalness: 0.1
      });
      const pkt = new THREE.Mesh(shardGeo, mat);
      pkt.position.copy(pt);
      pkt.scale.setScalar((N >= 16 ? 0.85 : 1.08) * (isSel ? 1.38 : 1.0));
      pkt.userData = { transfer: tf, curve };
      collectivesGroup.add(pkt);
      packetMeshes.push(pkt);

      const tag = 's' + tf.shardIdx + ': ' + (tf.value >= 0 ? '+' : '') + tf.value.toFixed(1);
      addLabel(tag, pt.clone().add(new THREE.Vector3(0, 0.38, 0)), 'pkt-lb' + (isSel ? ' sel' : ''));
    });
  }

  function buildTopologyScene() {
    clearGroup(topoGroup);
    clearLabels();
    topoPulseMeshes = [];

    const zoom = currentState.topoZoom || 'node';
    const res = currentState.topoResult || {};
    const bn = res.bottleneck || 'nvswitch';

    const makeBox = (w, h, d, color, x, y, z, emissive) => {
      const geo = createRoundedBox(w, h, d, 2, 0.06);
      const mat = new THREE.MeshStandardMaterial({
        color,
        emissive: emissive || 0x000000,
        emissiveIntensity: emissive ? 0.35 : 0,
        roughness: 0.38,
        metalness: 0.15
      });
      const m = new THREE.Mesh(geo, mat);
      m.position.set(x, y, z);
      const edge = new THREE.LineSegments(new THREE.EdgesGeometry(geo), new THREE.LineBasicMaterial({ color: pal.gpuEdge, transparent: true, opacity: 0.65 }));
      m.add(edge);
      topoGroup.add(m);
      return m;
    };

    const makePipe = (a, b, rad, color, isBottleneck) => {
      const curve = new THREE.LineCurve3(a, b);
      const geo = new THREE.TubeGeometry(curve, 6, rad, 8, false);
      const mat = new THREE.MeshStandardMaterial({
        color,
        emissive: isBottleneck ? color : 0x000000,
        emissiveIntensity: isBottleneck ? 0.55 : 0,
        roughness: 0.3
      });
      const m = new THREE.Mesh(geo, mat);
      topoGroup.add(m);
      if (isBottleneck) topoPulseMeshes.push(m);
      return m;
    };

    if (zoom === 'die') {
      // Single GPU Die: SM array, L2 cache, HBM3e stacks, NVLink PHY
      makeBox(4.2, 0.25, 3.2, pal.gpuBody, 0, -0.2, 0);
      for (let ix = -1; ix <= 1; ix += 2) {
        for (let iz = -1; iz <= 1; iz += 2) {
          makeBox(1.2, 0.35, 0.9, pal.indigo, ix * 0.78, 0.15, iz * 0.65);
        }
      }
      makeBox(1.8, 0.22, 0.55, pal.cyan, 0, 0.44, 0);
      addLabel('SM Tensor Cores (Compute)', new THREE.Vector3(-1.3, 0.72, -0.7), 'gpu-lb');
      addLabel('L2 Shared Cache', new THREE.Vector3(0, 0.85, 0), 'pkt-lb');
      // HBM3e stacks on left/right
      for (let s = -1; s <= 1; s++) {
        makeBox(0.42, 0.42, 0.55, pal.ok, -1.85, 0.16, s * 0.85);
        makeBox(0.42, 0.42, 0.55, pal.ok, 1.85, 0.16, s * 0.85);
      }
      addLabel('HBM3e Stacks', new THREE.Vector3(-2.1, 0.72, 0.9), 'gpu-lb');
      // NVLink SERDES
      makeBox(2.8, 0.24, 0.36, pal.warn, 0, 0.12, 1.55);
      addLabel('NVLink SERDES (900 GB/s)', new THREE.Vector3(0, 0.55, 1.75), 'gpu-lb');
    } else if (zoom === 'node') {
      // 8-GPU NVSwitch Node
      makeBox(6.8, 0.2, 5.2, pal.gpuTop, 0, -0.35, 0);
      const sw = makeBox(1.6, 0.38, 1.6, pal.switchBox, 0, 0.08, 0, bn === 'nvswitch' ? pal.bad : 0);
      if (bn === 'nvswitch') topoPulseMeshes.push(sw);
      addLabel('NVSwitch Fabric (Non-blocking)', new THREE.Vector3(0, 0.72, 0), 'pkt-lb');
      for (let i = 0; i < 8; i++) {
        const ang = (i / 8) * Math.PI * 2 - Math.PI / 2;
        const gx = Math.cos(ang) * 2.55;
        const gz = Math.sin(ang) * 2.0;
        makeBox(0.86, 0.34, 0.64, pal.gpuBody, gx, 0.05, gz);
        const isBn = bn === 'nvswitch' || bn === 'alpha-latency';
        makePipe(new THREE.Vector3(gx, 0.05, gz), new THREE.Vector3(0, 0.08, 0), 0.045, isBn ? pal.bad : pal.cyan, isBn);
        addLabel('GPU ' + i, new THREE.Vector3(gx, 0.45, gz), 'gpu-lb');
      }
    } else {
      // Dual-Node 16-GPU IB / GPUDirect RDMA Cluster
      const nodeOffsets = [-3.35, 3.35];
      const nicColor = (bn === 'nic' || bn === 'pcie-bounce') ? pal.bad : pal.warn;
      const isCrossBn = (bn === 'nic' || bn === 'pcie-bounce' || bn === 'alpha-latency');
      nodeOffsets.forEach((nx, ni) => {
        makeBox(4.4, 0.18, 4.4, pal.gpuTop, nx, -0.35, 0);
        makeBox(1.1, 0.32, 1.1, pal.switchBox, nx, 0.05, 0);
        addLabel('Node ' + ni + ' NVSwitch (900 GB/s)', new THREE.Vector3(nx, 0.6, 0), 'gpu-lb');
        for (let g = 0; g < 8; g++) {
          const ang = (g / 8) * Math.PI * 2 - Math.PI / 2;
          const gx = nx + Math.cos(ang) * 1.65;
          const gz = Math.sin(ang) * 1.65;
          makeBox(0.56, 0.28, 0.44, pal.gpuBody, gx, 0.04, gz);
          makePipe(new THREE.Vector3(gx, 0.04, gz), new THREE.Vector3(nx, 0.05, 0), 0.03, pal.cyan, false);
        }
        // NIC at top edge
        const nic = makeBox(0.95, 0.3, 0.55, pal.nicBox, nx, 0.1, -2.35, isCrossBn ? pal.bad : 0);
        if (isCrossBn) topoPulseMeshes.push(nic);
        makePipe(new THREE.Vector3(nx, 0.05, 0), new THREE.Vector3(nx, 0.1, -2.35), 0.04, nicColor, isCrossBn);
        addLabel('NIC ' + ni + ' (' + (res.effectiveNicB ? res.effectiveNicB.toFixed(0) : 50) + ' GB/s)', new THREE.Vector3(nx, 0.58, -2.35), isCrossBn ? 'pkt-lb sel' : 'gpu-lb');
      });
      // Spine IB switch + inter-node links
      makeBox(1.6, 0.42, 0.85, pal.switchBox, 0, 0.45, -3.55);
      addLabel(res.rdma === false ? 'CPU Bounce + IB Spine (Bottleneck!)' : 'InfiniBand / RoCE Spine', new THREE.Vector3(0, 1.05, -3.55), isCrossBn ? 'pkt-lb sel' : 'pkt-lb');
      makePipe(new THREE.Vector3(-3.35, 0.1, -2.35), new THREE.Vector3(0, 0.45, -3.55), 0.06, nicColor, isCrossBn);
      makePipe(new THREE.Vector3(3.35, 0.1, -2.35), new THREE.Vector3(0, 0.45, -3.55), 0.06, nicColor, isCrossBn);
    }
  }

  function rebuild() {
    pal = getThemePalette();
    if (currentState.sceneMode === 'topology') {
      collectivesGroup.visible = false;
      topoGroup.visible = true;
      buildTopologyScene();
    } else {
      topoGroup.visible = false;
      collectivesGroup.visible = true;
      buildCollectivesScene();
    }
  }

  function flyCameraForMode(mode, zoom, N) {
    const isDesktop = window.innerWidth >= 961;
    const xOffset = isDesktop ? -1.45 : 0;
    let targetPos;
    if (mode === 'topology') {
      if (zoom === 'die') targetPos = new THREE.Vector3(xOffset, 4.8, 5.6);
      else if (zoom === 'node') targetPos = new THREE.Vector3(xOffset, 6.8, 7.6);
      else targetPos = new THREE.Vector3(xOffset, 7.4, 10.6);
    } else {
      if (N >= 16) targetPos = new THREE.Vector3(xOffset, 10.8, 14.2);
      else if (N === 8) targetPos = new THREE.Vector3(xOffset, 8.6, 11.2);
      else targetPos = new THREE.Vector3(xOffset, 6.8, 8.6);
    }
    const tgtVec = new THREE.Vector3(xOffset, 0, mode === 'topology' && zoom === 'cluster' ? -0.6 : 0);
    if (reducedMotion) {
      camAnim = null;
      camera.position.copy(targetPos);
      controls.target.copy(tgtVec);
      controls.update();
      kick();
      return;
    }
    camAnim = {
      t: 0,
      dur: 0.6,
      p0: camera.position.clone(),
      p1: targetPos,
      t0: controls.target.clone(),
      t1: tgtVec
    };
    kick();
  }

  // Raycaster for shard clicking & hovering
  const raycaster = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  let downPos = null;

  function hitPacket(clientX, clientY) {
    if (currentState.sceneMode !== 'collectives' || !packetMeshes.length) return null;
    const rect = canvas.getBoundingClientRect();
    ndc.set(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1);
    raycaster.setFromCamera(ndc, camera);
    const hits = raycaster.intersectObjects(packetMeshes, false);
    return hits.length ? hits[0].object : null;
  }

  canvas.addEventListener('pointerdown', e => {
    downPos = { x: e.clientX, y: e.clientY };
  });

  canvas.addEventListener('pointermove', e => {
    const pkt = hitPacket(e.clientX, e.clientY);
    if (!pkt) {
      canvas.style.cursor = 'grab';
      tooltipEl.hidden = true;
      onHoverTransfer(null);
      return;
    }
    canvas.style.cursor = 'pointer';
    const tf = pkt.userData.transfer;
    const rect = canvas.getBoundingClientRect();
    tooltipEl.textContent = 'Shard s' + tf.shardIdx + ' · GPU ' + tf.fromRank + ' → GPU ' + tf.toRank + ' · val ' + (tf.value >= 0 ? '+' : '') + tf.value.toFixed(1) + ' (click to inspect)';
    tooltipEl.hidden = false;
    tooltipEl.style.transform = 'translate(' + Math.min(e.clientX - rect.left + 12, Math.max(12, rect.width - 260)) + 'px,' + Math.max(8, e.clientY - rect.top - 36) + 'px)';
    onHoverTransfer(tf);
  });

  canvas.addEventListener('pointerleave', () => {
    tooltipEl.hidden = true;
  });

  canvas.addEventListener('pointerup', e => {
    if (!downPos) return;
    const moved = Math.hypot(e.clientX - downPos.x, e.clientY - downPos.y);
    downPos = null;
    if (moved > 6) return;
    const pkt = hitPacket(e.clientX, e.clientY);
    if (pkt) {
      onSelectTransfer(pkt.userData.transfer);
    }
  });

  // Keyboard orbit and zoom when canvas is focused
  canvas.addEventListener('keydown', e => {
    const sph = new THREE.Spherical().setFromVector3(camera.position.clone().sub(controls.target));
    let handled = true;
    if (e.key === 'ArrowLeft') sph.theta += 0.18;
    else if (e.key === 'ArrowRight') sph.theta -= 0.18;
    else if (e.key === 'ArrowUp') sph.phi = Math.max(0.12, sph.phi - 0.14);
    else if (e.key === 'ArrowDown') sph.phi = Math.min(controls.maxPolarAngle, sph.phi + 0.14);
    else if (e.key === '+' || e.key === '=') sph.radius = Math.max(controls.minDistance, sph.radius * 0.88);
    else if (e.key === '-' || e.key === '_') sph.radius = Math.min(controls.maxDistance, sph.radius * 1.14);
    else handled = false;
    if (!handled) return;
    e.preventDefault();
    camAnim = null;
    camera.position.copy(controls.target).add(new THREE.Vector3().setFromSpherical(sph));
    controls.update();
    dirtyFrames = 3;
    kick();
  });

  let cachedW = 0, cachedH = 0;
  function resize() {
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    if (!w || !h) return;
    cachedW = w;
    cachedH = h;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    dirtyFrames = 2;
    kick();
  }

  new ResizeObserver(resize).observe(canvas);

  const tmpProj = new THREE.Vector3();
  let lastNow = performance.now();
  let rafId = 0;
  let looping = false;
  let inView = true;
  let dirtyFrames = 2;

  const io = new IntersectionObserver(entries => {
    inView = entries[0] ? entries[0].isIntersecting : true;
    if (inView) { dirtyFrames = 2; kick(); }
  });
  io.observe(canvas);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && inView) { dirtyFrames = 2; kick(); }
  });
  controls.addEventListener('start', () => { camAnim = null; dirtyFrames = 6; kick(); });
  controls.addEventListener('change', () => { dirtyFrames = Math.max(dirtyFrames, 4); kick(); });

  function kick() {
    if (looping || !inView || document.hidden) return;
    looping = true;
    lastNow = performance.now();
    rafId = requestAnimationFrame(renderFrame);
  }

  function renderFrame(now) {
    if (!inView || document.hidden) {
      looping = false;
      rafId = 0;
      return;
    }
    const dt = Math.min(0.05, (now - lastNow) / 1000);
    lastNow = now;

    let busy = false;
    if (camAnim) {
      camAnim.t = Math.min(1, camAnim.t + dt / camAnim.dur);
      const e = 1 - Math.pow(1 - camAnim.t, 3);
      camera.position.lerpVectors(camAnim.p0, camAnim.p1, e);
      controls.target.lerpVectors(camAnim.t0, camAnim.t1, e);
      if (camAnim.t >= 1) camAnim = null;
      busy = true;
    }

    // Pulse bottleneck meshes in topology mode (steady highlight under prefers-reduced-motion)
    const pulsingTopo = currentState.sceneMode === 'topology' && topoPulseMeshes.length > 0 && !reducedMotion;
    if (currentState.sceneMode === 'topology' && topoPulseMeshes.length) {
      const pulse = reducedMotion ? 0.55 : (0.35 + 0.45 * (0.5 + 0.5 * Math.sin(now * 0.006)));
      topoPulseMeshes.forEach(m => {
        if (m.material && m.material.emissiveIntensity !== undefined) {
          m.material.emissiveIntensity = pulse;
        }
      });
    }

    const dampingChanged = controls.update();
    renderer.render(scene, camera);

    if (cachedW && cachedH) {
      for (let i = 0; i < labelNodes.length; i++) {
        const ln = labelNodes[i];
        tmpProj.copy(ln.pos).project(camera);
        const vis = tmpProj.z < 1 && Math.abs(tmpProj.x) <= 1.04 && Math.abs(tmpProj.y) <= 1.04;
        if (vis) {
          ln.el.style.visibility = 'visible';
          ln.el.style.transform = 'translate(' + ((tmpProj.x * 0.5 + 0.5) * cachedW).toFixed(1) + 'px,' + ((-tmpProj.y * 0.5 + 0.5) * cachedH).toFixed(1) + 'px) translate(-50%,-50%)';
        } else {
          ln.el.style.visibility = 'hidden';
        }
      }
    }

    if (dirtyFrames > 0) dirtyFrames--;
    if (busy || dampingChanged || pulsingTopo || dirtyFrames > 0) {
      rafId = requestAnimationFrame(renderFrame);
    } else {
      looping = false;
      rafId = 0;
    }
  }
  resize();

  return {
    update(patch, shouldFly) {
      const prevMode = currentState.sceneMode;
      const prevZoom = currentState.topoZoom;
      const prevN = currentState.trace ? currentState.trace.N : 0;
      Object.assign(currentState, patch);
      rebuild();
      const newN = currentState.trace ? currentState.trace.N : 8;
      if (shouldFly || prevMode !== currentState.sceneMode || prevZoom !== currentState.topoZoom || prevN !== newN) {
        flyCameraForMode(currentState.sceneMode, currentState.topoZoom, newN);
      }
      dirtyFrames = 3;
      kick();
    },
    updatePacketPositions(u) {
      currentState.animU = u;
      packetMeshes.forEach((pkt, idx) => {
        const pt = pkt.userData.curve.getPoint(u);
        pkt.position.copy(pt);
        const tr = currentState.trace;
        const lblIdx = (tr ? tr.N : 0) + idx;
        if (labelNodes[lblIdx]) {
          labelNodes[lblIdx].pos.copy(pt).add(new THREE.Vector3(0, 0.38, 0));
        }
      });
      dirtyFrames = 2;
      kick();
    },
    retheme() {
      rebuild();
      dirtyFrames = 2;
      kick();
    },
    destroy() {
      cancelAnimationFrame(rafId);
      io.disconnect();
      renderer.dispose();
    }
  };
}
