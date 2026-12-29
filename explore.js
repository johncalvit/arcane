// ═══ PLAY MODES AND EXPLORE ROUNDS ══════════════════════════════════════════════
// Four modes, chosen by the GM: Frozen (players can only look), Explore, Encounter (initiative) and Free (no rounds:
// cover ground in big spaces). Explore runs in live 3-second rounds like an Encounter but with no initiative: everyone
// acts at once, moving as they would on a turn (Walk, Jog 1 Stamina, Run 2) and pressing Done. When every character and
// the GM are done (or the GM forces it) the clock moves on 3 seconds and a new round starts. Like combat, the round
// state lives in the GM's browser and is broadcast to players; with no GM connected there are no rounds.
// (Encounter triggers, which work in every mode, are at the end of this file.)
const EXPLORE_ROUND_SECONDS = 3;

var _ex = { on: true, mapId: null, round: 1, done: {}, used: {}, gmDone: false }; // the GM's copy is the real one
var _exHeard = false;      // players: the GM's round state has arrived
var _exWasRunning = false; // to start a fresh round when combat or a freeze ends
var _exAdvancing = false;
var _exLoadedFor = null;   // GM: campaign whose saved rounds were restored

// Are rounds being enforced on this screen right now?
function exActive() {
  return !!currentCampaignId && (isGM() || _exHeard) && _ex.on && !_playFrozen && !_atIsCombatActive();
}
function _exCid(t) { return t && t.entity_type === 'character' ? 'char::' + t.entity_id : null; }
// Which of the four modes is in force on this screen.
function exMode() {
  if (_playFrozen) return 'frozen';
  if (_atIsCombatActive()) return 'encounter';
  return exActive() ? 'explore' : 'free';
}
// The characters a round waits for: on this map, visible, awake and not sitting out.
function exRoster() {
  return Object.values(mapTokens || {}).filter(t => {
    if (t.entity_type !== 'character' || t.visible === false) return false;
    const c = getConditions(t.id);
    if (c.has('dead') || c.has('unconscious') || c.has('asleep')) return false;
    return !atCombatants.find(x => x.id === _exCid(t))?.inactive;
  });
}
function exBudgetFeet(cid) { return pathGetSpeed(cid) * EXPLORE_ROUND_SECONDS; }
function exRemainingFeet(cid) {
  return _ex.done[cid] ? 0 : Math.max(0, exBudgetFeet(cid) - (_ex.used[cid] || 0));
}
function exUsedFeet(cid) { return _ex.used[cid] || 0; }
// Stamina a round's movement costs: the gait (Walk / Jog / Run) that total distance amounts to.
function exGaitCost(cid, feet) { return feet > 0.5 ? GAITS[_gaitForSecs(feet / pathGetSpeed(cid))].cost : 0; }
// Is this token's move counted against the round? A player's own character; for the GM any character or creature
// (hold Shift to place one freely).
function exLimits(t) {
  if (!t || t.entity_type === 'item' || !(mapScalePPF > 0) || !exActive()) return false;
  if (isGM()) return !_shiftDown;
  return t.entity_type === 'character' && t.entity_id === currentCharacterId;
}

function _exSaveKey() { return 'gt_explore:' + currentCampaignId; }
function _exPublish() {
  if (isGM()) {
    try { localStorage.setItem(_exSaveKey(), JSON.stringify(_ex)); } catch (e) {}
    mapChannel?.send({ type: 'broadcast', event: 'ex-state', payload: _ex });
    renderAtList(); // the Done marks in the list (it calls exSync, which draws the rest)
    return;
  }
  exRender();
}
function _exFreshRound(round) { Object.assign(_ex, { mapId: activeMapId, round: round || 1, done: {}, used: {}, gmDone: false }); }

