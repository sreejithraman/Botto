import { mountAvatar } from './upstream/dom/index.js';
import { fluffy } from './upstream/dom/materials/fluffy.js';
import { glass } from './upstream/dom/materials/glass.js';
import { stateOptions } from './states';
const materials = { fluffy, glass };
export function mount(host: HTMLElement, input: any) {
  const options = (value: any) => stateOptions({ ...value, material: materials[value.texture] ?? 'flat', followPointer: false });
  const avatar = mountAvatar(host, options(input));
  return { update: (value: any) => avatar.update(options(value)), destroy: () => avatar.destroy() };
}
export async function render(input: any) {
  const host = document.createElement('div');
  const size = input.size ?? 160, scale = input.scale ?? 1;
  host.style.width = host.style.height = size + 'px';
  document.body.append(host);
  const avatar = mount(host, { ...input, still: true });
  try {
    await new Promise(requestAnimationFrame);
    const canvas = host.querySelector('canvas');
    if (!canvas) throw new Error('Material canvas unavailable');
    const output = document.createElement('canvas');
    output.width = output.height = Math.round(size * scale);
    output.getContext('2d')!.drawImage(canvas, 0, 0, output.width, output.height);
    return output.toDataURL('image/png').split(',')[1];
  } finally { avatar.destroy(); host.remove(); }
}
