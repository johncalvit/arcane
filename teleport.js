// ═══ TELEPORT AND REACTION SPELLS ════════════════════════════════════════════
// A spell with `teleportFt` moves its caster. `teleportSight` (default true): no vision-blocking wall may be in the way;
// otherwise it is a blind jump - a player may only pick ground they have explored (the GM anywhere), and arriving in a
// wall or on someone is a mishap. `reaction`: it can also be cast as a DEFENSE against an incoming attack, at round-1
// odds, if the caster still has this round's action; a failed cast miscasts and the attack goes ahead.
const TELEPORT = { mishapDie: 10, wallClearFt: 1, tokenClearFt: 2.5 };
var _tpPick = null; // the destination pick in progress: { casterCid, spell, resolve }

function _isTeleport(spell) { return Number(spell?.teleportFt) > 0; }
function _tpPx(xPct, yPct) { return { x: xPct / 100 * mapImgW, y: yPct / 100 * mapImgH }; }
function _tpFt(aX, aY, bX, bY) {
  const a = _tpPx(aX, aY), b = _tpPx(bX, bY);
  return Math.hypot(b.x - a.x, b.y - a.y) / mapScalePPF;
}
// Whether this player has ever seen that spot (no fog on this map = everywhere).
function _tpExplored(xPct, yPct) {
  if (typeof _fogExploredCanvas === 'undefined' || !_fogExploredCanvas) return true;
  const p = _tpPx(xPct, yPct);
  return _fogExploredCanvas.getContext('2d').getImageData(Math.floor(p.x), Math.floor(p.y), 1, 1).data[3] > 0;
}
function _tpInWall(xPct, yPct) {
  const p = _tpPx(xPct, yPct), near = TELEPORT.wallClearFt * mapScalePPF;
  return _moveBlockers().some(([ax, ay, bx, by]) => {
    const dx = bx - ax, dy = by - ay, len = dx * dx + dy * dy;
    const t = len ? Math.max(0, Math.min(1, ((p.x - ax) * dx + (p.y - ay) * dy) / len)) : 0;
    return Math.hypot(p.x - ax - t * dx, p.y - ay - t * dy) < near;
  });
}
function _tpOccupied(selfTok, xPct, yPct) {
  return Object.values(mapTokens).some(t => t.id !== selfTok.id && (t.entity_type === 'character' || t.entity_type === 'creature')
    && !(Array.isArray(t.conditions) && t.conditions.includes('borneby:' + _tokenCid(selfTok))) // riders come along
    && _tpFt(t.x_pct, t.y_pct, xPct, yPct) < TELEPORT.tokenClearFt);
}

// Where a click would send `token`: { ok, xPct, yPct } or { ok: false, why }. With clamp (a defense: the click is only a
// direction) a click beyond reach is pulled back to the spell's full distance.
function _teleportAim(token, spell, xPct, yPct, opts) {
  if (mapScalePPF <= 0) return { ok: false, why: 'This map needs its scale calibrated first.' };
  const max = Number(spell.teleportFt), dist = _tpFt(token.x_pct, token.y_pct, xPct, yPct);
  if (dist > max + 0.01) {
    if (!opts?.clamp) return { ok: false, why: `Out of range (${Math.round(dist)} ft, max ${max} ft).` };
    xPct = token.x_pct + (xPct - token.x_pct) * max / dist;
    yPct = token.y_pct + (yPct - token.y_pct) * max / dist;
  }
  if (xPct < 0 || xPct > 100 || yPct < 0 || yPct > 100) return { ok: false, why: 'That is off the map.' };
  if (spell.teleportSight !== false) {
    if (!_sentinelLineOfSight(token.x_pct, token.y_pct, xPct, yPct)) return { ok: false, why: 'No line of sight to that spot.' };
    if (_tpInWall(xPct, yPct)) return { ok: false, why: 'That spot is inside a wall.' };
    if (_tpOccupied(token, xPct, yPct)) return { ok: false, why: 'Someone is standing there.' };
  } else if (!opts?.isGm && !_tpExplored(xPct, yPct)) {
    return { ok: false, why: 'You can only jump to somewhere you have already seen.' };
  }
  return { ok: true, xPct, yPct };
}
// The nearest open ground to a blind jump that ended somewhere solid.
function _tpNearestOpen(token, xPct, yPct) {
  for (let r = 2.5; r <= 30; r += 2.5) {
    for (let i = 0; i < 12; i++) {
      const a = i / 12 * Math.PI * 2;
      const x = xPct + Math.cos(a) * r * mapScalePPF / mapImgW * 100, y = yPct + Math.sin(a) * r * mapScalePPF / mapImgH * 100;
      if (x >= 0 && x <= 100 && y >= 0 && y <= 100 && !_tpInWall(x, y) && !_tpOccupied(token, x, y)) return { xPct: x, yPct: y };
    }
  }
  return { xPct: token.x_pct, yPct: token.y_pct };
}