// Called whenever the screen redraws: restore after a reload, and start again after a map change, combat or a freeze.
function exSync() {
  if (!currentCampaignId) return;
  if (isGM()) {
    if (_exLoadedFor !== currentCampaignId) {
      _exLoadedFor = currentCampaignId;
      _ex = { on: true, mapId: null, round: 1, done: {}, used: {}, gmDone: false };
      try { Object.assign(_ex, JSON.parse(localStorage.getItem(_exSaveKey()) || '{}')); } catch (e) {}
      _exWasRunning = true;
    }
    const running = exActive();
    if (activeMapId && _ex.mapId !== activeMapId) { _exFreshRound(1); _exWasRunning = running; _exPublish(); return; }
    if (running !== _exWasRunning) {
      _exWasRunning = running;
      if (running) _exFreshRound(_ex.round);
      _exPublish();
      return;
    }
  }
  exRender();
}

// A player's screen: the GM's state arriving.
function exReceive(state) {
  if (isGM() || !state) return;
  _ex = Object.assign({ done: {}, used: {} }, state);
  _exHeard = true;
  exRender();
}

// A move or a Done from one character (the player's own, or sent to the GM).
function exApply(msg) {
  if (!msg || !msg.cid || msg.round !== _ex.round) return; // a message from a round that has already ended
  if (msg.feet) _ex.used[msg.cid] = (_ex.used[msg.cid] || 0) + Math.max(0, Number(msg.feet) || 0);
  if (msg.done === true) _ex.done[msg.cid] = 1;
  if (msg.done === false) delete _ex.done[msg.cid];
  if (isGM()) { _exPublish(); _exMaybeAdvance(); }
  else exRender();
}
function _exSend(msg) {
  msg.round = _ex.round;
  if (!isGM()) mapChannel?.send({ type: 'broadcast', event: 'ex-move', payload: msg });
  exApply(msg);
}
// A move of `feet` in this round: it pays for its gait (a second move only the difference) and uses up movement.
function exMoved(cid, feet) {
  if (!cid || !(feet > 0)) return;
  const before = exUsedFeet(cid), total = before + feet;
  const owed = exGaitCost(cid, total) - exGaitCost(cid, before);
  _exSend({ cid, feet });
  if (owed > 0) {
    const gait = GAITS[_gaitForSecs(total / pathGetSpeed(cid))];
    logCombat(`${getEntity(cid)?.name || 'Someone'} ${gait.verb} (-${owed} Stamina).`, 'roll');
    return _deductStamina(cid, owed);
  }
}
function exToggleDone() {
  if (_frozenBlock() || !currentCharacterId) return;
  const cid = 'char::' + currentCharacterId;
  _exSend({ cid, done: !_ex.done[cid] });
}

// The GM's Done for one character: an NPC, or a player who is away. The round waits for every character on the map.
function exToggleDoneFor(cid) { if (isGM()) _exSend({ cid, done: !_ex.done[cid] }); }
function exDoneButtonHtml(cid) {
  if (!isGM() || !exActive() || !exRoster().some(t => _exCid(t) === cid)) return '';
  const done = !!_ex.done[cid];
  return `<button class="at-btn ex-done-for${done ? ' primary' : ''}" data-cid="${_paEsc(cid)}" onclick="event.stopPropagation(); exToggleDoneFor(this.dataset.cid)" title="The round waits until every character is done">${done ? '✓ Done - undo' : '✓ Mark done'}</button>`;
}

function _exEveryoneDone() { const r = exRoster(); return r.every(t => _ex.done[_exCid(t)]); }
function _exMaybeAdvance() { if (isGM() && exActive() && _ex.gmDone && _exEveryoneDone()) exNextRound(); }
function exToggleGmDone() { if (!isGM()) return; _ex.gmDone = !_ex.gmDone; _exPublish(); _exMaybeAdvance(); }
function exSetRounds(on) {
  if (!isGM()) return;
  _ex.on = !!on;
  _exWasRunning = exActive();
  if (_ex.on) _exFreshRound(_ex.round);
  _exPublish();
  renderAtList();
}

