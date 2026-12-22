"use strict";

/*
 * 本地摄像头感知（无上传）
 * ------------------------
 * 只从通话窗口的 <video> 读取帧，在内存 canvas 上做人脸肤色连通域、
 * 头部姿态和眼部暗部估计。没有网络请求，没有把原始帧写盘。
 *
 * 这是轻量启发式实现：不依赖外部模型，适合作为本地陪伴交互；
 * 当肤色/光照不理想时它会返回 hasFace=false，调用方应继续使用鼠标跟随。
 */
(function () {
  const SAMPLE_WIDTH = 160;
  const SAMPLE_HEIGHT = 120;
  const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

  function detectSkin(data, width, height) {
    const total = width * height;
    const mask = new Uint8Array(total);
    let count = 0;
    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        const i = (y * width + x) * 4;
        const r = data[i];
        const g = data[i + 1];
        const b = data[i + 2];
        const luma = 0.299 * r + 0.587 * g + 0.114 * b;
        const cb = 128 - 0.168736 * r - 0.331264 * g + 0.5 * b;
        const cr = 128 + 0.5 * r - 0.418688 * g - 0.081312 * b;
        const spread = Math.max(r, g, b) - Math.min(r, g, b);
        // 正常彩色肤色：放宽色度范围，兼容摄像头白平衡和低照度。
        const chromaSkin =
          luma > 30 &&
          luma < 244 &&
          cb >= 68 &&
          cb <= 160 &&
          cr >= 112 &&
          cr <= 205 &&
          r >= g - 18 &&
          r >= b - 28 &&
          // 灰度暗背景的 Cb/Cr 也接近中性值，必须有一点色差才算彩色肤色。
          (spread > 10 || r > g + 4 || r > b + 6);
        // 灰度/黑白摄像头回退：不能再要求 r 严格大于 g，否则截图中的脸会被漏掉。
        const neutralFace =
          luma > 45 &&
          luma < 232 &&
          spread <= 34 &&
          r >= g - 16 &&
          r >= b - 20;
        if (chromaSkin || neutralFace) {
          mask[y * width + x] = 1;
          count += 1;
        }
      }
    }
    if (count < total * 0.002) return null;

    // 收集候选连通域。只取形状像脸的区域，避免灰度墙面/衣服吞掉整幅画面。
    const visited = new Uint8Array(total);
    const components = [];
    const stack = new Int32Array(total);
    for (let start = 0; start < mask.length; start += 1) {
      if (!mask[start] || visited[start]) continue;
      let top = 0;
      stack[top++] = start;
      visited[start] = 1;
      let area = 0;
      let minX = width;
      let maxX = 0;
      let minY = height;
      let maxY = 0;
      let sumX = 0;
      let sumY = 0;
      let sumXX = 0;
      let sumYY = 0;
      let sumXY = 0;
      while (top > 0) {
        const p = stack[--top];
        const px = p % width;
        const py = (p / width) | 0;
        area += 1;
        if (px < minX) minX = px;
        if (px > maxX) maxX = px;
        if (py < minY) minY = py;
        if (py > maxY) maxY = py;
        sumX += px;
        sumY += py;
        sumXX += px * px;
        sumYY += py * py;
        sumXY += px * py;
        const neighbors = [p - 1, p + 1, p - width, p + width];
        for (const next of neighbors) {
          if (next < 0 || next >= mask.length || visited[next] || !mask[next]) continue;
          const nx = next % width;
          const ny = (next / width) | 0;
          if (Math.abs(nx - px) + Math.abs(ny - py) !== 1) continue;
          visited[next] = 1;
          stack[top++] = next;
        }
      }
      components.push({ area, minX, maxX, minY, maxY, sumX, sumY, sumXX, sumYY, sumXY });
    }

    let best = null;
    let bestScore = -Infinity;
    for (const component of components) {
      const w = component.maxX - component.minX + 1;
      const h = component.maxY - component.minY + 1;
      const ratio = w / Math.max(1, h);
      if (
        component.area < total * 0.002 ||
        component.area > total * 0.45 ||
        w < width * 0.05 ||
        h < height * 0.06 ||
        ratio < 0.35 ||
        ratio > 1.9
      ) {
        continue;
      }
      const fill = component.area / Math.max(1, w * h);
      const cx = component.sumX / component.area / width;
      const centerBias = 1 - Math.min(1, Math.abs(cx - 0.5) * 1.4);
      const shapeBias = 1 - Math.min(1, Math.abs(Math.log(Math.max(0.2, ratio) / 0.72)));
      const score = component.area / (total * 0.08) + fill * 0.7 + centerBias * 0.25 + shapeBias * 0.25;
      if (score > bestScore) {
        best = component;
        bestScore = score;
      }
    }

    if (!best) return null;
    const w = best.maxX - best.minX + 1;
    const h = best.maxY - best.minY + 1;
    const ratio = w / Math.max(1, h);
    const fill = best.area / Math.max(1, w * h);
    return {
      area: best.area,
      box: { x: best.minX, y: best.minY, w, h },
      cx: best.sumX / best.area / width,
      cy: best.sumY / best.area / height,
      // 主成分轴：仅用于小幅头部 roll。
      roll: (() => {
        const n = best.area;
        const mx = best.sumX / n;
        const my = best.sumY / n;
        const vx = best.sumXX / n - mx * mx;
        const vy = best.sumYY / n - my * my;
        const cov = best.sumXY / n - mx * my;
        const angle = 0.5 * Math.atan2(2 * cov, vy - vx);
        return clamp(angle / 0.42, -1, 1);
      })(),
      confidence: clamp(best.area / (total * 0.06) * 0.75 + fill * 0.25, 0, 1),
    };
  }

  function eyeDarkness(data, width, height, box) {
    const zones = [
      [box.x + box.w * 0.18, box.x + box.w * 0.45],
      [box.x + box.w * 0.55, box.x + box.w * 0.82],
    ];
    const y0 = Math.max(0, Math.floor(box.y + box.h * 0.28));
    const y1 = Math.min(height - 1, Math.ceil(box.y + box.h * 0.52));
    let dark = 0;
    let total = 0;
    for (const [x0f, x1f] of zones) {
      const x0 = Math.max(0, Math.floor(x0f));
      const x1 = Math.min(width - 1, Math.ceil(x1f));
      for (let y = y0; y <= y1; y += 1) {
        for (let x = x0; x <= x1; x += 1) {
          const i = (y * width + x) * 4;
          const luma = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
          if (luma < 88) dark += 1;
          total += 1;
        }
      }
    }
    return total ? dark / total : 0;
  }

  // 白背景、眼镜或灰度画面下，肤色区域可能被背景切碎。
  // 用暗部头部轮廓做第二回退，只在区域大小和形状都像头部时启用。
  function detectDarkHead(data, width, height) {
    const total = width * height;
    const mask = new Uint8Array(total);
    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        const i = (y * width + x) * 4;
        const r = data[i];
        const g = data[i + 1];
        const b = data[i + 2];
        const luma = 0.299 * r + 0.587 * g + 0.114 * b;
        // 排除典型绿幕和饱和色背景，只保留头发/眼镜/面部阴影等中性暗部。
        const spread = Math.max(r, g, b) - Math.min(r, g, b);
        if (luma < 105 && spread < 92 && !(g > r * 1.35 && g > b * 1.25)) mask[y * width + x] = 1;
      }
    }

    const visited = new Uint8Array(total);
    const stack = new Int32Array(total);
    let best = null;
    let bestScore = -Infinity;
    for (let start = 0; start < total; start += 1) {
      if (!mask[start] || visited[start]) continue;
      let top = 0;
      stack[top++] = start;
      visited[start] = 1;
      let area = 0;
      let minX = width;
      let maxX = 0;
      let minY = height;
      let maxY = 0;
      let sumX = 0;
      let sumY = 0;
      while (top > 0) {
        const p = stack[--top];
        const px = p % width;
        const py = (p / width) | 0;
        area += 1;
        minX = Math.min(minX, px);
        maxX = Math.max(maxX, px);
        minY = Math.min(minY, py);
        maxY = Math.max(maxY, py);
        sumX += px;
        sumY += py;
        for (const next of [p - 1, p + 1, p - width, p + width]) {
          if (next < 0 || next >= total || visited[next] || !mask[next]) continue;
          const nx = next % width;
          const ny = (next / width) | 0;
          if (Math.abs(nx - px) + Math.abs(ny - py) !== 1) continue;
          visited[next] = 1;
          stack[top++] = next;
        }
      }

      const w = maxX - minX + 1;
      const h = maxY - minY + 1;
      const ratio = w / Math.max(1, h);
      if (
        area < total * 0.003 ||
        area > total * 0.32 ||
        w < width * 0.08 ||
        h < height * 0.08 ||
        ratio < 0.4 ||
        ratio > 2.4 ||
        minY > height * 0.82
      ) continue;

      const fill = area / Math.max(1, w * h);
      const cx = sumX / area / width;
      const centerBias = 1 - Math.min(1, Math.abs(cx - 0.5) * 1.2);
      const score = area / (total * 0.08) + fill * 0.7 + centerBias * 0.2;
      if (score > bestScore) {
        best = { area, minX, maxX, minY, maxY, sumX, sumY };
        bestScore = score;
      }
    }

    if (!best) return null;
    const w = best.maxX - best.minX + 1;
    const h = best.maxY - best.minY + 1;
    return {
      area: best.area,
      box: { x: best.minX, y: best.minY, w, h },
      cx: best.sumX / best.area / width,
      cy: best.sumY / best.area / height,
      roll: 0,
      confidence: clamp(best.area / (total * 0.08), 0.18, 0.72),
      fallback: "dark-head",
    };
  }

  class EriCameraPerception {
    constructor(options = {}) {
      this.video = options.video || null;
      this.fps = clamp(Number(options.fps) || 12, 8, 15);
      this.onPerception = typeof options.onPerception === "function" ? options.onPerception : () => {};
      this.onStatus = typeof options.onStatus === "function" ? options.onStatus : () => {};

      this.canvas = document.createElement("canvas");
      this.canvas.width = SAMPLE_WIDTH;
      this.canvas.height = SAMPLE_HEIGHT;
      this.ctx = this.canvas.getContext("2d", { willReadFrequently: true });

      this.running = false;
      this.tracking = false;
      this.hasFace = false;
      this.lastFaceAt = 0;
      this.lastSampleAt = 0;
      this.smoothed = { x: 0, y: 0, roll: 0 };
      this.seenFace = false;
      this.lastResult = null;
      this.lastError = "";
      this.timer = null;
      this.missedFrames = 0;
      this.maxMissedFrames = 5;

      this.eyeBaseline = null;
      this.eyeClosedFrames = 0;
      this.lastBlinkAt = 0;
      this.blinkArmed = false;
    }

    start(video = this.video) {
      if (!video) return false;
      this.video = video;
      if (this.running) return true;
      this.running = true;
      this._schedule();
      this.onStatus({ active: true, hasFace: false, reason: "started" });
      return true;
    }

    stop() {
      this.running = false;
      if (this.timer) {
        clearTimeout(this.timer);
        this.timer = null;
      }
      const wasFace = this.hasFace;
      this.tracking = false;
      this.hasFace = false;
      this.eyeBaseline = null;
      this.eyeClosedFrames = 0;
      this.blinkArmed = false;
      this.seenFace = false;
      this.missedFrames = 0;
      if (wasFace) this.onPerception({ hasFace: false, reason: "stopped" });
      this.onStatus({ active: false, hasFace: false, reason: "stopped" });
    }

    isTracking() {
      return this.running && this.hasFace;
    }

    getState() {
      return {
        running: this.running,
        tracking: this.isTracking(),
        hasFace: this.hasFace,
        fps: this.fps,
        yaw: this.smoothed.x,
        pitch: this.smoothed.y,
        roll: this.smoothed.roll,
        error: this.lastError,
        last: this.lastResult,
      };
    }

    analyzeFrame(source = this.video) {
      if (!source || !this.ctx) return null;
      const width = Number(source.videoWidth || source.width) || 0;
      const height = Number(source.videoHeight || source.height) || 0;
      if (!width || !height) return null;
      if (source.readyState !== undefined && source.readyState < 2) return null;
      try {
        this.ctx.drawImage(source, 0, 0, SAMPLE_WIDTH, SAMPLE_HEIGHT);
        const data = this.ctx.getImageData(0, 0, SAMPLE_WIDTH, SAMPLE_HEIGHT).data;
        const face = detectSkin(data, SAMPLE_WIDTH, SAMPLE_HEIGHT) ||
          detectDarkHead(data, SAMPLE_WIDTH, SAMPLE_HEIGHT);
        const now = performance.now();
        const dt = this.lastSampleAt ? Math.min(0.25, (now - this.lastSampleAt) / 1000) : 1 / this.fps;
        this.lastSampleAt = now;

        if (!face) {
          this.missedFrames += 1;
          if (this.hasFace && this.lastResult && this.missedFrames <= this.maxMissedFrames) {
            const held = { ...this.lastResult, blink: false, held: true, at: now };
            this.lastResult = held;
            this.onPerception(held);
            this.onStatus({ active: true, hasFace: true, reason: "held" });
            return held;
          }
          this.lastResult = { hasFace: false, at: now };
          this._loseFace(now);
          return this.lastResult;
        }

        this.missedFrames = 0;

        const rawYaw = clamp((face.cx - 0.5) * 2.4, -1, 1);
        const rawPitch = clamp((face.cy - 0.44) * 2.2, -1, 1);
        const rawRoll = clamp(face.roll, -1, 1);
        if (!this.seenFace) {
          this.smoothed.x = rawYaw;
          this.smoothed.y = rawPitch;
          this.smoothed.roll = rawRoll;
          this.seenFace = true;
        } else {
          const k = 1 - Math.exp(-dt * 5.5);
          this.smoothed.x += (rawYaw - this.smoothed.x) * k;
          this.smoothed.y += (rawPitch - this.smoothed.y) * k;
          this.smoothed.roll += (rawRoll - this.smoothed.roll) * k;
        }

        // 暗部轮廓回退只负责找人和跟随，不拿头发/眼镜区域猜眨眼。
        if (face.fallback) this.eyeBaseline = null;
        const blink = face.fallback ? false : this._detectBlink(data, face, now);
        this.hasFace = true;
        this.tracking = true;
        this.lastFaceAt = now;
        this.lastError = "";
        const result = {
          hasFace: true,
          yaw: clamp(this.smoothed.x, -1, 1),
          pitch: clamp(this.smoothed.y, -1, 1),
          roll: clamp(this.smoothed.roll, -1, 1),
          blink,
          confidence: face.confidence,
          at: now,
        };
        this.lastResult = result;
        this.onPerception(result);
        this.onStatus({ active: true, hasFace: true, reason: "" });
        return result;
      } catch (error) {
        this.lastError = String((error && error.message) || error);
        this._loseFace(performance.now(), true);
        return null;
      }
    }

    _loseFace(now, force = false) {
      if (!force && this.tracking && now - this.lastFaceAt < 350) return;
      if (!this.hasFace && !this.tracking) return;
      this.hasFace = false;
      this.tracking = false;
      this.eyeBaseline = null;
      this.eyeClosedFrames = 0;
      this.blinkArmed = false;
      this.seenFace = false;
      this.missedFrames = 0;
      this.onPerception({ hasFace: false, reason: force ? "error" : "lost" });
      this.onStatus({ active: this.running, hasFace: false, reason: force ? "error" : "lost" });
    }

    _detectBlink(data, face, now) {
      const darkness = eyeDarkness(data, SAMPLE_WIDTH, SAMPLE_HEIGHT, face.box);
      if (this.eyeBaseline === null) {
        this.eyeBaseline = darkness;
        return false;
      }
      const closed = this.eyeBaseline > 0.035 && darkness < this.eyeBaseline * 0.58;
      if (closed) {
        this.eyeClosedFrames += 1;
      } else {
        this.eyeClosedFrames = 0;
        // 慢慢跟随光照，但避免把一次长闭眼吃成基线。
        this.eyeBaseline += (darkness - this.eyeBaseline) * 0.015;
        this.blinkArmed = true;
      }
      if (this.eyeClosedFrames >= 2 && this.blinkArmed && now - this.lastBlinkAt > 650) {
        this.lastBlinkAt = now;
        this.blinkArmed = false;
        return true;
      }
      return false;
    }

    _schedule() {
      if (!this.running) return;
      const delay = Math.max(25, Math.round(1000 / this.fps));
      this.timer = setTimeout(() => {
        this.timer = null;
        if (!this.running) return;
        this.analyzeFrame(this.video);
        this._schedule();
      }, delay);
    }
  }

  window.EriCameraPerception = EriCameraPerception;
})();
