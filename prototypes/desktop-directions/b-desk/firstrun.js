// PROTOTYPE ONLY. Direction B first run: a setup-assistant pane centred in the window.
import { html, useState, useEffect, useRef, Face, FaceShapes, FaceColors, FaceMaterials, COLORS } from '../shared/core.js';
import { Icon } from './icons.js';
import { Spinner, toast } from './ui.js';

const STEP_LIST = [['launch', 'Getting ready'], ['setup', 'Meet your bot'], ['provider', 'Connect a brain']];

function Launch({ s }) {
  return html`<div class="as-body center">
    <div class="as-face"><${Face} shape=${s.bot.shape} color=${s.bot.color} size=${88} activity="thinking" /></div>
    <h1>Getting ${s.bot.name} ready</h1>
    <div class="progress" role="progressbar" aria-label="Getting ready" aria-valuemin="0" aria-valuemax="100"><i></i></div>
    <p class="as-note">This takes a few seconds the first time.</p>
  </div>`;
}

function Setup({ act }) {
  const [name, setName] = useState('Pip');
  const [shape, setShape] = useState('mug');
  const [material, setMaterial] = useState('fluffy');
  const [color, setColor] = useState(COLORS[1].hex);
  const [key, setKey] = useState(0);
  const ref = useRef();
  useEffect(() => { ref.current?.focus(); ref.current?.select(); }, []);
  const pick = (fn) => (v) => { fn(v); setKey((k) => k + 1); };
  const go = (e) => { e.preventDefault(); act.setUpBot(name, shape, color, material); };
  return html`<form class="as-body" onSubmit=${go}>
    <h1>Meet your new bot</h1>
    <p class="as-lede">Give it a name and a face. You can change both whenever you like.</p>
    <div class="setup-grid">
      <div class="setup-fields">
        <label class="f-lab" for="botname">Name</label>
        <input id="botname" ref=${ref} class="f-field big rounded" value=${name} maxlength="24" placeholder="Pip" aria-describedby="botname-note" onInput=${(e) => setName(e.target.value)} />
        <span class="f-hint" id="botname-note">Its main space gets this name too.</span>
        <span class="f-lab">Shape</span>
        <${FaceShapes} value=${shape} color=${color} size=${30} className="face-shapes" onPick=${pick(setShape)} />
        <span class="f-lab">Color</span>
        <${FaceColors} value=${color} className="face-colors" onPick=${pick(setColor)} />
        <span class="f-lab">Finish</span>
        <${FaceMaterials} value=${material} className="face-materials" onPick=${pick(setMaterial)} />
      </div>
      <div class="setup-prev" aria-live="polite">
        <${Face} shape=${shape} color=${color} material=${material} size=${104} reaction="happy" reactionKey=${key} label=${`${name || 'Botto'}’s face`} />
        <b>${name.trim() || 'Botto'}</b>
        <span>Main space: ${name.trim() || 'Botto'}</span>
      </div>
    </div>
    <div class="as-foot"><span></span><button type="submit" class="btn primary">Say hello to ${name.trim() || 'Botto'}</button></div>
  </form>`;
}

function Provider({ s, act }) {
  const claude = s.providers.find((p) => p.id === 'claude');
  const codex = s.providers.find((p) => p.id === 'codex');
  return html`<div class="as-body">
    <h1>${s.bot.name} needs a brain</h1>
    <p class="as-lede">${s.bot.name} thinks with Claude or Codex on this Mac. Set up either one, then check again.</p>
    <div class="grp-box prov">
      <div class="prov-row">
        <span class="prov-ic claude" aria-hidden="true">C</span>
        <div class="prov-main">
          <div class="prov-top"><b>Claude</b><span class="pill amber">Installed — needs sign-in</span></div>
          <p>Sign in once in Terminal:</p>
          <div class="cmd-field"><code>${claude.command}</code>
            <button type="button" class="btn small" onClick=${() => toast('Copied “claude auth login”')}><${Icon} name="copy" size=${11} /> Copy</button>
            <button type="button" class="btn small" onClick=${() => toast('Prototype: would open Terminal')}>Open Terminal</button>
          </div>
        </div>
      </div>
      <div class="prov-row">
        <span class="prov-ic codex" aria-hidden="true">X</span>
        <div class="prov-main">
          <div class="prov-top"><b>Codex</b><span class="pill">${codex.state === 'notInstalled' ? 'Not installed' : codex.status}</span></div>
          <p>${codex.status}</p>
        </div>
        <button type="button" class="btn small" onClick=${() => toast('Prototype: would open the Codex download page')}>Get Codex…</button>
      </div>
    </div>
    <div class="as-foot">
      <span class="as-note">${s.checkingProviders ? '' : 'Already signed in? Check again.'}</span>
      <button type="button" class="btn primary" onClick=${() => act.checkProviders()} disabled=${s.checkingProviders}>
        ${s.checkingProviders ? html`<${Spinner} size=${11} /> Checking…` : 'Check Again'}
      </button>
    </div>
  </div>`;
}

export function FirstRun({ s, act }) {
  const cur = !s.bot.setUp ? (s.engine === 'starting' ? 'launch' : 'setup') : 'provider';
  const ci = STEP_LIST.findIndex(([id]) => id === cur);
  return html`<div class="firstrun">
    <div class="fr-bar"><div class="lights" aria-hidden="true"><i></i><i></i><i></i></div><span class="fr-title">Welcome to Botto</span></div>
    <div class="fr-stage">
      <div class="assistant" role="region" aria-label="Set up Botto">
        <ol class="as-steps" aria-label="Steps">
          ${STEP_LIST.map(([id, label], i) => html`<li class=${i < ci ? 'done' : i === ci ? 'cur' : ''} aria-current=${i === ci ? 'step' : null}>
            <span class="as-mark">${i < ci ? html`<${Icon} name="check" size=${10} />` : null}</span>${label}
          </li>`)}
          <li class="as-face-foot" aria-hidden="true">${s.bot.setUp ? html`<${Face} shape=${s.bot.shape} color=${s.bot.color} size=${22} still activity="sleeping" /> <span>${s.bot.name}</span>` : null}</li>
        </ol>
        ${cur === 'launch' ? html`<${Launch} s=${s} />` : cur === 'setup' ? html`<${Setup} act=${act} />` : html`<${Provider} s=${s} act=${act} />`}
      </div>
    </div>
  </div>`;
}