// End the round: 3 seconds pass, lasting harm takes its toll, the rested recover, everyone gets their movement back.
async function exNextRound() {
  if (!isGM() || _exAdvancing || !exActive()) return;
  _exAdvancing = true;
  try {
    const ended = _ex.round, moved = _ex.used;
    _exFreshRound(ended + 1);
    _exPublish();
    await _exRest(moved);
    await _exLastingHarm();
    await advanceGameClock(EXPLORE_ROUND_SECONDS);
    renderAtList();
  } finally { _exAdvancing = false; }
}
// As in an Encounter: whoever did not move in the round regains 1 Stamina.
async function _exRest(moved) {
  for (const t of Object.values(mapTokens || {})) {
    if (t.entity_type === 'item' || getConditions(t.id).has('dead')) continue;
    const cid = _tokenCid(t), ent = getEntity(cid);
    if (!ent || moved[cid] > 0.5 || !(ent.damage?.stamina > 0)) continue;
    await recoverStamina(t.entity_type === 'character' ? 'character' : 'creature', t.entity_id, 1);
  }
}
// Bleeding, disease and poison drain as they do each combat round.
async function _exLastingHarm() {
  for (const t of Object.values(mapTokens || {})) {
    if (t.entity_type === 'item') continue;
    const conds = getConditions(t.id);
    if (conds.has('dead')) continue;
    const loss = (conds.has('bleeding') ? _bleedRate(conds) : 0) + (conds.has('diseased') ? _DISEASE_RATE : 0);
    const poisoned = conds.has('poisoned');
    if (!loss && !poisoned) continue;
    let ent = getEntity(_tokenCid(t));
    if (!ent) continue;
    if (loss) {
      await applyBloodLoss(ent, loss);
      logCombat(`${ent.name || t.label} loses ${loss} Blood.`, 'dmg');
      ent = getEntity(_tokenCid(t));
    }
    if (poisoned && ent) {
      await applyPoisonTick(ent);
      logCombat(`${ent.name || t.label} loses ${_POISON_TOUGHNESS} Toughness and ${_POISON_BLOOD} Blood to poison.`, 'dmg');
    }
    // Same as a combat round: the drain can knock out or kill.
    const after = getEntity(_tokenCid(t));
    if (await _checkDownedState(t.id, after) === 'dead') {
      for (const eff of HIT_EFFECTS) {
        if (!['bleeding', 'diseased', 'poisoned'].includes(eff.key) || !conds.has(eff.key)) continue;
        await setCondition(t.id, eff.key, false);
        logCombat(`${after?.name || t.label} ${eff.deathMsg || 'died'} — ☠ dead`, 'kill');
      }
    }
  }
}

// ── Choosing the mode ───────────────────────────────────────────────────────
const EXPLORE_MODE_BUTTONS = [
  ['frozen', '❄ Frozen', 'Players can look but not act'],
  ['explore', '🧭 Explore', '3-second rounds with no initiative'],
  ['encounter', '⚔ Encounter', 'Initiative and turns'],
  ['free', '🏃 Free', 'No rounds: players cover ground freely'],
];
async function exSetMode(mode) {
  if (!isGM() || mode === exMode()) return;
  if (mode === 'frozen') { await toggleFrozen(); return; }
  if (mode === 'encounter' && !atCombatActive && !atCombatants.length) { showToast('Add combatants before starting an encounter.', 'warn'); return; }
  if (mode !== 'encounter' && atCombatActive && !confirm('End the encounter?')) return;
  if (_playFrozen) { await toggleFrozen(); if (_playFrozen) return; }
  if (mode === 'encounter') { if (!atCombatActive) await atStartCombat(); return; }
  _ex.on = mode === 'explore';
  if (atCombatActive) atStopCombat();
  exSetRounds(mode === 'explore');
}

