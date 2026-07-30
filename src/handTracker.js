import mpHandsPkg from '@mediapipe/hands';
import mpCameraPkg from '@mediapipe/camera_utils';

const Hands = mpHandsPkg.Hands || mpHandsPkg.default?.Hands;
const Camera = mpCameraPkg.Camera || mpCameraPkg.default?.Camera;

const HAND_CONNECTIONS = [
  [0, 1], [1, 2], [2, 3], [3, 4],       // Thumb
  [0, 5], [5, 6], [6, 7], [7, 8],       // Index finger
  [5, 9], [9, 10], [10, 11], [11, 12],  // Middle finger
  [9, 13], [13, 14], [14, 15], [15, 16],// Ring finger
  [13, 17], [0, 17], [17, 18], [18, 19], [19, 20] // Pinky
];

export class HandTracker {
  constructor(options = {}) {
    this.videoElement = document.getElementById('webcam-video');
    this.canvasElement = document.getElementById('skeleton-canvas');
    this.ctx = this.canvasElement?.getContext('2d');

    // Callbacks
    this.onKnobRotate = options.onKnobRotate || (() => {});
    this.onModeSwipe = options.onModeSwipe || (() => {});
    this.onPinchPaint = options.onPinchPaint || (() => {});
    this.onTrackingStatus = options.onTrackingStatus || (() => {});

    // State
    this.isTracking = false;
    this.showSkeleton = true;
    this.leftKnobAngle = 0;
    this.rightKnobAngle = 0;
    this.prevLeftAngle = null;
    this.prevRightAngle = null;

    // Horizontal swipe tracking
    this.handXHistory = [];
    this.lastSwipeTime = 0;
    this.swipeCooldownMs = 600;

    // Pinch state
    this.isPinching = false;
    this.pinchThreshold = 0.055;

    // Hit-test element cached rects
    this.leftKnobRect = null;
    this.rightKnobRect = null;
    this.centerPanelRect = null;

    this.resizeCanvas();
    window.addEventListener('resize', () => {
      this.resizeCanvas();
      this.updateHitTestRects();
    });
  }

  resizeCanvas() {
    if (!this.canvasElement) return;
    this.canvasElement.width = window.innerWidth;
    this.canvasElement.height = window.innerHeight;
  }

  updateHitTestRects() {
    const leftEl = document.getElementById('left-knob-zone');
    const rightEl = document.getElementById('right-knob-zone');
    const centerEl = document.getElementById('center-selector');

    if (leftEl) this.leftKnobRect = leftEl.getBoundingClientRect();
    if (rightEl) this.rightKnobRect = rightEl.getBoundingClientRect();
    if (centerEl) this.centerPanelRect = centerEl.getBoundingClientRect();
  }

