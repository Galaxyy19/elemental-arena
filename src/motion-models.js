export const VISION_CDN = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.21';
export const DEFAULT_MODEL = 'lite';
export const POSE_MODELS = Object.fromEntries(['lite', 'full', 'heavy'].map(quality => [quality,
  `https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_${quality}/float16/1/pose_landmarker_${quality}.task`
]));

export async function loadPoseDetector(quality = DEFAULT_MODEL, numPoses = 1) {
  // Two players stand further back and look smaller, so the shared-camera detector accepts
  // slightly less confident detections. Gesture code still checks landmark visibility.
  const confidence = numPoses > 1 ? .4 : .55;
  const { FilesetResolver, PoseLandmarker } = await import(VISION_CDN + '/vision_bundle.mjs');
  const files = await FilesetResolver.forVisionTasks(VISION_CDN + '/wasm');
  return PoseLandmarker.createFromOptions(files, {
    baseOptions: { modelAssetPath: POSE_MODELS[quality], delegate: 'CPU' },
    runningMode: 'VIDEO', numPoses, minPoseDetectionConfidence: confidence,
    minPosePresenceConfidence: confidence, minTrackingConfidence: confidence, outputSegmentationMasks: false
  });
}