// ── Screen ──────────────────────────────────────────────────────────────────
// Short status for one character in the GM's list; '' when rounds aren't running.
function exStatusHtml(cid) {
  if (_atIsCombatActive() && _isSurprised(cid)) return '<div style="color:#ffb020;font-size:0.72rem;">❗ Surprised: no turn, no defense</div>';
  if (!exActive()) return '';
  const t = exRoster().find(x => _exCid(x) === cid);
  if (!t) return '';
  const gait = _exGaitNote(cid);
  const button = isGM() ? `<div style="margin:3px 0;">${exDoneButtonHtml(cid)}</div>` : '';
  if (_ex.done[cid]) return `<div style="color:#4de080;font-size:0.72rem;">✓ Done${gait}</div>${button}`;
  const left = mapScalePPF > 0 ? ` · ${Math.round(exRemainingFeet(cid))} ft left` : '';
  return `<div style="color:var(--text-dim);font-size:0.72rem;">Still going${left}${gait}</div>${button}`;
}
// " · Run (−2 Stamina)" once this round's movement is more than a walk.
function _exGaitNote(cid) {
  const used = exUsedFeet(cid);
  if (!(used > 0.5) || !(mapScalePPF > 0)) return '';
  const g = GAITS[_gaitForSecs(used / pathGetSpeed(cid))];
  return g.cost ? ` · <span style="color:${g.color};">${g.name} (−${g.cost} Stamina)</span>` : '';
}

// The GM's mode buttons, tab name and round controls, and the players' bar over the map.
function exRender() {
  renderPlayMode();
  const mode = exMode(), combat = _atIsCombatActive();
  const name = { frozen: 'Frozen', explore: 'Explore', encounter: 'Encounter', free: 'Free' }[mode];
  const tab = document.getElementById('gm-tab-actions');
  if (tab) tab.textContent = name;
  const label = document.getElementById('at-clock-label');
  if (label) label.textContent = combat ? 'Combat Round' : name;
  const clock = document.getElementById('at-clock-display');
  if (clock && !combat) clock.textContent = mode === 'explore' ? 'Round ' + _ex.round : mode === 'frozen' ? 'Players frozen' : 'No rounds';
  ['at-next-btn', 'at-reset-round-btn'].forEach(id => {
    const b = document.getElementById(id);
    if (b) b.style.display = combat ? '' : 'none';
  });

  const modes = document.getElementById('ex-modes');
  if (modes) {
    modes.style.display = isGM() && currentCampaignId ? 'flex' : 'none';
    modes.innerHTML = EXPLORE_MODE_BUTTONS.map(([id, text, tip]) =>
      `<button class="at-btn${id === mode ? ' primary' : ''}" onclick="exSetMode('${id}')" title="${tip}">${text}</button>`).join('')
      + `<button class="at-btn" onclick="encToggle()" title="Noticing, attacks, harmful spells, watches and traps start an Encounter by themselves. Turn off while setting up.">⚡ Triggers ${_ex.triggers === false ? 'off' : 'on'}</button>`;
  }
  const running = mode === 'explore';
  const gm = document.getElementById('ex-gm-controls');
  if (gm) {
    gm.style.display = running && isGM() ? 'flex' : 'none';
    const roster = running ? exRoster() : [];
    const n = roster.filter(t => _ex.done[_exCid(t)]).length;
    gm.innerHTML = !running ? ''
      : `<button class="at-btn${_ex.gmDone ? ' primary' : ''}" onclick="exToggleGmDone()" title="The round ends when you and every character are done">✓ GM done</button>`
        + `<button class="at-btn" onclick="exNextRound()" title="End the round now, whoever is still going">⏭ Next round</button>`
        + `<span style="font-size:0.72rem;color:var(--text-dim);align-self:center;">${n} of ${roster.length} done</span>`;
  }

  // The button in the GM's Actions panel follows the round (a new one clears it).
  document.querySelectorAll('#at-dialog-body .ex-done-for').forEach(b => {
    const html = exDoneButtonHtml(b.dataset.cid);
    if (html) b.outerHTML = html; else b.remove();
  });

  const bar = document.getElementById('ex-bar');
  if (!bar) return;
  const cid = currentCharacterId ? 'char::' + currentCharacterId : null;
  const mine = running && !isGM() && exRoster().some(t => _exCid(t) === cid);
  bar.style.display = mine ? 'flex' : 'none';
  if (!mine) return;
  const done = !!_ex.done[cid];
  const left = mapScalePPF > 0 ? ` · ${Math.round(exRemainingFeet(cid))} ft left` : '';
  bar.innerHTML = `<span><b>Explore round ${_ex.round}</b>${done ? ' · waiting for the others' : left}${_exGaitNote(cid)}</span>`
    + `<button class="btn-sm btn-text" onclick="exToggleDone()">${done ? '↩ Not done' : '✓ Done'}</button>`;
}

