import * as THREE from "three";
import { GLTFLoader } from "./vendor/loaders/GLTFLoader.js";
import { OrbitControls } from "./vendor/controls/OrbitControls.js";
import { RoomEnvironment } from "./vendor/environments/RoomEnvironment.js";
import { MeshoptDecoder } from "./vendor/libs/meshopt_decoder.module.js";

const TONE_FALLBACK = "#4b69ff";

export class StageViewer {
  constructor(canvas, { type = "case", onReady, onError } = {}) {
    this.canvas = canvas;
    this.type = type;
    this.onReady = onReady;
    this.onError = onError;
    this.model = null;
    this.disposed = false;
    this.loading = false;
    this.loader = new GLTFLoader();
    this.loader.setMeshoptDecoder(MeshoptDecoder);

    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: true,
      powerPreference: "high-performance",
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.15;

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(type === "case" ? 34 : 32, 1, 0.01, 100);
    this.camera.position.set(type === "case" ? 2.6 : 0, type === "case" ? 1.35 : 0, type === "case" ? 3.8 : 5.2);

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.envMap = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environment = this.envMap;

    this.key = new THREE.DirectionalLight(0xfff0d0, 3.4);
    this.key.position.set(3.5, 4.5, 4.0);
    this.scene.add(this.key);

    this.fill = new THREE.DirectionalLight(0x8fb4ff, 1.3);
    this.fill.position.set(-4.0, 1.6, -2.8);
    this.scene.add(this.fill);

    this.rim = new THREE.DirectionalLight(0xffa33d, 2.4);
    this.rim.position.set(0, 3.0, -5.0);
    this.scene.add(this.rim);

    this.hemi = new THREE.HemisphereLight(0xdfe8ff, 0x0b0d10, 0.9);
    this.scene.add(this.hemi);

    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.07;
    this.controls.enablePan = false;
    this.controls.autoRotate = true;
    this.controls.autoRotateSpeed = type === "case" ? 0.9 : 1.1;
    this.controls.minDistance = type === "case" ? 2.2 : 3.2;
    this.controls.maxDistance = type === "case" ? 7.5 : 9.0;
    this.controls.target.set(0, 0, 0);

    this.controls.addEventListener("start", () => {
      this.controls.autoRotate = false;
    });
    this.controls.addEventListener("end", () => {
      window.clearTimeout(this._resumeTimer);
      this._resumeTimer = window.setTimeout(() => {
        this.controls.autoRotate = true;
      }, 2200);
    });
    canvas.addEventListener("dblclick", () => this.reset());

    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(canvas.parentElement || canvas);
    this.resize();
    this._raf = this._raf.bind(this);
    requestAnimationFrame(this._raf);
  }