// Move the caster: out of any grab or web, down from whoever carries them; anyone THEY carry comes along.
async function _teleportMove(casterCid, spell, xPct, yPct) {
  const token = _pathFindToken(casterCid);
  if (!token) return;
  const ent = getEntity(casterCid);
  let mishap = 0;
  if (spell.teleportSight === false && (_tpInWall(xPct, yPct) || _tpOccupied(token, xPct, yPct))) {
    ({ xPct, yPct } = _tpNearestOpen(token, xPct, yPct));
    mishap = 1 + Math.floor(Math.random() * TELEPORT.mishapDie);
  }
  const conds = [...getConditions(token.id)];
  if (conds.includes('held')) await setCondition(token.id, 'held', false);
  if (conds.includes('holding')) await setCondition(token.id, 'holding', false);
  if (conds.includes('webbed')) await setCondition(token.id, 'webbed', false);
  const bearer = conds.find(c => c.startsWith('borneby:'));
  if (bearer) await atSetCarry(bearer.slice('borneby:'.length), casterCid, false);
  // shimmering columns where the caster leaves and arrives (see SPELL EFFECTS in index.html)
  if (typeof spellFx === 'function' && _sfxCastFx(spell) !== 'none') spellFx({ kind: 'teleport', token: token.id, from: { x: token.x_pct, y: token.y_pct }, to: { x: xPct, y: yPct } });
  const fromXPct = token.x_pct, fromYPct = token.y_pct;
  await _moveTokenTo(token, xPct, yPct);
  encMoved(token.id, [{ x_pct: fromXPct, y_pct: fromYPct }, { x_pct: xPct, y_pct: yPct }]);
  logCombat(`${ent?.name || token.label} teleports (${spell.name}).`, 'good');
  if (mishap && ent) {
    logCombat(`${ent.name} arrives inside something solid and is wrenched aside, taking ${mishap} damage.`, 'hit');
    await applyDamage(ent.type === 'char' ? 'character' : 'creature', ent.id, mishap);
  }
}

async function _evasionMove(cid, aim) {
  const token = _pathFindToken(cid);
  if (!token) return;
  await _moveTokenTo(token, aim.xPct, aim.yPct);
  if (aim.trap) _hiddenTrigger(aim.trap, token);
}

