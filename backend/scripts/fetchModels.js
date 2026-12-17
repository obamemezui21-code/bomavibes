// Downloads the models too big for git into backend/models/ (run by
// `npm install` through postinstall, so deploy.sh fetches them). Skips a
// model already there with the right checksum. Never fails the install: if
// the download fails, photo analysis runs without that model (see
// src/services/photoAnalysis.js) and the next install tries again.
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const MODELS_DIR = path.join(__dirname, "..", "models");

const MODELS = [
  {
    // YuNet face detector (MIT, OpenCV Zoo); provides the five landmarks SFace needs.
    file: "attendance-face-detector-yunet.onnx",
    url: "https://media.githubusercontent.com/media/opencv/opencv_zoo/main/models/face_detection_yunet/face_detection_yunet_2023mar.onnx",
    sha256: "8f2383e4dd3cfbb4553ea8718107fc0423210dc964f9f4280604804ed2552fa4",
  },
  {
    // SFace face-recognition model (Apache-2.0, OpenCV Zoo), quantized for CPU inference.
    file: "attendance-face-recognition-sface-int8.onnx",
    url: "https://media.githubusercontent.com/media/opencv/opencv_zoo/main/models/face_recognition_sface/face_recognition_sface_2021dec_int8.onnx",
    sha256: "2b0e941e6f16cc048c20aee0c8e31f569118f65d702914540f7bfdc14048d78a",
  },
  {
    // CLIP ViT-B/32 image encoder, int8 (MIT licence, via Xenova on Hugging Face).
    file: "clip-vision-q8.onnx",
    url: "https://huggingface.co/Xenova/clip-vit-base-patch32/resolve/d15189d7028b43f1d3e65039190477f6af591c2a/onnx/vision_model_quantized.onnx",
    sha256: "583fd1110a514667812fee7d684952aaf82a99b959760c8d7dca7e0ab9839299",
  },
  {
    // NSFW detector (ViT, Apache-2.0, AdamCodd on Hugging Face), int8 — blurs
    // sensitive chat photos (src/services/chatPhotoSafety.js).
    file: "nsfw-vit-q8.onnx",
    url: "https://huggingface.co/AdamCodd/vit-base-nsfw-detector/resolve/8587de998f441aac03fdd57a85d2e4cb808c7d64/onnx/model_quantized.onnx",
    sha256: "432763a6899ebc418c55f784b98f90565e5fc694c778d2ffcb0294b12f6a7404",
  },
];

function sha256(file) {
  return crypto.createHash("sha256").update(fs.readFileSync(file)).digest("hex");
}

async function fetchModel({ file, url, sha256: expected }) {
  const dest = path.join(MODELS_DIR, file);
  if (fs.existsSync(dest) && sha256(dest) === expected) return console.log(`✓ ${file}`);

  console.log(`⬇ ${file}…`);
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${file}: HTTP ${res.status}`);
  const data = Buffer.from(await res.arrayBuffer());
  const got = crypto.createHash("sha256").update(data).digest("hex");
  if (got !== expected) throw new Error(`${file}: checksum mismatch`);
  const tmp = `${dest}.download`;
  fs.writeFileSync(tmp, data);
  fs.renameSync(tmp, dest);
  console.log(`✓ ${file}`);
}

(async () => {
  fs.mkdirSync(MODELS_DIR, { recursive: true });
  for (const model of MODELS) {
    try {
      await fetchModel(model);
    } catch (err) {
      console.warn(`⚠️  Modèle ${model.file} non téléchargé : ${err.message}`);
    }
  }
})();
