/**
 * Three.js scene for the Model Studio avatar: a CC0 MakeHuman body with hair and
 * clothes (assets/scripts/export_avatar.py) and the creator's scanned face mask
 * placed on its head. Browser only.
 */
import {
  Color, DirectionalLight, DoubleSide, Float32BufferAttribute, FrontSide, Group, HemisphereLight, Matrix4, Mesh,
  MeshStandardMaterial, NeutralToneMapping, PerspectiveCamera, PMREMGenerator, PropertyBinding, Scene, SRGBColorSpace, Vector3, WebGLRenderer,
  type BufferGeometry, type Material, type Object3D, type Texture,
} from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { CATEGORIES, type Look, type Manifest, type Preset, type Vec3 } from "./look";

export type View = "full" | "portrait" | "three-quarter";
type Recolor = { uTint: { value: Color }; uRecolor: { value: number }; uLum: { value: number } };
type Loaded = { preset: Preset; group: Group; body: Mesh; bodyUniforms: { uHideBits: { value: number } };
  items: Map<string, { object: Object3D; recolor: Recolor[] }>; faceParts: Object3D[] };

const HEIGHT_RANGE = 0.08; // the height slider spans ±8 %
const FACE_BIAS = 0.022; // metres the scanned face is pulled toward the camera in depth only
const srgbToLinear = (c: number) => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));

/** Average linear color and luminance of a texture's opaque texels. */
function textureStats(texture: Texture | null): { color: Color; lum: number } {
  const fallback = { color: new Color(0.5, 0.5, 0.5), lum: 0.5 };
  const image = texture?.image as CanvasImageSource | undefined;
  if (!image) return fallback;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 48;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return fallback;
  ctx.drawImage(image, 0, 0, 48, 48);
  const px = ctx.getImageData(0, 0, 48, 48).data;
  let r = 0, g = 0, b = 0, n = 0;
  for (let i = 0; i < px.length; i += 4) {
    if (px[i + 3]! < 128) continue;
    r += srgbToLinear(px[i]! / 255);
    g += srgbToLinear(px[i + 1]! / 255);
    b += srgbToLinear(px[i + 2]! / 255);
    n++;
  }
  if (!n) return fallback;
  const color = new Color(r / n, g / n, b / n);
  return { color, lum: Math.max(0.02, 0.2126 * color.r + 0.7152 * color.g + 0.0722 * color.b) };
}

/**
 * Lets a garment or hair take any color while keeping its folds and strands.
 * `opaque` items fill texels the artist left transparent with the texture's average color.
 */
function makeRecolorable(material: MeshStandardMaterial, opaque: boolean, depthBias: number): Recolor {
  const stats = textureStats(material.map);
  const uniforms: Recolor & { uAvg: { value: Color }; uDepthBias: { value: number } } = {
    uTint: { value: new Color(1, 1, 1) }, uRecolor: { value: 0 }, uLum: { value: stats.lum }, uAvg: { value: stats.color },
    uDepthBias: { value: depthBias },
  };
  material.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace("void main() {", "uniform float uDepthBias;\nvoid main() {")
      .replace("#include <project_vertex>", `#include <project_vertex>
        if ( uDepthBias > 0.0 ) {
          vec4 biasedClip = projectionMatrix * vec4( mvPosition.xyz + vec3( 0.0, 0.0, uDepthBias ), 1.0 );
          gl_Position.z = biasedClip.z / biasedClip.w * gl_Position.w;
        }`);
    shader.fragmentShader = shader.fragmentShader
      .replace("void main() {", "uniform vec3 uTint;\nuniform float uRecolor;\nuniform float uLum;\nuniform vec3 uAvg;\nvoid main() {")
      .replace("#include <map_fragment>", `#ifdef USE_MAP
        vec4 sampledDiffuseColor = texture2D( map, vMapUv );
        ${opaque ? "if ( sampledDiffuseColor.a < 0.5 ) sampledDiffuseColor = vec4( uAvg, 1.0 );" : ""}
        float texLum = dot( sampledDiffuseColor.rgb, vec3( 0.2126, 0.7152, 0.0722 ) );
        vec3 recolored = uTint * clamp( texLum / uLum, 0.0, 1.8 );
        diffuseColor.rgb = mix( diffuseColor.rgb * sampledDiffuseColor.rgb, recolored, uRecolor );
        diffuseColor.a *= sampledDiffuseColor.a;
      #else
        diffuseColor.rgb = mix( diffuseColor.rgb, uTint, uRecolor );
      #endif`);
  };
  material.customProgramCacheKey = () => (opaque ? "avatar-recolor-opaque" : "avatar-recolor");
  return uniforms;
}