// ── Picking the destination on the map ──────────────────────────────────────
// Resolves true once the caster has moved, false if they give up (Esc) - the spell is spent either way.
function startTeleportPick(casterCid, spell, opts) {
  if (!_pathFindToken(casterCid) || mapScalePPF <= 0) { showToast('No token or map scale - move them by hand.', 'warn'); return Promise.resolve(false); }
  if (_tpPick) _teleportPickDone(false);
  if (!document.getElementById('play-mode')?.classList.contains('active')) enterPlayMode();
  return new Promise(resolve => {
    _tpPick = { casterCid, spell, clamp: !!opts?.clamp, walk: !!opts?.walk, resolve };
    let el = document.getElementById('teleport-hint');
    if (!el) { el = document.createElement('div'); el.id = 'teleport-hint'; document.body.appendChild(el); }
    el.style.cssText = 'position:fixed;left:50%;top:70px;transform:translateX(-50%);z-index:1700;background:var(--bg2);border:1px solid var(--gold);'
      + 'border-radius:6px;padding:8px 14px;color:var(--gold2);font-family:var(--ui-font);font-size:0.82rem;display:flex;gap:10px;align-items:center;';
    el.innerHTML = `<span>${opts?.walk ? '💨' : '🌀'} ${_paEsc(spell.name)}: ${opts?.walk ? 'click the direction to dodge' : opts?.clamp ? 'click the direction to jump' : 'click where to arrive'} (up to ${Number(spell.teleportFt)} ft)</span>`
      + '<button class="btn-sm btn-text" onclick="_teleportPickDone(false)">Stay put</button>';
    document.getElementById('map-viewport')?.classList.add('attack-mode');
    _tpDrawRange();
  });
}
function _tpDrawRange() {
  const svg = document.getElementById('aoe-svg'), token = _tpPick && _pathFindToken(_tpPick.casterCid);
  if (!svg || !token) return;
  const p = _tpPx(token.x_pct, token.y_pct);
  svg.style.display = 'block';
  svg.innerHTML = `<circle cx="${mapOffsetX + p.x * mapScale}" cy="${mapOffsetY + p.y * mapScale}" r="${Number(_tpPick.spell.teleportFt) * mapScalePPF * mapScale}"
    fill="rgba(140,100,220,0.10)" stroke="#a080e0" stroke-width="2" stroke-dasharray="6 5"/>`;
}
function _teleportPickDone(moved) {
  if (!_tpPick) return;
  const { resolve } = _tpPick;
  _tpPick = null;
  document.getElementById('teleport-hint')?.remove();
  document.getElementById('map-viewport')?.classList.remove('attack-mode');
  const svg = document.getElementById('aoe-svg');
  if (svg) { svg.style.display = 'none'; svg.innerHTML = ''; }
  resolve(!!moved);
}
function teleportMouseDown(e) {
  if (_frozenBlock()) return;
  if (!_tpPick) return false;
  if (e.button) return true;
  const rect = document.getElementById('map-viewport').getBoundingClientRect();
  const xPct = (e.clientX - rect.left - mapOffsetX) / mapScale / mapImgW * 100;
  const yPct = (e.clientY - rect.top - mapOffsetY) / mapScale / mapImgH * 100;
  const { casterCid, spell, clamp, walk } = _tpPick;
  const aim = walk ? _evasionAim(_pathFindToken(casterCid), Number(spell.teleportFt), xPct, yPct) : _teleportAim(_pathFindToken(casterCid), spell, xPct, yPct, { clamp, isGm: isGM() });
  if (!aim.ok) { showToast(aim.why, 'warn'); return true; }
  const done = _tpPick.resolve;
  _tpPick.resolve = () => {};
  _teleportPickDone(false);
  const move = walk ? _evasionMove(casterCid, aim) : _teleportMove(casterCid, spell, aim.xPct, aim.yPct);
  move.then(() => done(true), err => { console.error(err); done(false); });
  return true;
}

