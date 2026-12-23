// ═══ EXPLORE ROUNDS ═════════════════════════════════════════════════════════════
// Outside combat, play runs in live 15-second rounds with no initiative. Everyone acts at once: each player can move as
// far as their Speed carries them in 15 seconds, uses the Explore menu, and presses Done. When every character and the
// GM are done (or the GM forces it) the clock moves on 15 seconds and a new round starts. Like combat, the round state
// lives in the GM's browser and is broadcast to players; with no GM connected there are no rounds and movement is free.
const EXPLORE_ROUND_SECONDS = 15;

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
// Is this token's drag limited by the round? Only a player's own character: the GM moves anything freely.
function exLimits(t) {
  return !isGM() && exActive() && mapScalePPF > 0 && !!t && t.entity_type === 'character' && t.entity_id === currentCharacterId;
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
function exMoved(cid, feet) { if (cid && feet > 0) _exSend({ cid, feet }); }
function exToggleDone() {
  if (_frozenBlock() || !currentCharacterId) return;
  const cid = 'char::' + currentCharacterId;
  _exSend({ cid, done: !_ex.done[cid] });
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

// End the round: 15 seconds pass, lasting harm takes its toll, everyone gets their movement back.
async function exNextRound() {
  if (!isGM() || _exAdvancing || !exActive()) return;
  _exAdvancing = true;
  try {
    const ended = _ex.round;
    _exFreshRound(ended + 1);
    _exPublish();
    await _exLastingHarm();
    await advanceGameClock(EXPLORE_ROUND_SECONDS);
    renderAtList();
  } finally { _exAdvancing = false; }
}
// Bleeding and disease drain at their combat rate: a 15-second round is five 3-second rounds.
async function _exLastingHarm() {
  const rounds = Math.floor(EXPLORE_ROUND_SECONDS / COMBAT_ROUND_SECONDS);
  for (const t of Object.values(mapTokens || {})) {
    if (t.entity_type === 'item') continue;
    const conds = getConditions(t.id);
    if (conds.has('dead')) continue;
    const perRound = (conds.has('bleeding') ? _bleedRate(conds) : 0) + (conds.has('diseased') ? _DISEASE_RATE : 0);
    if (!perRound) continue;
    const ent = getEntity(_tokenCid(t));
    if (!ent) continue;
    await applyBloodLoss(ent, perRound * rounds);
    logCombat(`${ent.name || t.label} loses ${perRound * rounds} Blood over ${EXPLORE_ROUND_SECONDS} seconds.`, 'dmg');
  }
}

// ── Screen ──────────────────────────────────────────────────────────────────
// Short status for one character in the GM's list; '' when rounds aren't running.
function exStatusHtml(cid) {
  if (!exActive()) return '';
  const t = exRoster().find(x => _exCid(x) === cid);
  if (!t) return '';
  if (_ex.done[cid]) return '<div style="color:#4de080;font-size:0.72rem;">✓ Done</div>';
  const left = mapScalePPF > 0 ? ` ${Math.round(exRemainingFeet(cid))} ft` : '';
  return `<div style="color:var(--text-dim);font-size:0.72rem;">Still going${left ? ' ·' + left + ' left' : ''}</div>`;
}

// The GM's tab name and round controls, and the players' bar over the map.
function exRender() {
  const combat = _atIsCombatActive();
  const tab = document.getElementById('gm-tab-actions');
  if (tab) tab.textContent = combat ? 'Encounter' : 'Explore';
  const label = document.getElementById('at-clock-label');
  if (label) label.textContent = combat ? 'Combat Round' : 'Explore';
  const running = exActive();
  const clock = document.getElementById('at-clock-display');
  if (clock && !combat) clock.textContent = running ? 'Round ' + _ex.round : (_playFrozen ? 'Frozen' : 'Free movement');
  ['at-next-btn', 'at-reset-round-btn'].forEach(id => {
    const b = document.getElementById(id);
    if (b) b.style.display = combat ? '' : 'none';
  });

  const gm = document.getElementById('ex-gm-controls');
  if (gm) {
    gm.style.display = combat || _playFrozen || !isGM() ? 'none' : 'flex';
    const roster = running ? exRoster() : [];
    const n = roster.filter(t => _ex.done[_exCid(t)]).length;
    gm.innerHTML = !running
      ? `<button class="at-btn primary" onclick="exSetRounds(true)" title="Play in 15-second rounds">▶ Start rounds</button>`
      : `<button class="at-btn${_ex.gmDone ? ' primary' : ''}" onclick="exToggleGmDone()" title="The round ends when you and every character are done">✓ GM done</button>`
        + `<button class="at-btn" onclick="exNextRound()" title="End the round now, whoever is still going">⏭ Next round</button>`
        + `<button class="at-btn" onclick="exSetRounds(false)" title="Stop counting rounds: players move freely">⏸ Stop rounds</button>`
        + `<span style="font-size:0.72rem;color:var(--text-dim);align-self:center;">${n} of ${roster.length} done</span>`;
  }

  const bar = document.getElementById('ex-bar');
  if (!bar) return;
  const cid = currentCharacterId ? 'char::' + currentCharacterId : null;
  const mine = running && !isGM() && exRoster().some(t => _exCid(t) === cid);
  bar.style.display = mine ? 'flex' : 'none';
  if (!mine) return;
  const done = !!_ex.done[cid];
  const left = mapScalePPF > 0 ? ` · ${Math.round(exRemainingFeet(cid))} ft left` : '';
  bar.innerHTML = `<span><b>Explore round ${_ex.round}</b>${done ? ' · waiting for the others' : left}</span>`
    + `<button class="btn-sm btn-text" onclick="exToggleDone()">${done ? '↩ Not done' : '✓ Done'}</button>`;
}
