const sharp  = require('sharp');
const path   = require('path');
const fs     = require('fs');
const logger = require('./logger');

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function escapeXml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function formatTimestamp(timestamp) {
  const date = timestamp instanceof Date ? timestamp : new Date(timestamp);
  if (Number.isNaN(date.getTime())) return 'N/A';

  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Ho_Chi_Minh',
    hour12: false,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).formatToParts(date);

  const map = {};
  for (const part of parts) {
    if (part.type !== 'literal') {
      map[part.type] = part.value;
    }
  }

  return `${map.day || '00'}/${map.month || '00'}/${map.year || '0000'} ${map.hour || '00'}:${map.minute || '00'}:${map.second || '00'}`;
}

function formatCoordinate(value) {
  const number = Number(value);
  if (Number.isNaN(number)) return 'N/A';
  return number.toFixed(6);
}

function buildFooterSvg({
  width,
  footerHeight,
  checkInId,
  timestamp,
  gps,
  targetName,
  faceVerified,
  gpsVerified,
}) {
  const paddingX = clamp(Math.round(width * 0.035), 24, 48);
  const paddingY = clamp(Math.round(footerHeight * 0.12), 22, 40);
  const titleSize = clamp(Math.round(footerHeight * 0.115), 24, 42);
  const bodySize = clamp(Math.round(footerHeight * 0.075), 18, 28);
  const lineHeight = clamp(Math.round(bodySize * 1.45), 26, 40);

  const titleY = paddingY + titleSize;
  const lines = [
    formatTimestamp(timestamp),
    'Muc tieu:',
    targetName || 'Chua xac dinh',
    'GPS:',
    formatCoordinate(gps?.lat),
    formatCoordinate(gps?.lng),
    `CheckIn ID: ${checkInId || 'N/A'}`,
    gpsVerified ? '✓ GPS VERIFIED' : 'GPS UNVERIFIED',
    faceVerified ? '✓ FACE VERIFIED' : 'FACE UNVERIFIED',
  ];

  const textNodes = lines.map((line, index) => {
    const y = titleY + 18 + ((index + 1) * lineHeight);
    const className = index >= lines.length - 2 ? 'status' : 'info';
    return `<text x="${paddingX}" y="${y}" class="${className}">${escapeXml(line)}</text>`;
  }).join('');

  return Buffer.from(`
    <svg width="${width}" height="${footerHeight}" xmlns="http://www.w3.org/2000/svg">
      <style>
        .title { fill: #FFFFFF; font-size: ${titleSize}px; font-family: Arial, sans-serif; font-weight: 700; }
        .info { fill: #FFFFFF; font-size: ${bodySize}px; font-family: Arial, sans-serif; font-weight: 400; }
        .status { fill: #FFFFFF; font-size: ${bodySize}px; font-family: Arial, sans-serif; font-weight: 700; }
      </style>
      <rect width="${width}" height="${footerHeight}" fill="rgba(0, 0, 0, 0.7)" />
      <text x="${paddingX}" y="${titleY}" class="title">MOVIE LEGEND SECURITY</text>
      ${textNodes}
    </svg>
  `);
}

async function buildLogoBuffer(width) {
  const logoPath = path.join(__dirname, '..', 'uploads', 'logo.png');
  if (!fs.existsSync(logoPath)) return null;

  const logoWidth = clamp(Math.round(width * 0.18), 100, 240);
  return sharp(logoPath)
    .resize({ width: logoWidth, fit: 'inside', withoutEnlargement: true })
    .png()
    .toBuffer();
}

async function addWatermark(inputPath, options = {}) {
  try {
    const image = sharp(inputPath).rotate();
    const metadata = await image.metadata();
    const width = metadata.width;
    const height = metadata.height;

    if (!width || !height) return null;

    const footerHeight = clamp(Math.round(height * 0.32), 240, 420);
    const originalBuffer = await image.toBuffer();
    const previewHeight = Math.min(height, footerHeight);
    const footerPreview = await sharp(originalBuffer)
      .extract({ left: 0, top: Math.max(0, height - previewHeight), width, height: previewHeight })
      .resize({ width, height: footerHeight, fit: 'fill' })
      .blur(18)
      .modulate({ brightness: 0.45, saturation: 0.9 })
      .png()
      .toBuffer();

    const footerOverlay = buildFooterSvg({
      width,
      footerHeight,
      checkInId: options.checkInId,
      timestamp: options.timestamp,
      gps: options.gps,
      targetName: options.targetName,
      faceVerified: options.faceVerified,
      gpsVerified: options.gpsVerified,
    });

    const logoBuffer = await buildLogoBuffer(width);
    const canvas = sharp({
      create: {
        width,
        height: height + footerHeight,
        channels: 4,
        background: { r: 0, g: 0, b: 0, alpha: 1 },
      },
    });

    const composite = [
      { input: originalBuffer, left: 0, top: 0 },
      { input: footerPreview, left: 0, top: height },
      { input: footerOverlay, left: 0, top: height },
    ];

    if (logoBuffer) {
      composite.push({
        input: logoBuffer,
        left: clamp(Math.round(width * 0.02), 16, 32),
        top: clamp(Math.round(height * 0.02), 16, 32),
      });
    }

    const parsed = path.parse(inputPath);
    const outputPath = path.join(parsed.dir, `wm_${parsed.name}.jpg`);

    await canvas
      .composite(composite)
      .jpeg({
        quality: 93,
        chromaSubsampling: '4:4:4',
        mozjpeg: true,
      })
      .withMetadata()
      .toFile(outputPath);

    return outputPath;
  } catch (error) {
    logger.error({ tag: '[WATERMARK]', msg: 'error adding watermark', err: error });
    return null;
  }
}

module.exports = { addWatermark };
