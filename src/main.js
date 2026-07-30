import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

import { HandTracker } from './handTracker.js';
import { InteractionManager } from './interactionManager.js';

// ──────────────────────────────────────────────
// Main Application Controller
// ──────────────────────────────────────────────
class CarCustomizerApp {
  constructor() {
    this.container = document.getElementById('bg-canvas');
    this.carShellMesh = null;
    this.carModel = null;

    // ── Node references (populated after GLB load) ──
    // Maps node name → THREE.Object3D (bones, helpers, meshes, etc.)
    this.nodes = {};
    this.nodeDefaults = {}; // name → { position, quaternion }

    // Offscreen 2048×2048 Paint Canvas & Dynamic CanvasTexture
    this.setupPaintCanvas();

    // Three.js scene
    this.initScene();
    this.initLighting();

    // Interaction Manager
    this.interactionManager = new InteractionManager({
      onParamChange: this.handleParamChange.bind(this)
    });

    // Hand Tracker
    this.handTracker = new HandTracker({
      onKnobRotate: (side, delta) => this.handleKnobInput(side, delta),
      onModeSwipe: (dir) => this.interactionManager.cycleMode(dir),
      onPinchPaint: (evt) => this.handlePinchPaint(evt),
      onTrackingStatus: (active, text) => this.updateTrackingStatus(active, text)
    });

    this.loadCarModel();
    this.bindEvents();

    this.animate = this.animate.bind(this);
    requestAnimationFrame(this.animate);
  }

  // ──────────────────────────────────────────────
  // Paint Canvas
  // ──────────────────────────────────────────────
  setupPaintCanvas() {
    this.paintCanvas = document.createElement('canvas');
    this.paintCanvas.width = 2048;
    this.paintCanvas.height = 2048;
    this.paintCtx = this.paintCanvas.getContext('2d');
    this.drawInitialCarPaint();

    this.canvasTexture = new THREE.CanvasTexture(this.paintCanvas);
    this.canvasTexture.colorSpace = THREE.SRGBColorSpace;
    this.canvasTexture.flipY = false;
  }

  drawInitialCarPaint() {
    const ctx = this.paintCtx;
    const grad = ctx.createLinearGradient(0, 0, 2048, 2048);
    grad.addColorStop(0, '#0c101c');
    grad.addColorStop(0.5, '#161c2e');
    grad.addColorStop(1, '#0a0d17');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 2048, 2048);

