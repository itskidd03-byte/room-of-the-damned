import { BRANCHES, SKILL_NODES, canUnlock, unlockNode, respecSkills } from '../data/skills.js';
import { saveProfile } from '../systems/profile.js';
import { escapeHtml } from '../systems/util.js';
import { sound } from '../systems/audio.js';

const W = 1200, H = 820, CX = 600, CY = 410;
const RX = 1.18, RY = 0.80;

function layout() {
  const n = BRANCHES.length;
  return BRANCHES.map((br, i) => {
    const ang = -Math.PI / 2 + i * (Math.PI * 2 / n);
    const pt = (r, off = 0) => { const a = ang + off; return { x: CX + Math.cos(a) * r * RX, y: CY + Math.sin(a) * r * RY }; };
    const cap = br.cap;
    const p = { t1: pt(132), a1: pt(245, -0.19), a2: pt(345, -0.19), b1: pt(245, 0.19), b2: pt(345, 0.19), cap: pt(462, 0) };
    p.nodes = [
      { ...br.t1, ...p.t1 }, { ...br.a[0], ...p.a1 }, { ...br.a[1], ...p.a2 },
      { ...br.b[0], ...p.b1 }, { ...br.b[1], ...p.b2 }, { ...cap, ...p.cap },
    ];
    return { br, ...p };
  });
}
const LAYOUT = layout();
const NODE_POS = {};
for (const l of LAYOUT) for (const n of l.nodes) NODE_POS[n.id] = { x: n.x, y: n.y, branch: l.br };

function wrapLabel(name, max = 13) {
  if (name.length <= max) return [name];
  const words = name.split(' '); const lines = ['']; let cur = 0;
  for (const w of words) { if (lines[cur].length + w.length + 1 > max && lines[cur].length) { lines.push(w); cur++; } else lines[cur] += (lines[cur] ? ' ' : '') + w; }
  return lines.slice(0, 2);
}

function nodeState(id, skills) {
  if (skills.unlocked.includes(id)) return 'unlocked';
  return canUnlock(skills, id).ok ? 'available' : 'locked';
}

function reqText(node, skills) {
  const bits = [];
  if (node.req) bits.push(skills.unlocked.includes(node.req) ? `✓ ${SKILL_NODES[node.req].name}` : `Requires ${SKILL_NODES[node.req].name}`);
  if (node.reqAny) {
    const done = node.reqAny.filter(r => skills.unlocked.includes(r));
    bits.push(done.length ? `✓ ${done.map(r => SKILL_NODES[r].name).join(', ')}` : `Requires ${node.reqAny.map(r => SKILL_NODES[r].name).join(' OR ')}`);
  }
  return bits.join(' · ');
}