  resize() {
    const parent = this.canvas.parentElement;
    if (!parent) return;
    const rect = parent.getBoundingClientRect();
    const w = Math.max(1, Math.floor(rect.width > 10 ? rect.width : window.innerWidth));
    const h = Math.max(1, Math.floor(rect.height > 10 ? rect.height : window.innerHeight));
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  _raf() {
    if (this.disposed) return;
    this.controls.update();
    this.renderer.render(this.scene, this.camera);
    requestAnimationFrame(this._raf);
  }

  reset() {
    this.camera.position.set(this.type === "case" ? 2.6 : 0, this.type === "case" ? 1.35 : 0, this.type === "case" ? 3.8 : 5.2);
    this.controls.target.set(0, 0, 0);
    this.controls.update();
    this.controls.autoRotate = true;
  }

  clearModel() {
    if (!this.model) return;
    this.scene.remove(this.model);
    this.model.traverse((child) => {
      if (!child.isMesh) return;
      child.geometry?.dispose?.();
      const materials = Array.isArray(child.material) ? child.material : [child.material];
      for (const mat of materials) {
        if (!mat) continue;
        for (const key of Object.keys(mat)) {
          const value = mat[key];
          if (value && value.isTexture) value.dispose();
        }
        mat.dispose?.();
      }
    });
    this.model = null;
  }

  loadCase(url) {
    this.clearModel();
    this.loading = true;
    return new Promise((resolve, reject) => {
      this.loader.load(
        url,
        (gltf) => {
          const model = gltf.scene;
          model.traverse((child) => {
            if (!child.isMesh) return;
            child.castShadow = true;
            child.receiveShadow = true;
            const materials = Array.isArray(child.material) ? child.material : [child.material];
            for (const mat of materials) {
              if (!mat) continue;
              if ("envMapIntensity" in mat) mat.envMapIntensity = 1.45;
              if (mat.isMeshStandardMaterial) {
                mat.roughness = Math.min(1, Math.max(0.22, mat.roughness ?? 0.6));
                mat.metalness = Math.min(1, Math.max(0.05, mat.metalness ?? 0.25));
                if (mat.color) mat.color.set(0xb8792e);
              }
              mat.needsUpdate = true;
            }
          });

          const box = new THREE.Box3().setFromObject(model);
          const size = box.getSize(new THREE.Vector3());
          const center = box.getCenter(new THREE.Vector3());
          const maxDim = Math.max(size.x, size.y, size.z) || 1;
          const scale = 2.8 / maxDim;
          const group = new THREE.Group();
          model.scale.setScalar(scale);
          model.position.set(-center.x * scale, -center.y * scale, -center.z * scale);
          group.add(model);
          group.rotation.y = -0.55;
          this.scene.add(group);
          this.model = group;
          this.loading = false;
          this.controls.autoRotate = true;
          this.onReady?.();
          resolve(group);
        },
        undefined,
        (err) => {
          this.loading = false;
          this.onError?.(err);
          reject(err);
        },
      );
    });
  }

  async loadCard(record) {
    this.clearModel();
    await document.fonts.ready.catch(() => {});
    let photo = null;
    const candidates = Array.isArray(record.photoCandidates) && record.photoCandidates.length
      ? record.photoCandidates
      : record.photo
        ? [record.photo]
        : [];
    for (const src of candidates) {
      try {
        photo = await loadImage(src);
        if (photo) break;
      } catch {
        photo = null;
      }
    }
    const texture = makeCardTexture(record, photo);
    const cardMat = new THREE.MeshStandardMaterial({
      map: texture,
      roughness: 0.48,
      metalness: 0.18,
      envMapIntensity: 1.4,
    });
    const sideMat = new THREE.MeshStandardMaterial({
      color: 0x0b0d10,
      roughness: 0.65,
      metalness: 0.32,
    });
    const geometry = new THREE.BoxGeometry(2.8, 1.96, 0.075);
    const mesh = new THREE.Mesh(geometry, [sideMat, sideMat, sideMat, sideMat, cardMat, cardMat]);
    mesh.castShadow = true;
    mesh.receiveShadow = true;

    const frameMat = new THREE.MeshStandardMaterial({
      color: 0x2a2f35,
      roughness: 0.4,
      metalness: 0.75,
    });
    const frame = new THREE.Mesh(new THREE.BoxGeometry(2.9, 2.06, 0.035), frameMat);
    frame.position.z = -0.055;

    const group = new THREE.Group();
    group.add(frame);
    group.add(mesh);
    group.rotation.y = -0.36;
    group.rotation.x = 0.04;
    this.scene.add(group);
    this.model = group;
    this.controls.autoRotate = true;
    this.onReady?.();
    return group;
  }

  dispose() {
    this.disposed = true;
    this.resizeObserver.disconnect();
    this.clearModel();
    this.controls.dispose();
    this.envMap?.dispose?.();
    this.renderer.dispose();
  }
}

function roundedRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function fitText(ctx, text, maxWidth, startSize, minSize, weight = "700") {
  let size = startSize;
  while (size > minSize) {
    ctx.font = `${weight} ${size}px Saira, NotoSC, "Noto Sans SC", sans-serif`;
    if (ctx.measureText(text).width <= maxWidth) return size;
    size -= 2;
  }
  return minSize;
}

function wrapText(ctx, text, x, y, maxWidth, lineHeight, maxLines = 2) {
  const chars = [...String(text)];
  let line = "";
  let lines = 0;
  for (const ch of chars) {
    const test = line + ch;
    if (ctx.measureText(test).width > maxWidth && line) {
      ctx.fillText(line, x, y + lines * lineHeight);
      line = ch;
      lines += 1;
      if (lines >= maxLines) return;
    } else {
      line = test;
    }
  }
  if (line && lines < maxLines) ctx.fillText(line, x, y + lines * lineHeight);
}

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("photo load failed"));
    img.src = src;
  });
}

function drawPhotoCover(ctx, img, x, y, w, h) {
  const scale = Math.max(w / img.width, h / img.height);
  const dw = img.width * scale;
  const dh = img.height * scale;
  const dx = x + (w - dw) / 2;
  const dy = y + (h - dh) / 2;
  ctx.drawImage(img, dx, dy, dw, dh);
}

