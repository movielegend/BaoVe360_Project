const FACE_QUALITY_MSG = {
  NO_FACE:             'Không phát hiện khuôn mặt. Đảm bảo mặt nhìn rõ vào camera.',
  MULTIPLE_FACES:      'Phát hiện nhiều hơn 1 khuôn mặt. Chỉ để 1 người trong khung hình.',
  LOW_FACE_CONFIDENCE: 'Khuôn mặt không rõ. Đứng ở nơi đủ sáng và nhìn thẳng vào camera.',
  FACE_TOO_SMALL:      'Khuôn mặt quá nhỏ. Đưa mặt lại gần camera hơn.',
  IMAGE_TOO_DARK:      'Ảnh quá tối. Vui lòng ra nơi sáng hơn.',
  IMAGE_OVEREXPOSED:   'Ảnh quá sáng. Tránh ánh sáng chiếu thẳng vào mặt.',
  IMAGE_TOO_BLURRY:    'Ảnh bị mờ. Giữ yên tay và camera khi chụp.',
  FACE_YAW_TOO_HIGH:   'Khuôn mặt quay quá nhiều. Nhìn thẳng vào camera.',
  FACE_ROLL_TOO_HIGH:  'Khuôn mặt nghiêng quá nhiều. Giữ đầu thẳng đứng.',
  FACE_POSSIBLY_OCCLUDED: 'Khuôn mặt bị che khuất. Bỏ kính, khẩu trang hoặc vật che mặt.',
  INVALID_IMAGE:       'Ảnh không hợp lệ. Vui lòng chụp lại.',
};

const ANGLE_LABELS = { front: 'nhìn thẳng', left: 'quay trái', right: 'quay phải' };

module.exports = { FACE_QUALITY_MSG, ANGLE_LABELS };