// ═══ ENCOUNTER TRIGGERS ═════════════════════════════════════════════════════════
// In every mode, these start an Encounter by themselves: a foe noticing one of the party (or a party Vigilant noticing
// a foe), an attack, a harmful spell, stepping into an enemy's Sentinel or Target, and springing a trap. The GM's
// screen decides, since it owns the Encounter: a player's screen only reports what its character did.
// The GM can switch triggers off, and holding Shift while moving a token places it without setting anything off.
var _encStarting = null;

function encToggle() {
  if (!isGM()) return;
  _ex.triggers = _ex.triggers === false;
  _exPublish();
}
function _encArmed() { return !!currentCampaignId && !_atIsCombatActive() && _ex.triggers !== false; }

// Start an Encounter because of `reason`. Players stay where they are; initiative is rolled and turns begin.
function encTrigger(reason, opts) {
  if (!currentCampaignId || _atIsCombatActive()) return Promise.resolve(false);
  if (!isGM()) { mapChannel?.send({ type: 'broadcast', event: 'enc-trigger', payload: { reason, opts } }); return Promise.resolve(false); }
  if (!_encArmed()) return Promise.resolve(false);
  if (_encStarting) return _encStarting; // two things at once start one Encounter
  _encStarting = (async () => {
    try {
      if (_playFrozen) await toggleFrozen();
      await atAutoAddMapTokens();
      if (!opts?.noSurprise) await _encSurprise(opts?.aware || []);
      await atStartCombat();
      if (!atCombatActive) return false;
      logCombat(`⚔ Encounter! ${reason}`, 'bad');
      showToast(`⚔ Encounter! ${reason}`, 'warn');
      mapChannel?.send({ type: 'broadcast', event: 'enc-started', payload: { reason } });
      return true;
    } finally { _encStarting = null; }
  })();
  return _encStarting;
}
// A player's screen: put away whatever movement was in progress.
function encStarted(p) {
  if (isGM()) return;
  if (pathMode) exitPathMode();
  showToast(`⚔ Encounter! ${p?.reason || ''}`, 'warn');
}

function _encAwake(t) { return _sentinelCanReact(t) && !getConditions(t.id).has('asleep'); }
function _encPresent(t) { return t && t.entity_type !== 'item' && t.visible !== false && !getConditions(t.id).has('dead'); }
function _encName(t) { return getEntity(_refForToken(t))?.name || t.label || 'Someone'; }

const _ENC_SENSE_VERB = { sight: 'sees', hearing: 'hears', smell: 'smells' };

// The first point along a move where something sets off an Encounter, or null. points are image percents.
function _encScan(mover, points) {
  const others = Object.values(mapTokens || {}).filter(o => o.id !== mover.id && _encPresent(o) && _isEnemyOf(mover, o));
  if (!others.length) return null;
  const moverFoe = _isTokenFoe(mover), start = points[0];
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1], b = points[i];
    for (let k = 1; k <= _SENTINEL_CHECK_SAMPLES; k++) {
      const f = k / _SENTINEL_CHECK_SAMPLES;
      const x = a.x_pct + (b.x_pct - a.x_pct) * f, y = a.y_pct + (b.y_pct - a.y_pct) * f;
      const here = { ...mover, x_pct: x, y_pct: y };
      for (const o of others) {
        const conds = getConditions(o.id);
        // Stepping into an enemy's Sentinel or Target
        if ((conds.has('sentinel') || conds.has('target')) && _encAwake(o)
            && !_sentinelZoneCheck(o, start.x_pct, start.y_pct, mover) && _sentinelZoneCheck(o, x, y, mover)) {
          return { x_pct: x, y_pct: y, watch: o, reason: `${_encName(mover)} steps into ${_encName(o)}'s watch.` };
        }
        // Noticing: a foe notices one of the party, whichever of them moved; a party Vigilant notices a foe.
        let watcher = null, seen = null, r = null;
        if (!moverFoe && _encAwake(o)) { r = _vigilantDetects(o, here, x, y); watcher = o; seen = mover; }
        else if (moverFoe && _encAwake(mover)) { r = _vigilantDetects(here, o, o.x_pct, o.y_pct); watcher = mover; seen = o; }
        if (!r?.detected && moverFoe && conds.has('vigilant') && _encAwake(o)) { r = _vigilantDetects(o, here, x, y); watcher = o; seen = mover; }
        if (r?.detected) return { x_pct: x, y_pct: y, noticer: watcher, noticed: seen, reason: `${_encName(watcher)} ${_ENC_SENSE_VERB[r.sense] || 'notices'} ${_encName(seen)}.`, sensed: r };
      }
    }
  }
  return null;
}