// ── Teleporting as a defense ────────────────────────────────────────────────
// This round's action is still unspent (movement doesn't count) and they are able to act.
function _canReact(cid, token) {
  if (['dead', 'unconscious', 'stunned', 'paralyzed'].some(k => getConditions(token.id).has(k))) return false;
  const c = atCombatants.find(x => x.id === cid);
  return !c?.slots || !Object.entries(c.slots).some(([k, s]) => k !== 'move' && s && _slotRemaining(s) > 0);
}
// Shield spells (`shieldStat`) take the place of a physical shield: the attacker's chance to hit drops by that
// attribute x `shieldMult`, and the damage types in `nullifies` do nothing if the attack lands anyway.
function _isShield(spell) { return !!spell?.shieldStat && Number(spell.shieldMult) > 0; }
function _shieldReduction(ent, spell) { return Math.max(0, Math.round((ent?.attrs?.[spell.shieldStat] || 0) * Number(spell.shieldMult))); }
function _shieldNullifies(spell) {
  const alias = { stab: 'pierce', smash: 'crush' };
  return String(spell.nullifies || '').toLowerCase().split(/[,;&]+/).map(w => w.trim()).filter(Boolean).map(w => alias[w] || w);
}
// ── Evasion: a dodge that moves ──────────────────────────────────────────────
// Takes Coordination + Speed + Intuition off the attacker's roll, moves the defender up to half a second's running and
// uses up the rest of this round's movement. Their action is left alone. A declared Evade stance has already paid.
const EVASION = { react: 'move:evasion', stamina: 2 };
function _evasionInfo(target) {
  const cid = target && _tokenCid(target), ent = cid && getEntity(cid);
  if (!ent) return null;
  const conds = getConditions(target.id);
  if (['dead', 'unconscious', 'stunned', 'paralyzed', 'prone', 'webbed', 'held'].some(k => conds.has(k))) return null;
  if ([...conds].some(k => k.startsWith('borneby:'))) return null;
  const tracked = atCombatants.some(c => c.id === cid);
  const left = tracked ? _moveRemainingFeet(cid) : Infinity;
  if (left < 1) return null;
  const stamina = conds.has('evading') ? 0 : EVASION.stamina;
  if (stamina && Math.round(ent.baseAttrs?.Stamina ?? 10) - (ent.damage?.stamina || 0) < stamina) return null;
  const speed = pathGetSpeed(cid), a = ent.attrs || {};
  return {
    cid, ent, stamina, speed, tracked, feet: Math.max(1, Math.round(Math.min(speed / 2, left))),
    reduction: Math.round((a.PhysCoord || 0) + speed + (a.Intuition || 0)),
  };
}
// Runs on the defender's own client, like a reaction spell.
async function resolveEvasion(target) {
  const info = _evasionInfo(target);
  if (!info) return null;
  const { cid, ent, stamina, speed, feet, reduction, tracked } = info;
  if (tracked) _spendAllMovement(cid, speed);
  if (stamina) await _deductStamina(cid, stamina);
  logCombat(`${ent.name} evades (−${reduction} to be hit${stamina ? `, −${stamina} Stamina` : ''}).`, 'good');
  if (mapScalePPF > 0) await startTeleportPick(cid, { name: 'Evasion', teleportFt: feet }, { clamp: true, walk: true });
  await _cancelStancesOnMove(cid, null, 'dodges');
  refreshUI();
  return { label: 'Evasion', reduction };
}
function _spendAllMovement(cid, speed) {
  const c = atCombatants.find(x => x.id === cid);
  if (!c) return;
  if (!c.slots) c.slots = _newSlots();
  const slot = { label: 'Evasion (movement used)', startRound: atRound, durationRounds: 1, locksAll: false, feet: Math.round(speed * MOVE_MAX_SECS) };
  c.slots.move = slot;
  mapChannel?.send({ type: 'broadcast', event: 'at-set-slot', payload: { combatantId: cid, slot: 'move', ...slot } });
  renderAtList();
}
// Where a dodge toward a clicked spot ends: cut off at `maxFeet`, by movement walls and by hidden traps.
function _evasionAim(token, maxFeet, xPct, yPct) {
  const res = _clipRoute([{ x_pct: token.x_pct, y_pct: token.y_pct }, { x_pct: xPct, y_pct: yPct }],
    { walls: true, maxFeet, traps: _hiddenTrapsFor(token) });
  const end = res.points[res.points.length - 1];
  if (_tpOccupied(token, end.x_pct, end.y_pct)) return { ok: false, why: 'Someone is standing there.' };
  return { ok: true, xPct: end.x_pct, yPct: end.y_pct, trap: res.trap || null };
}

