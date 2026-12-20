// 알디 in the app's status bar (bottom right), on every screen: the dashboard, the code workspace, the calendar.
// She sits on the bar and peeks above it; a speech bubble opens to her left when she has something to say.
// What she says comes from the dashboard (its records: mood, today's first problem) through a window message; her looks
// come from settings → 캐릭터 (character-unlocks.mjs). The settings choice 끄기 hides her.
import { MOOD_FACE, MOOD_ROBOT, loadPrefs, loadDraws, robotFaceName } from '../../hosted/public/character-unlocks.mjs';
import { headSVG } from '../../hosted/public/robot.mjs';

const SAY_MS = 4000;

/** Lines for her clicks, in turn: today's first open problem (if any), then a note on tickets. */
export function dockLines(info, uiText, uiFormat) {
  return [info?.todo ? uiFormat('오늘은 {value1}부터 풀어 볼까요?', { value1: info.todo }) : null,
    uiText('내 실력보다 높은 문제를 풀면 추첨권이 생겨요.')].filter(Boolean);
}

export function installCompanionDock({ footer, uiText, uiFormat, icon, openDress, characterUrl }) {
  const dock = document.createElement('div'); dock.className = 'aldy-dock'; dock.id = 'aldy-dock';
  const bubble = document.createElement('p'); bubble.className = 'aldy-bubble'; bubble.setAttribute('role', 'status'); bubble.hidden = true;
  const dress = document.createElement('button'); dress.type = 'button'; dress.className = 'aldy-dress'; dress.append(icon('shirt'));
  dress.setAttribute('aria-label', uiText('꾸미기')); dress.title = uiText('꾸미기'); dress.addEventListener('click', openDress);
  const figure = document.createElement('div'); figure.className = 'aldy-figure'; figure.tabIndex = 0; figure.setAttribute('role', 'button');
  figure.setAttribute('aria-label', uiText('알디 눌러 보기'));
  dock.append(bubble, dress, figure); footer.append(dock);

  let info = null, turn = 0, quiet = null, live = null, kind = null, mood = null;
  const say = text => {
    clearTimeout(quiet); bubble.textContent = text; bubble.hidden = !text;
    quiet = setTimeout(() => { bubble.hidden = true; }, SAY_MS);
  };
  const talk = () => { const lines = dockLines(info, uiText, uiFormat); if (lines.length) say(lines[turn++ % lines.length]); };
  const robot = (face, prefs) => { figure.innerHTML = headSVG({ face, frame: prefs.frame, led: prefs.led, id: 'dock' }); };

  function paint() {
    const prefs = loadPrefs(loadDraws().owned);
    dock.hidden = prefs.character === 'off'; footer.classList.toggle('has-aldy', !dock.hidden);
    if (dock.hidden) return;
    if (prefs.character === 'robot') { kind = 'robot'; robot(robotFaceName(prefs.robotFace), prefs); return; }
    if (kind !== 'live2d') {
      kind = 'live2d'; figure.replaceChildren();
      const canvas = document.createElement('canvas'); canvas.className = 'aldy-canvas'; figure.append(canvas);
      live = import(characterUrl).then(m => m.createCharacter(canvas, prefs)).then(api => { api.onPoke(talk); return api; }).catch(() => null);
    }
    live?.then(api => { if (!api) return; api.setHair(prefs.hair, true); void api.setOutfit(prefs.outfit, true); api.setFace(prefs.face, true); });
  }
  const poke = () => {
    if (kind === 'robot') { const prefs = loadPrefs(loadDraws().owned); robot(MOOD_ROBOT.poke, prefs); setTimeout(() => robot(robotFaceName(prefs.robotFace), prefs), 900); talk(); }
    else live?.then(api => api?.poke());
  };
  figure.addEventListener('click', event => { if (kind === 'robot' || event.target === figure) poke(); });
  figure.addEventListener('keydown', event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); poke(); } });

  /** The dashboard's news: {mood, line, todo}. Her mood shows on her face for a moment, and she says the line once. */
  function update(next) {
    const changed = next.mood !== mood || next.line !== info?.line; info = next; mood = next.mood; paint();
    if (!changed || dock.hidden) return;
    if (kind === 'robot' && mood !== 'ok') {
      const prefs = loadPrefs(loadDraws().owned); robot(MOOD_ROBOT[mood], prefs);
      setTimeout(() => { const now = loadPrefs(loadDraws().owned); if (kind === 'robot') robot(robotFaceName(now.robotFace), now); }, 2500);
    }
    if (kind === 'live2d' && mood !== 'ok') live?.then(api => {
      if (!api) return; const prefs = loadPrefs(loadDraws().owned); if (MOOD_FACE[mood] === prefs.face) return;
      api.setFace(MOOD_FACE[mood], true); setTimeout(() => api.setFace(loadPrefs(loadDraws().owned).face, true), 2500);
    });
    if (next.line) say(next.line);
  }
  paint();
  return { paint, update, element: dock };
}
