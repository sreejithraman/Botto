import { mountAvatar } from './upstream/dom/index.js';
import { fluffy } from './upstream/dom/materials/fluffy.js';
import { glass } from './upstream/dom/materials/glass.js';
import { DEFAULT_DEPTH, liveFrame } from './upstream/render.js';
import { mountCanvas, paintCanvas, releaseCanvas } from './upstream/dom/paint.js';
import { stateOptions } from './states';

const materials = { fluffy, glass };

export function mount(host: HTMLElement, input: any) {
  let current = { ...input };
  const options = () => stateOptions({ ...current, material: materials[current.texture] ?? 'flat', followPointer: false });
  const avatar = mountAvatar(host, options());
  return {
    update(next: any) {
      current = { ...current, ...next };
      avatar.update(options());
    },
    destroy: () => avatar.destroy(),
  };
}

export async function render(input: any) {
  const size = input.size ?? 160;
  const output = document.createElement('canvas');
  output.width = output.height = Math.round(size * (input.scale ?? 1));
  await new Promise(requestAnimationFrame);
  const frame = liveFrame(input.definition, stateOptions({ ...input, size, gaze: input.lookAt, reducedMotion: true }));
  const surface = mountCanvas(document.createElement('div'), '', input.definition, input.depth ?? DEFAULT_DEPTH);
  try {
    // Use the same still painter as mountAvatar, with the requested bitmap resolution.
    const paintSize = output.width / (window.devicePixelRatio || 1);
    paintCanvas(surface, frame, paintSize, frame.color, frame.ink, materials[input.texture] ?? 'flat');
    output.getContext('2d')!.drawImage(surface.canvas, surface.left, surface.top);
    return output.toDataURL('image/png').split(',')[1];
  } finally {
    releaseCanvas(surface);
  }
}
