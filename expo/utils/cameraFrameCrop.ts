import * as ImageManipulator from "expo-image-manipulator";

/** Khung xanh CCCD trên màn chụp đăng ký */
export const ID_CARD_FRAME = { width: 280, height: 180 };
export const ID_CARD_ASPECT = ID_CARD_FRAME.width / ID_CARD_FRAME.height;

/** Khung xanh khuôn mặt */
export const FACE_FRAME = { width: 240, height: 300 };
export const FACE_ASPECT = FACE_FRAME.width / FACE_FRAME.height;

export type FrameRect = { x: number; y: number; width: number; height: number };

/**
 * Crop ảnh camera theo vùng khung overlay (preview kiểu cover).
 */
export async function cropPhotoToOverlayFrame(
  photoUri: string,
  photoWidth: number,
  photoHeight: number,
  frame: FrameRect,
  screenWidth: number,
  screenHeight: number
): Promise<string> {
  const scale = Math.max(screenWidth / photoWidth, screenHeight / photoHeight);
  const displayedW = photoWidth * scale;
  const displayedH = photoHeight * scale;
  const offsetX = (displayedW - screenWidth) / 2;
  const offsetY = (displayedH - screenHeight) / 2;

  let originX = (offsetX + frame.x) / scale;
  let originY = (offsetY + frame.y) / scale;
  let cropW = frame.width / scale;
  let cropH = frame.height / scale;

  originX = Math.max(0, Math.round(originX));
  originY = Math.max(0, Math.round(originY));
  cropW = Math.min(Math.round(cropW), photoWidth - originX);
  cropH = Math.min(Math.round(cropH), photoHeight - originY);

  if (cropW < 8 || cropH < 8) {
    return photoUri;
  }

  const result = await ImageManipulator.manipulateAsync(
    photoUri,
    [{ crop: { originX, originY, width: cropW, height: cropH } }],
    { compress: 0.88, format: ImageManipulator.SaveFormat.JPEG }
  );
  return result.uri;
}