    ctx.strokeStyle = 'rgba(0, 240, 255, 0.12)';
    ctx.lineWidth = 3;
    for (let i = 0; i <= 2048; i += 128) {
      ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i, 2048); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, i); ctx.lineTo(2048, i); ctx.stroke();
    }

    const sg = ctx.createLinearGradient(900, 0, 1148, 0);
    sg.addColorStop(0, 'rgba(0, 240, 255, 0.85)');
    sg.addColorStop(0.5, 'rgba(255, 0, 127, 0.85)');
    sg.addColorStop(1, 'rgba(0, 240, 255, 0.85)');
    ctx.fillStyle = sg;
    ctx.fillRect(980, 0, 88, 2048);
  }

  clearPaintCanvas() {
    this.drawInitialCarPaint();
    this.canvasTexture.needsUpdate = true;
  }

  // ──────────────────────────────────────────────
  // Scene, Camera, Controls
  // ──────────────────────────────────────────────
  initScene() {
    this.renderer = new THREE.WebGLRenderer({
      canvas: this.container,
      antialias: true,
      powerPreference: 'high-performance'
    });
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.15;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x07080c);
    this.scene.fog = new THREE.FogExp2(0x07080c, 0.032);

    this.camera = new THREE.PerspectiveCamera(40, window.innerWidth / window.innerHeight, 0.1, 100);
    this.camera.position.set(5, 2.5, 6);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.06;
    this.controls.maxPolarAngle = Math.PI / 2 + 0.05;
    this.controls.minDistance = 3.0;
    this.controls.maxDistance = 15.0;
    this.controls.target.set(0, 0.8, 0);
    this.controls.update();

    this.raycaster = new THREE.Raycaster();
    this.mouse = new THREE.Vector2();
  }

  // ──────────────────────────────────────────────
  // Studio Lighting
  // ──────────────────────────────────────────────
  initLighting() {
    const key = new THREE.DirectionalLight(0xffffff, 2.8);
    key.position.set(6, 9, 5);
    key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    key.shadow.bias = -0.0001;
    key.shadow.camera.near = 1;
    key.shadow.camera.far = 30;
    key.shadow.camera.left = -10;
    key.shadow.camera.right = 10;
    key.shadow.camera.top = 10;
    key.shadow.camera.bottom = -10;
    this.scene.add(key);

    const fill = new THREE.DirectionalLight(0x00f0ff, 1.0);
    fill.position.set(-6, 4, -4);
    this.scene.add(fill);

    const rim = new THREE.DirectionalLight(0xff007f, 1.4);
    rim.position.set(0, 5, -7);
    this.scene.add(rim);

    this.scene.add(new THREE.AmbientLight(0x1a2233, 0.9));

    const gnd = new THREE.Mesh(
      new THREE.PlaneGeometry(40, 40),
      new THREE.MeshStandardMaterial({ color: 0x0a0c14, roughness: 0.35, metalness: 0.4 })
    );
    gnd.rotation.x = -Math.PI / 2;
    gnd.receiveShadow = true;
    this.scene.add(gnd);

    const grid = new THREE.PolarGridHelper(14, 16, 8, 64, 0x00f0ff, 0x1a2233);
    grid.position.y = 0.005;
    this.scene.add(grid);
  }

  // ──────────────────────────────────────────────
  // Load Car GLB & Map ALL Named Nodes
  // ──────────────────────────────────────────────
  loadCarModel() {
    const loader = new GLTFLoader();
    loader.load(
      '/models/rig_full_car.glb',
      (gltf) => {
        this.carModel = gltf.scene;
        this.scene.add(this.carModel);

        // Center model
        const box = new THREE.Box3().setFromObject(this.carModel);
        const center = box.getCenter(new THREE.Vector3());
        this.carModel.position.sub(center);
        this.carModel.position.y += (box.max.y - box.min.y) / 2;

        // ── Map EVERY named node in the scene graph ──
        // The GLB has NO skinned meshes (skin property not bound).
        // All meshes are regular Mesh objects parented under DEF-* nodes.
        // So we map ALL Object3D nodes by name for direct manipulation.
        this.carModel.traverse((child) => {
          if (child.name) {
            this.nodes[child.name] = child;
            this.nodeDefaults[child.name] = {
              position: child.position.clone(),
              quaternion: child.quaternion.clone(),
            };
          }

          if (child.isMesh) {
            child.castShadow = true;
            child.receiveShadow = true;
          }
        });

        console.log('[RIG] Total mapped nodes:', Object.keys(this.nodes).length);
        console.log('[RIG] All node names:', Object.keys(this.nodes));

        // Verify critical nodes exist
        const criticalNodes = ['DEF-Body', 'DEF-Wheel.Ft.L', 'DEF-Wheel.Ft.R',
                               'DEF-Wheel.Bk.L', 'DEF-Wheel.Bk.R', 'Root', 'Car Rig'];
        for (const cn of criticalNodes) {
          const node = this.nodes[cn];
          console.log(`[RIG]   ${cn}: ${node ? `FOUND (type=${node.type}, children=${node.children.length})` : 'MISSING'}`);
        }

        // ── Isolate Car Shell mesh ──
        // The body mesh is "JAEEECO PANE PANI UF INC POUCL" (node 0),
        // parented under DEF-Body. Its mesh is "Car_Paint_AO_CarPaint_0".
        this.carModel.traverse((child) => {
          if (child.isMesh) {
            const mName = child.name || '';
            const matName = child.material?.name || '';
            if (mName.includes('Car_Paint') || mName === 'Car_Shell' ||
                matName.includes('CarPaint') || mName.includes('JAEEECO')) {
              // Skip wheel/brake meshes
              if (!mName.includes('Wheel') && !mName.includes('WheelBrake')) {
                this.carShellMesh = child;
                child.name = 'Car_Shell';
              }
            }
          }
        });

        // Fallback: pick the largest mesh
        if (!this.carShellMesh) {
          let biggest = null, maxVerts = 0;
          this.carModel.traverse((c) => {
            if (c.isMesh && c.geometry) {
              const count = c.geometry.attributes.position?.count || 0;
              if (count > maxVerts) { maxVerts = count; biggest = c; }
            }
          });
          if (biggest) {
            this.carShellMesh = biggest;
            biggest.name = 'Car_Shell';
          }
        }

        // Apply dynamic CanvasTexture material to shell
        if (this.carShellMesh) {
          this.canvasTexture.anisotropy = this.renderer.capabilities.getMaxAnisotropy();
          this.carShellMesh.material = new THREE.MeshPhysicalMaterial({
            map: this.canvasTexture,
            metalness: 0.85,
            roughness: 0.18,
            clearcoat: 1.0,
            clearcoatRoughness: 0.08,
            envMapIntensity: 1.5,
          });
        }

        // Init hand tracker after model is loaded
        this.handTracker.init();
        this.updateTrackingStatus(false, 'MODEL LOADED — INITIALIZING SENSORS...');
      },
      (xhr) => {
        if (xhr.total > 0) {
          const pct = Math.round((xhr.loaded / xhr.total) * 100);
          this.updateTrackingStatus(false, `LOADING 3D MODEL (${pct}%)...`);
        }
      },
      (err) => {
        console.error('Error loading GLB:', err);
        this.updateTrackingStatus(false, 'MODEL LOAD ERROR');
      }
    );
  }

  // ──────────────────────────────────────────────
  // Helper: get a scene node by name
  // ──────────────────────────────────────────────
  getNode(name) {
    return this.nodes[name] || null;
  }

  getDefault(name) {
    return this.nodeDefaults[name] || null;
  }

  // ──────────────────────────────────────────────
  // Knob Input Router
  // ──────────────────────────────────────────────
  handleKnobInput(side, delta) {
    const mode = this.interactionManager.activeMode;
    if (mode === 'CAMERA') {
      this.applyCameraDelta(side, delta);
    }
    this.interactionManager.handleKnobRotate(side, delta);
  }

  // ──────────────────────────────────────────────
  // Parameter Change Handler
  // ──────────────────────────────────────────────
  handleParamChange(mode, params) {
    switch (mode) {
      case 'CAMERA': break; // handled incrementally
      case 'CHASSIS': this.applyChassis(params); break;
      case 'PAINT': break;
      case 'CONFIG': this.applyConfig(params); break;
      case 'ARTICULATION': this.applyArticulation(params); break;
    }
  }

  // ── CAMERA (incremental) ──────────────────────
  applyCameraDelta(side, rawDelta) {
    const speed = 0.5;
    const delta = rawDelta * speed;

    if (side === 'left') {
      const deltaRad = THREE.MathUtils.degToRad(-delta);
      const offset = new THREE.Vector3().subVectors(this.camera.position, this.controls.target);
      offset.applyAxisAngle(new THREE.Vector3(0, 1, 0), deltaRad);
      this.camera.position.copy(this.controls.target).add(offset);
    } else {
      const offset = new THREE.Vector3().subVectors(this.camera.position, this.controls.target);
      const dist = offset.length();
      const newDist = THREE.MathUtils.clamp(dist + delta * 0.03, 3.0, 15.0);
      offset.normalize().multiplyScalar(newDist);
      this.camera.position.copy(this.controls.target).add(offset);
    }
    this.controls.update();
  }

  // ── CHASSIS ───────────────────────────────────
  // The model hierarchy (NOT skinned — regular scene graph parenting):
  //
  //   DEF-Body → body mesh (Car_Paint_AO_CarPaint_0)
  //   DEF-Wheel.Ft.L → wheel mesh + brake mesh (Ft.L)
  //   DEF-Wheel.Ft.R → wheel mesh + brake mesh (Ft.R)
  //   DEF-Wheel.Bk.L → wheel mesh + brake mesh (Bk.L)
  //   DEF-Wheel.Bk.R → wheel mesh + brake mesh (Bk.R)
  //
  // Suspension: Rotate DEF-Body around its X axis (pitch).
  //   The pivot is at the DEF-Body origin. Body swings while
  //   all 4 DEF-Wheel nodes stay at their rest positions → wheels
  //   stay planted on the ground.
  //
  // Steering: Rotate DEF-Wheel.Ft.L and DEF-Wheel.Ft.R around Y.
  //   This rotates the wheel mesh + brake mesh together as children.
  applyChassis(params) {
    // ── Suspension pitch (DEF-Body rotation) ──
    const pitchRad = THREE.MathUtils.degToRad(params.suspensionPitch);

    const body = this.getNode('DEF-Body');
    const bodyDef = this.getDefault('DEF-Body');
    if (body && bodyDef) {
      const pitchQ = new THREE.Quaternion().setFromAxisAngle(
        new THREE.Vector3(1, 0, 0), pitchRad
      );
      body.quaternion.copy(pitchQ).multiply(bodyDef.quaternion);
    }

    // ── Steering (DEF-Wheel.Ft.L/R rotation around Y) ──
    // Rotating the DEF-Wheel parent rotates both its wheel mesh
    // AND brake mesh children together.
    const steerRad = THREE.MathUtils.degToRad(params.steeringAngle);
    const steerQ = new THREE.Quaternion().setFromAxisAngle(
      new THREE.Vector3(0, 1, 0), steerRad
    );

    for (const name of ['DEF-Wheel.Ft.L', 'DEF-Wheel.Ft.R']) {
      const node = this.getNode(name);
      const def = this.getDefault(name);
      if (node && def) {
        // Pre-multiply: steer in parent (Car Rig) space, then rest pose
        node.quaternion.copy(steerQ).multiply(def.quaternion);
      }
    }
  }

  // ── CONFIG ────────────────────────────────────
  applyConfig(params) {
    if (!this.carShellMesh) return;

    const variantHues = [0, 190, 40, 140, 270, 340];
    const hue = variantHues[params.variantIndex % variantHues.length];

    if (params.componentIndex === 0) {
      const ctx = this.paintCtx;
      ctx.fillStyle = `hsl(${hue}, 80%, 25%)`;
      ctx.fillRect(0, 0, 2048, 2048);
      this.canvasTexture.needsUpdate = true;
    } else if (params.componentIndex === 1) {
      // Change wheel/brake material colors
      const rimColor = new THREE.Color(`hsl(${hue}, 90%, 50%)`);
      this.carModel?.traverse((c) => {
        if (c.isMesh && (c.name.includes('Wheel') || c.name.includes('tire'))) {
          if (c.material) {
            if (Array.isArray(c.material)) {
              c.material.forEach(m => m.color?.set(rimColor));
            } else {
              c.material.color?.set(rimColor);
            }
          }
        }
      });
    }
  }

  // ── ARTICULATION ──────────────────────────────
  applyArticulation(params) {
    const angleRad = THREE.MathUtils.degToRad(params.jointAngle);

    const body = this.getNode('DEF-Body');
    const bodyDef = this.getDefault('DEF-Body');

    switch (params.jointIndex) {
      case 0: // Front Left Door
      case 1: // Front Right Door
        break;
      case 2: // Hood — tilt body forward
        if (body && bodyDef) {
          const q = new THREE.Quaternion().setFromAxisAngle(
            new THREE.Vector3(1, 0, 0), -angleRad * 0.25
          );
          body.quaternion.copy(bodyDef.quaternion).multiply(q);
        }
        break;
      case 3: // Trunk — tilt body backward
        if (body && bodyDef) {
          const q = new THREE.Quaternion().setFromAxisAngle(
            new THREE.Vector3(1, 0, 0), angleRad * 0.25
          );
          body.quaternion.copy(bodyDef.quaternion).multiply(q);
        }
        break;
    }
  }

  // ──────────────────────────────────────────────
  // Pinch Paint Handler
  // ──────────────────────────────────────────────
  handlePinchPaint(event) {
    this.interactionManager.updatePinchState(event.isPinching);
    if (!event.isPinching || this.interactionManager.activeMode !== 'PAINT') return;

    this.mouse.x = (event.x / window.innerWidth) * 2 - 1;
    this.mouse.y = -(event.y / window.innerHeight) * 2 + 1;
    this.raycastAndPaint();
  }

  raycastAndPaint() {
    if (!this.carShellMesh) return;

    this.raycaster.setFromCamera(this.mouse, this.camera);
    const hits = this.raycaster.intersectObject(this.carShellMesh, true);

    if (hits.length > 0 && hits[0].uv) {
      const { x: u, y: v } = hits[0].uv;
      const px = u * 2048;
      const py = (1 - v) * 2048;

      const pp = this.interactionManager.state.PAINT;
      const r = pp.brushSize;
      const ctx = this.paintCtx;

      const grad = ctx.createRadialGradient(px, py, 0, px, py, r);
      grad.addColorStop(0, `hsla(${pp.hue}, 100%, 65%, 0.9)`);
      grad.addColorStop(0.5, `hsla(${pp.hue}, 100%, 50%, 0.6)`);
      grad.addColorStop(1, `hsla(${pp.hue}, 100%, 40%, 0)`);
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(px, py, r, 0, Math.PI * 2);
      ctx.fill();

      this.canvasTexture.needsUpdate = true;
    }
  }

  // ──────────────────────────────────────────────
  // UI Helpers
  // ──────────────────────────────────────────────
  updateTrackingStatus(active, text) {
    const el = document.getElementById('tracking-status');
    if (!el) return;
    const dot = el.querySelector('.status-dot');
    const txt = el.querySelector('.status-text');
    if (dot) dot.classList.toggle('active', active);
    if (txt) txt.textContent = text;
  }

  // ──────────────────────────────────────────────
  // Events
  // ──────────────────────────────────────────────
  bindEvents() {
    window.addEventListener('resize', () => {
      this.camera.aspect = window.innerWidth / window.innerHeight;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(window.innerWidth, window.innerHeight);
    });

    // Mouse paint fallback
    let isDown = false;
    this.renderer.domElement.addEventListener('mousedown', (e) => {
      isDown = true;
      if (this.interactionManager.activeMode === 'PAINT') {
        this.mouse.x = (e.clientX / window.innerWidth) * 2 - 1;
        this.mouse.y = -(e.clientY / window.innerHeight) * 2 + 1;
        this.raycastAndPaint();
      }
    });
    window.addEventListener('mousemove', (e) => {
      if (!isDown || this.interactionManager.activeMode !== 'PAINT') return;
      this.mouse.x = (e.clientX / window.innerWidth) * 2 - 1;
      this.mouse.y = -(e.clientY / window.innerHeight) * 2 + 1;
      this.raycastAndPaint();
    });
    window.addEventListener('mouseup', () => { isDown = false; });

    // Reset camera
    document.getElementById('btn-reset-view')?.addEventListener('click', () => {
      this.camera.position.set(5, 2.5, 6);
      this.controls.target.set(0, 0.8, 0);
      this.controls.update();
      this.interactionManager.setMode('CAMERA');
    });

    // Clear paint
    document.getElementById('btn-clear-paint')?.addEventListener('click', () => {
      this.clearPaintCanvas();
    });

    // Skeleton toggle
    document.getElementById('btn-camera-toggle')?.addEventListener('click', () => {
      this.handTracker.showSkeleton = !this.handTracker.showSkeleton;
    });

    // ── KEYBOARD CONTROLS (direct bypass for testing) ──
    // Arrow keys directly manipulate chassis in CHASSIS mode
    // This bypasses knobs entirely to verify the 3D manipulation works.
    window.addEventListener('keydown', (e) => {
      const mode = this.interactionManager.activeMode;
      const state = this.interactionManager.state;

      if (mode === 'CHASSIS') {
        let changed = false;
        switch (e.key) {
          case 'ArrowLeft':
            state.CHASSIS.steeringAngle = Math.max(-35, state.CHASSIS.steeringAngle - 2);
            changed = true;
            break;
          case 'ArrowRight':
            state.CHASSIS.steeringAngle = Math.min(35, state.CHASSIS.steeringAngle + 2);
            changed = true;
            break;
          case 'ArrowUp':
            state.CHASSIS.suspensionPitch = Math.min(15, state.CHASSIS.suspensionPitch + 1);
            changed = true;
            break;
          case 'ArrowDown':
            state.CHASSIS.suspensionPitch = Math.max(-15, state.CHASSIS.suspensionPitch - 1);
            changed = true;
            break;
        }
        if (changed) {
          e.preventDefault();
          console.log('[KEYBOARD] CHASSIS steer=', state.CHASSIS.steeringAngle, 'pitch=', state.CHASSIS.suspensionPitch);
          this.applyChassis(state.CHASSIS);
          this.interactionManager.updateHUD();
        }
      }
    });
  }

  // ──────────────────────────────────────────────
  // Animation Loop
  // ──────────────────────────────────────────────
  animate() {
    requestAnimationFrame(this.animate);
    this.controls.update();
    this.renderer.render(this.scene, this.camera);
  }
}

// Boot
window.addEventListener('DOMContentLoaded', () => {
  new CarCustomizerApp();
});
