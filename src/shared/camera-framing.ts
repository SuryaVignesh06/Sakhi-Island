export const CAMERA_SHAPES = { circle: 'Circle', rounded: 'Square', wide: 'Rectangle' } as const;
export const CAMERA_FRAME_SIZES = {
  circle: { w: 176, h: 176 },
  rounded: { w: 184, h: 184 },
  wide: { w: 236, h: 142 },
} as const;

export function cameraCornerRadius(width: number, height: number) {
  return Math.min(width, height) * 0.12;
}

export function fitCameraFrame(width: number, height: number, aspectRatio: number) {
  return {
    width: Math.max(1, Math.round(Math.min(width, height * aspectRatio))),
    height: Math.max(1, Math.round(Math.min(height, width / aspectRatio))),
  };
}