// Defense options for a target token: Evasion, then each known reaction spell they can afford right now.
function _reactionDefenses(target) {
  if (!target) return [];
  const cid = _tokenCid(target), ent = cid && getEntity(cid);
  if (!ent) return [];
  const evasion = _evasionInfo(target);
  const evade = evasion ? [{
    label: `Evasion — dodge −${evasion.reduction}, move ${evasion.feet} ft${evasion.stamina ? ` (${evasion.stamina} stam)` : ''}`,
    reduction: 0, react: EVASION.react, preSelected: !evasion.stamina,
  }] : [];
  if (!_canReact(cid, target)) return evade;
  return evade.concat(_knownSpellsFor(ent)
    .filter(sp => sp.reaction && (_isShield(sp) || (_isTeleport(sp) && mapScalePPF > 0)) && _totalCastableResource(ent) >= _spellQuintCost(ent, sp))
    .map(sp => ({ label: `${sp.name} — ${_isShield(sp) ? `shield −${_shieldReduction(ent, sp)}` : 'vanish'} (${_spellSuccessRoll(ent, sp, 1)}% to cast)`, reduction: 0, react: sp.name })));
}
// Resolves when the roller currently on screen is closed.
function _tpRollerClosed() {
  return new Promise(resolve => {
    if (typeof _roller !== 'undefined' && _roller && !_roller.mirror) _rollerCloseCbs.push(resolve);
    else resolve();
  });
}
// The casting roll: true / false, or null if it was cancelled before being rolled.
function _tpRollCast(ent, spell) {
  const target = _spellSuccessRoll(ent, spell, 1);
  return new Promise(resolve => {
    let result = null;
    openRoller({ label: `Defense: ${spell.name} — ${ent.name}`, target, targetLabel: 'cast it in time, or miscast',
      onComplete: n => { result = n <= 5 || (n < 96 && n <= target); } });
    _rollerCloseCbs.push(() => resolve(result));
    // Picking a defense is the commitment: the die rolls at once, with no click to stop it (typed rolls still wait).
    if (_roller && _roller.phase === 'spinning') _rollerBeginStop();
  });
}
// Area spells and blasts: a shield can't stop one landing, but it still nullifies its damage types.
function _shieldStops(shield, spell) {
  const nul = _shieldNullifies(shield);
  if (spell.drainAttribute) return spell.drainAttribute === 'Quintessence' && nul.includes('quint');
  return nul.includes(spell.damageCategory) && !!(spell.damageMax || spell.damageStat);
}
// Before the save: offer a caught token any shield that would help. Returns the nullified types, or null.
async function _areaShield(token, spell) {
  const options = _reactionDefenses(token).filter(o => {
    const sh = SPELLS.find(s => s.name === o.react);
    return _isShield(sh) && _shieldStops(sh, spell);
  }).map(o => ({ ...o, label: o.label.replace(/shield −\d+/, 'nullify ' + (spell.drainAttribute ? 'quint' : spell.damageCategory)) }));
  if (!options.length) return null;
  const o = await askReactionDefense(token, options, 'No shield');
  if (!o) return null;
  return (await resolveReaction(token, o.react))?.nullify || null;
}
// The defender's own client runs this. Returns what the attack now faces ({ dodged } or a shield's { reduction,
// nullify }), or null when nothing protects them.
async function resolveReaction(target, spellName) {
  if (spellName === EVASION.react) return resolveEvasion(target);
  const cid = _tokenCid(target), ent = getEntity(cid), spell = SPELLS.find(s => s.name === spellName);
  if (!ent || !spell) return null;
  const ok = await _tpRollCast(ent, spell);
  if (ok === null) return null;
  if (atCombatants.some(c => c.id === cid)) await atSetSlot(cid, 'full', spell.name, 1, true); // the round's action, hit or miss
  if (!ok) {
    logCombat(`${ent.name} fails to cast ${spell.name} in time.`, 'roll');
    _resolveSpellMiscast(ent, spell);
    await _tpRollerClosed();
    refreshUI();
    return null;
  }
  await _paySpellCost(ent, spell);
  if (_isShield(spell)) {
    logCombat(`${ent.name} raises ${spell.name}.`, 'good');
    await _tpRollerClosed(); // the attack roll comes after this one is off the screen
    refreshUI();
    return { label: spell.name, reduction: _shieldReduction(ent, spell), nullify: _shieldNullifies(spell) };
  }
  const moved = await startTeleportPick(cid, spell, { clamp: true });
  refreshUI();
  return moved ? { label: spell.name, reduction: 0, dodged: true } : null;
}
// The attacker's own client controls the defender too (GM and a creature): ask before the hit roll. Resolves to the
// chosen spell option, or null to defend the ordinary way.
function askReactionDefense(target, options, declineText = 'Defend another way') {
  return new Promise(resolve => {
    const el = document.createElement('div');
    el.id = 'reaction-ask';
    el.style.cssText = 'position:fixed;inset:0;z-index:1650;background:rgba(0,0,0,0.72);display:flex;align-items:center;justify-content:center;font-family:var(--ui-font);';
    const btn = (i, text) => `<button data-i="${i}" style="display:block;width:100%;margin-top:6px;padding:8px 12px;border-radius:5px;border:1px solid var(--gold);background:rgba(201,168,76,0.12);color:var(--text);cursor:pointer;font-family:var(--ui-font);font-size:0.82rem;">${_paEsc(text)}</button>`;
    el.innerHTML = `<div style="background:var(--bg2);border:1px solid var(--gold);border-radius:8px;padding:22px 26px;min-width:280px;max-width:92vw;">
      <div style="font-size:0.95rem;color:var(--gold2);text-align:center;">${_paEsc(target.label || 'The target')} is attacked</div>
      ${options.map((o, i) => btn(i, o.label)).join('')}${btn(-1, declineText)}</div>`;
    el.onclick = e => {
      const b = e.target.closest('[data-i]');
      if (!b) return;
      el.remove();
      resolve(options[+b.dataset.i] || null);
    };
    document.body.appendChild(el);
  });
}
