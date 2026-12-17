const fs = require("fs");
const path = require("path");
const sharp = require("sharp");
const ort = require("onnxruntime-node");

const MODELS_DIR = path.join(__dirname, "..", "..", "models");
const DETECTOR_PATH = path.join(MODELS_DIR, "attendance-face-detector-yunet.onnx");
const RECOGNIZER_PATH = path.join(MODELS_DIR, "attendance-face-recognition-sface-int8.onnx");
const INPUT_SIZE = 640;
const FACE_SIZE = 112;
const STRIDES = [8, 16, 32];
const DESTINATION = [
    [38.2946, 51.6963],
    [73.5318, 51.5014],
    [56.0252, 71.7366],
    [41.5493, 92.3655],
    [70.7299, 92.2041],
];

const sessions = new Map();

function getSession(file) {
    if (!fs.existsSync(file)) throw new Error("Le modèle local de reconnaissance faciale n’est pas installé.");
    if (!sessions.has(file)) {
        sessions.set(
            file,
            ort.InferenceSession.create(file, { logSeverityLevel: 3 }).catch((error) => {
                sessions.delete(file);
                throw error;
            }),
        );
    }
    return sessions.get(file);
}

function intersectionOverUnion(a, b) {
    const width = Math.max(0, Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x));
    const height = Math.max(0, Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y));
    const intersection = width * height;
    const union = a.width * a.height + b.width * b.height - intersection;
    return union > 0 ? intersection / union : 0;
}

function decodeFaces(outputs) {
    const faces = [];
    for (let level = 0; level < STRIDES.length; level++) {
        const stride = STRIDES[level];
        const cols = INPUT_SIZE / stride;
        const rows = INPUT_SIZE / stride;
        const cls = outputs[`cls_${stride}`]?.data;
        const obj = outputs[`obj_${stride}`]?.data;
        const bbox = outputs[`bbox_${stride}`]?.data;
        const keypoints = outputs[`kps_${stride}`]?.data;
        if (!cls || !obj || !bbox || !keypoints) throw new Error("Les sorties du détecteur facial sont invalides.");

        for (let row = 0; row < rows; row++) {
            for (let col = 0; col < cols; col++) {
                const index = row * cols + col;
                const score = Math.sqrt(Math.min(1, Math.max(0, cls[index])) * Math.min(1, Math.max(0, obj[index])));
                if (score < 0.8) continue;

                const offset = index * 4;
                const centerX = (col + bbox[offset]) * stride;
                const centerY = (row + bbox[offset + 1]) * stride;
                const width = Math.exp(Math.min(10, bbox[offset + 2])) * stride;
                const height = Math.exp(Math.min(10, bbox[offset + 3])) * stride;
                const pointsOffset = index * 10;
                const points = [];
                for (let point = 0; point < 5; point++) {
                    points.push([
                        (keypoints[pointsOffset + point * 2] + col) * stride,
                        (keypoints[pointsOffset + point * 2 + 1] + row) * stride,
                    ]);
                }
                faces.push({ x: centerX - width / 2, y: centerY - height / 2, width, height, points, score });
            }
        }
    }

    const kept = [];
    for (const face of faces.sort((a, b) => b.score - a.score)) {
        if (kept.every((other) => intersectionOverUnion(other, face) < 0.3)) kept.push(face);
    }
    return kept;
}

async function detectSingleFace(image) {
    const { data } = await sharp(image, { limitInputPixels: 25_000_000 })
        .rotate()
        .resize(INPUT_SIZE, INPUT_SIZE, { fit: "contain", background: { r: 0, g: 0, b: 0 } })
        .removeAlpha()
        .raw()
        .toBuffer({ resolveWithObject: true });

    const plane = INPUT_SIZE * INPUT_SIZE;
    const input = new Float32Array(3 * plane);
    for (let i = 0; i < plane; i++) {
        input[i] = data[i * 3 + 2];
        input[plane + i] = data[i * 3 + 1];
        input[2 * plane + i] = data[i * 3];
    }

    const session = await getSession(DETECTOR_PATH);
    const output = await session.run({
        [session.inputNames[0]]: new ort.Tensor("float32", input, [1, 3, INPUT_SIZE, INPUT_SIZE]),
    });
    const faces = decodeFaces(output);
    if (faces.length !== 1) throw new Error(faces.length ? "Une seule personne doit apparaître dans l’image." : "Aucun visage net n’a été détecté.");
    if (faces[0].width < 64 || faces[0].height < 64) throw new Error("Rapproche-toi de la caméra pour que le visage soit suffisamment visible.");
    return { data, face: faces[0] };
}

