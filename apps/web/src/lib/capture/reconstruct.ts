import { describe } from "./description";
import { cueFor, exposure, grayFromRgba, issuesFor, lightingRatio, poseFromMatrix, sharpness, type Angle } from "./checks";
import { createFaceLandmarker, type FaceLandmarker } from "./landmarker";
import { DEMO_ANGLES, type DemoPhotos } from "./demo-photos";
import { BufferGeometry, CanvasTexture, Float32BufferAttribute, Mesh, MeshBasicMaterial, DoubleSide, SRGBColorSpace, Vector3 } from "three";
import { GLTFExporter } from "three/addons/exporters/GLTFExporter.js";

export type Scan = { references: Record<Angle, string>; glb: ArrayBuffer; description?: { text: string; source: string; edited: boolean; partial?: boolean } };
export class Retake extends Error {
  constructor(public angle: Angle, message: string) { super(message); }
}

function analyze(detector: FaceLandmarker, image: HTMLImageElement, angle: Angle) {
  const result = detector.detect(image);
  const points = result.faceLandmarks[0];
  const matrix = result.facialTransformationMatrixes[0]?.data;
  if (!points || !matrix || result.faceLandmarks.length !== 1) throw new Retake(angle, "Use a photo with one clearly visible face.");
  const w = image.naturalWidth, h = image.naturalHeight;
  const pixels = points.slice(0, 468).map(p => new Vector3(p.x * w, -p.y * h, -p.z * w));
  const xs = pixels.map(p => p.x), ys = pixels.map(p => -p.y);
  const x = Math.floor(Math.min(...xs)), y = Math.floor(Math.min(...ys));
  const width = Math.ceil(Math.max(...xs)) - x, height = Math.ceil(Math.max(...ys)) - y;
  if (x < 0 || y < 0 || x + width > w || y + height > h) throw new Retake(angle, "Keep the whole face in view.");
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d")!;
  ctx.drawImage(image, -x, -y);
  const gray = grayFromRgba(ctx.getImageData(0, 0, width, height).data, width, height);
  const expression = Math.max(0, ...(result.faceBlendshapes[0]?.categories ?? [])
    .filter(c => ["jawOpen", "mouthSmileLeft", "mouthSmileRight"].includes(c.categoryName)).map(c => c.score));
  const pose = poseFromMatrix(matrix);
  const [issue] = issuesFor(angle, { faces: 1, pose, faceHeightPx: height, landmarkVisibility: 1,
    expression, sharpness: sharpness(gray), exposure: exposure(gray), lightingRatio: lightingRatio(gray), glasses: null });
  if (issue) throw new Retake(angle, issue === "too_blurry" ? "The face looks blurry. Hold still in brighter light." : cueFor(issue, angle));

  // Measure the bounding box after leveling, keeping the nose and chin inside the square.
  const roll = pose.roll * Math.PI / 180;
  const leveled = pixels.map(p => p.clone().applyAxisAngle(new Vector3(0, 0, 1), -roll));
  const bounds = (axis: "x" | "y") => {
    const values = leveled.map(p => p[axis]);
    const min = Math.min(...values), max = Math.max(...values);
    return { center: (min + max) / 2, size: max - min };
  };
  const horizontal = bounds("x"), vertical = bounds("y");
  const side = Math.max(horizontal.size, vertical.size) * 1.28;
  const size = Math.min(2048, Math.max(512, Math.round(side)));
  canvas.width = canvas.height = size;
  ctx.imageSmoothingQuality = "high";
  ctx.translate(size / 2, size / 2);
  ctx.scale(size / side, size / side);
  ctx.translate(-horizontal.center, vertical.center);
  ctx.rotate(roll);
  ctx.drawImage(image, 0, 0);
  const uv = leveled.flatMap(p => [0.5 + (p.x - horizontal.center) / side, 0.5 + (p.y - vertical.center) / side]);

  // Undo the view rotation (column-major, normalized basis), then register at the nose bridge.
  const basis = [0, 4, 8].map(i => new Vector3(matrix[i], matrix[i+1], matrix[i+2]).normalize());
  const scale = pixels[10]!.distanceTo(pixels[152]!);
  if (!(scale > 0) || pixels.length !== 468) throw new Retake(angle, "Try a clearer photo.");
  const vertices = pixels.map(p => {
    const delta = p.clone().sub(pixels[168]!);
    return new Vector3(delta.dot(basis[0]!), delta.dot(basis[1]!), delta.dot(basis[2]!)).divideScalar(scale);
  });
  return { canvas, uv, vertices, image, points, leveled };
}

