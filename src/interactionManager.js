export class InteractionManager {
  constructor(options = {}) {
    this.onParamChange = options.onParamChange || (() => {});

    // Available Modes
    this.modes = ['CAMERA', 'CHASSIS', 'PAINT', 'CONFIG', 'ARTICULATION'];
    this.currentModeIndex = 0;

    // Component and Joint Lists
    this.configComponents = ['Body Paint Base', 'Wheel Rims', 'Brake Calipers', 'Window Tint'];
    this.articulationJoints = ['Front Left Door', 'Front Right Door', 'Engine Hood', 'Trunk'];

    // Mode Parameter State
    this.state = {
      CAMERA: {
        azimuthAngle: 45,    // 0 to 360 degrees
        zoomDistance: 5.5    // 3.0 to 12.0 meters
      },
      CHASSIS: {
        suspensionPitch: 0,  // -15 to +15 degrees (body pitch rotation)
        steeringAngle: 0     // -35 to +35 degrees
      },
      PAINT: {
        hue: 190,            // 0 to 360 degrees
        brushSize: 24        // 6 to 80 pixels
      },
      CONFIG: {
        componentIndex: 0,   // Index in configComponents
        variantIndex: 0      // Preset index 0 to 5
      },
      ARTICULATION: {
        jointIndex: 0,       // Index in articulationJoints
        jointAngle: 0        // 0 to 90 degrees
      }
    };

    // Dial visual rotation angles (accumulated degrees)
    this.leftDialRotation = 0;
    this.rightDialRotation = 0;

    // UI Element Cache
    this.leftKnobDial = document.getElementById('left-knob-dial');
    this.rightKnobDial = document.getElementById('right-knob-dial');
    this.leftKnobLabel = document.getElementById('left-knob-label');
    this.rightKnobLabel = document.getElementById('right-knob-label');
    this.leftKnobValue = document.getElementById('left-knob-value');
    this.rightKnobValue = document.getElementById('right-knob-value');

    this.modeBadge = document.getElementById('mode-badge');
    this.paramLeftName = document.getElementById('param-left-name');
    this.paramLeftVal = document.getElementById('param-left-val');
    this.paramRightName = document.getElementById('param-right-name');
    this.paramRightVal = document.getElementById('param-right-val');
    this.paintToolbar = document.getElementById('paint-toolbar');
    this.hueSwatch = document.getElementById('hue-swatch');
    this.pinchIndicator = document.getElementById('pinch-indicator');
    this.pinchText = document.getElementById('pinch-text');

    this.bindUIEvents();
    this.updateHUD();
  }

  get activeMode() {
    return this.modes[this.currentModeIndex];
  }

  setMode(modeName) {
    const idx = this.modes.indexOf(modeName);
    if (idx !== -1) {
      this.currentModeIndex = idx;
      this.updateHUD();
      this.onParamChange(this.activeMode, this.state[this.activeMode]);
    }
  }

  cycleMode(direction = 'right') {
    if (direction === 'right') {
      this.currentModeIndex = (this.currentModeIndex + 1) % this.modes.length;
    } else {
      this.currentModeIndex = (this.currentModeIndex - 1 + this.modes.length) % this.modes.length;
    }
    this.updateHUD();
    this.onParamChange(this.activeMode, this.state[this.activeMode]);
  }

  handleKnobRotate(knobSide, deltaDegrees) {
    const mode = this.activeMode;
    const params = this.state[mode];

    // Sensitivity factor
    const speed = 0.5;
    const delta = deltaDegrees * speed;

    if (knobSide === 'left') {
      this.leftDialRotation += deltaDegrees;

      switch (mode) {
        case 'CAMERA':
          params.azimuthAngle = (params.azimuthAngle + delta + 360) % 360;
          break;
        case 'CHASSIS':
          params.suspensionPitch = Math.max(-15, Math.min(15, params.suspensionPitch + delta * 0.15));
          break;
        case 'PAINT':
          params.hue = (params.hue + delta + 360) % 360;
          break;
        case 'CONFIG':
          if (Math.abs(deltaDegrees) > 8) {
            const step = deltaDegrees > 0 ? 1 : -1;
            params.componentIndex = (params.componentIndex + step + this.configComponents.length) % this.configComponents.length;
          }
          break;
        case 'ARTICULATION':
          if (Math.abs(deltaDegrees) > 8) {
            const step = deltaDegrees > 0 ? 1 : -1;
            params.jointIndex = (params.jointIndex + step + this.articulationJoints.length) % this.articulationJoints.length;
            params.jointAngle = 0; // Reset angle when joint changes
          }
          break;
      }
    } else if (knobSide === 'right') {
      this.rightDialRotation += deltaDegrees;

      switch (mode) {
        case 'CAMERA':
          params.zoomDistance = Math.max(3.5, Math.min(12.0, params.zoomDistance + delta * 0.02));
          break;
        case 'CHASSIS':
          params.steeringAngle = Math.max(-35, Math.min(35, params.steeringAngle + delta * 0.4));
          break;
        case 'PAINT':
          params.brushSize = Math.max(6, Math.min(80, params.brushSize + delta * 0.3));
          break;
        case 'CONFIG':
          if (Math.abs(deltaDegrees) > 8) {
            const step = deltaDegrees > 0 ? 1 : -1;
            params.variantIndex = (params.variantIndex + step + 6) % 6;
          }
          break;
        case 'ARTICULATION':
          params.jointAngle = Math.max(0, Math.min(90, params.jointAngle + delta * 0.5));
          break;
      }
    }

    this.updateHUD();
    this.onParamChange(mode, params);
  }

  updatePinchState(isPinching) {
    if (this.pinchIndicator) {
      if (isPinching) {
        this.pinchIndicator.classList.add('pinching');
        if (this.pinchText) this.pinchText.textContent = 'PENCIL GRAB PINCH ACTIVE (PAINTING)';
      } else {
        this.pinchIndicator.classList.remove('pinching');
        if (this.pinchText) this.pinchText.textContent = 'PENCIL GRAB PINCH INACTIVE';
      }
    }
  }

  updateHUD() {
    const mode = this.activeMode;
    const params = this.state[mode];

    // Update Mode Tabs
    document.querySelectorAll('.mode-tab').forEach(tab => {
      tab.classList.toggle('active', tab.dataset.mode === mode);
    });

    if (this.modeBadge) this.modeBadge.textContent = `MODE: ${mode}`;

    // Update Dial Visual Transforms
    if (this.leftKnobDial) {
      this.leftKnobDial.style.transform = `rotate(${this.leftDialRotation}deg)`;
    }
    if (this.rightKnobDial) {
      this.rightKnobDial.style.transform = `rotate(${this.rightDialRotation}deg)`;
    }

    // Toggle Paint Toolbar visibility
    if (this.paintToolbar) {
      this.paintToolbar.classList.toggle('hidden', mode !== 'PAINT');
    }

    // Mode-specific labels and values
    switch (mode) {
      case 'CAMERA':
        if (this.leftKnobLabel) this.leftKnobLabel.textContent = 'AZIMUTH ANGLE';
        if (this.leftKnobValue) this.leftKnobValue.textContent = `${Math.round(params.azimuthAngle)}°`;
        if (this.rightKnobLabel) this.rightKnobLabel.textContent = 'ZOOM DISTANCE';
        if (this.rightKnobValue) this.rightKnobValue.textContent = `${params.zoomDistance.toFixed(1)}m`;

        if (this.paramLeftName) this.paramLeftName.textContent = 'ORBIT AZIMUTH:';
        if (this.paramLeftVal) this.paramLeftVal.textContent = `${Math.round(params.azimuthAngle)}°`;
        if (this.paramRightName) this.paramRightName.textContent = 'ZOOM DISTANCE:';
        if (this.paramRightVal) this.paramRightVal.textContent = `${params.zoomDistance.toFixed(1)}m`;
        break;

      case 'CHASSIS':
        if (this.leftKnobLabel) this.leftKnobLabel.textContent = 'SUSPENSION';
        if (this.leftKnobValue) this.leftKnobValue.textContent = `${params.suspensionPitch >= 0 ? '+' : ''}${params.suspensionPitch.toFixed(1)}°`;
        if (this.rightKnobLabel) this.rightKnobLabel.textContent = 'STEERING';
        if (this.rightKnobValue) this.rightKnobValue.textContent = `${Math.round(params.steeringAngle)}°`;

        if (this.paramLeftName) this.paramLeftName.textContent = 'BODY PITCH:';
        if (this.paramLeftVal) this.paramLeftVal.textContent = `${params.suspensionPitch.toFixed(1)}°`;
        if (this.paramRightName) this.paramRightName.textContent = 'FRONT STEER:';
        if (this.paramRightVal) this.paramRightVal.textContent = `${Math.round(params.steeringAngle)}°`;
        break;

      case 'PAINT':
        if (this.leftKnobLabel) this.leftKnobLabel.textContent = 'BRUSH HUE';
        if (this.leftKnobValue) this.leftKnobValue.textContent = `${Math.round(params.hue)}°`;
        if (this.rightKnobLabel) this.rightKnobLabel.textContent = 'BRUSH SIZE';
        if (this.rightKnobValue) this.rightKnobValue.textContent = `${Math.round(params.brushSize)}px`;

        if (this.paramLeftName) this.paramLeftName.textContent = 'PAINT COLOR HUE:';
        if (this.paramLeftVal) this.paramLeftVal.textContent = `${Math.round(params.hue)}°`;
        if (this.paramRightName) this.paramRightName.textContent = 'STROKE WIDTH:';
        if (this.paramRightVal) this.paramRightVal.textContent = `${Math.round(params.brushSize)} px`;

        if (this.hueSwatch) {
          this.hueSwatch.style.backgroundColor = `hsl(${params.hue}, 100%, 50%)`;
          this.hueSwatch.style.shadowColor = `hsl(${params.hue}, 100%, 50%)`;
        }
        break;

      case 'CONFIG':
        const compName = this.configComponents[params.componentIndex];
        if (this.leftKnobLabel) this.leftKnobLabel.textContent = 'SELECT PART';
        if (this.leftKnobValue) this.leftKnobValue.textContent = `P${params.componentIndex + 1}`;
        if (this.rightKnobLabel) this.rightKnobLabel.textContent = 'COLOR VARIANT';
        if (this.rightKnobValue) this.rightKnobValue.textContent = `V${params.variantIndex + 1}`;

        if (this.paramLeftName) this.paramLeftName.textContent = 'ACTIVE COMPONENT:';
        if (this.paramLeftVal) this.paramLeftVal.textContent = compName;
        if (this.paramRightName) this.paramRightName.textContent = 'STYLE VARIANT:';
        if (this.paramRightVal) this.paramRightVal.textContent = `VARIANT ${params.variantIndex + 1}`;
        break;

      case 'ARTICULATION':
        const jointName = this.articulationJoints[params.jointIndex];
        if (this.leftKnobLabel) this.leftKnobLabel.textContent = 'SELECT JOINT';
        if (this.leftKnobValue) this.leftKnobValue.textContent = `J${params.jointIndex + 1}`;
        if (this.rightKnobLabel) this.rightKnobLabel.textContent = 'OPEN ANGLE';
        if (this.rightKnobValue) this.rightKnobValue.textContent = `${Math.round(params.jointAngle)}°`;

        if (this.paramLeftName) this.paramLeftName.textContent = 'TARGET JOINT:';
        if (this.paramLeftVal) this.paramLeftVal.textContent = jointName;
        if (this.paramRightName) this.paramRightName.textContent = 'OPEN/CLOSE:';
        if (this.paramRightVal) this.paramRightVal.textContent = `${Math.round(params.jointAngle)}°`;
        break;
    }
  }

  bindUIEvents() {
    // Mode tab click event listeners
    document.querySelectorAll('.mode-tab').forEach(tab => {
      tab.addEventListener('click', (e) => {
        const mode = e.currentTarget.dataset.mode;
        this.setMode(mode);
      });
    });

    // Color Swatch Preset click listener
    document.querySelectorAll('.color-preset').forEach(btn => {
      btn.addEventListener('click', (e) => {
        const hue = parseFloat(e.currentTarget.dataset.hue);
        this.state.PAINT.hue = hue;
        this.setMode('PAINT');
      });
    });

    // Mouse Drag Knob Control Setup
    this.setupMouseKnobDrag(this.leftKnobDial, 'left');
    this.setupMouseKnobDrag(this.rightKnobDial, 'right');
  }

  setupMouseKnobDrag(knobElem, side) {
    if (!knobElem) return;

    let isDragging = false;
    let prevAngle = 0;

    const getAngle = (e) => {
      const rect = knobElem.getBoundingClientRect();
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      return Math.atan2(e.clientY - cy, e.clientX - cx) * (180 / Math.PI);
    };

    knobElem.addEventListener('mousedown', (e) => {
      isDragging = true;
      prevAngle = getAngle(e);
      e.preventDefault();
    });

    window.addEventListener('mousemove', (e) => {
      if (!isDragging) return;
      const currentAngle = getAngle(e);
      let delta = currentAngle - prevAngle;
      if (delta > 180) delta -= 360;
      if (delta < -180) delta += 360;

      this.handleKnobRotate(side, delta * 1.5);
      prevAngle = currentAngle;
    });

    window.addEventListener('mouseup', () => {
      isDragging = false;
    });
  }
}