function makeCardTexture(record, photo = null) {
  const width = 1024;
  const height = 717;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  const tone = record.toneColor || TONE_FALLBACK;
  const glow = record.toneGlow || "rgba(75, 105, 255, 0.3)";
  const name = record.name || "—";
  const toneLabel = record.toneLabel || "PLAYER";
  const round = String(record.round || 1).padStart(2, "0");

  ctx.clearRect(0, 0, width, height);

  let nameY = 350;
  let lineY = 380;
  let subY = 420;
  let descY = 486;

  if (photo) {
    ctx.save();
    roundedRect(ctx, 18, 18, width - 36, height - 36, 28);
    ctx.clip();
    drawPhotoCover(ctx, photo, 18, 18, width - 36, height - 36);
    const shade = ctx.createLinearGradient(0, height * 0.18, 0, height);
    shade.addColorStop(0, "rgba(4,5,6,0.08)");
    shade.addColorStop(0.45, "rgba(4,5,6,0.36)");
    shade.addColorStop(0.72, "rgba(4,5,6,0.88)");
    shade.addColorStop(1, "rgba(4,5,6,0.98)");
    ctx.fillStyle = shade;
    ctx.fillRect(18, 18, width - 36, height - 36);
    ctx.restore();
    nameY = 510;
    lineY = 540;
    subY = 575;
    descY = 608;
  } else {
    const grad = ctx.createLinearGradient(0, 0, width, height);
    grad.addColorStop(0, "#171b20");
    grad.addColorStop(0.5, "#0c0f12");
    grad.addColorStop(1, "#171b20");
    roundedRect(ctx, 18, 18, width - 36, height - 36, 28);
    ctx.fillStyle = grad;
    ctx.fill();

    const radial = ctx.createRadialGradient(width * 0.5, height * 0.45, 30, width * 0.5, height * 0.45, width * 0.6);
    radial.addColorStop(0, glow);
    radial.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = radial;
    ctx.fill();

    ctx.save();
    ctx.globalAlpha = 0.35;
    ctx.strokeStyle = "rgba(255,255,255,0.055)";
    ctx.lineWidth = 1;
    for (let i = -height; i < width; i += 26) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i + height, height);
      ctx.stroke();
    }
    ctx.restore();
  }

  roundedRect(ctx, 18, 18, width - 36, height - 36, 28);
  ctx.lineWidth = 5;
  ctx.strokeStyle = tone;
  ctx.stroke();

  ctx.fillStyle = tone;
  ctx.font = "700 22px Saira, sans-serif";
  ctx.fillText(toneLabel, 62, 82);
  ctx.fillStyle = "rgba(255,255,255,0.42)";
  ctx.font = "500 18px Saira, sans-serif";
  ctx.fillText("ROLL CALL / NAME CASE", 62, 112);

  ctx.textAlign = "right";
  ctx.fillStyle = "rgba(255,255,255,0.7)";
  ctx.font = "700 22px Saira, sans-serif";
  ctx.fillText(`ROUND ${round}`, width - 62, 84);
  ctx.fillStyle = "rgba(255,255,255,0.35)";
  ctx.font = "500 16px Saira, sans-serif";
  ctx.fillText("PLAYER CARD", width - 62, 110);
  ctx.textAlign = "left";

  if (!photo) {
    const ax = width - 250;
    const ay = 156;
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(ax, ay);
    ctx.lineTo(ax + 154, ay);
    ctx.lineTo(ax + 154, ay + 112);
    ctx.lineTo(ax + 112, ay + 154);
    ctx.lineTo(ax, ay + 154);
    ctx.closePath();
    const avatarGrad = ctx.createLinearGradient(ax, ay, ax + 154, ay + 154);
    avatarGrad.addColorStop(0, "#ffffff");
    avatarGrad.addColorStop(1, tone);
    ctx.fillStyle = avatarGrad;
    ctx.fill();
    ctx.fillStyle = "#111";
    ctx.font = "italic 900 70px Saira, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText([...name][0]?.toUpperCase() || "?", ax + 77, ay + 82);
    ctx.restore();
  }

  ctx.textBaseline = "alphabetic";
  ctx.textAlign = "left";
  const nameSize = fitText(ctx, name, 600, photo ? 92 : 108, 54, "700");
  ctx.fillStyle = "#f4f6f8";
  ctx.font = `700 ${nameSize}px Saira, NotoSC, "Noto Sans SC", sans-serif`;
  ctx.fillText(name, 62, nameY);

  ctx.fillStyle = tone;
  ctx.fillRect(62, lineY, 132, 5);
  ctx.fillStyle = "rgba(255,255,255,0.42)";
  ctx.font = "500 19px Saira, NotoSC, sans-serif";
  ctx.fillText(`第 ${round} 轮点名 · ${toneLabel}`, 62, subY);

  ctx.fillStyle = "rgba(255,255,255,0.6)";
  ctx.font = "400 20px NotoSC, Saira, sans-serif";
  wrapText(ctx, record.desc || "开箱点名结果。拖动这张卡，可以从任意角度检视。", 62, descY, 700, 30, 2);

  if (photo) {
    ctx.fillStyle = "rgba(0,0,0,0.52)";
    ctx.fillRect(632, height - 148, 340, 108);
  }

  let x = photo ? 650 : 62;
  for (let i = 0; i < 34; i += 1) {
    const w = 2 + ((i * 7) % 5);
    ctx.fillStyle = i % 3 === 0 ? tone : "rgba(255,255,255,0.55)";
    ctx.fillRect(x, height - 124, w, 46);
    x += w + 5;
  }
  ctx.fillStyle = "rgba(255,255,255,0.35)";
  ctx.font = "500 15px Saira, sans-serif";
  ctx.fillText(`CASE-${round}-${String(Date.now()).slice(-4)}`, photo ? 650 : 62, height - 52);

  ctx.strokeStyle = tone;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(width - 92, height - 94);
  ctx.lineTo(width - 62, height - 94);
  ctx.lineTo(width - 62, height - 124);
  ctx.stroke();

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