export async function reconstruct(photos: DemoPhotos, progress: (step: number) => void): Promise<Scan> {
  const detector = await createFaceLandmarker("IMAGE");
  const views = [];
  try {
    for (const { angle } of DEMO_ANGLES) {
      const image = new Image();
      image.src = photos[angle] ?? "";
      await image.decode();
      views.push(analyze(detector, image, angle));
    }
  } finally { detector.close(); }
  progress(1);
  const [front, left, right] = views;
  if (!front || !left || !right) throw new Error("Missing view");
  const references = { front: front.canvas.toDataURL(), left: left.canvas.toDataURL(), right: right.canvas.toDataURL() };
  const geometry = new BufferGeometry();
  // Favor the frontal silhouette and average depth with both registered oblique views.
  const positions = front.vertices.flatMap((p, i) => {
    const a = left.vertices[i]!, b = right.vertices[i]!;
    return [p.x, p.y, (2 * p.z + a.z + b.z) / 4];
  });
  const { FaceLandmarker } = await import("@mediapipe/tasks-vision");
  const edges = FaceLandmarker.FACE_LANDMARKS_TESSELATION;
  const indices: number[] = [];
  for (let i = 0; i < edges.length; i += 3) {
    const a = edges[i]!, b = edges[i+1]!, c = edges[i+2]!;
    if (a.end !== b.start || b.end !== c.start || c.end !== a.start) throw new Error("Invalid face topology");
    indices.push(a.start, b.start, c.start);
  }
  // The tracking topology leaves open eye and inner-lip loops. Close each
  // with a textured fan so the background cannot show through the preview.
  const openings = [
    [157,173,133,155,154,153,145,144,163,7,33,246,161,160,159,158],
    [387,388,466,263,249,390,373,374,380,381,382,362,398,384,385,386],
    [14,87,178,88,95,78,191,80,81,82,13,312,311,310,415,308,324,318,402,317],
  ];
  for (const loop of openings) {
    const center = positions.length / 3;
    for (const [array, stride] of [[positions, 3], [front.uv, 2]] as const) {
      for (let axis = 0; axis < stride; axis++) {
        array.push(loop.reduce((sum, i) => sum + array[i * stride + axis]!, 0) / loop.length);
      }
    }
    loop.forEach((v, i) => indices.push(center, loop[(i + 1) % loop.length]!, v));
  }
  geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
  geometry.setAttribute("uv", new Float32BufferAttribute(front.uv, 2));
  geometry.setIndex(indices);
  geometry.center();
  geometry.scale(0.2, 0.2, 0.2);
  geometry.computeVertexNormals();
  progress(2);
  const map = new CanvasTexture(front.canvas);
  map.colorSpace = SRGBColorSpace;
  const material = new MeshBasicMaterial({ map, side: DoubleSide });
  const mesh = new Mesh(geometry, material);
  mesh.name = "Estimated facial surface";
  try {
    const glb = await new GLTFExporter().parseAsync(mesh, { binary: true });
    if (!(glb instanceof ArrayBuffer)) throw new Error("Expected binary GLB");
    progress(3);
    const description = await describe(front.image, front.points, front.leveled);
    return { references, glb, description };
  } finally { map.dispose(); material.dispose(); geometry.dispose(); }
}