// A token has moved outside an Encounter (the player's screen reports it; the GM's checks it).
async function encMoved(tokenId, points) {
  if (!points || points.length < 2 || _atIsCombatActive()) return;
  if (!isGM()) { mapChannel?.send({ type: 'broadcast', event: 'enc-move', payload: { tokenId, points } }); return; }
  const mover = mapTokens[tokenId];
  if (!_encArmed() || !(mapScalePPF > 0) || !_encPresent(mover)) return;
  const end = points[points.length - 1];
  mover.x_pct = end.x_pct; mover.y_pct = end.y_pct; // a player's move can arrive before the database row does
  if (typeof _tokenLiveAt === 'object') _tokenLiveAt[mover.id] = Date.now();
  const hit = _encScan(mover, points);
  if (!hit) {
    if (!_isTokenFoe(mover)) await _encSpotHiders(mover, points);
    return;
  }
  if (hit.noticer) await _markNoticed(hit.noticer, hit.noticed);
  await _moveTokenTo(mover, hit.x_pct, hit.y_pct); // the move stops where it was set off
  if (!(await encTrigger(hit.reason, { aware: [hit.noticer?.id || hit.watch?.id].filter(Boolean) }))) return;
  // For the GM only: how far off that was, so a surprising one can be checked.
  if (hit.sensed) logCombat(`(GM) ${_encName(hit.noticer)} ${_ENC_SENSE_VERB[hit.sensed.sense]} ${_encName(hit.noticed)} at ${Math.round(hit.sensed.distFt)} ft${hit.sensed.walled ? ', through a wall' : ''} (its ${hit.sensed.sense} reaches ${Math.round(hit.sensed.reachFt)} ft).`, 'roll', { noBroadcast: true });
  if (hit.watch) await _resolveSentinelCheck(_tokenCid(hit.watch), _tokenCid(mover), hit.x_pct, hit.y_pct);
}
// Walking up on someone hiding: they are spotted, which on its own starts nothing.
async function _encSpotHiders(mover, points) {
  for (let i = 1; i < points.length; i++) {
    for (const h of _findHiderNotices(_tokenCid(mover), points[i - 1], points[i])) {
      logCombat(`${mover.label} notices ${h.hider.label} hiding (by ${h.sense})!`, 'roll');
      await _markNoticed(mover, h.hider);
      await setCondition(h.hider.id, 'hiding', false);
      await setCondition(h.hider.id, 'infiltrating', false);
    }
  }
}

// An attack or a spell aimed at someone on the other side.
function encHostile(attackerRef, target, what) {
  const from = _pathFindToken(attackerRef);
  if (!from || !target || from.id === target.id || !_isEnemyOf(from, target)) return Promise.resolve(false);
  return encTrigger(`${_encName(from)} ${what} ${_encName(target)}.`, { aware: [from.id] });
}

// An Encounter has ended: foes that can still see the party already know it is there, so they don't start a new one.
async function encRemember() {
  if (!isGM() || !(mapScalePPF > 0)) return;
  const toks = Object.values(mapTokens || {}).filter(_encPresent);
  for (const foe of toks.filter(t => _isTokenFoe(t) && _encAwake(t))) {
    const ent = getEntity(_refForToken(foe));
    if (!ent) continue;
    for (const p of toks.filter(t => !_isTokenFoe(t))) {
      const c = getConditions(p.id);
      if (c.has('hiding') || c.has('infiltrating')) continue;
      if (_edgeToEdgeDistFt(foe, p, p.x_pct, p.y_pct) <= _vigilantVisionRangeFt(ent) && _sentinelLineOfSight(foe.x_pct, foe.y_pct, p.x_pct, p.y_pct)) await _markNoticed(foe, p);
    }
  }
}

