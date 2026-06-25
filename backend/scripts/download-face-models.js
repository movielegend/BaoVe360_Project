/**
 * Tải model face-api (SSD + landmarks + FaceNet descriptor) vào backend/models/face-api
 * Chạy: node backend/scripts/download-face-models.js
 */
const fs = require('fs');
const path = require('path');
const https = require('https');

const BASE = 'https://raw.githubusercontent.com/vladmandic/face-api/master/model';
const OUT = path.join(__dirname, '..', 'models', 'face-api');

const FILES = [
  'ssd_mobilenetv1_model-weights_manifest.json',
  'ssd_mobilenetv1_model.bin',
  'face_landmark_68_model-weights_manifest.json',
  'face_landmark_68_model.bin',
  'face_recognition_model-weights_manifest.json',
  'face_recognition_model.bin',
];

function download(url, dest) {
  return new Promise((resolve, reject) => {
    const temp = `${dest}.tmp`;
    const file = fs.createWriteStream(temp);
    https.get(url, (res) => {
      if (res.statusCode === 301 || res.statusCode === 302) {
        return file.close(() => {
          fs.rmSync(temp, { force: true });
          download(res.headers.location, dest).then(resolve).catch(reject);
        });
      }
      if (res.statusCode !== 200) {
        file.close();
        fs.rmSync(temp, { force: true });
        return reject(new Error(`Download failed (${res.statusCode}): ${url}`));
      }
      res.pipe(file);
      file.on('finish', () => file.close(() => {
        fs.renameSync(temp, dest);
        resolve();
      }));
    }).on('error', (error) => {
      file.close();
      fs.rmSync(temp, { force: true });
      reject(error);
    });
  });
}

async function main() {
  fs.mkdirSync(OUT, { recursive: true });
  for (const f of FILES) {
    const url = `${BASE}/${f}`;
    const dest = path.join(OUT, f);
    process.stdout.write(`Downloading ${f}...\n`);
    await download(url, dest);
  }
  console.log('✅ Face-api models ready at', OUT);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