function alignmentTransform(sourcePoints) {
    const sourceMean = [0, 0];
    const destinationMean = [0, 0];
    for (let i = 0; i < 5; i++) {
        sourceMean[0] += sourcePoints[i][0] / 5;
        sourceMean[1] += sourcePoints[i][1] / 5;
        destinationMean[0] += DESTINATION[i][0] / 5;
        destinationMean[1] += DESTINATION[i][1] / 5;
    }
    let a = 0;
    let b = 0;
    let denominator = 0;
    for (let i = 0; i < 5; i++) {
        const sx = sourcePoints[i][0] - sourceMean[0];
        const sy = sourcePoints[i][1] - sourceMean[1];
        const dx = DESTINATION[i][0] - destinationMean[0];
        const dy = DESTINATION[i][1] - destinationMean[1];
        a += sx * dx + sy * dy;
        b += sx * dy - sy * dx;
        denominator += sx * sx + sy * sy;
    }
    if (!denominator) throw new Error("Impossible d’aligner le visage détecté.");
    a /= denominator;
    b /= denominator;
    const tx = destinationMean[0] - a * sourceMean[0] + b * sourceMean[1];
    const ty = destinationMean[1] - b * sourceMean[0] - a * sourceMean[1];
    return { a, b, tx, ty };
}

function alignedRgbImage(data, points) {
    const transform = alignmentTransform(points);
    const determinant = transform.a * transform.a + transform.b * transform.b;
    const output = new Uint8Array(FACE_SIZE * FACE_SIZE * 3);
    for (let y = 0; y < FACE_SIZE; y++) {
        for (let x = 0; x < FACE_SIZE; x++) {
            const dx = x - transform.tx;
            const dy = y - transform.ty;
            const sourceX = (transform.a * dx + transform.b * dy) / determinant;
            const sourceY = (-transform.b * dx + transform.a * dy) / determinant;
            const x0 = Math.floor(sourceX);
            const y0 = Math.floor(sourceY);
            const x1 = x0 + 1;
            const y1 = y0 + 1;
            const fx = sourceX - x0;
            const fy = sourceY - y0;
            const destination = (y * FACE_SIZE + x) * 3;
            for (let channel = 0; channel < 3; channel++) {
                const sample = (sx, sy) => {
                    if (sx < 0 || sy < 0 || sx >= INPUT_SIZE || sy >= INPUT_SIZE) return 0;
                    return data[(sy * INPUT_SIZE + sx) * 3 + channel];
                };
                const top = sample(x0, y0) * (1 - fx) + sample(x1, y0) * fx;
                const bottom = sample(x0, y1) * (1 - fx) + sample(x1, y1) * fx;
                output[destination + channel] = Math.round(top * (1 - fy) + bottom * fy);
            }
        }
    }
    return output;
}

async function extractFaceEmbedding(image) {
    const { data, face } = await detectSingleFace(image);
    const aligned = alignedRgbImage(data, face.points);
    const plane = FACE_SIZE * FACE_SIZE;
    const input = new Float32Array(3 * plane);
    for (let i = 0; i < plane; i++) {
        input[i] = aligned[i * 3];
        input[plane + i] = aligned[i * 3 + 1];
        input[2 * plane + i] = aligned[i * 3 + 2];
    }
    const session = await getSession(RECOGNIZER_PATH);
    const output = await session.run({
        [session.inputNames[0]]: new ort.Tensor("float32", input, [1, 3, FACE_SIZE, FACE_SIZE]),
    });
    const embedding = output[session.outputNames[0]]?.data;
    if (!embedding?.length || [...embedding].some((value) => !Number.isFinite(value))) {
        throw new Error("Le modèle facial n’a pas produit de gabarit valide.");
    }
    return Array.from(embedding);
}

module.exports = { extractFaceEmbedding, decodeFaces, alignmentTransform };
