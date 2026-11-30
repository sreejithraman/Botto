import { mountAvatar } from './upstream/dom/index.js';
import { fluffy } from './upstream/dom/materials/fluffy.js';
import { glass } from './upstream/dom/materials/glass.js';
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
  const host = document.createElement('div');
  const size = input.size ?? 160, scale = input.scale ?? 1;
  host.style.width = host.style.height = size + 'px';
  document.body.append(host);
  let avatar: ReturnType<typeof mount> | undefined;
  try {
    avatar = mount(host, { ...input, still: true });
    await new Promise(requestAnimationFrame);
    const canvas = host.querySelector('canvas');
    if (!canvas) throw new Error('Material canvas unavailable');
    const output = document.createElement('canvas');
    output.width = output.height = Math.round(size * scale);
    const hostBounds = host.getBoundingClientRect(), bounds = canvas.getBoundingClientRect();
    const pixels = output.width / hostBounds.width;
    output.getContext('2d')!.drawImage(canvas, (bounds.left - hostBounds.left) * pixels,
      (bounds.top - hostBounds.top) * pixels, bounds.width * pixels, bounds.height * pixels);
    return output.toDataURL('image/png').split(',')[1];
  } finally {
    avatar?.destroy();
    host.remove();
  }
}