export function mountSkillTree(host, profile, opts = {}) {
  const skills = profile.skills;
  const inMatch = !!opts.inMatch, game = opts.game;
  let selected = opts.initialNode && SKILL_NODES[opts.initialNode] ? opts.initialNode : null;
  let msg = '', msgType = 'info';

  const respecCost = () => (inMatch ? 50 : 0);

  function draw() {
    const unlocked = skills.unlocked;
    const lineEls = [];
    let defs = '';
    for (const l of LAYOUT) {
      const col = l.br.color, id = l.br.id;
      const u = (nid) => unlocked.includes(nid) ? 1 : 0;
      const pairs = [
        [null, l.br.t1.id, true], [l.br.t1.id, l.br.a[0].id, l.br.t1.id], [l.br.a[0].id, l.br.a[1].id, l.br.a[0].id],
        [l.br.t1.id, l.br.b[0].id, l.br.t1.id], [l.br.b[0].id, l.br.b[1].id, l.br.b[0].id],
        [l.br.a[1].id, l.br.cap.id, l.br.a[1].id], [l.br.b[1].id, l.br.cap.id, l.br.b[1].id],
      ];
      for (const [from, to, gate] of pairs) {
        const a = from ? NODE_POS[from] : { x: CX, y: CY }, b = NODE_POS[to];
        const active = unlocked.includes(gate);
        const complete = from ? (unlocked.includes(from) && unlocked.includes(to)) : unlocked.includes(to);
        const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
        const curve = from ? 0 : (id === 'survival' || id === 'combat' || id === 'guardian' || id === 'engineering' ? 0 : 26);
        const d = from ? `M ${a.x} ${a.y} L ${b.x} ${b.y}` : `M ${CX} ${CY} Q ${mid.x + curve} ${mid.y - curve} ${b.x} ${b.y}`;
        lineEls.push(`<path d="${d}" class="st-line ${complete ? 'done' : active ? 'open' : 'off'}" style="--c:${col}"/>`);
      }
      defs += `<radialGradient id="glow-${id}" cx="50%" cy="50%" r="50%"><stop offset="0%" stop-color="${col}" stop-opacity="0.35"/><stop offset="100%" stop-color="${col}" stop-opacity="0"/></radialGradient>`;
    }
    const nodeEls = [];
    for (const l of LAYOUT) {
      const col = l.br.color;
      for (const n of l.nodes) {
        const st = nodeState(n.id, skills);
        const sel = selected === n.id ? ' selected' : '';
        const lines = wrapLabel(n.name, n.id.endsWith('_cap') ? 14 : 13);
        const w = n.id.endsWith('_cap') ? 108 : 94;
        const fs = nameFont(n.name);
        nodeEls.push(`<g class="st-node ${st}${sel}" data-node="${n.id}" transform="translate(${n.x.toFixed(1)},${n.y.toFixed(1)})" style="--c:${col}">
          <circle cx="0" cy="0" r="${w * 0.82}" fill="url(#glow-${l.br.id})" class="st-halo"/>
          <rect x="${-w / 2}" y="-23" width="${w}" height="46" rx="10" class="st-box"/>
          ${lines.map((ln, i) => `<text x="0" y="${lines.length === 1 ? 3 : i === 0 ? -4 : 8}" text-anchor="middle" class="st-label" style="font-size:${fs}px">${escapeHtml(ln)}</text>`).join('')}
          <circle cx="${w / 2 - 3}" cy="-20" r="8.5" class="st-cost"/><text x="${w / 2 - 3}" y="-17" text-anchor="middle" class="st-cost-t">${n.cost}</text>
          ${st === 'unlocked' ? `<circle cx="${-w / 2 + 8}" cy="-17" r="4.5" fill="${col}"/>` : ''}
          <title>${escapeHtml(n.name)} — ${escapeHtml(n.desc)}</title>
        </g>`);
      }
    }
    const svg = `<svg viewBox="0 0 ${W} ${H}" class="st-svg" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Skill tree">
      <defs>${defs}<radialGradient id="rootGlow"><stop offset="0%" stop-color="#b33a3a" stop-opacity="0.5"/><stop offset="100%" stop-color="#b33a3a" stop-opacity="0"/></radialGradient></defs>
      <g class="st-lines">${lineEls.join('')}</g>
      <g class="st-root"><circle cx="${CX}" cy="${CY}" r="96" fill="url(#rootGlow)"/><circle cx="${CX}" cy="${CY}" r="47" class="st-root-circle"/><text x="${CX}" y="${CY - 3}" text-anchor="middle" class="st-root-t">SURVIVE</text><text x="${CX}" y="${CY + 14}" text-anchor="middle" class="st-root-s">CORE</text></g>
      <g class="st-nodes">${nodeEls.join('')}</g>
    </svg>`;

    // info panel
    let info;
    const node = selected ? SKILL_NODES[selected] : null;
    if (node) {
      const br = BRANCHES.find(b => b.id === node.branch);
      const st = nodeState(node.id, skills);
      const status = st === 'unlocked' ? 'UNLOCKED' : st === 'available' ? 'AVAILABLE' : 'LOCKED';
      const reqs = reqText(node, skills);
      const why = st === 'locked' ? canUnlock(skills, node.id).why : '';
      info = `<div class="st-info-head" style="--c:${br.color}"><span class="st-info-ico">${br.icon}</span><div><small>${br.name.toUpperCase()} BRANCH</small><h3>${escapeHtml(node.name)}</h3></div><span class="st-status ${st}">${status}</span></div>
        <p class="st-desc">${escapeHtml(node.desc)}</p>
        <div class="st-meta"><span>Cost: <b>${node.cost} skill point${node.cost > 1 ? 's' : ''}</b></span>${reqs ? `<span>${escapeHtml(reqs)}</span>` : '<span>No prerequisite</span>'}</div>
        ${st === 'unlocked' ? '<div class="st-done">✓ Active in your loadout</div>' : `<button class="btn ${st === 'available' ? 'btn-primary' : 'btn-disabled'}" data-unlock="${node.id}" ${st !== 'available' ? 'disabled' : ''}>${st === 'available' ? `UNLOCK — ${node.cost} PT${node.cost > 1 ? 'S' : ''}` : escapeHtml(why || 'Locked')}</button>`}
        ${st === 'available' && skills.points < node.cost ? '<div class="st-warn">Not enough points</div>' : ''}`;
    } else {
      info = `<div class="st-info-head"><span class="st-info-ico">✥</span><div><small>HOW IT WORKS</small><h3>Choose your path</h3></div></div>
        <p class="st-desc">Eight branches. Each splits into two specialisations and ends in a capstone. Click any node to read its effects, then unlock it with skill points earned by surviving, crafting, building, and eliminating rivals.</p>
        <div class="st-meta"><span><b>${skills.points}</b> unspent points</span><span><b>${skills.unlocked.length}</b> / ${Object.keys(SKILL_NODES).length} nodes active</span></div>
        <div class="st-legend"><span><i class="dot unlocked"></i>Unlocked</span><span><i class="dot available"></i>Available</span><span><i class="dot locked"></i>Locked</span></div>`;
    }
    const rc = respecCost();
    host.innerHTML = `<div class="st-wrap">
      <div class="st-top">
        <div class="st-points"><span class="st-pt-num">${skills.points}</span><small>SKILL POINT${skills.points === 1 ? '' : 'S'}</small></div>
        <div class="st-top-mid"><span>${skills.unlocked.length} / ${Object.keys(SKILL_NODES).length} nodes unlocked</span><div class="st-progress"><i style="width:${Math.round(skills.unlocked.length / Object.keys(SKILL_NODES).length * 100)}%"></i></div></div>
        <button class="btn btn-ghost btn-sm" data-respec ${skills.spent <= 0 ? 'disabled' : ''}>RESPEC${rc ? ` — ${rc} GOLD` : ' — FREE'}</button>
      </div>
      ${msg ? `<div class="st-msg ${msgType}">${escapeHtml(msg)}</div>` : ''}
      <div class="st-main">
        <div class="st-canvas">${svg}</div>
        <aside class="st-info">${info}<div class="st-hint">Tip: ${inMatch ? 'Spending points during a match affects you immediately.' : 'Unspent points carry into every match.'}</div></aside>
      </div>
    </div>`;
    const svgEl = host.querySelector('svg');
    svgEl.addEventListener('click', (e) => { const g = e.target.closest('[data-node]'); if (!g) return; selected = g.dataset.node; msg = ''; sound.play('ui'); draw(); });
    host.querySelector('[data-respec]')?.addEventListener('click', () => doRespec());
    host.querySelector('[data-unlock]')?.addEventListener('click', () => doUnlock(selected));
  }

  function doUnlock(id) {
    if (!id) return;
    const res = unlockNode(skills, id);
    if (!res.ok) { msg = res.why; msgType = 'bad'; sound.play('deny'); }
    else { msg = `Unlocked ${SKILL_NODES[id].name}.`; msgType = 'good'; sound.play('upgrade', { volume: 0.6 }); opts.onChanged?.(id); saveProfile(profile); }
    draw();
  }
  function doRespec() {
    if (skills.spent <= 0) return;
    const cost = respecCost();
    if (cost > 0) {
      const gold = game?.player?.resources.gold || 0;
      if (gold < cost) { msg = `Need ${cost} GOLD to respec during a match.`; msgType = 'bad'; sound.play('deny'); draw(); return; }
      game.player.resources.gold -= cost;
    }
    respecSkills(skills); msg = 'All skill points refunded.'; msgType = 'good'; opts.onChanged?.('respec'); saveProfile(profile); sound.play('craft', { volume: 0.5 }); draw();
  }

  draw();
  return { redraw: draw };
}

function nameFont(name) {
  if (name.length > 16) return 8.4;
  if (name.length > 12) return 9.2;
  return 10.2;
}