/** Discards body skin covered by the worn garments (bit mask baked per vertex). */
function makeHideable(material: MeshStandardMaterial) {
  const uniforms = { uHideBits: { value: 0 } };
  material.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace("void main() {", "attribute float hideMask;\nuniform float uHideBits;\nvarying float vHidden;\nvoid main() {")
      .replace("#include <begin_vertex>", `#include <begin_vertex>
        vHidden = ( uint( hideMask + 0.5 ) & uint( uHideBits + 0.5 ) ) != 0u ? 1.0 : 0.0;`);
    shader.fragmentShader = shader.fragmentShader
      .replace("void main() {", "varying float vHidden;\nvoid main() {\n  if ( vHidden > 0.5 ) discard;");
  };
  material.customProgramCacheKey = () => "avatar-body";
  return uniforms;
}

/** Draws the scanned face in front of the generic face, fading the pull at grazing angles so ears and hair win. */
function makeFaceMaterial(map: Texture | null) {
  const material = new MeshStandardMaterial({ map, roughness: 0.78, metalness: 0, side: FrontSide, transparent: true });
  material.onBeforeCompile = shader => {
    shader.uniforms.uFaceBias = { value: FACE_BIAS };
    shader.vertexShader = shader.vertexShader
      .replace("void main() {", "attribute float faceAlpha;\nvarying float vFaceAlpha;\nuniform float uFaceBias;\nvoid main() {\n  vFaceAlpha = faceAlpha;")
      .replace("#include <project_vertex>", `#include <project_vertex>
        float facing = clamp( normalize( transformedNormal ).z, 0.12, 1.0 );
        vec4 biasedClip = projectionMatrix * vec4( mvPosition.xyz + vec3( 0.0, 0.0, uFaceBias * facing ), 1.0 );
        gl_Position.z = biasedClip.z / biasedClip.w * gl_Position.w;`);
    shader.fragmentShader = shader.fragmentShader
      .replace("void main() {", "varying float vFaceAlpha;\nvoid main() {")
      .replace("#include <map_fragment>", "#include <map_fragment>\n  diffuseColor.a *= vFaceAlpha;");
  };
  material.customProgramCacheKey = () => "avatar-face";
  return material;
}

const v3 = (a: Vec3) => new Vector3(a[0], a[1], a[2]);

/** Per-vertex opacity that fades the mask's outer contour into the stock head (rings 0, 1, 2 from the open edge). */
export function edgeFade(geometry: BufferGeometry): Float32Array {
  const count = geometry.getAttribute("position").count;
  const index = geometry.getIndex();
  const alpha = new Float32Array(count).fill(1);
  if (!index) return alpha;
  const edges = new Map<string, number>();
  const neighbours: Set<number>[] = Array.from({ length: count }, () => new Set());
  for (let i = 0; i < index.count; i += 3) {
    const t = [index.getX(i), index.getX(i + 1), index.getX(i + 2)];
    for (let k = 0; k < 3; k++) {
      const a = t[k]!, b = t[(k + 1) % 3]!;
      const key = a < b ? a + ":" + b : b + ":" + a;
      edges.set(key, (edges.get(key) ?? 0) + 1);
      neighbours[a]!.add(b);
      neighbours[b]!.add(a);
    }
  }
  let ring = new Set<number>();
  for (const [key, uses] of edges) if (uses === 1) for (const v of key.split(":")) ring.add(Number(v));
  const levels = [0, 0.45, 0.85];
  const seen = new Set<number>();
  for (const level of levels) {
    const next = new Set<number>();
    for (const v of ring) {
      if (seen.has(v)) continue;
      seen.add(v);
      alpha[v] = level;
      for (const n of neighbours[v]!) if (!seen.has(n)) next.add(n);
    }
    ring = next;
  }
  return alpha;
}

/**
 * Maps the MediaPipe face mesh onto the avatar head: eye line to eye line, brow-chin
 * axis upright, nose tip at the generic nose depth, scaled by eye distance.
 */
