// Lista pura (sem dependências) para poder ser usada dentro do workflow.
export const ENDPOINTS = {
  referenceImage: "fal-ai/nano-banana-pro",
  keyframe: "fal-ai/nano-banana-pro/edit",
  music: "fal-ai/elevenlabs/music",
  tts: "fal-ai/elevenlabs/tts/eleven-v3",
  mergeVideos: "fal-ai/ffmpeg-api/merge-videos",
  compose: "fal-ai/ffmpeg-api/compose",
  extractFrame: "fal-ai/ffmpeg-api/extract-frame",
} as const;
