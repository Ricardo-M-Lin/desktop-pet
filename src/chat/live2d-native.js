"use strict";

/*
 * 原生 Live2D（Cubism 4 Web）加载器
 * ---------------------------------
 * 依赖三个本地文件（由 scripts/fetch-live2d-runtime.mjs 准备，不放 CDN）：
 *   src/chat/vendor/live2d/pixi.min.js
 *   src/chat/vendor/live2d/live2dcubismcore.min.js
 *   src/chat/vendor/live2d/cubism4.min.js
 *
 * 只要这三件、model3.json、.moc3 缺任何一件，probe() 就返回带原因的结果，
 * 上层继续使用分层 rig。这里不会生成、写回或修改任何模型文件。
 */
(function () {
  const RUNTIME = [
    {
      url: "eri://vendor/live2d/pixi.min.js",
      name: "PIXI",
      ready: () => Boolean(window.PIXI && window.PIXI.Application),
    },
    {
      url: "eri://vendor/live2d/live2dcubismcore.min.js",
      name: "Live2DCubismCore",
      ready: () => Boolean(window.Live2DCubismCore),
    },
    {
      url: "eri://vendor/live2d/cubism4.min.js",
      name: "PIXI.live2d",
      ready: () => Boolean(window.PIXI && window.PIXI.live2d && window.PIXI.live2d.Live2DModel),
    },
  ];

  const scriptPromises = new Map();
  let warned = false;

  function warnOnce(message) {
    if (warned) return;
    warned = true;
    console.warn("[live2d-native] " + message);
  }

  function loadScript(url, timeoutMs) {
    if (scriptPromises.has(url)) return scriptPromises.get(url);
    const promise = new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = url;
      script.async = true;
      const timer = setTimeout(() => {
        script.remove();
        reject(new Error("加载超时：" + url));
      }, timeoutMs || 9000);
      script.onload = () => {
        clearTimeout(timer);
        resolve();
      };
      script.onerror = () => {
        clearTimeout(timer);
        script.remove();
        reject(new Error("文件不存在或无法执行：" + url));
      };
      document.head.appendChild(script);
    }).catch((error) => {
      scriptPromises.delete(url);
      throw error;
    });
    scriptPromises.set(url, promise);
    return promise;
  }

  async function ensureRuntime() {
    for (const entry of RUNTIME) {
      if (entry.ready()) continue;
      try {
        await loadScript(entry.url);
      } catch (error) {
        throw new Error(
          "缺少 Live2D 运行时（" +
            entry.name +
            "）。请先运行 scripts/fetch-live2d-runtime.mjs，或把官方文件放到 src/chat/vendor/live2d/。原始错误：" +
            (error && error.message ? error.message : error),
        );
      }
      if (!entry.ready()) {
        throw new Error("Live2D 运行时已加载但没有注册全局变量：" + entry.name);
      }
    }
  }

  /**
   * 只探测，不加载 runtime，也不渲染。
   * @param {string} modelUrl model3.json 的绝对 eri:// URL
   */
  async function probe(modelUrl) {
    let response;
    try {
      response = await fetch(modelUrl, { cache: "no-store" });
    } catch (error) {
      return { ok: false, reason: "model3.json 读取失败：" + (error && error.message ? error.message : error) };
    }
    if (!response.ok) {
      return { ok: false, reason: "尚未导出 model3.json（HTTP " + response.status + "）" };
    }

    let settings;
    try {
      settings = await response.json();
    } catch {
      return { ok: false, reason: "model3.json 不是合法 JSON" };
    }

    const refs = (settings && settings.FileReferences) || {};
    const mocName = refs.Moc || refs.Moc3 || "";
    if (!mocName || typeof mocName !== "string") {
      return { ok: false, reason: "model3.json 缺少 FileReferences.Moc" };
    }

    let mocUrl;
    try {
      mocUrl = new URL(mocName, modelUrl).toString();
    } catch {
      return { ok: false, reason: "model3.json 里的 Moc 路径无效：" + mocName };
    }

    let head;
    try {
      // 只取前 4 字节校验 MOC3 魔数，避免整文件下载
      head = await fetch(mocUrl, { cache: "no-store", headers: { Range: "bytes=0-3" } });
    } catch (error) {
      return { ok: false, reason: ".moc3 读取失败：" + (error && error.message ? error.message : error) };
    }
    if (!head.ok) {
      return { ok: false, reason: "model3.json 已存在，但 .moc3 缺失（HTTP " + head.status + "）" };
    }

    const bytes = new Uint8Array(await head.arrayBuffer());
    const magic = String.fromCharCode.apply(null, Array.from(bytes.slice(0, 4)));
    if (magic !== "MOC3") {
      return { ok: false, reason: ".moc3 文件头不是 MOC3，拒绝加载" };
    }

    return { ok: true, settings, mocUrl };
  }

  /**
   * 加载并挂载原生模型。失败会抛错，由 character.js 捕获后继续用分层回退。
   */
  async function load(options) {
    await ensureRuntime();
    const PIXI = window.PIXI;
    if (!PIXI || !PIXI.live2d || !PIXI.live2d.Live2DModel) {
      throw new Error("PIXI.live2d.Live2DModel 不可用");
    }

    const canvas = options.canvas;
    if (!canvas) throw new Error("缺少 canvas");
    const parent = canvas.parentElement;

    let app;
    let model;
    try {
      app = new PIXI.Application({
        view: canvas,
        backgroundAlpha: 0,
        antialias: true,
        autoDensity: true,
        resolution: Math.min(2, window.devicePixelRatio || 1),
        resizeTo: parent,
      });
      model = await PIXI.live2d.Live2DModel.from(options.modelUrl, { autoInteract: false });
    } catch (error) {
      try {
        if (app) app.destroy(true, { children: true });
      } catch {}
      throw new Error("Cubism 模型加载失败：" + (error && error.message ? error.message : error));
    }

    if (!model) {
      try {
        app.destroy(true, { children: true });
      } catch {}
      throw new Error("Cubism 模型加载失败：Live2DModel.from 返回空");
    }

    app.stage.addChild(model);
    if (model.anchor && typeof model.anchor.set === "function") {
      model.anchor.set(0.5, 0.5);
    }

    const fit = () => {
      const width = (parent && parent.clientWidth) || canvas.clientWidth || 1;
      const height = (parent && parent.clientHeight) || canvas.clientHeight || 1;
      try {
        app.renderer.resize(width, height);
      } catch {}
      const modelWidth = (model.internalModel && model.internalModel.originalWidth) || model.width || 1;
      const modelHeight = (model.internalModel && model.internalModel.originalHeight) || model.height || 1;
      const scale = Math.min(width / modelWidth, height / modelHeight);
      model.scale.set(scale);
      if (model.anchor && typeof model.anchor.set === "function") {
        model.position.set(width / 2, height / 2);
      } else {
        model.position.set((width - modelWidth * scale) / 2, (height - modelHeight * scale) / 2);
      }
    };

    fit();
    let resizeObserver = null;
    if (typeof ResizeObserver === "function" && parent) {
      resizeObserver = new ResizeObserver(fit);
      resizeObserver.observe(parent);
    }

    const getLook = typeof options.getLook === "function" ? options.getLook : () => ({ x: 0, y: 0 });
    const getMouth = typeof options.getMouth === "function" ? options.getMouth : () => 0;
    const coreModel = model.internalModel && model.internalModel.coreModel;

    const applyParameters = () => {
      if (!coreModel) return;
      const look = getLook() || { x: 0, y: 0 };
      const mouth = getMouth();
      const breath = 0.5 + 0.5 * Math.sin(performance.now() / 1000 * 1.35);
      try {
        coreModel.setParameterValueById("ParamAngleX", look.x * 30);
        coreModel.setParameterValueById("ParamAngleY", -look.y * 20);
        coreModel.setParameterValueById("ParamAngleZ", look.x * 5);
        coreModel.setParameterValueById("ParamEyeBallX", look.x);
        coreModel.setParameterValueById("ParamEyeBallY", -(look.eyeY ?? look.y));
        coreModel.setParameterValueById("ParamMouthOpenY", mouth);
        coreModel.setParameterValueById("ParamMouthForm", 0.2);
        coreModel.setParameterValueById("ParamBreath", breath);
      } catch {}
    };

    // 优先挂到 internalModel 的生命周期事件；没有事件 API 时退回 ticker。
    let detach = null;
    const internal = model.internalModel;
    if (internal && typeof internal.on === "function") {
      internal.on("beforeModelUpdate", applyParameters);
      detach = () => {
        try {
          internal.off("beforeModelUpdate", applyParameters);
        } catch {}
      };
    } else {
      app.ticker.add(applyParameters);
      detach = () => {
        try {
          app.ticker.remove(applyParameters);
        } catch {}
      };
    }

    warnOnce("原生 Live2D 已启用：" + options.modelUrl);

    return {
      setLook() {
        // 参数在 applyParameters 中按帧读取，这里保持接口占位
      },
      setMouth() {},
      fit,
      destroy() {
        try {
          if (detach) detach();
        } catch {}
        try {
          if (resizeObserver) resizeObserver.disconnect();
        } catch {}
        try {
          model.destroy();
        } catch {}
        try {
          app.destroy(true, { children: true });
        } catch {}
      },
    };
  }

  window.EriLive2D = {
    probe,
    load,
    runtime: RUNTIME.map((entry) => entry.url),
  };
})();
