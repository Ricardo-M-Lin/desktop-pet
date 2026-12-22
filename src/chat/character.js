"use strict";

// 视频通话的半身 V2 分层模型。
(function () {
  const MANIFEST_URLS = [
    "eri://asset/eri_call_bust_v2/eri-layer-manifest.json",
    "./assets/live2d/eri_call_bust_v2/eri-layer-manifest.json",
  ];
  const IMAGE_TIMEOUT_MS = 9000;

  // 时间（秒）、低头、眼睛向下、视线回正、横摆、歪头角度、靠近、笑意。
  const REST_POSE = [0, 0, 0, 0, 0, 0, 0];
  const REACTION_FRAMES = {
    greet: [
      [0.16, 0, -0.85, 0],
      [0.36, -0.73, -0.7, 0],
      [0.68, -0.52, -0.55, 0],
      [1.05, 0, 0, 0],
    ],
    nod: [
      [0.24, 1.35, 0.24, 0.22],
      [0.31, 1.23, 0.16, 0.18],
      [0.64, 0, 0, 0],
    ],
    attention: [
      [0.08, 0, 0, 0],
      [0.30, -0.24, -0.14, 1],
      [0.95, -0.24, -0.14, 1],
      [1.26, 0, 0, 0],
    ],
    tilt: [
      [0.14, 0, -0.08, 0.24, 0.1],
      [0.46, 0.12, -0.12, 0.58, 0.34, 7.1, 0.1],
      [1.08, 0.14, 0, 0.58, 0.33, 6.5, 0.1],
      [1.56, 0, 0, 0],
    ],
    shake: [
      [0.2, 0.05, 0, 0.55, -0.88, -2.5],
      [0.44, 0.03, 0, 0.55, 0.85, 2.3],
      [0.68, 0.02, 0, 0.45, -0.48, -1.5],
      [1.00, 0, 0, 0],
    ],
    smile: [
      [0.22, -0.17, -0.08, 0.35, 0, -0.7, 0, 0.45],
      [0.49, -0.23, -0.1, 0.55, 0.03, -1.4, 0.14, 1],
      [1.24, -0.20, -0.08, 0.42, 0.04, -1.2, 0.09, 0.9],
      [1.72, 0, 0, 0],
    ],
    lean: [
      [0.18, -0.12, -0.14, 0.42],
      [0.57, -0.45, -0.15, 0.92, 0.14, 1.75, 1],
      [1.14, -0.36, -0.07, 0.92, 0.13, 1.55, 0.90],
      [1.72, 0, 0, 0],
    ],
    bow: [
      [0.21, 0.18, 0.70, 0.55],
      [0.53, 1.42, 0.78, 0.85, 0, -0.95, -0.18, 0.25],
      [0.81, 1.28, 0.36, 0.78, 0, -0.83, -0.14, 0.38],
      [1.25, 0, 0, 0],
    ],
    think: [
      [0.18, 0, 0.60, 0.18, -0.10],
      [0.49, 0.58, 0.68, 0.47, -0.34, -3.15],
      [1.22, 0.46, 0.54, 0.39, -0.28, -2.75],
      [1.86, 0, 0, 0],
    ],
  };

  const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
  const mix = (from, to, amount) => from + (to - from) * amount;
  const ease = (value) => {
    const t = clamp(value, 0, 1);
    return t * t * (3 - 2 * t);
  };
  const percent = (value) => `${value.toFixed(3)}%`;

  function decodeImage(url) {
    return new Promise((resolve, reject) => {
      const image = new Image();
      image.className = "rig-layer";
      image.alt = "";
      image.draggable = false;
      image.decoding = "async";
      let settled = false;
      const timer = setTimeout(() => {
        if (settled) return;
        settled = true;
        image.onload = null;
        image.onerror = null;
        reject(new Error("image timeout: " + url));
      }, IMAGE_TIMEOUT_MS);
      const finish = async () => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        try {
          if (typeof image.decode === "function") await image.decode();
        } catch {}
        resolve(image);
      };
      image.onload = finish;
      image.onerror = () => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        reject(new Error("image failed: " + url));
      };
      image.src = url;
    });
  }

  async function fetchManifest(urls) {
    for (const url of urls) {
      try {
        const response = await fetch(url, { cache: "no-store" });
        if (!response.ok) continue;
        const data = await response.json();
        if (!data || !Array.isArray(data.layers) || data.layers.length === 0) continue;
        return { data, base: response.url || url };
      } catch {}
    }
    return null;
  }

  class EriCharacter {
    constructor(options) {
      this.rig = options.rig;
      this.rigBody = options.rigBody;
      this.rigHead = options.rigHead;
      this.mouthEl = options.mouthOverlay;
      this.smileEl = options.smileOverlay;
      this.lidLeft = options.lidLeft;
      this.lidRight = options.lidRight;
      this.manifest = null;
      this.manifestBase = "";
      this.initialized = false;
      this.destroyed = false;
      this.layerFailures = [];

      this.look = { x: 0, y: 0, roll: 0 };
      this.gaze = { x: 0, y: 0 };
      this.targetLook = { x: 0, y: 0, roll: 0 };
      this.lookSource = "mouse";
      this.lastLookAt = 0;
      this.reaction = null;
      this.reactionPose = REST_POSE;
      this.phase = "idle";
      this.phaseSince = 0;
      this.thinkingPosePlayed = false;
      this.mouth = 0;
      this.mouthTarget = 0;
      this.time = 0;
      this.lastTimestamp = 0;

      this.eyes = [];
      this.parallaxLayers = [];
      this.motion = { bodyTurn: 0 };
      this.backHair = null;
      this.hairPaint = null;
      this.lastHeadPose = null;
      this.torso = null;
      this.sleeves = [];
      this.closedMouthEl = null;

      this.blink = { active: false, elapsed: 0, duration: 0.2, nextAt: 1.55 + Math.random() * 1.15, followUp: false };
      this.blinkHold = false;

      this.reducedMotion =
        typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;

      this._loop = this._loop.bind(this);
      this._raf = requestAnimationFrame(this._loop);
    }

    /* ------------------------------------------------------------------ */
    /* 启动                                                                */
    /* ------------------------------------------------------------------ */

    async start() {
      const manifest = await fetchManifest(MANIFEST_URLS);
      if (!manifest) throw new Error("缺少半身 V2 模型清单");
      this.manifest = manifest.data;
      this.manifestBase = manifest.base;
      this.features = manifest.data.features || {};
      if (!(await this._buildLayeredRig())) throw new Error("半身 V2 的角色图层不完整");
      if (this.destroyed) return;
      this._applyCanvasLayout();
      this.rig.classList.remove("hidden");
      document.documentElement.dataset.characterMode = "layered";
    }

    _applyCanvasLayout() {
      const canvas = (this.manifest && this.manifest.canvas) || { width: 846, height: 580 };
      document.documentElement.dataset.rigCanvas = `${canvas.width}x${canvas.height}`;
      document.documentElement.style.setProperty("--rig-aspect", `${canvas.width} / ${canvas.height}`);
    }

    async _buildLayeredRig() {
      const manifest = this.manifest;
      const headPivot = manifest.headPivot || [0.5, 0.5];
      this.headPivot = headPivot;
      this.rigHead.style.transformOrigin = `${(headPivot[0] * 100).toFixed(2)}% ${(headPivot[1] * 100).toFixed(2)}%`;
      const eyes = {
        left: this._makeEye("left", this.lidLeft, 145),
        right: this._makeEye("right", this.lidRight, 155),
      };
      this.eyes = [eyes.left, eyes.right];

      for (const layer of manifest.layers) {
        const url = new URL(layer.file, this.manifestBase).toString();
        let image;
        try {
          image = await decodeImage(url);
        } catch (error) {
          this.layerFailures.push(layer.file);
          continue;
        }
        image.dataset.layerId = layer.id || "";
        image.dataset.role = layer.role || layer.id || "";
        image.style.zIndex = String(layer.z == null ? 0 : layer.z);
        const pivot = Array.isArray(layer.pivot) ? layer.pivot : headPivot;
        image.style.transformOrigin = `${(pivot[0] * 100).toFixed(2)}% ${(pivot[1] * 100).toFixed(2)}%`;
        const eyeLayer = /^(eye_white|eye|eyelash)_(left|right)$/.exec(layer.role);
        if (eyeLayer) {
          const [, part, side] = eyeLayer;
          const eye = eyes[side];
          (part === "eyelash" ? eye.group : eye.surface).appendChild(image);
          eye[part] = image;
          continue;
        }

        // 后发跟随头部运动，绘制时放在肩、袖和颈部下方。
        const target = layer.group === "body" || layer.role === "back_hair" ? this.rigBody : this.rigHead;
        target.appendChild(image);
        switch (layer.role) {
          case "back_hair":
            this.backHair = image;
            image.style.transformOrigin = this.rigHead.style.transformOrigin;
            this._prepareBackHair(image);
            break;
          case "body":
            this.torso = image;
            image.style.transformOrigin = "50% 88%";
            break;
          case "sleeves":
            this.sleeves.push(image);
            image.style.transformOrigin = `${layer.bbox?.[0] < manifest.canvas.width / 2 ? 37 : 63}% 61%`;
            break;
          case "mouth":
            this.closedMouthEl = image;
            this.parallaxLayers.push(image);
            break;
          case "nose":
          case "eyebrow":
            this.parallaxLayers.push(image);
            break;
        }
      }

      const roles = new Set(Array.from(this.rig.querySelectorAll(".rig-layer")).map((el) => el.dataset.role));
      const requiredRoles = Array.isArray(manifest.requiredRoles)
        ? manifest.requiredRoles
        : ["body", "face"];
      this.initialized = requiredRoles.every((role) => roles.has(role)) &&
        this.eyes.every((eye) => eye.eye && eye.eye_white && eye.eyelash);
      if (!this.initialized) return false;

      this._applyOverlayGeometry();
      return true;
    }

    _prepareBackHair(image) {
      const { width, height } = this.manifest.canvas;
      const canvas = document.createElement("canvas");
      canvas.className = "rig-back-hair";
      canvas.width = width;
      canvas.height = height;
      canvas.style.zIndex = image.style.zIndex;
      const ctx = canvas.getContext("2d");
      const pattern = ctx?.createPattern(image, "no-repeat");
      if (!pattern) return;

      // 头顶、结带和脸旁的头发完全跟头。肩膀以下逐渐减弱，画布底边保持平齐。
      const shoulder = Math.round(height * 0.65);
      const waist = Math.round(height * 0.985);
      const bands = [{ y: 0, h: shoulder, weight: 1 }];
      for (let y = shoulder; y < waist; y++) {
        bands.push({ y, h: 1, weight: 1 - ease((y + 0.5 - shoulder) / (waist - shoulder)) });
      }
      bands.push({ y: waist, h: height - waist, weight: 0 });
      ctx.fillStyle = pattern;
      ctx.fillRect(0, 0, width, height);
      this.hairPaint = { ctx, pattern, bands, matrix: new DOMMatrix() };
      image.after(canvas);
      image.hidden = true;
    }

    _applyHeadPose(x, y, roll, yaw, pitch, scaleY) {
      // 静止和极慢的呼吸期间，前后两面一起复用上一帧，避免反复重画同一张纹理。
      const last = this.lastHeadPose;
      if (last && Math.abs(x - last.x) < 0.01 && Math.abs(y - last.y) < 0.01 &&
          Math.abs(roll - last.roll) < 0.012 && Math.abs(yaw - last.yaw) < 0.035 &&
          Math.abs(pitch - last.pitch) < 0.035 && Math.abs(scaleY - last.scaleY) < 0.0002) return;
      this.lastHeadPose = { x, y, roll, yaw, pitch, scaleY };
      // 正面和背面的纹理使用同一个正交投影。平移用百分比，缩放窗口时仍落在同一像素位置。
      const plane = new DOMMatrix().rotateSelf(0, 0, roll).rotateSelf(0, yaw, 0)
        .rotateSelf(pitch, 0, 0).scaleSelf(1, scaleY);
      const { a, b, c, d } = plane;
      const transform = `translate(${percent(x)}, ${percent(y)}) matrix(${a}, ${b}, ${c}, ${d}, 0, 0)`;
      this.rigHead.style.transform = transform;
      if (!this.hairPaint) {
        if (this.backHair) this.backHair.style.transform = transform;
        return;
      }

      const { width, height } = this.manifest.canvas;
      const [px, py] = this.headPivot;
      const tx = width * x / 100 + (1 - a) * px * width - c * py * height;
      const ty = height * y / 100 - b * px * width + (1 - d) * py * height;
      const { ctx, pattern, bands, matrix } = this.hairPaint;
      ctx.clearRect(0, 0, width, height);
      // 在目标画布的整数行内采样同一张纹理，透明发丝不会在分段处重叠或留下空隙。
      for (const { y: top, h, weight } of bands) {
        matrix.a = mix(1, a, weight);
        matrix.b = b * weight;
        matrix.c = c * weight;
        matrix.d = mix(1, d, weight);
        matrix.e = tx * weight;
        matrix.f = ty * weight;
        pattern.setTransform(matrix);
        ctx.fillRect(0, top, width, h);
      }
    }

    _makeEye(side, lid, order) {
      const { aperture, pivot } = this.manifest.eyes[side];
      const { width, height } = this.manifest.canvas;
      const { x, upper, lower, closed } = aperture;
      const group = document.createElement("div");
      group.className = "rig-eye";
      group.dataset.eye = side;
      group.style.zIndex = String(order);
      group.style.transformOrigin = `${percent(pivot[0] * 100)} ${percent(pivot[1] * 100)}`;
      const surface = document.createElement("div");
      surface.className = "rig-eye-surface";
      group.append(surface, lid);
      this.rigHead.append(group);
      const center = Math.floor(x.length / 2);
      return {
        group, surface, lid,
        x: x.map((point) => percent(point / width * 100)),
        upper, lower, closed, height,
        lashCenter: upper[center] - pivot[1] * height,
        lashTravel: closed[center] - upper[center],
        lastOpen: null,
      };
    }

    _applyOverlayGeometry() {
      const eyes = (this.manifest && this.manifest.eyes) || {};
      const place = (element, box) => {
        if (!element || !box) return;
        element.style.left = `${(box.left * 100).toFixed(3)}%`;
        element.style.top = `${(box.top * 100).toFixed(3)}%`;
        element.style.width = `${(box.width * 100).toFixed(3)}%`;
        element.style.height = `${(box.height * 100).toFixed(3)}%`;
      };
      place(this.lidLeft, eyes.left && eyes.left.lid);
      place(this.lidRight, eyes.right && eyes.right.lid);

      const openImage = this.manifest && this.manifest.mouth && this.manifest.mouth.openImage;
      if (openImage) this.mouthEl.style.backgroundImage = 'url("' + new URL(openImage, this.manifestBase).toString() + '")';

      const mouth = (this.manifest && this.manifest.mouth && this.manifest.mouth.open) || null;
      if (mouth) {
        this.mouthEl.style.left = `${(mouth.left * 100).toFixed(3)}%`;
        this.mouthEl.style.top = `${(mouth.top * 100).toFixed(3)}%`;
        this.mouthEl.style.width = `${(mouth.width * 100).toFixed(3)}%`;
        this.mouthEl.style.height = `${(mouth.height * 100).toFixed(3)}%`;
        place(this.smileEl, {
          left: mouth.left,
          top: mouth.top - mouth.height * 0.06,
          width: mouth.width * 0.87,
          height: mouth.height * 0.35,
        });
      }
    }

    /* ------------------------------------------------------------------ */
    /* 对外接口                                                            */
    /* ------------------------------------------------------------------ */

    setLook(x, y, roll = 0, source = "mouse") {
      this.targetLook.x = clamp(Number(x) || 0, -1, 1);
      this.targetLook.y = clamp(Number(y) || 0, -1, 1);
      this.targetLook.roll = clamp(Number(roll) || 0, -1, 1);
      this.lookSource = source === "camera" ? "camera" : "mouse";
      this.lastLookAt = this.time;
    }

    setMouth(level) {
      this.mouthTarget = clamp(Number(level) || 0, 0, 1);
    }

    supportsReactions() {
      return !this.destroyed && !this.reducedMotion && this.initialized;
    }

    playReaction(name) {
      if (!this.supportsReactions()) return false;
      if (name === "greet" && this.reaction) return false;
      if (!Object.hasOwn(REACTION_FRAMES, name)) return false;
      this.reaction = {
        name,
        startedAt: this.time,
        frames: [[0, ...this.reactionPose], ...REACTION_FRAMES[name]],
      };
      return true;
    }

    setConversationPhase(phase) {
      if (phase === this.phase) return;
      this.phase = phase;
      this.phaseSince = this.time;
      this.thinkingPosePlayed = false;
      if (phase !== "thinking" && this.reaction?.name === "think") {
        this.reaction = {
          name: "think",
          startedAt: this.time,
          frames: [[0, ...this.reactionPose], [0.24, ...REST_POSE]],
        };
      }
    }

    forceBlink(progress) {
      if (this.features && this.features.blink === false) return;
      this.blink.active = true;
      this.blink.followUp = false;
      this.blink.elapsed = this.blink.duration * clamp(Number(progress) || 0, 0, 1);
    }

    holdBlink(progress) {
      if (progress === null || progress === undefined) {
        this.blinkHold = false;
        this.blink.active = false;
        this.blink.elapsed = 0;
        this.blink.nextAt = this.time + 2.4;
        this.blink.followUp = false;
        return;
      }
      if (this.features && this.features.blink === false) return;
      this.blinkHold = true;
      this.blink.active = true;
      this.blink.elapsed = this.blink.duration * clamp(Number(progress) || 0, 0, 1);
    }

    getDebugState() {
      const categories = {};
      for (const layer of (this.manifest && this.manifest.layers) || []) {
        const key = layer.category || "unknown";
        categories[key] = (categories[key] || 0) + 1;
      }
      return {
        mode: this.initialized ? "layered" : "none",
        ready: this.initialized,
        rigId: "bustV2",
        rigLabel: "半身 V2",
        canvas: this.manifest ? this.manifest.canvas : null,
        features: this.features,
        categories,
        layerFailures: this.layerFailures.slice(),
        look: { x: this.look.x, y: this.look.y, roll: this.look.roll || 0 },
        reaction: this.reaction && this.reaction.name,
        mouth: this.mouth,
        blink: this.blink.active ? this.blink.elapsed / this.blink.duration : null,
        eyeOpenness: this.eyes.map((eye) => eye.lastOpen),
        layers: this.rig.querySelectorAll(".rig-layer").length,
        manifestLayers: this.manifest && Array.isArray(this.manifest.layers) ? this.manifest.layers.length : 0,
        eyeWhites: this.eyes.filter((eye) => eye.eye_white).length,
        eyelashes: this.eyes.filter((eye) => eye.eyelash).length,
      };
    }

    destroy() {
      if (this.destroyed) return;
      this.destroyed = true;
      cancelAnimationFrame(this._raf);
    }

    /* ------------------------------------------------------------------ */
    /* 每帧                                                                */
    /* ------------------------------------------------------------------ */

    _loop(timestamp) {
      if (this.destroyed) return;
      const now = timestamp / 1000;
      const dt = this.lastTimestamp ? Math.min(0.05, Math.max(0, now - this.lastTimestamp)) : 0.016;
      this.lastTimestamp = now;
      this.time += dt;

      const smoothing = (this.manifest && this.manifest.look && this.manifest.look.smoothing) || 10;
      const k = 1 - Math.exp(-dt * smoothing);
      const rest = this.lookSource === "mouse" ? ease((this.time - this.lastLookAt - 2.05) / 1.35) : 0;
      const gazeX = mix(this.targetLook.x, this.reducedMotion ? 0 : Math.sin(this.time * 0.83) * 0.13, rest);
      const gazeY = mix(this.targetLook.y, this.reducedMotion ? 0 : Math.sin(this.time * 0.59 + 0.8) * 0.055, rest);
      this.look.x = mix(this.look.x, gazeX, k);
      this.look.y = mix(this.look.y, gazeY, k);
      this.look.roll = mix(this.look.roll, this.targetLook.roll, k);
      const eyeK = 1 - Math.exp(-dt * 19);
      this.gaze.x = mix(this.gaze.x, gazeX, eyeK);
      this.gaze.y = mix(this.gaze.y, gazeY, eyeK);

      const attack = this.mouthTarget > this.mouth ? 36 : 17;
      this.mouth += (this.mouthTarget - this.mouth) * (1 - Math.exp(-dt * attack));
      if (Math.abs(this.mouthTarget - this.mouth) < 0.002) this.mouth = this.mouthTarget;

      this._tickBlink(dt);
      this._tickReaction();
      if (this.phase === "thinking" && !this.thinkingPosePlayed && !this.reaction &&
          this.time - this.phaseSince > 0.78) {
        this.thinkingPosePlayed = this.playReaction("think");
      }

      if (this.initialized) this._applyRig(dt);

      this._raf = requestAnimationFrame(this._loop);
    }

    _tickReaction() {
      if (!this.reaction) return;
      const { startedAt, frames } = this.reaction;
      const elapsed = this.time - startedAt;
      const next = frames.findIndex(([at]) => at > elapsed);
      if (next < 0) {
        this.reaction = null;
        this.reactionPose = REST_POSE;
        return;
      }
      const [fromTime, ...from] = frames[next - 1];
      const [toTime, ...to] = frames[next];
      const eased = ease((elapsed - fromTime) / (toTime - fromTime));
      this.reactionPose = REST_POSE.map((_, index) => mix(from[index] ?? 0, to[index] ?? 0, eased));
    }

    _tickBlink(dt) {
      if (this.reducedMotion || this.blinkHold) return;
      if (this.features && this.features.blink === false) return;
      if (this.blink.active) {
        this.blink.elapsed += dt;
        if (this.blink.elapsed >= this.blink.duration) {
          this.blink.active = false;
          this.blink.elapsed = 0;
          const followUp = !this.blink.followUp && this.phase !== "thinking" && Math.random() < 0.09;
          this.blink.followUp = followUp;
          const interval = this.phase === "speaking" ? 2.35 : 2.65;
          this.blink.nextAt = this.time + (followUp ? 0.18 + Math.random() * 0.14 : interval + Math.random() * 3.4);
        }
        return;
      }
      if (this.time >= this.blink.nextAt) {
        this.blink.active = true;
        this.blink.elapsed = 0;
        this.blink.duration = 0.17 + Math.random() * 0.065;
      }
    }

    _blinkOpen(index) {
      if (this.features && this.features.blink === false) return 1;
      if (!this.blink.active) return 1;
      const offset = index === 0 ? 0 : 0.005;
      const progress = (this.blink.elapsed - offset) / this.blink.duration;
      if (progress < 0.33) return 1 - ease(progress / 0.33);
      return ease((progress - 0.49) / 0.51);
    }

    _applyEye(eye, open, gazeX, gazeY, faceX, faceY, width) {
      eye.group.style.transform =
        `translate3d(${percent(faceX)}, ${percent(faceY)}, 0) scaleX(${width.toFixed(3)})`;
      eye.eye.style.transform = `translate3d(${percent(gazeX)}, ${percent(gazeY)}, 0)`;
      const openness = Math.round(open * 1000) / 1000;
      if (openness === eye.lastOpen) return;
      eye.lastOpen = openness;

      const toY = (y) => percent(y / eye.height * 100);
      const upper = eye.upper.map((y, i) => `${eye.x[i]} ${toY(mix(eye.closed[i], y, openness))}`);
      const lower = eye.lower.map((y, i) => `${eye.x[i]} ${toY(mix(eye.closed[i], y, openness))}`).reverse();
      eye.surface.style.clipPath = `polygon(${upper.concat(lower).join(", ")})`;
      eye.surface.style.opacity = ease((openness - 0.02) / 0.28).toFixed(3);

      const closure = 1 - openness;
      const lashHeight = 1 - closure * 0.91;
      const lashShift = eye.lashTravel * closure - (lashHeight - 1) * eye.lashCenter;
      const lashOpacity = ease((openness - 0.03) / 0.17);
      eye.eyelash.style.transform = `translateY(${toY(lashShift)}) scaleY(${lashHeight.toFixed(3)})`;
      eye.eyelash.style.opacity = lashOpacity.toFixed(3);
      eye.lid.style.opacity = (1 - lashOpacity).toFixed(3);
    }

    _applyRig(dt) {
      const look = (this.manifest && this.manifest.look) || {};
      const [headOffset, eyeOffset, focus, side, tilt, lean, smile] = this.reactionPose;
      const follow = 1 - focus;
      // 摄像头跟随时关闭独立的待机摆动，避免它和人脸输入叠加成抖动。
      const idle = this.reducedMotion || this.lookSource === "camera" ? 0 : 1;
      const lx = clamp(this.look.x + idle * 0.08 * Math.sin(this.time * 0.47), -1.2, 1.2) * follow;
      const ly = clamp(this.look.y + idle * 0.05 * Math.sin(this.time * 0.33 + 1.3), -1.2, 1.2) * follow;
      const scale = this.reducedMotion ? 0.45 : 1;
      const accent = this.phase === "speaking" && !this.reducedMotion ? this.mouth * 0.12 : 0;
      const breathe = this.reducedMotion ? 0 : 0.75 * Math.sin(this.time * 1.24) + 0.25 * Math.sin(this.time * 0.71);
      const yaw = clamp(lx * 0.85 + side * 0.76, -1.1, 1.1) * scale;
      const pitch = clamp(ly * 0.58 + (headOffset - accent) * 0.78, -1.15, 1.2) * scale;
      const headX = (lx * (look.headX || 1.15) + side * 1.05) * scale;
      const headY = (ly * (look.headY || 0.85) + (headOffset - accent) * 0.82 - breathe * 0.18) * scale;
      const headScaleY = 1 - Math.max(0, headOffset) * 0.018;
      const trackedRoll = this.look.roll * (this.lookSource === "camera" ? 0.45 : 1);
      const rotation =
        (lx * (look.headRot || 1.1) + trackedRoll * follow * (look.rollDeg || 2.4) + tilt) * scale;

      this._applyHeadPose(headX, headY, rotation, yaw * -15, pitch * 8.5, headScaleY);

      const motion = this.motion;
      motion.bodyTurn = mix(motion.bodyTurn, yaw, 1 - Math.exp(-dt * 3.7));
      if (this.torso) {
        this.torso.style.transform =
          `skewX(${(motion.bodyTurn * -0.8).toFixed(3)}deg) scaleY(${(1 + breathe * 0.008).toFixed(4)})`;
      }
      for (const sleeve of this.sleeves) {
        sleeve.style.transform =
          `translate3d(${percent(motion.bodyTurn * 0.2)}, ${percent(-breathe * 0.21)}, 0)`;
      }

      const eyeGainX = look.eyeX === undefined || look.eyeX === null ? 0.12 : Number(look.eyeX) || 0;
      const eyeGainY = look.eyeY === undefined || look.eyeY === null ? 0.09 : Number(look.eyeY) || 0;
      const eyeX = clamp(this.gaze.x * follow + side * 0.37, -1.2, 1.2) * eyeGainX * 1.3;
      const eyeY = clamp(this.gaze.y * follow + eyeOffset, -1.2, 1.2) * eyeGainY;
      const faceX = yaw * 0.34;
      const faceY = pitch * 0.15;
      for (let index = 0; index < this.eyes.length; index += 1) {
        const open = this._blinkOpen(index) * (1 - smile * 0.16);
        const far = Math.max(0, index === 1 ? yaw : -yaw);
        this._applyEye(this.eyes[index], open, eyeX, eyeY, faceX, faceY, 1 - far * 0.12);
      }
      for (const layer of this.parallaxLayers) {
        layer.style.transform = `translate3d(${percent(faceX)}, ${percent(faceY)}, 0)`;
      }

      const mouth = this.mouth;
      const speakingMouth = ease((mouth - 0.024) / 0.26);
      const smileOpacity = this.smileEl && this.closedMouthEl ? smile * (1 - speakingMouth) : 0;
      for (const layer of [this.mouthEl, this.smileEl]) {
        if (!layer) continue;
        layer.style.marginLeft = percent(faceX);
        layer.style.marginTop = percent(faceY * this.manifest.canvas.height / this.manifest.canvas.width);
      }
      if (this.smileEl) this.smileEl.style.opacity = smileOpacity.toFixed(3);
      if (this.closedMouthEl) this.closedMouthEl.style.opacity = (1 - speakingMouth - smileOpacity).toFixed(3);
      this.mouthEl.style.opacity = speakingMouth.toFixed(3);
      const rounding = ease(mouth / 0.76);
      this.mouthEl.style.transform =
        `translate(-50%, 0) scale(${(0.97 - 0.20 * rounding + 0.09 * smile).toFixed(3)}, ${(0.12 + 0.88 * rounding).toFixed(3)})`;

      this.rig.style.transform = `scale(${(1 + breathe * 0.0025 + lean * 0.052).toFixed(4)})`;
    }
  }

  window.EriCharacter = EriCharacter;
})();
