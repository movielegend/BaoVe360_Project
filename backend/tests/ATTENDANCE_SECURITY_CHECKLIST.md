# Attendance Security Acceptance Checklist

Preconditions:

- Run `npm run face-models`.
- Configure `GEMINI_API_KEY`.
- Apply `sql/checkins-multilayer-verification.sql`.
- Re-enroll the test employee with a clear, front-facing photo.
- Test on a physical device with front camera and GPS enabled.

Expected rejection cases:

- Ceiling, wall, headphones, mouse, or chair: `NO_FACE`.
- Two people in frame: `MULTIPLE_FACES`.
- Face too small: `FACE_TOO_SMALL`.
- Dark image: `IMAGE_TOO_DARK`.
- Blurry image: `IMAGE_TOO_BLURRY`.
- Covered face or unreliable landmarks: `FACE_POSSIBLY_OCCLUDED`.
- Different employee: `mismatch`.
- Phone/laptop replay: `SCREEN_PHOTO` or failed liveness.
- Printed replay: `PRINTED_PHOTO` or failed liveness.
- AI-generated face: `AI_GENERATED`.
- Invalid/timeout Gemini response: `UNKNOWN`, never accepted.
- Wrong liveness direction or static second image: `LIVENESS_ACTION_NOT_DETECTED`.
- Different person in liveness image: `LIVENESS_IDENTITY_MISMATCH`.
- Outside target radius: `GPS_OUTSIDE_GEOFENCE`.
- Missing/expired/replayed challenge: liveness challenge error.
- Network unavailable: no CheckIns row and no success state in the app.

Expected acceptance case:

- Exactly one real employee, clear front-facing image, correct GPS, matching registered face,
  Gemini `REAL_PERSON` confidence at least 80, and the requested head turn.

Database verification:

- Successful row contains `faceDistance`, `faceSimilarity`, `geminiResult`,
  `livenessResult`, and `verificationScore`.
- `originalPhotoUri` points to the untouched image.
- `displayPhotoUri` points to `wm_<filename>.jpg`.
- Rejected attempts create neither a CheckIns row nor a watermark.
