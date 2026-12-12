// Original synthetic example scenes, written in code. Used for first run, "Reset to samples",
// and by scripts/write-samples.ts to produce public/samples/*.json.
import { SCHEMA_VERSION, type Key, type Layer, type LayerType, type Scene } from './types';

const defaults = (id: string, name: string, type: LayerType, durationMs: number): Layer => ({
  id,
  name,
  type,
  parentId: null,
  inMs: 0,
  outMs: durationMs,
  visible: true,
  transform: { x: 0, y: 0, scale: 1, rotation: 0, opacity: 1 },
  keys: {},
  width: 0,
  height: 0,
  fill: '#ffffff',
  text: '',
  fontSize: 0,
});

const sceneBase = (id: string, name: string, durationMs: number, background: string, layers: Layer[]): Scene => ({
  schema: 'motion-studio-scene',
  version: SCHEMA_VERSION,
  id,
  name,
  width: 1280,
  height: 720,
  fps: 30,
  durationMs,
  background,
  layers,
});

const keys = (...list: [number, number, Key['ease']][]): Key[] => list.map(([t, v, ease]) => ({ t, v, ease }));

/** Title card, 10 seconds: a group fades in, a bar sweeps, a dot pulses, then the group fades out. */
export function titleSample(): Scene {
  const D = 10000;
  const group = defaults('title-group', 'Title block', 'group', D);
  group.transform.x = 640;
  group.transform.y = 360;
  group.keys = { opacity: keys([8000, 1, 'easeInOut'], [9000, 0, 'hold']) };

  const headline = defaults('headline', 'Headline', 'text', D);
  headline.parentId = group.id;
  headline.text = 'MOTION';
  headline.fontSize = 140;
  headline.fill = '#e7e3d4';
  headline.transform = { x: 0, y: -40, scale: 1, rotation: 0, opacity: 0 };
  headline.keys = {
    x: keys([0, -340, 'easeInOut'], [1200, 0, 'hold']),
    opacity: keys([0, 0, 'easeInOut'], [1000, 1, 'hold']),
  };

  const bar = defaults('accent-bar', 'Accent bar', 'rect', D);
  bar.parentId = group.id;
  bar.width = 640;
  bar.height = 12;
  bar.fill = '#f4b942';
  bar.transform = { x: 0, y: 70, scale: 0, rotation: 0, opacity: 1 };
  bar.keys = { scale: keys([800, 0, 'easeInOut'], [1800, 1, 'hold']) };

  const tagline = defaults('tagline', 'Tagline', 'text', D);
  tagline.parentId = group.id;
  tagline.text = 'Deterministic keyframes, frame-exact seeking';
  tagline.fontSize = 40;
  tagline.fill = '#3ec5b0';
  tagline.transform = { x: 0, y: 150, scale: 1, rotation: 0, opacity: 0 };
  tagline.keys = { opacity: keys([2000, 0, 'easeInOut'], [3000, 1, 'hold']) };

  const dot = defaults('pulse-dot', 'Pulse dot', 'ellipse', D);
  dot.width = 60;
  dot.height = 60;
  dot.fill = '#ef6c57';
  dot.transform = { x: 1120, y: 110, scale: 1, rotation: 0, opacity: 1 };
  dot.keys = { scale: pulse(D, 1, 1.6, 1000) };

  return sceneBase('sample-title', 'Title card (sample)', D, '#0d1b2a', [group, headline, bar, tagline, dot]);
}

/** Orbit loop, 6 seconds: a six-spoke wheel rotates with a bead ring while a ball bounces. */
export function orbitSample(): Scene {
  const D = 6000;
  const wheel = defaults('wheel', 'Wheel', 'group', D);
  wheel.transform.x = 640;
  wheel.transform.y = 360;
  wheel.keys = { rotation: keys([0, 0, 'linear'], [D, 360, 'hold']) };

  const layers: Layer[] = [wheel];
  const spokeA = defaults('spoke-a', 'Spoke A', 'rect', D);
  spokeA.parentId = wheel.id;
  spokeA.width = 320;
  spokeA.height = 20;
  spokeA.fill = '#f4b942';
  layers.push(spokeA);

  const spokeB = { ...defaults('spoke-b', 'Spoke B', 'rect', D), parentId: wheel.id, width: 320, height: 20, fill: '#f4b942' };
  spokeB.transform = { ...spokeB.transform, rotation: 60 };
  layers.push(spokeB);

  for (let k = 0; k < 6; k++) {
    const angle = (k * Math.PI) / 3;
    const bead = defaults(`bead-${k}`, `Bead ${k + 1}`, 'ellipse', D);
    bead.parentId = wheel.id;
    bead.width = 40;
    bead.height = 40;
    bead.fill = k % 2 === 0 ? '#3ec5b0' : '#7aa7ff';
    bead.transform = { x: Math.round(Math.cos(angle) * 200), y: Math.round(Math.sin(angle) * 200), scale: 1, rotation: 0, opacity: 1 };
    layers.push(bead);
  }

  const hub = defaults('hub', 'Hub', 'ellipse', D);
  hub.parentId = wheel.id;
  hub.width = 70;
  hub.height = 70;
  hub.fill = '#e7e3d4';
  layers.push(hub);

  const ball = defaults('bouncer', 'Bouncer', 'ellipse', D);
  ball.width = 56;
  ball.height = 56;
  ball.fill = '#ef6c57';
  ball.transform = { x: 200, y: 620, scale: 1, rotation: 0, opacity: 1 };
  ball.keys = {
    x: keys([0, 200, 'linear'], [D, 1080, 'hold']),
    y: bounceKeys(D, 620, 260, 1000),
  };
  layers.push(ball);

  return sceneBase('sample-orbit', 'Orbit loop (sample)', D, '#1b1b2f', layers);
}

export function sampleScenes(): Scene[] {
  return [titleSample(), orbitSample()];
}

/** An empty 10-second, 1280x720 scene for starting from scratch. */
export function blankScene(id: string): Scene {
  return sceneBase(id, 'Untitled scene', 10000, '#101418', []);
}

/** Ping-pongs between two values every `period` ms, with a hold at the end so the clip stops cleanly. */
function pulse(duration: number, low: number, high: number, period: number): Key[] {
  const out: Key[] = [];
  for (let t = 0, i = 0; t < duration; t += period, i++) {
    out.push({ t, v: i % 2 === 0 ? low : high, ease: 'easeInOut' });
  }
  out.push({ t: duration, v: low, ease: 'hold' });
  return out;
}

function bounceKeys(duration: number, rest: number, top: number, period: number): Key[] {
  const out: Key[] = [];
  for (let t = 0, i = 0; t < duration; t += period / 2, i++) {
    out.push({ t, v: i % 2 === 0 ? rest : top, ease: 'easeInOut' });
  }
  out.push({ t: duration, v: rest, ease: 'hold' });
  return out;
}