export function faceTransform(geometry: BufferGeometry, preset: Preset): Matrix4 {
  const pos = geometry.getAttribute("position");
  if (!pos || pos.count < 468) throw new Error("Not a face mesh");
  const p = (i: number) => new Vector3().fromBufferAttribute(pos, i);
  let eyeA = p(33).add(p(133)).multiplyScalar(0.5), eyeB = p(362).add(p(263)).multiplyScalar(0.5);
  const nose = p(1), chin = p(152), brow = p(10);
  const mid = eyeA.clone().add(eyeB).multiplyScalar(0.5);
  let xs = eyeB.clone().sub(eyeA).normalize();
  const up = brow.clone().sub(chin);
  let ys = up.sub(xs.clone().multiplyScalar(up.dot(xs))).normalize();
  let zs = new Vector3().crossVectors(xs, ys);
  if (zs.dot(nose.clone().sub(mid)) < 0) { // eye labels run the other way in this scan
    [eyeA, eyeB] = [eyeB, eyeA];
    xs = xs.negate();
    zs = new Vector3().crossVectors(xs, ys);
  }
  ys = new Vector3().crossVectors(zs, xs);
  const a = preset.anchors;
  const xa = v3(a.eyeLeft).sub(v3(a.eyeRight)).normalize();
  const za = new Vector3(0, 0, 1).sub(xa.clone().multiplyScalar(xa.z)).normalize();
  const ya = new Vector3().crossVectors(za, xa);
  const scanBasis = new Matrix4().makeBasis(xs, ys, zs);
  const avatarBasis = new Matrix4().makeBasis(xa, ya, za);
  const rotation = avatarBasis.multiply(scanBasis.transpose());
  const scale = v3(a.eyeLeft).distanceTo(v3(a.eyeRight)) / eyeA.distanceTo(eyeB);
  const target = v3(a.eyeLeft).add(v3(a.eyeRight)).multiplyScalar(0.5);
  const noseOut = nose.clone().sub(mid).applyMatrix4(rotation).multiplyScalar(scale);
  // MediaPipe depth is relative, so match the eye-to-nose depth of the generic head
  // (eye anchors are eyeball centres; the eyelids sit about 11 mm in front).
  const wanted = a.noseTip[2] - (target.z + 0.011);
  const depth = noseOut.z > 1e-4 ? Math.min(1.5, Math.max(0.55, wanted / noseOut.z)) : 1;
  target.z = a.noseTip[2] - noseOut.z * depth;
  return new Matrix4().makeTranslation(target.x, target.y, target.z)
    .multiply(new Matrix4().makeScale(1, 1, depth))
    .multiply(rotation).multiply(new Matrix4().makeScale(scale, scale, scale)).multiply(new Matrix4().makeTranslation(-mid.x, -mid.y, -mid.z));
}

/** Median skin color of both cheeks on the leveled front reference, as linear RGB. */
export async function faceTone(frontDataUrl: string): Promise<Color | null> {
  const image = new Image();
  image.src = frontDataUrl;
  try { await image.decode(); } catch { return null; }
  const size = 96;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return null;
  ctx.drawImage(image, 0, 0, size, size);
  const samples: number[][] = [];
  for (const [cx, cy] of [[0.34, 0.57], [0.66, 0.57], [0.37, 0.64], [0.63, 0.64]] as const) {
    const d = ctx.getImageData(Math.round(cx * size) - 3, Math.round(cy * size) - 3, 6, 6).data;
    for (let i = 0; i < d.length; i += 4) samples.push([d[i]!, d[i + 1]!, d[i + 2]!]);
  }
  samples.sort((x, y) => (x[0]! + x[1]! + x[2]!) - (y[0]! + y[1]! + y[2]!));
  const m = samples[Math.floor(samples.length / 2)];
  if (!m) return null;
  return new Color(srgbToLinear(m[0]! / 255), srgbToLinear(m[1]! / 255), srgbToLinear(m[2]! / 255));
}

export class AvatarScene {
  readonly renderer: WebGLRenderer;
  readonly scene = new Scene();
  readonly camera = new PerspectiveCamera(28, 3 / 4, 0.05, 30);
  private readonly root = new Group();
  private readonly loader = new GLTFLoader();
  private readonly cache = new Map<string, Promise<Loaded>>();
  private current: Loaded | null = null;
  private face: Mesh | null = null;
  private faceSource: { glb: ArrayBuffer; front: string } | null = null;
  private faceColor: Color | null = null;
  private look: Look | null = null;
  private view: View = "full";
  /** The character turns around this point (the framing target); the camera stays put. */
  private readonly pivot = new Group();
  private yaw = 0;
  private pitch = 0;
  /** Called whenever the rotation changes, for the UI pad. */
  onRotate: ((yaw: number, pitch: number) => void) | null = null;
  private disposed = false;
  private frame = 0;