// ═══ SURPRISE ═══════════════════════════════════════════════════════════════════
// A side is surprised when none of its members knew the other side was there as the Encounter started. Each of them
// rolls under Coordination + Intuition to act in round 1, under double that in round 2, and from round 3 everyone acts.
// Until the roll is made a surprised combatant has no turn and no defense, and is twice as easy to hit.
function _isSurprised(cid) {
  const tok = typeof cid === 'string' ? _pathFindToken(cid) : null;
  return !!tok && getConditions(tok.id).has('surprised');
}
function _encSneaking(t) { const c = getConditions(t.id); return c.has('hiding') || c.has('infiltrating'); }
function _encPlainlySees(m, e) {
  if (_encSneaking(e) && !_hasNoticed(m, e)) return false;
  const ent = getEntity(_refForToken(m));
  if (!ent?.attrs || !(mapScalePPF > 0)) return false;
  return _edgeToEdgeDistFt(m, e, e.x_pct, e.y_pct) <= _vigilantVisionRangeFt(ent, _darkAt(e.x_pct, e.y_pct))
    && _sentinelLineOfSight(m.x_pct, m.y_pct, e.x_pct, e.y_pct);
}
// Did anyone on this side know of the other? Foes only know what they have noticed; the party also knows what it can
// plainly see. `known` are token ids already aware (whoever attacked or did the noticing).
function _encSideAware(foeSide, known) {
  const toks = Object.values(mapTokens || {}).filter(_encPresent);
  const enemies = toks.filter(t => _isTokenFoe(t) !== foeSide);
  return toks.filter(t => _isTokenFoe(t) === foeSide && _encAwake(t))
    .some(m => known.includes(m.id) || enemies.some(e => _hasNoticed(m, e) || (!foeSide && _encPlainlySees(m, e))));
}
// Would an attack on `target` come as a surprise? Asked by the attacker's screen before the Encounter has started,
// so that the opening blow already counts: no defense, twice the chance to hit.
function encUnaware(attacker, target) {
  if (!_encArmed() || !(mapScalePPF > 0) || !attacker || !target || !_isEnemyOf(attacker, target)) return false;
  return !_encSideAware(_isTokenFoe(target), []);
}
async function _encReflex(tok, round) {
  const ent = getEntity(_refForToken(tok));
  if (!ent?.attrs) return;
  const target = Math.min(95, ((ent.attrs.PhysCoord || 0) + (ent.attrs.Intuition || 0)) * round);
  const n = 1 + Math.floor(Math.random() * 100);
  const ok = n <= 5 || (n < 96 && n <= target);
  await setCondition(tok.id, 'surprised', !ok);
  logCombat(`${_encName(tok)} ${ok ? 'reacts in time' : 'is caught by surprise'} (rolled ${n} against ${target}).`, 'roll');
}
async function _encSurprise(known) {
  const aware = { true: _encSideAware(true, known), false: _encSideAware(false, known) };
  if (aware.true === aware.false) return; // both knew, or neither did
  const surprised = Object.values(mapTokens || {}).filter(t => _encPresent(t) && _isTokenFoe(t) === aware.false && _encAwake(t)
    && !atCombatants.find(c => c.id === _tokenCid(t))?.inactive);
  for (const t of surprised) await _encReflex(t, 1);
}
// A new round of the Encounter: the second roll is doubled, and by round 3 nobody is surprised any more.
async function encSurpriseRound(round) {
  for (const t of Object.values(mapTokens || {})) {
    if (!getConditions(t.id).has('surprised')) continue;
    if (round >= 3) await setCondition(t.id, 'surprised', false);
    else await _encReflex(t, 2);
  }
}
async function encClearSurprise() {
  for (const t of Object.values(mapTokens || {})) if (getConditions(t.id).has('surprised')) await setCondition(t.id, 'surprised', false);
}