  async init() {
    this.updateHitTestRects();

    if (!Hands) {
      console.warn('MediaPipe Hands module not available, fallback to mouse mode.');
      this.onTrackingStatus(false, 'MEDIAPIPE NOT LOADED (MOUSE ACTIVE)');
      return;
    }

    try {
      this.hands = new Hands({
        locateFile: (file) => `https://cdn.jsdelivr.net/npm/@mediapipe/hands/${file}`
      });

      this.hands.setOptions({
        maxNumHands: 2,
        modelComplexity: 1,
        minDetectionConfidence: 0.5,
        minTrackingConfidence: 0.5
      });

      this.hands.onResults(this.handleResults.bind(this));

      if (navigator.mediaDevices && navigator.mediaDevices.getUserMedia) {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { width: 1280, height: 720, facingMode: 'user' }
        });
        this.videoElement.srcObject = stream;
        await this.videoElement.play();

        if (Camera) {
          this.camera = new Camera(this.videoElement, {
            onFrame: async () => {
              await this.hands.send({ image: this.videoElement });
            },
            width: 1280,
            height: 720
          });
          this.camera.start();
        } else {
          // Frame loop fallback
          const processFrame = async () => {
            if (this.videoElement.readyState >= 2) {
              await this.hands.send({ image: this.videoElement });
            }
            requestAnimationFrame(processFrame);
          };
          processFrame();
        }

        this.isTracking = true;
        this.onTrackingStatus(true, 'SPATIAL GESTURE SENSORS ONLINE (SKELETON ONLY)');
      } else {
        this.onTrackingStatus(false, 'WEBCAM UNAVAILABLE (MOUSE ACTIVE)');
      }
    } catch (err) {
      console.error('HandTracker init error:', err);
      this.onTrackingStatus(false, 'CAMERA PERMISSION DENIED (MOUSE ACTIVE)');
    }
  }

  handleResults(results) {
    if (!this.ctx) return;
    this.updateHitTestRects();

    // Clear skeleton overlay canvas (No camera video shown as requested)
    this.ctx.clearRect(0, 0, this.canvasElement.width, this.canvasElement.height);

    if (!results.multiHandLandmarks || results.multiHandLandmarks.length === 0) {
      this.prevLeftAngle = null;
      this.prevRightAngle = null;
      if (this.isPinching) {
        this.isPinching = false;
        this.onPinchPaint({ x: 0, y: 0, isPinching: false });
      }
      return;
    }

    const width = this.canvasElement.width;
    const height = this.canvasElement.height;

    // Process each detected hand
    for (let h = 0; h < results.multiHandLandmarks.length; h++) {
      const landmarks = results.multiHandLandmarks[h];

      // Draw skeleton on canvas
      if (this.showSkeleton) {
        this.drawHandSkeleton(landmarks, width, height);
      }

      // Process spatial hit testing & gestures
      this.processGestures(landmarks, width, height);
    }
  }

  drawHandSkeleton(landmarks, width, height) {
    const ctx = this.ctx;

    // Convert landmark points to mirrored screen pixel coordinates
    const points = landmarks.map(lm => ({
      x: (1 - lm.x) * width,
      y: lm.y * height,
      z: lm.z
    }));

    // Draw connection lines
    ctx.lineWidth = 3;
    ctx.strokeStyle = 'rgba(0, 240, 255, 0.7)';
    ctx.shadowColor = '#00f0ff';
    ctx.shadowBlur = 10;

    for (const [i, j] of HAND_CONNECTIONS) {
      const p1 = points[i];
      const p2 = points[j];
      ctx.beginPath();
      ctx.moveTo(p1.x, p1.y);
      ctx.lineTo(p2.x, p2.y);
      ctx.stroke();
    }

    // Draw key joint nodes
    for (let i = 0; i < points.length; i++) {
      const p = points[i];
      ctx.beginPath();
      ctx.arc(p.x, p.y, i === 8 || i === 4 ? 7 : 4, 0, Math.PI * 2);

      if (i === 8) {
        // Index Finger Tip (Pencil tip / Cursor)
        ctx.fillStyle = '#ff007f';
        ctx.shadowColor = '#ff007f';
        ctx.shadowBlur = 15;
      } else if (i === 4) {
        // Thumb Tip
        ctx.fillStyle = '#ffaa00';
        ctx.shadowColor = '#ffaa00';
        ctx.shadowBlur = 12;
      } else {
        ctx.fillStyle = '#00f0ff';
        ctx.shadowColor = '#00f0ff';
        ctx.shadowBlur = 6;
      }

      ctx.fill();
    }

    // Reset shadow blur
    ctx.shadowBlur = 0;

    // Draw index cursor crosshair
    const indexTip = points[8];
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.8)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(indexTip.x, indexTip.y, 14, 0, Math.PI * 2);
    ctx.moveTo(indexTip.x - 20, indexTip.y);
    ctx.lineTo(indexTip.x + 20, indexTip.y);
    ctx.moveTo(indexTip.x, indexTip.y - 20);
    ctx.lineTo(indexTip.x, indexTip.y + 20);
    ctx.stroke();
  }

  processGestures(landmarks, width, height) {
    // Landmark 8 = Index tip, Landmark 4 = Thumb tip, Landmark 0 = Wrist
    const indexTip = { x: (1 - landmarks[8].x) * width, y: landmarks[8].y * height };
    const thumbTip = { x: (1 - landmarks[4].x) * width, y: landmarks[4].y * height };
    const wrist = { x: (1 - landmarks[0].x) * width, y: landmarks[0].y * height };

    // 1. PINCH DETECTION ("Pencil Grab" Index + Thumb)
    const dx = landmarks[8].x - landmarks[4].x;
    const dy = landmarks[8].y - landmarks[4].y;
    const dz = (landmarks[8].z || 0) - (landmarks[4].z || 0);
    const pinchDist = Math.sqrt(dx * dx + dy * dy + dz * dz);

    const isPinchingNow = pinchDist < this.pinchThreshold;
    this.isPinching = isPinchingNow;

    // Draw pinch indicator line on skeleton
    if (isPinchingNow && this.ctx) {
      this.ctx.beginPath();
      this.ctx.moveTo(indexTip.x, indexTip.y);
      this.ctx.lineTo(thumbTip.x, thumbTip.y);
      this.ctx.lineWidth = 6;
      this.ctx.strokeStyle = '#ff007f';
      this.ctx.shadowColor = '#ff007f';
      this.ctx.shadowBlur = 20;
      this.ctx.stroke();
      this.ctx.shadowBlur = 0;
    }

    // Broadcast pinch painting event
    this.onPinchPaint({
      x: indexTip.x,
      y: indexTip.y,
      isPinching: isPinchingNow
    });

    // 2. LEFT KNOB HIT TEST & ROTATION CONTROL
    if (this.leftKnobRect && this.isInsideRect(indexTip, this.leftKnobRect)) {
      const knobCenter = {
        x: this.leftKnobRect.left + this.leftKnobRect.width / 2,
        y: this.leftKnobRect.top + this.leftKnobRect.height / 2
      };
      const angleRad = Math.atan2(indexTip.y - knobCenter.y, indexTip.x - knobCenter.x);
      const angleDeg = angleRad * (180 / Math.PI);

      if (this.prevLeftAngle !== null) {
        let delta = angleDeg - this.prevLeftAngle;
        if (delta > 180) delta -= 360;
        if (delta < -180) delta += 360;
        this.onKnobRotate('left', delta);
      }
      this.prevLeftAngle = angleDeg;
    } else {
      this.prevLeftAngle = null;
    }

    // 3. RIGHT KNOB HIT TEST & ROTATION CONTROL
    if (this.rightKnobRect && this.isInsideRect(indexTip, this.rightKnobRect)) {
      const knobCenter = {
        x: this.rightKnobRect.left + this.rightKnobRect.width / 2,
        y: this.rightKnobRect.top + this.rightKnobRect.height / 2
      };
      const angleRad = Math.atan2(indexTip.y - knobCenter.y, indexTip.x - knobCenter.x);
      const angleDeg = angleRad * (180 / Math.PI);

      if (this.prevRightAngle !== null) {
        let delta = angleDeg - this.prevRightAngle;
        if (delta > 180) delta -= 360;
        if (delta < -180) delta += 360;
        this.onKnobRotate('right', delta);
      }
      this.prevRightAngle = angleDeg;
    } else {
      this.prevRightAngle = null;
    }

    // 4. CENTER SELECTOR SWIPE GESTURE CONTROL
    if (this.centerPanelRect && this.isInsideRect(wrist, this.centerPanelRect)) {
      const now = Date.now();
      this.handXHistory.push({ x: wrist.x, time: now });

      // Keep recent 250ms history
      this.handXHistory = this.handXHistory.filter(item => now - item.time < 250);

      if (this.handXHistory.length >= 3 && now - this.lastSwipeTime > this.swipeCooldownMs) {
        const first = this.handXHistory[0];
        const last = this.handXHistory[this.handXHistory.length - 1];
        const deltaX = last.x - first.x;
        const timeDiff = (last.time - first.time) / 1000;

        if (timeDiff > 0.05) {
          const velocity = deltaX / timeDiff; // pixels per second
          if (velocity > 400) {
            this.onModeSwipe('right');
            this.lastSwipeTime = now;
            this.handXHistory = [];
          } else if (velocity < -400) {
            this.onModeSwipe('left');
            this.lastSwipeTime = now;
            this.handXHistory = [];
          }
        }
      }
    }
  }

  isInsideRect(point, rect) {
    return (
      point.x >= rect.left &&
      point.x <= rect.right &&
      point.y >= rect.top &&
      point.y <= rect.bottom
    );
  }
}