  constructor(private readonly canvas: HTMLCanvasElement, private readonly manifest: Manifest) {
    this.renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true });
    this.renderer.outputColorSpace = SRGBColorSpace;
    this.renderer.toneMapping = NeutralToneMapping;
    this.renderer.toneMappingExposure = 1;
    this.renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    const pmrem = new PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environmentIntensity = 0.55;
    pmrem.dispose();
    this.scene.add(new HemisphereLight(0xffffff, 0xd9d2c8, 0.75));
    const key = new DirectionalLight(0xffffff, 1.35);
    key.position.set(1.2, 2.4, 2.2);
    const rim = new DirectionalLight(0xdad2ec, 0.8);
    rim.position.set(-1.6, 2, -1.8);
    this.pivot.add(this.root);
    this.scene.add(key, rim, this.pivot);
    canvas.addEventListener("pointerdown", this.onPointerDown);
    this.resize();
  }

  /** Dragging the canvas turns the character: left-right is yaw, up-down is pitch, both all the way round. */
  private readonly onPointerDown = (event: PointerEvent) => {
    const start = { x: event.clientX, y: event.clientY, yaw: this.yaw, pitch: this.pitch };
    this.canvas.setPointerCapture(event.pointerId);
    const move = (e: PointerEvent) => this.setRotation(start.yaw + (e.clientX - start.x) * 0.6, start.pitch + (e.clientY - start.y) * 0.6);
    const up = () => {
      this.canvas.removeEventListener("pointermove", move);
      this.canvas.removeEventListener("pointerup", up);
      this.canvas.removeEventListener("pointercancel", up);
    };
    this.canvas.addEventListener("pointermove", move);
    this.canvas.addEventListener("pointerup", up);
    this.canvas.addEventListener("pointercancel", up);
  };

  /** Turn the character, in degrees; both axes wrap to -180..180. */
  setRotation(yawDeg: number, pitchDeg: number) {
    const wrap = (d: number) => ((((d + 180) % 360) + 360) % 360) - 180;
    this.yaw = wrap(yawDeg);
    this.pitch = wrap(pitchDeg);
    this.pivot.rotation.set((this.pitch * Math.PI) / 180, (this.yaw * Math.PI) / 180, 0, "XYZ");
    this.onRotate?.(this.yaw, this.pitch);
    this.render();
  }

  get rotation() { return { yaw: this.yaw, pitch: this.pitch }; }

  private preset(id: string): Preset {
    const preset = this.manifest.presets.find(p => p.id === id) ?? this.manifest.presets[0];
    if (!preset) throw new Error("No avatar presets");
    return preset;
  }

  private load(preset: Preset): Promise<Loaded> {
    let pending = this.cache.get(preset.id);
    if (!pending) {
      pending = this.loader.loadAsync("/avatar/" + preset.file).then(gltf => {
        const group = gltf.scene;
        const find = (node: string) => group.getObjectByName(PropertyBinding.sanitizeNodeName(node));
        const body = find("body");
        if (!(body instanceof Mesh)) throw new Error("Avatar body missing");
        const hide = body.geometry.getAttribute("_hide");
        if (hide) body.geometry.setAttribute("hideMask", hide);
        const bodyMaterial = body.material as MeshStandardMaterial;
        const bodyUniforms = makeHideable(bodyMaterial);
        bodyMaterial.userData.baseColor = bodyMaterial.color.clone();
        const items = new Map<string, { object: Object3D; recolor: Recolor[] }>();
        for (const item of preset.items) {
          const object = find(item.node);
          if (!object) continue;
          const recolor: Recolor[] = [];
          object.traverse(o => {
            if (!(o instanceof Mesh)) return;
            const m = o.material as MeshStandardMaterial;
            if (item.category === "hair") {
              m.alphaTest = 0.42;
              m.transparent = false;
              m.depthWrite = true;
              m.side = DoubleSide;
            } else {
              // Some garment textures carry stray alpha (belt loops, seams); show cloth, not what is under it.
              m.transparent = false;
              m.depthWrite = true;
              m.alphaTest = 0;
            }
            // Layer in depth only: untucked tops over the waistband (the tucked tee goes under), shoes over
            // the cuffs, hair over the scanned forehead edge (the face pulls 22 mm at most).
            const bias = item.id === "tshirt_tucked" ? 0.001
              : { hair: 0.026, top: 0.007, bottom: 0.003, shoes: 0.009 }[item.category];
            recolor.push(makeRecolorable(m, item.category !== "hair", bias));
          });
          object.visible = false;
          items.set(item.category + ":" + item.id, { object, recolor });
        }
        const faceParts = preset.faceParts.map(find).filter((o): o is Object3D => !!o);
        for (const part of faceParts) part.traverse(o => {
          if (o instanceof Mesh) {
            const m = o.material as MeshStandardMaterial;
            if (m.transparent) { m.alphaTest = 0.3; m.transparent = false; m.depthWrite = true; }
          }
        });
        group.visible = false;
        this.root.add(group);
        return { preset, group, body, bodyUniforms, items, faceParts };
      });
      this.cache.set(preset.id, pending);
      pending.catch(() => this.cache.delete(preset.id));
    }
    return pending;
  }

  /** Apply a look. Resolves once the body preset is loaded and drawn. */
  async apply(look: Look) {
    this.look = look;
    const loaded = await this.load(this.preset(look.preset));
    if (this.disposed || this.look !== look) return;
    if (this.current !== loaded) {
      if (this.current) this.current.group.visible = false;
      this.current = loaded;
      loaded.group.visible = true;
      await this.placeFace();
    }
    const heightScale = 1 + HEIGHT_RANGE * look.height, buildScale = 1 + 0.07 * look.build;
    this.root.scale.set(buildScale, heightScale, buildScale);

    let hideBits = 0;
    for (const { id: category } of CATEGORIES) {
      const pick = look.pick[category];
      const color = look.color[category];
      for (const item of loaded.preset.items.filter(i => i.category === category)) {
        const entry = loaded.items.get(category + ":" + item.id);
        if (!entry) continue;
        const on = pick === item.id;
        entry.object.visible = on;
        if (on && item.hideBit !== undefined) hideBits |= 1 << item.hideBit;
        for (const u of entry.recolor) {
          u.uRecolor.value = color ? 1 : 0;
          if (color) u.uTint.value.set(color);
        }
      }
    }
    loaded.bodyUniforms.uHideBits.value = hideBits;
    this.applySkin(loaded, look);
    // The scan brings its own eyes and brows; the stock ones would poke through it.
    for (const part of loaded.faceParts) part.visible = !this.face;
    this.frameView(this.view, false);
    this.render();
  }

  private applySkin(loaded: Loaded, look: Look) {
    const material = loaded.body.material as MeshStandardMaterial;
    const avg = loaded.preset.skinAverage;
    const target = look.skin === "match" ? this.faceColor : new Color(look.skin);
    if (!avg || !target) { material.color.copy(material.userData.baseColor as Color); return; }
    const base = [srgbToLinear(avg[0]), srgbToLinear(avg[1]), srgbToLinear(avg[2])];
    material.color.setRGB(target.r / base[0]!, target.g / base[1]!, target.b / base[2]!);
  }

  /** Set or clear the creator's scanned face. */
  async setFace(source: { glb: ArrayBuffer; front: string } | null) {
    this.faceSource = source;
    this.faceColor = source ? await faceTone(source.front) : null;
    await this.placeFace();
    if (this.look) await this.apply(this.look);
  }

  private async placeFace() {
    if (this.face) {
      this.face.removeFromParent();
      this.face.geometry.dispose();
      (this.face.material as Material).dispose();
      this.face = null;
    }
    const source = this.faceSource, loaded = this.current;
    if (!source || !loaded) return;
    const gltf = await this.loader.parseAsync(source.glb.slice(0), "");
    if (this.faceSource !== source || this.current !== loaded) return;
    let mesh: Mesh | null = null;
    gltf.scene.traverse(o => { if (!mesh && o instanceof Mesh) mesh = o; });
    if (!mesh) return;
    const found = mesh as Mesh;
    const old = found.material as MeshStandardMaterial;
    const face = new Mesh(found.geometry, makeFaceMaterial(old.map ?? null));
    old.dispose();
    found.updateWorldMatrix(true, false);
    face.geometry.applyMatrix4(found.matrixWorld);
    face.geometry.setAttribute("faceAlpha", new Float32BufferAttribute(edgeFade(face.geometry), 1));
    face.applyMatrix4(faceTransform(face.geometry, loaded.preset));
    face.name = "scanned-face";
    face.renderOrder = 2;
    loaded.group.add(face);
    this.face = face;
  }

  get hasFace() { return !!this.face; }

  private heightNow() {
    const preset = this.current?.preset;
    return (preset?.height ?? 1.75) * this.root.scale.y;
  }

  /**
   * Point the camera at a framing. The full-body frame is sized for the tallest
   * slider setting, so the height slider visibly changes height instead of the
   * camera zooming to compensate. `resetRotation` turns the character to the
   * framing's default angle.
   */
  frameView(view: View, resetRotation = true) {
    this.view = view;
    const preset = this.current?.preset;
    if (!preset) return;
    const tallest = preset.height * (1 + HEIGHT_RANGE);
    const eyeY = preset.anchors.eyeLeft[1] * this.root.scale.y;
    const spec = view === "full" ? { y: tallest * 0.47, span: tallest * 1.3 }
      : view === "portrait" ? { y: eyeY - 0.07, span: 0.52 }
      : { y: eyeY - 0.28, span: 0.95 };
    const fov = (this.camera.fov * Math.PI) / 180;
    const distance = spec.span / 2 / Math.tan(fov / 2);
    this.pivot.position.set(0, spec.y, 0);
    this.root.position.set(0, -spec.y, 0);
    this.camera.position.set(0, spec.y + (view === "full" ? 0.05 : 0.02), distance);
    this.camera.lookAt(0, spec.y, 0);
    if (resetRotation) this.setRotation(view === "three-quarter" ? -36 : 0, 0);
    this.render();
  }

  resize() {
    const { clientWidth: w, clientHeight: h } = this.canvas;
    if (!w || !h) return;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.render();
  }

  render() {
    if (this.disposed || this.frame) return;
    this.frame = requestAnimationFrame(() => {
      this.frame = 0;
      if (!this.disposed) this.renderer.render(this.scene, this.camera);
    });
  }

  /**
   * Render one framing to a PNG data URL on a plain studio background. The live
   * view is restored afterwards. `label` stamps the AI-generated notice (I-9).
   */
  snapshot(view: View, width: number, height: number, label: string | null): string {
    const prev = { view: this.view, yaw: this.yaw, pitch: this.pitch, ratio: this.renderer.getPixelRatio() };
    const notify = this.onRotate;
    this.onRotate = null;
    this.renderer.setPixelRatio(1);
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.scene.background = new Color(0xf3f1ee);
    this.frameView(view, true);
    this.renderer.render(this.scene, this.camera);
    const out = document.createElement("canvas");
    out.width = width;
    out.height = height;
    const ctx = out.getContext("2d")!;
    ctx.drawImage(this.renderer.domElement, 0, 0, width, height);
    if (label) {
      const pad = Math.round(width * 0.025), font = Math.max(12, Math.round(width * 0.026));
      ctx.font = `500 ${font}px system-ui, sans-serif`;
      const w = ctx.measureText(label).width + font * 1.4;
      ctx.fillStyle = "rgba(255,255,255,0.88)";
      ctx.beginPath();
      ctx.roundRect(pad, height - pad - font * 2, w, font * 2, font);
      ctx.fill();
      ctx.fillStyle = "#000";
      ctx.fillText(label, pad + font * 0.7, height - pad - font * 0.65);
    }
    const url = out.toDataURL("image/png");
    this.scene.background = null;
    this.renderer.setPixelRatio(prev.ratio);
    this.resize();
    this.frameView(prev.view, false);
    this.setRotation(prev.yaw, prev.pitch);
    this.onRotate = notify;
    return url;
  }

  /** Height of the loaded body in metres, for the UI. */
  get bodyHeight() { return this.current ? this.heightNow() : null; }


  dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.frame);
    this.onRotate = null;
    this.canvas.removeEventListener("pointerdown", this.onPointerDown);
    void Promise.allSettled([...this.cache.values()]).then(results => {
      for (const r of results) {
        if (r.status !== "fulfilled") continue;
        r.value.group.traverse(o => {
          if (!(o instanceof Mesh)) return;
          o.geometry.dispose();
          for (const m of ([] as Material[]).concat(o.material)) {
            for (const v of Object.values(m)) if (v && typeof v === "object" && "isTexture" in v) (v as Texture).dispose();
            m.dispose();
          }
        });
      }
      this.scene.environment?.dispose();
      this.renderer.dispose();
    });
  }
}
