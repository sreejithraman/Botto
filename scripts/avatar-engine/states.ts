import { stateDefinition } from './upstream/motion.js';
const question = {
  id: 'botto-question',
  parts: ({ unit: u, time }) => {
    const arc = (r, large, sweep, x, y) => `A${r * u} ${r * u} 0 ${large} ${sweep} ${x * u} ${y * u}`;
    const hook = [`M${-0.26 * u} ${-0.062 * u}`, arc(0.26, 1, 1, 0.13, 0.163), arc(0.08, 0, 0, 0.09, 0.232), arc(0.09, 0, 1, -0.09, 0.232), arc(0.26, 0, 1, 0.04, 0.007), arc(0.08, 1, 0, -0.08, -0.062), arc(0.09, 0, 1, -0.26, -0.062), 'Z'].join('');
    const w = 0.52 * u, h = 0.645 * u, r = 0.115 * u, gap = 0.1 * u;
    const dot = `M${r} 0A${r} ${r} 0 1 1 ${-r} 0A${r} ${r} 0 1 1 ${r} 0Z`;
    const top = -(h + gap + 2 * r) / 2;
    const turn = 0.12 * Math.sin(2.4 * time);
    return [
      { shape: 'botto-question-hook', d: hook, box: { x: -w / 2, y: -h / 2, w, h }, x: 0, y: top + h / 2, turn, scale: 1 },
      { shape: 'botto-question-dot', d: dot, box: { x: -r, y: -r, w: 2 * r, h: 2 * r }, x: 0, y: -top - r, turn, scale: 1, round: true },
    ];
  },
};

export const customStates = {
  asking: { id: 'botto-asking', pose: () => ({ marks: [{ mark: question, weight: 1 }] }) },
  sleeping: {
    id: 'botto-sleeping',
    pose: (ctx) => ({ ...ctx.rest(2.2), blink: 1, gazeY: 0.5, gazeX: 0, roll: 4 + 2 * ctx.wave(7), sy: 1 + 0.02 * ctx.wave(4.5), sx: 1 - 0.012 * ctx.wave(4.5) }),
  },
  replying: { id: 'botto-replying', pose: (ctx) => ({ ...stateDefinition('working').pose(ctx), ribbons: 0 }) },
};

const fallback = { asking: 'waiting', sleeping: 'idle', replying: 'working' };

export function stateOptions(options: any, useCustom = true) {
  const state = options.state ?? (options.motion === 'thinking' ? 'thinking' : 'idle');
  const mood = options.mood ?? (options.motion === 'happy' || state === 'replying' ? 'happy' : 'neutral');
  return { ...options, state: (useCustom ? customStates[state] : undefined) ?? fallback[state] ?? state, mood };
}

export function withStateFallback<T>(options: any, draw: (resolved: any, retry: boolean) => T): T {
  try { return draw(stateOptions(options), false); }
  catch (error) {
    if (!Object.prototype.hasOwnProperty.call(customStates, options.state)) throw error;
    return draw({ ...stateOptions(options, false), motionBlend: undefined }, true);
  }
}
