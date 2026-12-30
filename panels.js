// ═══ panels.js — unified entity panel renderer (Phase 2a, REFACTOR_SPEC.md) ═══
// One renderer for every left-panel view: own character, active combatant,
// token info (character or creature). Section builders are pure functions of
// a getEntity() view. Interactivity uses event delegation via data-pa
// attributes — no inline onclick strings built from data (see spec §2.2).
//
// Depends on globals from index.html: getEntity, ensureEntityLoaded,
// healthBarsHtml, CONDITION_DEFS, getConditions, setCondition, ATTRIBUTES,
// SKILLS, calcSkillSuccess, calcMaxSpeed, calcAttributes, getCarriedWeight,
// MELEE_WEAPONS, RANGED_WEAPONS, normalizeWeaponName, calcHitValue,
// atCombatants, _newSlots, _atSharedRound, _atIsCombatActive, _atSharedActive,
// _atStateFromGM, atRollInitiative, atOpenSlotModal, atClearSlot,
// atAcceptAction, openRoller, isGM, currentCharacterId, playCharCache,
// sessionCreatureCache, mapTokens, resolveAvatarUrl, backToMyCharacter,
// _playSetHand, _acSetHand, _pathFindToken, getLoadoutItemNames, _recoverTarget,
// SPELLS, hasMagicClass, _spellSuccessRoll, atCastSpell, atCompleteCast, atRound,
// _openSpellPickerModal, _maintainedSpellInfo, atStopMaintaining,
// _slotRemaining, _slotCountdownLabel, _openPlaySpellBookModal,
// enterTargetAimMode, atCloseModal.

function _paEsc(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

// Any item with a CONSUMABLES description gets that as a hover tooltip
// wherever its plain name is rendered to a player — same convention as the
// Manager table/Playsheet loadout tooltips in index.html, just for the
// held-hand display here. Falls through to a bare name for weapons/etc,
// which don't carry a description field (yet).
function _itemNameSpan(name) {
  const label = name || 'Bare Hand';
  const item = (typeof CONSUMABLES !== 'undefined') ? CONSUMABLES.find(c => c.name === name) : null;
  return item?.description
    ? `<span title="${_paEsc(item.description)}" style="cursor:help;border-bottom:1px dotted var(--text-dim);">${_paEsc(label)}</span>`
    : _paEsc(label);
}

// ── Icons (24px line icons, currentColor) ─────────────────────────────────────
const _PA_ICON_PATHS = {
  heart:   'M12 21s-7.5-4.6-9.3-9.2C1.4 8.3 3.3 5 6.6 5c2 0 3.5 1.2 5.4 3 1.9-1.8 3.4-3 5.4-3 3.3 0 5.2 3.3 3.9 6.8C19.500 16.400 12 21 12 21z',
  shield:  'M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z',
  swords:  'M4 20L20 4 M4 4l16 16 M3 15l6 6 M21 15l-6 6',
  book:    'M4 5a2 2 0 0 1 2-2h5v17H6a2 2 0 0 0-2 2z M20 5a2 2 0 0 0-2-2h-5v17h5a2 2 0 0 1 2 2z',
  box:     'M3 8l9-5 9 5v9l-9 5-9-5z M3 8l9 5 9-5 M12 13v9',
  bars:    'M5 20V11 M12 20V4 M19 20v-6',
  gear:    'M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z M12 2v3 M12 19v3 M2 12h3 M19 12h3 M4.9 4.9L7 7 M17 17l2.1 2.1 M4.9 19.1L7 17 M17 7l2.1-2.1',
  sword:   'M5 19L19 5 M8 11l5 5 M4 20l2-2',
  doc:     'M6 3h8l5 5v13H6z M14 3v5h5 M9 13h7 M9 17h7',
  chat:    'M4 5h16v11H9l-5 4z',
  dice:    'M5 3h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z M8.500 8.500h.01 M15.500 8.500h.01 M12 12h.01 M8.500 15.500h.01 M15.500 15.500h.01',
  pencil:  'M4 20l4-1 11-11a2.100 2.100 0 0 0-3-3L5 16z M14 7l3 3',
  up:      'M6 15l6-6 6 6',
  right:   'M9 6l6 6-6 6',
  down:    'M6 9l6 6 6-6',
  gem:     'M12 3l8 6-8 12L4 9z M4 9h16',
};
function _paIcon(name, cls) {
  const p = _PA_ICON_PATHS[name] || _PA_ICON_PATHS.doc;
  return `<svg class="ico ${cls || ''}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${p}"/></svg>`;
}
const _PA_TITLE_ICON = { Health: 'heart', Conditions: 'shield', Combat: 'swords', Abilities: 'book', Equipment: 'box',
  Armor: 'shield', Stats: 'bars', Language: 'chat', 'Background & Notes': 'doc', Education: 'gear', Skills: 'gear', Magic: 'book', Techniques: 'swords' };

// Collapsible section: icon + spaced uppercase title + chevron. Header toggles the
// body via delegation (data-pa="collapse").
function _paSection(title, content) {
  return `
    <div class="pa-sec">
      <div class="pa-sec-h" data-pa="collapse">
        <span class="pa-sec-ico">${_paIcon(_PA_TITLE_ICON[title] || 'doc')}</span><span class="pa-sec-t">${title}</span><span class="pa-chev">${_paIcon('up')}</span>
      </div>
      <div class="pa-sec-b">${content}</div>
    </div>`;
}

// Small centered modal for "View" lists (skills, techniques, all equipment).
function _paOpenModal(title, bodyHtml, onReady) {
  document.getElementById('pa-modal')?.remove();
  const overlay = document.createElement('div');
  overlay.id = 'pa-modal';
  overlay.style.cssText = 'position:fixed;inset:0;z-index:3300;background:rgba(0,0,0,0.78);display:flex;align-items:center;justify-content:center;';
  overlay.onclick = e => { if (e.target === overlay) overlay.remove(); };
  const card = document.createElement('div');
  card.style.cssText = 'background:var(--bg2);border:1px solid var(--gold);border-radius:8px;padding:18px 22px;min-width:320px;max-width:94vw;max-height:84vh;overflow-y:auto;display:flex;flex-direction:column;gap:10px;';
  card.innerHTML = `<div style="display:flex;align-items:center;gap:10px;"><div style="flex:1;font-size:1.05rem;font-weight:bold;color:var(--gold);letter-spacing:0.08em;text-transform:uppercase;">${_paEsc(title)}</div>
      <button class="btn" style="padding:2px 10px;" onclick="document.getElementById('pa-modal').remove()">Close</button></div>
    <div id="pa-modal-body">${bodyHtml}</div>`;
  overlay.appendChild(card);
  document.body.appendChild(overlay);
  if (onReady) onReady(card);
}
function _paViewSkills(ent, skills, attrs) {
  _paOpenModal('Education', _paSkillRowsHtml(skills, attrs), card => {
    card.onclick = e => {
      const t = e.target.closest('[data-pa="roll-skill"]');
      if (t) { document.getElementById('pa-modal')?.remove(); openRoller({ label: t.dataset.name, target: +t.dataset.pct, targetLabel: 'or less' }); }
    };
  });
}
function _paViewTechniques(ent) {
  const html = (typeof _techniquesListHTML === 'function' ? _techniquesListHTML(ent?.stats?.Techniques) : '') ||
    '<div style="color:var(--text-dim);font-style:italic;">No techniques chosen.</div>';
  _paOpenModal('Techniques', html);
}
function _paViewEquipment(ent, attrs) {
  const rows = _paWeaponRowsHtml(ent, attrs);
  const carried = (ent.loadout || []);
  const ammoNote = n => { const a = typeof _ammoInfoForRef === 'function' ? _ammoInfoForRef(ent.ref, n) : null; return a ? ` <span style="color:${a.count ? 'var(--gold2)' : '#e05555'};">· ${_paEsc(_ammoLabel(a))}</span>` : ''; };
  const carriedHtml = carried.length
    ? carried.map(n => `<div class="ps-stat-row"><span class="ps-stat-label">${_itemNameSpan(n)}${ammoNote(n)}</span></div>`).join('')
    : '<div style="color:var(--text-dim);font-style:italic;font-size:0.8rem;">Nothing carried.</div>';
  const gm = isGM() && ent.type !== 'char' && Array.isArray(_entityCacheRow(ent.ref)?.equipment);
  _paOpenModal('Equipment',
    `<div class="pa-sub">Weapon actions</div>${rows || '<div style="color:var(--text-dim);font-style:italic;font-size:0.8rem;">No weapons held.</div>'}
     <div class="pa-sub" style="margin-top:10px;">Carried</div>${carriedHtml}${gm ? _paGearEditHtml(ent) : ''}`,
    gm ? card => {
      card.onclick = async e => {
        const b = e.target.closest('[data-pa]');
        if (!b) return;
        if (b.dataset.pa === 'gear-del') await _paGearRemove(ent, b.dataset.kind, +b.dataset.i);
        else if (b.dataset.pa === 'gear-add') {
          const sel = card.querySelector('#pa-gear-pick'), q = Math.max(1, parseInt(card.querySelector('#pa-gear-qty')?.value, 10) || 1);
          if (!sel || !sel.value) return;
          await _paGearAdd(ent, sel.value, q);
        } else return;
        _paViewEquipment(getEntity(ent.ref) || ent, attrs);
      };
    } : null);
}
// GM only, for a spawned monster: its carried gear (what it drops when looted, and where arrows that hit it pile up).
function _paGearEditHtml(ent) {
  const row = _entityCacheRow(ent.ref) || {};
  const btn = (kind, i) => `<button class="btn danger" style="padding:1px 8px;font-size:0.72rem;margin-left:8px;" data-pa="gear-del" data-kind="${kind}" data-i="${i}">Remove</button>`;
  const list = [
    ...[...(row.weapons || []).map((w, i) => ({ w, i })).filter(x => x.w && x.w.name && !(typeof _isNaturalWeaponName === 'function' && _isNaturalWeaponName(x.w.name)))
      .reduce((m, x) => { const g = m.get(x.w.name); if (g) g.n++; else m.set(x.w.name, { ...x, n: 1 }); return m; }, new Map()).values()]
      .map(x => `<div class="ps-stat-row"><span class="ps-stat-label">${_paEsc(x.w.name)}${x.n > 1 ? ' × ' + x.n : ''}${btn('weapon', x.i)}</span></div>`),
    ...(row.equipment || []).map((e, i) => `<div class="ps-stat-row"><span class="ps-stat-label">${_paEsc(e.name)} × ${Number(e.qty) || 1}${btn('equipment', i)}</span></div>`),
  ];
  const opts = g => g.map(n => `<option value="${_paEsc(n)}">${_paEsc(n)}</option>`).join('');
  const weapons = (typeof _weaponLoadoutCatalog === 'function' ? _weaponLoadoutCatalog() : []).map(w => w.name);
  const ammo = EQUIPMENT.filter(e => typeof _ammoDef === 'function' && _ammoDef(e.name)).map(e => e.name);
  const gear = EQUIPMENT.filter(e => !(typeof _ammoDef === 'function' && _ammoDef(e.name))).map(e => e.name);
  return `<div class="pa-sub" style="margin-top:12px;">Gear it carries (GM)</div>
    ${list.length ? list.join('') : '<div style="color:var(--text-dim);font-style:italic;font-size:0.8rem;">Nothing yet.</div>'}
    <div style="display:flex;gap:6px;align-items:center;margin-top:8px;flex-wrap:wrap;">
      <select id="pa-gear-pick" style="max-width:200px;"><option value="">Add an item…</option>
        <optgroup label="Ammunition">${opts(ammo)}</optgroup><optgroup label="Weapons">${opts(weapons)}</optgroup><optgroup label="Equipment">${opts(gear)}</optgroup></select>
      <input type="number" id="pa-gear-qty" min="1" value="1" style="width:60px;" title="How many (stacks for equipment and ammunition; weapons are added one at a time)">
      <button class="btn" style="padding:3px 12px;" data-pa="gear-add">Add</button></div>`;
}
async function _paGearAdd(ent, name, qty) {
  const row = _entityCacheRow(ent.ref);
  if (!row) return;
  if (_lookupItemKind(name) === 'weapon') {
    const rec = _catalogItemRecord(name);
    const w = [...(row.weapons || [])]; for (let i = 0; i < qty; i++) w.push({ ...rec });
    await updateEntity(ent.ref, { weapons: w });
  } else {
    const eq = (row.equipment || []).map(e => ({ ...e }));
    const ex = eq.find(e => e.name === name);
    if (ex) ex.qty = (Number(ex.qty) || 1) + qty; else eq.push({ name, qty, unitWt: Number(_lookupEquipItem(name)?.wt) || 0 });
    await updateEntity(ent.ref, { equipment: eq });
  }
}
async function _paGearRemove(ent, kind, i) {
  const row = _entityCacheRow(ent.ref);
  if (!row) return;
  const key = kind === 'weapon' ? 'weapons' : 'equipment';
  const arr = [...(row[key] || [])];
  if (i < 0 || i >= arr.length) return;
  arr.splice(i, 1);
  await updateEntity(ent.ref, { [key]: arr });
}


// ── Section builders ──────────────────────────────────────────────────────────

// A player looking at a monster (not a character): only its name, health, conditions and held items are shown.
function _paFoeView(ent) { return !!ent && ent.type !== 'char' && !isGM(); }

function _paSecHealth(ent, canEdit) {
  // A player looking at a monster sees its health (a visual assessment) but not its Quintessence.
  const foe = _paFoeView(ent);
  const entityType = ent.type === 'char' ? 'character' : 'creature';
  const quint = foe ? 0 : ent.attrs.Quintessence;
  const html = canEdit && !foe
    ? healthBarsHtml(ent.attrs.Toughness, ent.attrs.Stamina, ent.damage, entityType, ent.id, quint, ent.attrs._bloodMult)
    : healthBarsHtml(ent.attrs.Toughness, ent.attrs.Stamina, ent.damage, null, null, quint, ent.attrs._bloodMult);
  return _paSection('Health', html);
}

// Active spell effects on a token (the hidden fx: markers): spell, who cast it (everyone can see the caster - magic is
// obvious), how long is left, and a link to the spell's details.
function _paSecEffects(ent) {
  const recs = typeof _fxParse === 'function' ? _fxParse(ent.conditions) : [];
  if (!recs.length) return '';
  const rows = recs.map(r => `<div style="display:flex;align-items:center;gap:8px;padding:5px 0;border-bottom:1px solid var(--border);font-size:0.78rem;">
      <div style="flex:1;min-width:0;"><div style="color:var(--text);font-weight:bold;">${_paEsc(r.s)}</div>
        <div style="color:var(--text-dim);font-size:0.7rem;">${_paEsc(_fxByLine(r))}${r.k === 'maintained' ? 'maintained' : _paEsc(_fxTimeLeft(r.e)) + ' left'}</div></div>
      <button class="pa-view-btn" data-pa="fx-info" data-spell="${_paEsc(r.s)}" title="Spell details">ⓘ</button></div>`).join('');
  return _paSection('Active Effects', rows);
}

function _paSecConditions(ent) {
  if (!ent.tokenId) return _paSection('Conditions',
    `<div style="font-size:0.75rem;color:var(--text-dim);font-style:italic;">No token on map.</div>`);
  const canEdit = isGM();
  // Players can switch Searching on and off for their own character (it is a choice, not something done to them).
  const ownSearch = !canEdit && ent.type === "char" && ent.id === currentCharacterId;
  const active = ent.conditions;
  const chip = (def) => {
    const on = active.has(def.key);
    const toggle = canEdit || (ownSearch && def.key === "searching");
    const style = on
      ? `background:${def.color}22;border-color:${def.color};color:${def.color};`
      : `background:var(--bg3);border-color:var(--border);color:var(--text-dim);`;
    const pa = toggle
      ? `data-pa="cond" data-token="${_paEsc(ent.tokenId)}" data-key="${def.key}" data-on="${on ? 0 : 1}"`
      : '';
    return `<div title="${_paEsc(def.desc)}" ${pa}
      style="display:flex;align-items:center;gap:5px;padding:4px 8px;border-radius:4px;border:1px solid;font-size:0.72rem;${style}${toggle ? "cursor:pointer;" : "cursor:default;"}user-select:none;">
      <span>${_condIco(def.key)}</span><span>${_paEsc(def.label)}</span></div>`;
  };
  const activeDefs   = CONDITION_DEFS.filter(d => active.has(d.key));
  const inactiveDefs = CONDITION_DEFS.filter(d => !active.has(d.key));

  // Active conditions up top (click to clear, for the GM).
  let html = activeDefs.length
    ? `<div style="display:flex;flex-wrap:wrap;gap:5px;">${activeDefs.map(chip).join('')}</div>`
    : `<div class="pa-none">None active.</div>`;

  // Inactive conditions behind an expander (GM only — players can't set them).
  if (canEdit && inactiveDefs.length) {
    html += `
      <div data-pa="collapse" class="pa-addrow">
        <span>+ Add Condition</span>${_paIcon('right')}
      </div>
      <div style="display:none;margin-top:6px;">
        <div style="display:flex;flex-wrap:wrap;gap:5px;">${inactiveDefs.map(chip).join('')}</div>
      </div>`;
  } else if (!canEdit) {
    if (ownSearch && !active.has("searching")) {
      html += `<div style="display:flex;flex-wrap:wrap;gap:5px;margin-top:6px;">${chip(CONDITION_DEFS.find(d => d.key === "searching"))}</div>`;
    }
    html += '<div style="font-size:0.65rem;color:var(--text-dim);margin-top:4px;font-style:italic;">GM controls conditions.</div>';
  }
  return _paSection('Conditions', html);
}

// Combat section is now minimal: just an initiative-roll prompt, and only until
// it's rolled. Everything else (actions, done, queued readout) lives in the
// persistent active-turn banner. Players can't see the GM's right-panel
// tracker, so this is their initiative entry point; it vanishes once rolled.
function _paSecCombat(ent, canEdit, prefixHtml) {
  const c = atCombatants.find(x => x.id === ent.ref);
  if (!c || !canEdit || c.initiative != null || c.inactive) return ''; // sitting this combat out: no initiative prompt
  return _paSection('Combat', `
    <div class="at-action-row">
      <span style="font-size:0.85rem;color:var(--text);">Initiative not rolled</span>
      <button class="pa-view-btn" data-pa="roll-init" data-id="${_paEsc(ent.ref)}" style="margin-left:auto;">${_paIcon('dice')} Roll</button>
    </div>`);
}

// baseAttrs (pre-buff, pre-blood-loss) is optional — when given, any stat
// that's currently modified (buffed or reduced, e.g. by blood loss) shows
// its live value plus a colored (±delta) so the change is visible at a
// glance instead of just a number that quietly moved.
function _paSecStats(attrs, baseAttrs, armorNoise) {
  const groups = [
    { label: 'Physical',  keys: ATTRIBUTES.filter(a => a.group === 'physical') },
    { label: 'Movement',  keys: ATTRIBUTES.filter(a => a.group === 'movement') },
    { label: 'Cognitive', keys: ATTRIBUTES.filter(a => a.group === 'cognitive') },
    { label: 'Senses',    keys: ATTRIBUTES.filter(a => a.group === 'senses') },
  ];
  const row = a => {
    const cur  = attrs[a.key] != null ? Math.round(attrs[a.key]) : null;
    const base = baseAttrs && baseAttrs[a.key] != null ? Math.round(baseAttrs[a.key]) : null;
    const delta = (cur != null && base != null) ? cur - base : 0;
    const deltaHtml = delta
      ? ` <span style="font-size:0.68rem;font-weight:bold;color:${delta < 0 ? '#e05555' : '#7fb069'};">(${delta > 0 ? '+' : ''}${delta})</span>`
      : '';
    return `<div class="ps-stat-row"><span class="ps-stat-label">${a.label}</span><span class="ps-stat-val">${cur != null ? cur : '—'}${deltaHtml}</span></div>`;
  };
  const content = groups.map(g => `
    <div style="margin-bottom:8px;">
      <div style="font-size:0.62rem;color:var(--text-dim);text-transform:uppercase;letter-spacing:0.08em;margin-bottom:3px;">${g.label}</div>
      ${g.keys.map(row).join('')}
      ${g.label === "Movement" ? `<div class="ps-stat-row" title="${_paEsc(NOISE_TIP)}"><span class="ps-stat-label">Noise</span><span class="ps-stat-val">${Math.round(_noiseScore(attrs, armorNoise))}</span></div>` : ""}
    </div>`).join('');
  return _paSection('Stats', content);
}

// Same weapon in both hands, held as one (a two-handed grip) — not two copies
// dual-wielded, and never bare hands. Loadout count ≥ 2 means dual-wield (shown
// as two of the weapon); < 2 (or unknown, for non-own entities) means one
// weapon spanning both hands. Mirrors the builder's isTwoHandedGrip().
function _twoHandedGrip(ent) {
  const r = ent?.held?.right || '', l = ent?.held?.left || '';
  if (!r || r !== l) return false;
  const bare = typeof BARE_HANDED !== 'undefined' ? BARE_HANDED : 'Bare Handed';
  if (normalizeWeaponName(r) === bare) return false;
  let count = 1;
  if (ent?.type === 'char' && ent.id === currentCharacterId && typeof getLoadoutItemCounts === 'function') {
    count = getLoadoutItemCounts()[r] || 1;
  }
  return count < 2;
}

function _paSkillRowsHtml(skills, attrs) {
  const invested = Object.entries(skills || {}).filter(([, pts]) => pts > 0);
  return invested.length
    ? invested.map(([name, pts]) => {
        const skill = SKILLS.find(s => s.name === name);
        const pct = calcSkillSuccess(skill, attrs, pts);
        return `<div class="ps-stat-row">
          <span class="ps-stat-label" style="flex:1;">${_paEsc(name)}</span>
          <span class="ps-stat-val ps-rollable" style="min-width:36px;text-align:right;" data-pa="roll-skill" data-name="${_paEsc(name)}" data-pct="${pct}">${pct}%</span>
        </div>`;
      }).join('')
    : `<div style="font-size:0.8rem;color:var(--text-dim);font-style:italic;">No education yet.</div>`;
}

// Abilities: one row per ability list, each with a "View ›" button that opens it
// (skills and techniques in a small modal, the spell book in its own modal) — the
// panel stays short however many skills/spells/techniques a character has.
// Spell Book and Techniques rows only appear when there is something to show.
function _paSecAbilities(ent, skills, attrs) {
  const row = (icon, label, count, pa, extra) => `
    <div class="pa-row">
      <span class="pa-row-ico">${_paIcon(icon)}</span>
      <span class="pa-row-l">${label}${count != null ? ` <span class="pa-dim">(${count})</span>` : ''}</span>
      <button class="pa-view-btn" data-pa="${pa}" ${extra || ''}>View ${_paIcon('right')}</button>
    </div>`;
  const skillCount = Object.values(skills || {}).filter(p => p > 0).length;
  const spellCount = (typeof _knownSpellsFor === 'function' && typeof SPELLS !== 'undefined') ? _knownSpellsFor(ent).length : 0;
  const techCount = ent.type === 'char' ? (ent.stats?.Techniques || []).length : 0;
  let html = '';
  if (skillCount || ent.type === 'char') html += row('gear', 'Education', skillCount, 'view-skills');
  if (spellCount) html += row('book', 'Spell Book', spellCount, 'open-spellbook', `data-cid="${_paEsc(ent.ref)}"`);
  if (techCount || ent.type === 'char') html += row('swords', 'Techniques', techCount, 'view-techniques');
  return html ? _paSection('Abilities', html) : '';
}

// Hit/damage rows for held weapons — same math for every entity. A two-handed
// grip is one weapon, so only walk the right hand (skip the mirrored left). A
// natural-plan creature walks every body-plan slot instead of right/left.
function _paWeaponRowsHtml(ent, attrs) {
  const held = ent.held || {};
  const plan = _paBodyPlan(ent.bodyType);
  const isNatural = plan !== BODY_PLANS.Humanoid;
  const twoHanded = !isNatural && _twoHandedGrip(ent);
  const sizeAdj = attrs._targetAdj ?? 1;
  const sides = isNatural ? plan.map(s => s.key) : (twoHanded ? ['right'] : ['right', 'left']);
  let rows = '';
  for (const side of sides) {
    const itemName = held[side];
    if (!itemName) continue;
    const norm = normalizeWeaponName(itemName);
    const wRows = [
      ...MELEE_WEAPONS.filter(r => normalizeWeaponName(r.weapon) === norm && r.damageMax > 0).map(r => _naturalRowFor(r, ent.ref)),
      ...RANGED_WEAPONS.filter(r => normalizeWeaponName(r.weapon) === norm),
    ];
    const ench = _weaponEnchantBonus(itemName);
    wRows.forEach(r => {
      const hit = calcHitValue(r.hitFormula, attrs);
      const adj = hit != null ? Math.round(hit * sizeAdj + ench.hit) : null;
      rows += `<div class="ps-stat-row">
        <span class="ps-stat-label">${_paEsc(r.action)} (${_paEsc(itemName)})</span>
        <span class="ps-stat-val">${adj != null ? `HIT ${adj}` : '—'}${r.damageMax ? ` · DMG ${r.damageMax}${ench.damage ? ' ' + _signed(ench.damage) : ''}` : ''}${ench.hit || ench.damage || _weaponEnchantExtras(ench) ? ' ✨' : ''}${r.damageMax && _weaponEnchantExtras(ench) ? ' · ' + _paEsc(_weaponEnchantExtras(ench)) : ''}</span></div>`;
    });
  }
  return rows;
}

function _paSecEquip(ent, attrs, canEdit, loadoutOverride) {
  const held = ent.held || {};
  // Non-Humanoid body plans (Quadruped, Dragon, Snake, ...) fight with body
  // parts, not hands — same NATURAL_BODY_PLAN/naturalSlot split _dlgRender's
  // channel sections already use.
  const plan = _paBodyPlan(ent.bodyType);
  const isNatural = plan !== BODY_PLANS.Humanoid;
  const twoHanded = !isNatural && _twoHandedGrip(ent);
  let html = '';
  const rowFor = (icon, label, control) => `<div class="pa-row"><span class="pa-row-ico">${icon}</span><span class="pa-row-l">${label}</span>${control}</div>`;
  if (isNatural) {
    html += plan.map(slot => {
      const cur = held[slot.key] || '';
      if (canEdit && isGM()) {
        const options = [...new Set(MELEE_WEAPONS.filter(r => r.naturalSlot === slot.key).map(r => r.weapon))];
        const opts = ['', ...options].map(n =>
          `<option value="${_paEsc(n)}"${n === cur ? ' selected' : ''}>${_paEsc(n) || '— None —'}</option>`).join('');
        return rowFor(`<span style="font-size:0.9rem;">${slot.icon || ''}</span>`, _paEsc(slot.label),
          `<select class="pa-sel" data-pa="set-hand" data-side="${slot.key}">${opts}</select>`);
      }
      return rowFor(`<span style="font-size:0.9rem;">${slot.icon || ''}</span>`, _paEsc(slot.label),
        `<span class="pa-val">${cur ? _itemNameSpan(cur) : '<span class="pa-dim">None</span>'}</span>`);
    }).join('');
  } else if (canEdit) {
    // A creature's hand options are its own saved loadout — same as a
    // character's — unioned with whatever it's already holding.
    const options = [...new Set([...(loadoutOverride || ent.loadout || []), held.right, held.left].filter(Boolean))];
    html += ['right', 'left'].map(side => {
      const cur = held[side] || '';
      const opts = ['', ...options].map(n =>
        `<option value="${_paEsc(n)}"${n === cur ? ' selected' : ''}>${_paEsc(n) || '— Empty —'}</option>`).join('');
      // Drop lands the item on the map (1–4 ft away) so it can be picked back up.
      const dropX = cur
        ? `<span data-pa="drop-hand" data-side="${side}" title="Drop ${_paEsc(cur)} on the ground" class="pa-drop">✕</span>`
        : '';
      return rowFor(_paIcon(side === 'right' ? 'sword' : 'shield'), side === 'right' ? 'Right Hand' : 'Left Hand',
        `<select class="pa-sel" data-pa="set-hand" data-side="${side}">${opts}</select>${dropX}`);
    }).join('');
  } else if (twoHanded) {
    html += rowFor(_paIcon('sword'), 'Both hands', `<span class="pa-val">${_itemNameSpan(held.right)} <span class="pa-dim">(Two-Handed)</span></span>`);
  } else {
    html += rowFor(_paIcon('sword'), 'Right', `<span class="pa-val">${_itemNameSpan(held.right)}</span>`)
          + rowFor(_paIcon('shield'), 'Left', `<span class="pa-val">${_itemNameSpan(held.left)}</span>`);
  }
  // HIT/DMG rows moved behind "View All" (with the carried items) to keep the panel short.
  if (!_paFoeView(ent)) html += `<div style="display:flex;justify-content:flex-end;margin-top:4px;"><button class="pa-view-btn" data-pa="view-equipment">View All ${_paIcon('right')}</button></div>`;
  return _paSection('Equipment', html);
}



// Free-text background/notes field — characters and creature templates
// alike (both live in the same `characters` table, see
// supabase-stage3-character-notes.sql). Plain text, not the Documents
// system's Markdown — that's deliberate, per "let's just make a text
// field." Hidden entirely when empty, same "don't show an empty section"
// convention _paSecSpellBook already uses for non-casters.
function _paSecNotes(ent) {
  if (!ent.notes || !ent.notes.trim()) return '';
  return _paSection('Background & Notes',
    `<div style="font-size:0.8rem;line-height:1.5;white-space:pre-wrap;">${_paEsc(ent.notes)}</div>`);
}

function _paSecArmor(ent) {
  // Body-type-aware (see ARMOR_SLOTS, index.html) — a Quadruped shows
  // Head/Torso/Forelegs/Hindlegs/Tail here, not the Humanoid Arms/Legs it
  // doesn't have and that damage resolution never reads for it anyway.
  const slots = typeof _armorSlotsFor === 'function' ? _armorSlotsFor(ent.bodyType) :
    [{ key:'head', label:'Head' }, { key:'torso', label:'Torso' }, { key:'rarm', label:'R.Arm' },
     { key:'larm', label:'L.Arm' }, { key:'rleg', label:'R.Leg' }, { key:'lleg', label:'L.Leg' }];
  // Shows the actual equipped PIECE name (Full Helmet) when the entity has
  // one (characters, via ent.armorOwned/armorEquipped — see getEntity,
  // index.html), falling back to the plain material name armor[key] always
  // carries (creatures, or a slot with no piece data at all).
  const armor = ent.armor || {};
  const owned = ent.armorOwned || [];
  const equipped = ent.armorEquipped || {};
  const anyArmor = slots.some(s => owned.find(o => o.id === equipped[s.key]) || (armor[s.key] && armor[s.key] !== 'None'));
  const rows = !anyArmor ? '<div class="pa-select-ghost">— None —</div>' : slots.map(s => {
    const inst = owned.find(o => o.id === equipped[s.key]);
    const label = inst ? inst.name : (armor[s.key] || 'None');
    const type = typeof _soulArmorType === 'function' ? _soulArmorType(_entityCacheRow(ent.ref)?.stats?.Techniques, armor[s.key]) : (armor[s.key] || 'None');
    const stops = ARMOR_DR_COLUMNS.map(([cat, name]) => [name, getArmorDR(type, cat)]).filter(x => x[1]).map(x => `${x[0]} ${x[1]}`).join(', ');
    return `<div class="ps-stat-row" title="${stops ? 'Stops: ' + _paEsc(stops) : 'Stops nothing'}"><span class="ps-stat-label">${_paEsc(s.label)}</span><span class="ps-stat-val" style="font-size:0.72rem;">${_paEsc(label)}</span></div>`;
  }).join('');
  // Arcane Impedance: worn armor lowers the ceiling on casting success.
  const imp = Math.round(ent.arcaneImpedance || 0);
  const impRow = imp > 0
    ? `<div class="ps-stat-row" title="Each worn piece's Arcane Impedance × its size, summed; subtracted from the 95% maximum casting success of every spell except Deific prayers."><span class="ps-stat-label">Arcane Impedance</span><span class="ps-stat-val" style="font-size:0.72rem;">−${imp}% · casting max ${Math.max(1, 95 - imp)}%</span></div>`
    : '';
  return _paSection('Armor', rows + impRow);
}

// Native language — characters only (creatures don't have one unless the GM
// set stats.Language on a template). The own sheet reads the live Traits
// dropdown so an unsaved change shows immediately; everyone else's comes from
// their saved stats.Language, defaulting to Realm like the dropdown does.
function _paSecLanguage(ent, isOwnSheet) {
  const saved = ent?.stats?.Language;
  if (ent?.type !== 'char' && !saved) return '';
  const live = isOwnSheet ? document.getElementById('sel-language')?.value : null;
  const lang = live || saved || 'Realm';
  return _paSection('Language',
    `<div class="ps-stat-row"><span class="ps-stat-label">Native</span><span class="ps-stat-val" style="font-size:0.78rem;">${_paEsc(lang)}</span></div>`);
}




// ── Event delegation ──────────────────────────────────────────────────────────
// Bound by assignment (el.onclick = …) so re-renders never stack listeners.

function _paBind(el, ctx) {
  el.onclick = (e) => {
    const t = e.target.closest('[data-pa]');
    if (!t || !el.contains(t)) return;
    const d = t.dataset;
    switch (d.pa) {
      case 'collapse': {
        const body = t.nextElementSibling;
        if (body) body.style.display = body.style.display === 'none' ? '' : 'none';
        t.classList.toggle('collapsed', body && body.style.display === 'none');
        break;
      }
      case 'view-skills': _paViewSkills(ctx.ent, ctx.skills, ctx.attrs); break;
      case 'view-techniques': _paViewTechniques(ctx.ent); break;
      case 'view-equipment': _paViewEquipment(ctx.ent, ctx.attrs); break;
      case 'edit-char': if (typeof openCharacterMode === 'function') openCharacterMode(); else if (typeof exitPlayMode === 'function') exitPlayMode(); break;
      case 'figure': openFigureLightbox(t.querySelector('img')?.src, d.name); break;
      case 'back': backToMyCharacter(); break;
      case 'cond': setCondition(d.token, d.key, d.on === '1'); break;
      case 'fx-info': openSpellDetailModal(d.spell); break;
      case 'roll-skill': openRoller({ label: d.name, target: +d.pct, targetLabel: 'or less' }); break;
      case 'open-spellbook': _openPlaySpellBookModal(d.cid); break;
      case 'roll-init': atRollInitiative(d.id); break;
      case 'explore': atOpenExploreDialog(d.id); break;
      case 'open-slot': atOpenSlotModal(d.id, d.slot); break;
      case 'clear-slot': atClearSlot(d.id, d.slot); break;
      case 'drop-hand': dropHeldItem(ctx.ent.ref, d.side); break;
    }
  };
  el.onchange = async (e) => {
    const t = e.target.closest('[data-pa="set-hand"]');
    if (!t) return;
    const side = t.dataset.side;
    const value = t.value;
    const ent = ctx.ent;
    const setHand = () => (ctx.isOwnSheet && document.getElementById('ps-hand-' + side))
      ? _playSetHand(side, value)
      : _acSetHand(ent.type, ent.id, side, value);
    // Swapping what's in a hand on your own turn in combat costs something: stow the old item (ends
    // the turn) or drop it (instant). Out of combat, off-turn, or into an empty hand it stays free.
    const old = (ent.held || {})[side];
    const combId = ent.ref;
    // One weapon held in both hands: changing one hand just frees that hand - nothing is put away, so no choice.
    const myTurn = old && value !== old && !_twoHandedGrip(ent) && _atIsCombatActive() && _atSharedActive()?.id === combId
      && _paBodyPlan(ent.bodyType) === BODY_PLANS.Humanoid;
    if (!myTurn) { setHand(); return; }
    const choice = await _paStowOrDrop(old, value);
    if (!choice) { renderPlayCharacter(); return; } // cancelled: snap the dropdown back
    if (choice === 'drop') {
      await dropHeldItem(ent.ref, side);
      await setHand();
      renderPlayCharacter();
    } else {
      await setHand();
      await atSetSlot(combId, 'full', 'Stow ' + old, 3, true);
      atAcceptAction(combId);
    }
  };
}

// "Stow it (ends your turn) or drop it (instant)?" — resolves 'stow' | 'drop' | null (cancelled).
function _paStowOrDrop(oldItem, newItem) {
  return new Promise(resolve => {
    const existing = document.getElementById('stow-drop-modal');
    if (existing) existing.remove();
    const overlay = document.createElement('div');
    overlay.id = 'stow-drop-modal';
    // Above the action dialog (z-index 3000): at 1600 this was hidden behind it until the dialog closed.
    overlay.style.cssText = 'position:fixed;inset:0;z-index:3600;background:rgba(0,0,0,0.78);display:flex;align-items:center;justify-content:center;';
    const what = newItem ? `to ${_paEsc(newItem)}` : 'to an empty hand';
    overlay.innerHTML = `<div style="background:var(--bg2);border:1px solid var(--gold);border-radius:8px;padding:22px 26px;max-width:94vw;width:340px;display:flex;flex-direction:column;gap:12px;font-family:var(--ui-font);">
      <div style="font-size:1rem;font-weight:bold;color:var(--gold);text-align:center;">Change ${_paEsc(oldItem)} ${what}</div>
      <button class="at-btn primary" data-c="stow" style="padding:8px;"><b>Stow ${_paEsc(oldItem)}</b><br><span style="font-size:0.72rem;">Ends your turn</span></button>
      <button class="at-btn" data-c="drop" style="padding:8px;"><b>Drop ${_paEsc(oldItem)}</b><br><span style="font-size:0.72rem;">Instant — lands on the ground, use the new item now</span></button>
      <button class="at-btn" data-c="" style="padding:6px;">Cancel</button></div>`;
    overlay.onclick = (ev) => {
      const b = ev.target.closest('[data-c]');
      if (!b && ev.target !== overlay) return;
      overlay.remove();
      resolve(b ? (b.dataset.c || null) : null);
    };
    document.body.appendChild(overlay);
  });
}

// ── The renderer ──────────────────────────────────────────────────────────────
// opts: { container, header: 'back'|'self'|'mini'|'none', prefixHtml,
//         attrs, carried, name, avatar, skills, loadout, combatPrefix, canEdit }

function renderEntityPanel(ref, opts = {}) {
  const el = opts.container || document.getElementById('play-char-content');
  if (!el) return;
  const ent = getEntity(ref);
  if (!ent) {
    el.innerHTML = (opts.prefixHtml || '') +
      `<div style="color:var(--text-dim);font-size:0.8rem;">No data for this entity.</div>`;
    return;
  }
  const canEdit = opts.canEdit ?? (isGM() || (ent.type === 'char' && ent.id === currentCharacterId));
  const attrs   = opts.attrs  || ent.attrs;
  const skills  = opts.skills || ent.skills;
  const name    = opts.name   || ent.name || '—';
  const isOwnSheet = ent.type === 'char' && ent.id === currentCharacterId;

  // Use the entity's own resolved token — ent.id is a session_creature id for
  // creatures (not a map-token id), so building 'creature::'+ent.id would miss.
  const _spdTok = ent.tokenId ? mapTokens[ent.tokenId] : null;
  const _carried = opts.carried != null ? opts.carried
    : (typeof _entityCarried === 'function' ? _entityCarried(ent, attrs) : 0);
  const speed = typeof _effectiveSpeed === 'function'
    ? _effectiveSpeed(attrs, _carried, _spdTok) : calcMaxSpeed(attrs, _carried);
  const _proneNow = _spdTok ? getConditions(_spdTok.id).has('prone') : false;
  const speedStr = speed != null ? Math.round(speed) + ' ft/s' + (_proneNow ? ' (crawl)' : '') : '—';
  const sizeStr = attrs._targetAdj != null ? attrs._targetAdj : '—';
  // Max Blood pool — normally equal to Toughness, but a construct/undead
  // species can scale it down via its own Blood modifier (see the Species
  // Manager); shown here as a computed reference stat, same category as
  // Size, alongside the current/max reading already in the Health section.
  const bloodStr = attrs.Toughness != null ? _bloodMax(Math.round(attrs.Toughness), attrs._bloodMult) : '—';
  const sub = [ent.species, ent.bodyType].filter(Boolean).join(' · ');
  // Level/XP only for characters — creatures don't track either (see
  // _xpRewardFor/atOpenAwardXpModal, XP is a party-of-PCs concept here).
  // This is the ONLY place either was visible outside the Character
  // Builder's own Traits panel — an award landing in the DB with nothing
  // showing it anywhere in Play Mode read as "the XP wasn't added."
  const levelXpHtml = ent.type === 'char'
    ? `<div><div style="font-size:0.6rem;color:var(--text-dim);text-transform:uppercase;letter-spacing:0.07em;">Level</div><div style="font-size:0.82rem;color:var(--text);">${ent.level ?? 1}</div></div>
       <div><div style="font-size:0.6rem;color:var(--text-dim);text-transform:uppercase;letter-spacing:0.07em;">XP</div><div style="font-size:0.82rem;color:var(--text);">${Math.round(ent.stats?.XP || 0)}</div></div>`
    : '';

  // Summary tiles: Height / Weight / Speed / Size / Blood.
  const heightStr = (attrs._heightInches != null && typeof inchesToFeetStr === 'function') ? inchesToFeetStr(attrs._heightInches) : '—';
  const weightStr = attrs._weight != null ? Math.round(attrs._weight) + ' lbs' : '—';
  const tile = (label, val) => `<div class="pa-tile"><div class="pa-tile-l">${label}</div><div class="pa-tile-v">${val}</div></div>`;
  const tilesHtml = `<div class="pa-tiles">${tile('Height', heightStr)}${tile('Weight', weightStr)}${tile('Speed', speedStr.replace(' (crawl)', ''))}${tile('Size', sizeStr)}${tile('Blood', bloodStr)}</div>`;

  let headerHtml = '';
  if (opts.header === 'back' || opts.header === 'self') {
    const backBtn = opts.header === 'back'
      ? `<button data-pa="back" style="font-size:0.7rem;color:var(--text-dim);background:none;border:1px solid var(--border);border-radius:3px;padding:2px 8px;cursor:pointer;margin-bottom:10px;font-family:var(--ui-font);">${isGM() ? '← Back' : '← My Character'}</button>`
      : '';
    const avatarSrc = opts.avatar !== undefined ? opts.avatar : resolveAvatarUrl(ent.avatarUrl);
    const fallbackIcon = ent.type === 'char' ? '🧙' : '👾';
    const avatarHtml = avatarSrc
      ? `<img src="${_paEsc(avatarSrc)}" style="width:100%;height:100%;object-fit:cover;object-position:top center;" onerror="this.style.display='none'">`
      : `<span style="font-size:1.4rem;opacity:0.4;">${fallbackIcon}</span>`;
    // Layout: the full-body figure fills the upper left (the round token portrait only stands in when there is no
    // figure, or it is not visible to this viewer); to its right come the name, "Level N • Class", XP, species and
    // the Speed / Height / Weight / Size tiles. For creatures: name, species and the tiles.
    let classLine = '';
    if (ent.type === 'char') {
      const cls = isOwnSheet && typeof characterClass !== 'undefined' ? characterClass : (ent.stats?.CharClass || 'Warrior');
      classLine = `<div class="pa-id-sub">Level ${ent.level ?? 1} • ${_paEsc(cls)}</div>`;
    }
    const speciesLine = `<div class="pa-id-sub">${_paEsc(ent.type === 'char' ? ent.species : sub)}</div>`;
    const xpLine = ent.type === 'char'
      ? `<div class="pa-id-xp" title="Experience points">${Math.round(ent.stats?.XP || 0)} XP</div>` : '';
    const editBtn = isOwnSheet
      ? `<button class="pa-edit-btn" data-pa="edit-char" title="Edit character (Character Mode)">${_paIcon('pencil')}</button>` : '';
    const figHtml = _paFigureHtml(ent, isOwnSheet);
    const sideHtml = figHtml || `<div class="ps-compact-avatar pa-id2-av">${avatarHtml}</div>`;
    const mini = (l, v) => `<div class="pa-mini"><div class="pa-tile-l">${l}</div><div class="pa-mini-v">${v}</div></div>`;
    headerHtml = `${backBtn}
      <div class="pa-id2">
        <div class="pa-id2-fig">${sideHtml}</div>
        <div class="pa-id2-info">
          <div class="pa-id2-top"><div class="pa-id-name">${_paEsc(name)}</div>${editBtn}</div>
          ${classLine}${xpLine}${speciesLine}
          <div class="pa-mini-grid">${mini('Speed', speedStr.replace(' (crawl)', ''))}${mini('Height', heightStr)}${mini('Weight', weightStr)}${mini('Size', sizeStr)}</div>
        </div>
      </div>`;
  } else if (opts.header === 'mini') {
    headerHtml = `
      <div class="pa-id-sub" style="margin-bottom:6px;">${_paEsc(ent.type === 'char' ? `Level ${ent.level ?? 1} • ${ent.species}` : sub)}</div>
      ${_paFoeView(ent) ? '' : tilesHtml}`;
  }

  // A monster seen by a player: name (in the banner), health, conditions and what it holds. Nothing else.
  // In the play panel the name, Health and Conditions sit above the tabs; anywhere else they lead the sheet.
  const top = el.id === 'play-char-content' ? document.getElementById('play-top') : null;
  const foe = _paFoeView(ent);
  const lead = `<div class="pa-id-name" style="margin-bottom:8px;">${_paEsc(name)}</div>${_paSecHealth(ent, foe ? false : canEdit)}${_paSecConditions(ent)}`;
  if (top) { top.innerHTML = lead; _paBind(top, { ent, isOwnSheet, skills, attrs }); }

  if (foe) {
    el.innerHTML = `${opts.prefixHtml || ''}${top ? '' : lead}${_paSecEffects(ent)}${_paSecEquip(ent, attrs, false, undefined)}`;
    _paBind(el, { ent, isOwnSheet, skills, attrs });
    return;
  }

  el.innerHTML = `
    ${opts.prefixHtml || ''}
    ${top ? '' : lead}
    ${headerHtml}
    ${_paSecEffects(ent)}
    ${_paSecCombat(ent, canEdit, opts.combatPrefix)}
    ${_paSecAbilities(ent, skills, attrs)}
    ${_paSecEquip(ent, attrs, canEdit, opts.loadout)}
    ${_paSecArmor(ent)}
    ${_paSecStats(attrs, ent.baseAttrs, ent.armorNoise)}
    ${_paSecLanguage(ent, isOwnSheet)}
    ${_paSecNotes(ent)}`;

  _paBind(el, { ent, isOwnSheet, skills, attrs });
}

// ── Active combatant banner (shared header during combat) ─────────────────────

function _paActiveBanner() {
  if (!_atIsCombatActive()) return '';
  const ac = _atSharedActive();
  if (!ac) return '';
  // A combatant this player can't see: no name, portrait, actions or sheet.
  if (typeof _atActiveObscured === 'function' && _atActiveObscured(ac)) {
    return `
    <div style="background:rgba(201,168,76,0.08);border:1px solid var(--border);border-radius:6px;padding:8px 10px;margin-bottom:12px;">
      <div style="display:flex;align-items:center;gap:10px;">
        <div style="width:36px;height:36px;border-radius:50%;border:2px solid var(--border);background:var(--bg3);display:flex;align-items:center;justify-content:center;font-size:1.1rem;color:var(--text-dim);flex-shrink:0;">?</div>
        <div style="min-width:0;flex:1;">
          <div style="font-size:0.6rem;color:var(--text-dim);text-transform:uppercase;letter-spacing:0.1em;">Active — Round ${_atSharedRound()}</div>
          <div style="font-size:0.9rem;color:var(--text-dim);font-style:italic;">Something stirs…</div>
        </div>
      </div>
    </div>`;
  }
  const acEnt = getEntity(ac.id);
  const acAvatar = acEnt ? resolveAvatarUrl(acEnt.avatarUrl) : (ac.avatar || '');
  const acImg = acAvatar
    ? `<img src="${_paEsc(acAvatar)}" style="width:36px;height:36px;object-fit:cover;object-position:top center;border-radius:50%;border:2px solid var(--gold);flex-shrink:0;">`
    : `<div style="width:36px;height:36px;border-radius:50%;border:2px solid var(--gold);background:var(--bg3);display:flex;align-items:center;justify-content:center;font-size:1.1rem;flex-shrink:0;">⚔</div>`;
  const acSafeId = ac.id.replace(/'/g, "\\'");
  const slots = ac.slots || {};
  const acHasAction = Object.values(slots).some(Boolean);
  const canControl = isGM() || (ac.type === 'char' && ac.id.split('::')[1] === currentCharacterId);
  // Compact readout of assigned actions (the slot rows are gone from the panel)
  const queued = Object.values(slots).filter(Boolean)
    .map(s => {
      const base = _paEsc(s.label.split(' —')[0].trim());
      const rem = _slotRemaining(s);
      // Show a countdown clock for genuine multi-round actions (Load, Charge…).
      return (rem !== Infinity && s.durationRounds > 1 && rem > 0) ? `${base} ⏳${rem}r` : base;
    }).join(' · ');
  const queuedLine = queued
    ? `<div style="font-size:0.68rem;color:var(--gold2);margin-top:6px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">⚔ ${queued}</div>`
    : '';
  const actionBtns = canControl ? `
    <div style="display:flex;gap:4px;flex-wrap:wrap;margin-top:8px;">
      ${isGM() ? `<button class="at-btn primary" style="flex:2;" onclick="atOpenSlotModal('${acSafeId}','')">⚡ Actions</button>` : '' /* a player's actions are always showing just below */}
      <button class="at-btn${acHasAction ? ' primary' : ''}" style="flex:1;" onclick="atAcceptAction('${acSafeId}')">✓ Done</button>
    </div>` : '';
  return `
    <div style="background:rgba(201,168,76,0.12);border:1px solid var(--gold);border-radius:6px;padding:8px 10px;margin-bottom:12px;">
      <div style="display:flex;align-items:center;gap:10px;">
        ${acImg}
        <div style="min-width:0;flex:1;">
          <div style="font-size:0.6rem;color:var(--gold2);text-transform:uppercase;letter-spacing:0.1em;">Active — Round ${_atSharedRound()}</div>
          <div style="font-size:0.9rem;color:var(--gold2);font-weight:bold;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${_paEsc(ac.name)}</div>
        </div>
      </div>
      ${queuedLine}
      ${actionBtns}
    </div>`;
}

// Render the active-turn banner into its OWN persistent element (above the
// scrolling panel content), so token clicks / move mode / token-info re-renders
// never wipe it. Called by every panel refresh path.
function _renderActiveBanner() {
  const el = document.getElementById('play-active-banner');
  if (!el) return;
  const html = _atIsCombatActive() ? _paActiveBanner() : '';
  el.innerHTML = html;
  el.style.padding = html ? '10px 12px 0' : '0';
}

// ── Top-level play panel (replaces legacy renderPlayCharacter body) ───────────

// If the active combatant's data isn't cached yet (e.g. a creature whose
// session_creatures row hasn't loaded on this client), fetch it and
// re-render — instead of silently falling back to the own-character view,
// which made "Next" look like it wasn't updating the panel at all.
let _paLoadingActiveId = null;
async function _paEnsureActiveLoaded(ac) {
  if (_paLoadingActiveId === ac.id) return; // already fetching
  _paLoadingActiveId = ac.id;
  if (ac.type === 'char') await ensureEntityLoaded(ac.id);
  else await loadSessionCreatureCache();
  if (_paLoadingActiveId === ac.id) _paLoadingActiveId = null;
  refreshUI();
}

function _paClearTop() { const t = document.getElementById('play-top'); if (t) t.innerHTML = ''; }

// ── Actions (right column) ──────────────────────────────────────────────────
// A player always sees them; the GM's share the column with the Maps, Tokens and Encounter tabs.
let _gmTab = 'maps';
let _actExploreId = null; // out of an encounter: whose Explore actions the GM is looking at
let _actPinned = null;    // combat: a combatant opened by hand, until the turn changes
let _actTurnKey = '';
function _paActionsShown() { return !isGM() || _gmTab === 'turn'; }
function _paShowActions() { if (isGM() && _gmTab !== 'turn') switchGmTab('turn'); else _paRenderActions(); }
function _paActionsNote(body, html) {
  body.dataset.mode = '';
  body.onchange = null;
  body.onclick = e => { const b = e.target.closest('[data-roll]'); if (b) atRollInitiative(b.dataset.roll); };
  body.innerHTML = `<div style="color:var(--text-dim);font-size:0.85rem;text-align:center;padding:20px 4px;">${html}</div>`;
}
// Fills the Actions tab: the turn's actions in an encounter, the Explore actions otherwise.
function _paRenderActions() {
  const body = document.getElementById('at-dialog-body');
  if (!body) return;
  const myRef = currentCharacterId ? 'char::' + currentCharacterId : null;
  const combat = _atIsCombatActive();
  const ac = combat ? _atSharedActive() : null;
  const mine = !!ac && (isGM() || ac.id === myRef);
  // The GM's Actions tab opens by itself when a creature's turn starts.
  const acKey = ac ? _atSharedRound() + ':' + ac.id : '';
  if (acKey !== _actTurnKey) {
    _actTurnKey = acKey;
    _actPinned = null;
    if (ac && isGM() && ac.type !== 'char' && _gmTab !== 'turn') { switchGmTab('turn'); return; }
  }
  body.style.display = _paActionsShown() ? '' : 'none';
  if (!_paActionsShown()) return;
  const typing = document.activeElement;
  if (typing && body.contains(typing) && typing.tagName === 'INPUT') return; // don't wipe a half-typed custom action
  if (!isGM() && typeof exMode === 'function' && exMode() === 'frozen') { _paActionsNote(body, 'The GM has frozen the game.'); return; }
  if (combat) {
    const id = isGM() ? (_actPinned || ac.id) : (mine ? ac.id : null);
    if (id && atCombatants.some(c => c.id === id) && getEntity(id)) { _dlgCombatantId = id; _dlgRender(body); return; }
    const me = atCombatants.find(c => c.id === myRef);
    const roll = me && me.initiative == null && !me.inactive
      ? `<div style="margin-top:12px;"><button class="pa-view-btn" data-roll="${_paEsc(myRef)}">${_paIcon('dice')} Roll initiative</button></div>` : '';
    const hidden = ac && typeof _atActiveObscured === 'function' && _atActiveObscured(ac);
    _paActionsNote(body, (hidden ? 'Something moves in the darkness…' : ac ? `Waiting: it is ${_paEsc(ac.name)}'s turn.` : 'Waiting for the next turn.') + roll);
    return;
  }
  const id = isGM() ? (_actExploreId || myRef) : myRef;
  if (id && getEntity(id)) { _dlgCombatantId = id; _exploreRender(body); return; }
  _paActionsNote(body, isGM() ? 'Click a character or creature to see its actions here.' : 'No character to act with yet.');
}
// Picking another action while still aiming the last one on the map drops the old aim first.
document.addEventListener('click', e => {
  if (!e.target.closest?.('#at-dialog-body [data-dact]')) return;
  if (attackMode) exitAttackMode();
  if (aoeMode) exitAoeCastMode();
  if (obstacleMode) exitObstacleCastMode();
  if (targetAimMode) exitTargetAimMode();
}, true);

function renderPlayPanel(el) {
  _renderActiveBanner(); // persistent element above the content
  _paClearTop();
  _paRenderActions();

  // During combat everyone sees the active combatant's sheet
  if (_atIsCombatActive()) {
    const ac = _atSharedActive();
    if (ac) {
      // Hidden foe's turn: blank the panel instead of showing its sheet.
      if (typeof _atActiveObscured === 'function' && _atActiveObscured(ac)) {
        el.innerHTML = `<div style="color:var(--text-dim);font-size:0.85rem;font-style:italic;text-align:center;padding:24px 8px;">
          Something moves in the darkness…</div>`;
        return;
      }
      const ent = getEntity(ac.id);
      if (ent) {
        renderEntityPanel(ac.id, { container: el, header: 'mini' });
        return;
      }
      // Not cached yet — show a loading state for THIS combatant, not a
      // fallback to someone else's sheet, and fetch the missing data.
      el.innerHTML =
        `<div style="color:var(--text-dim);font-size:0.8rem;font-style:italic;">Loading ${_paEsc(ac.name)}…</div>`;
      _paEnsureActiveLoaded(ac);
      return;
    }
  }

  // Own character view
  const myRef = currentCharacterId ? 'char::' + currentCharacterId : null;
  const nameEl = document.getElementById('char-name');
  const charName = nameEl ? nameEl.value : '';

  // Auto-add own character to the tracker if their token is on the map
  if (myRef && !atCombatants.find(x => x.id === myRef)) {
    const onMap = Object.values(mapTokens || {}).some(
      t => t.entity_type === 'character' && t.entity_id === currentCharacterId);
    if (onMap) {
      atCombatants.push({ id: myRef, name: charName || 'Character', avatar: null,
        type: 'char', initiative: null, tieBreak: null, slots: _newSlots() });
    }
  }

  if (!myRef || !getEntity(myRef)) {
    el.innerHTML =
      `<div style="color:var(--text-dim);font-size:0.8rem;font-style:italic;">
        ${myRef ? 'Character not loaded yet.' : 'No character selected. Save a character to see it here.'}
      </div>`;
    return;
  }

  // Live builder attrs when the sheet is loaded (it edits this character)
  let attrs = null, carried = 0;
  try {
    attrs = calcAttributesWithEnchants();
    carried = getCarriedWeight(attrs).total || 0;
  } catch (e) { attrs = null; }

  // Turn indicator inside the combat section
  const isMyTurn = _atStateFromGM && _atStateFromGM.activeId === myRef;
  const roundLabel = _atStateFromGM ? `Round ${_atStateFromGM.round}` : '';
  const combatPrefix = `
    ${roundLabel ? `<div style="font-size:0.7rem;color:var(--text-dim);margin-bottom:5px;text-transform:uppercase;letter-spacing:0.08em;">${roundLabel}</div>` : ''}
    ${isMyTurn ? `<div style="background:rgba(201,168,76,0.18);border:1px solid var(--gold);border-radius:4px;padding:5px 8px;text-align:center;font-size:0.85rem;color:var(--gold2);font-weight:bold;margin-bottom:6px;">⚔ YOUR TURN</div>` : ''}`;

  // Live loadout from the builder tables when present
  let loadout = null;
  try {
    const names = getLoadoutItemNames();
    if (names.length) loadout = names;
  } catch (e) {}

  renderEntityPanel(myRef, {
    container: el,
    header: 'self',
    attrs: attrs || undefined,
    carried,
    name: charName || undefined,
    skills: (typeof skillInvestments !== 'undefined' && Object.keys(skillInvestments).length) ? skillInvestments : undefined,
    loadout,
    combatPrefix,
  });
}

// ═══ Combat action dialog (Phase 2b — spec §2.4) ══════════════════════════════
// One dialog whose layout is the body hierarchy: full-body actions on top,
// then one section per body-plan channel. Movement is defined on the map;
// the dialog only shows how much of the round's movement is already used.
// Principle: manage details, don't enforce rules — conditions are a banner,
// not a gate. The one deliberate exception: ≥50% movement used disables
// Evade/Retreat, because it reflects movement already spent.

// One universal natural-attack plan (Head/Forelegs/Hindlegs/Tail) shared by
// every non-Humanoid body type, instead of a bespoke channel set per type —
// same "reuse, don't reinvent" reasoning as weapons themselves. A species
// that doesn't have a given part (a snake has no Forelegs) just leaves that
// slot unequipped; nothing forces every slot to be filled. Keys match what
// each natural weapon's own `naturalSlot` tag uses in MELEE_WEAPONS, and
// what Species Manager's Natural Weapons defaults save under
// (RACE_DATA[...].NaturalHead etc. — see getEntity/_speciesNaturalDefaults).
const NATURAL_BODY_PLAN = [
  { key: 'head',     label: 'Head',     icon: '🦷' },
  { key: 'forelegs', label: 'Forelegs', icon: '🐾' },
  { key: 'hindlegs', label: 'Hindlegs', icon: '🐾' },
  { key: 'tail',     label: 'Tail',     icon: '🐉' },
];
// Keyed by the SAME strings Species Manager's Body Type dropdown actually
// saves (smgr-body-type in index.html) — the old bespoke set here
// (Quadruped/Serpentine/Avian/Insectoid/Draconic) never matched those
// values except Quadruped/Humanoid, so anything else (a species tagged
// Dragon, Snake, Bird, Insect, ...) was silently falling back to the
// Humanoid arm plan the whole time. Winged Humanoid/Centaur are simplified
// to the natural plan too for now — a real hybrid (arms AND legs/tail)
// would need channel keys from both plans merged, not attempted here.
const BODY_PLANS = {
  Humanoid: [ { key: 'right', label: 'Right Hand', icon: '⚔' },
              { key: 'left',  label: 'Left Hand',  icon: '🛡' } ],
  Quadruped: NATURAL_BODY_PLAN,
  Dragon: NATURAL_BODY_PLAN,
  Insect: NATURAL_BODY_PLAN,
  Fish: NATURAL_BODY_PLAN,
  Bird: NATURAL_BODY_PLAN,
  Plant: NATURAL_BODY_PLAN,
  Snake: NATURAL_BODY_PLAN,
  'Winged Humanoid': NATURAL_BODY_PLAN,
  Centaur: NATURAL_BODY_PLAN,
};
// Extra attack slots a Humanoid can have on top of its two arms. They only appear
// (in the action dialog) when a species default has put something in them — see
// _speciesNaturalDefaults — so ordinary humanoids see no change.
const HUMANOID_NATURAL = [
  { key: 'head',  label: 'Head (Bite)', icon: '🦷' },
  { key: 'hands', label: 'Hands',       icon: '🐾' },
  { key: 'feet',  label: 'Feet',        icon: '🦶' },
];
function _paBodyPlan(bodyType) { return BODY_PLANS[bodyType] || BODY_PLANS.Humanoid; }

let _dlgCombatantId = null;

// Set when an attack is picked from the dialog (which must close so the
// user can click a target on the map). Cleared and consumed by
// _dlgMaybeReopen once the attack flow ends — hit, miss, or cancelled —
// so the dialog reappears for the next channel instead of stranding the
// user on the Combat section's small per-slot buttons.
let _dlgReopenId = null;

// Set alongside _dlgReopenId when the attack that's mid-resolution is one of
// the round-ending actions (a Ranged Attack, per the design discussion) —
// _dlgMaybeReopen checks this to auto-advance the turn instead of reopening
// the dialog once the roll actually finishes, same as the instant round-
// ending actions do right away.
let _dlgRoundEndPendingId = null;

function _dlgMaybeReopen() {
  // A Sentinel/Target reaction attack launched from this client has now finished (hit, miss or cancelled): release
  // the mover, who is waiting to carry on with the rest of its move.
  if (typeof _sentinelReactionWait !== 'undefined' && _sentinelReactionWait) {
    const w = _sentinelReactionWait;
    setTimeout(() => { if (_sentinelReactionWait && _sentinelReactionWait.checkId === w.checkId) _sentinelReactionFinished(w.checkId, true); }, 0);
  }
  if (!_dlgReopenId) return;
  const id = _dlgReopenId;
  _dlgReopenId = null;
  const c = atCombatants.find(x => x.id === id);
  if (!c) return;
  if (_dlgRoundEndPendingId === id) {
    _dlgRoundEndPendingId = null;
    if (_atIsCombatActive() && _atSharedActive()?.id === id) atAcceptAction(id);
    else if (!_atIsCombatActive()) atOpenExploreDialog(id); // exploring: back to the Explore dialog
    return;
  }
  // Only reopen if it's still meaningfully this combatant's moment
  if (_atIsCombatActive() && _atSharedActive()?.id === id) atOpenActionDialog(id);
  else if (!_atIsCombatActive()) atOpenExploreDialog(id);
}

// Sentinel, Evade, Go Prone, Load, a Ranged Attack, Cast, and Target all end
// the acting combatant's round outright (per the design discussion) — get
// half their movement first (soft-warned, not blocked, past that), then one
// of these, then straight to the next combatant with no separate Done
// click. Cast and Target have their own confirm/auto-advance wiring
// (_openSpellPickerModal's row click; enterTargetAimMode's endsRound flag)
// since neither goes through this dialog's generic 'set'/'attack' dispatch.
function _isRoundEndingLabel(label) {
  return label === 'Sentinel' || label === 'Evade' || label === 'Go Prone' || label === 'Infiltrate' || label === 'Hide' || label.startsWith('Load — ');
}

// closeRoller is defined in index.html, loaded before this file — wrap it
// so any attack-resolution roller (hit, miss, stray-shot follow-up) hands
// control back to the action dialog when it finishes.
if (typeof closeRoller === 'function') {
  const _origCloseRoller = closeRoller;
  closeRoller = function () {
    _origCloseRoller();
    _dlgMaybeReopen();
  };
}

function atOpenActionDialog(combatantId /*, focusKey */) {
  if (_frozenBlock()) return;
  _dlgCombatantId = combatantId;
  _actPinned = combatantId;
  const ac = _atIsCombatActive() ? _atSharedActive() : null;
  _actTurnKey = ac ? _atSharedRound() + ':' + ac.id : '';
  _paShowActions();
}

// The damage an attack can really do, before armor: the weapon roll runs from 1 up to the lesser of the attacker's
// Power x the row's power modifier and its damage cap, and technique, enchantment and Heavy Blow damage is added flat
// on top (see _applyDamageAfterHit). Returns 'lo-hi' (or one number when they meet).
function _dlgDamageRange(combatantId, ent, itemName, r, extra) {
  const cap = Number(r.damageMax) || 0;
  if (cap <= 0) return '';
  const power = (ent && ent.attrs && ent.attrs.Power) || 1;
  let leth = 0;
  try { leth = (_combatantTechBonus(combatantId, itemName) || {}).maxDmg || 0; } catch (e) {}
  const maxRoll = Math.max(1, power * (r.maxPowerMod ?? 0.5)) + leth;
  let flat = Number(extra) || 0;
  try { flat += (_combatantTechBonus(combatantId, itemName) || {}).damage || 0; } catch (e) {}
  try { flat += (_weaponEnchantBonus(itemName) || {}).damage || 0; } catch (e) {}
  const lo = Math.max(0, Math.round(1 + flat)), hi = Math.max(lo, Math.round(Math.min(maxRoll, cap + leth) + flat));
  return lo === hi ? String(hi) : `${lo}\u2013${hi}`;
}

function _dlgDurLabel(dur) {
  return dur >= 99 ? '∞' : `${Math.max(1, Math.ceil(dur / 3))}r`;
}

// Rounds left on a queued slot: total duration minus rounds elapsed since it was
// set. Ticks down as the round advances (re-rendered each round). ∞ for lock-on.
function _slotRemaining(slot) {
  if (!slot) return 0;
  if (slot.durationRounds >= 9999) return Infinity;
  const round = typeof _atSharedRound === 'function' ? _atSharedRound() : (slot.startRound || 0);
  return Math.max(0, (slot.startRound != null ? slot.startRound : round) + slot.durationRounds - round);
}
function _slotCountdownLabel(slot) {
  const rem = _slotRemaining(slot);
  return rem === Infinity ? '∞' : `${rem}r`;
}

// One selectable chip. data-dact carries the click behavior.
function _dlgChip({ label, sub, lit, disabled, title, data, iconHtml }) {
  const base = 'display:inline-flex;align-items:center;gap:6px;padding:6px 10px;border-radius:4px;font-size:0.78rem;font-family:var(--ui-font);user-select:none;border:1px solid ';
  const style = disabled
    ? base + 'var(--border);background:var(--bg3);color:var(--text-dim);opacity:0.4;cursor:not-allowed;'
    : lit
      ? base + 'var(--gold);background:rgba(201,168,76,0.18);color:var(--gold2);cursor:pointer;'
      : base + 'var(--border);background:var(--bg3);color:var(--text);cursor:pointer;';
  const attrs = disabled ? '' : Object.entries(data || {})
    .map(([k, v]) => `data-${k}="${_paEsc(v)}"`).join(' ');
  return `<div ${attrs} title="${_paEsc(title || '')}" style="${style}">
    ${iconHtml || ''}${_paEsc(label)}${sub ? `<span style="font-size:0.68rem;color:${lit ? 'var(--gold2)' : 'var(--text-dim)'};">${_paEsc(sub)}</span>` : ''}${lit ? ' ✓' : ''}
  </div>`;
}

function _dlgSection(title, chipsHtml, dimmed) {
  return `
    <div style="margin-top:12px;${dimmed ? 'opacity:0.5;' : ''}">
      <div style="font-size:0.66rem;text-transform:uppercase;letter-spacing:0.1em;color:var(--text-dim);margin-bottom:5px;">${title}</div>
      <div style="display:flex;flex-wrap:wrap;gap:5px;">${chipsHtml}</div>
    </div>`;
}

// A condition changed on a token: if its owner's action/explore dialog is open, redraw it so it never keeps
// offering (or hiding) things based on conditions that have since changed - e.g. a combatant killed by a
// reaction attack while their dialog was already up. Debounced so a burst of changes redraws once.
var _dlgRefreshTimer = null;
// "Enchanted Items" section for the combat and Explore dialogs: one Activate chip per activated enchantment
// on an item the entity is wearing or holding, plus a line naming the passive ones in effect.
function _enchantSectionHtml(ent, dact, dim) {
  if (!ent || !Array.isArray(ent.enchants) || !ent.enchants.length || typeof _entityActivations !== 'function') return '';
  const chips = _entityActivations(ent).map(x => {
    const cost = _enchantCostFor(ent, x.ench);
    const costTxt = cost ? [cost.quint ? cost.quint + 'q' : '', cost.stamina ? cost.stamina + ' stam' : ''].filter(Boolean).join(' + ') || 'free' : 'no power';
    return _dlgChip({
      label: `${x.where === 'innate' ? '✨' : '💍'} ${x.item}`, sub: `${_enchantPct(x.ench)}% · ${costTxt}`, disabled: !cost,
      title: (cost ? `Activate: casts ${x.ench.spell} at a fixed ${_enchantPct(x.ench)}% (a failure can miscast). Costs ${costTxt}.`
        : `Not enough ${x.ench.quintOnly ? 'Quintessence' : 'Quintessence or Stamina'} to power it.`) + (x.ench.description ? ' — ' + x.ench.description : ''),
      data: { dact, item: x.item },
    });
  }).join('');
  const passive = [...new Set(ent.enchants.filter(x => x.ench.kind !== 'active').map(x => `${x.item} (${x.ench.effects || x.ench.name})`))];
  const note = passive.length ? `<div style="font-size:0.7rem;color:var(--text-dim);margin-top:4px;">Always on: ${passive.map(_paEsc).join(' · ')}</div>` : '';
  if (!chips && !note) return '';
  return _dlgSection('💍 Enchanted Items', chips + note, !!dim);
}

function _dlgRefreshIfOpenFor(tokenId) {
  if (!_paActionsShown() || !_dlgCombatantId) return;
  const tok = typeof _pathFindToken === 'function' ? _pathFindToken(_dlgCombatantId) : null;
  if (!tok || tok.id !== tokenId) return;
  clearTimeout(_dlgRefreshTimer);
  _dlgRefreshTimer = setTimeout(() => {
    const body = document.getElementById('at-dialog-body');
    if (!_paActionsShown() || !body) return;
    if (body.dataset.mode === 'combat') _dlgRender(body);
    else if (body.dataset.mode === 'explore') _exploreRender(body);
  }, 60);
}

function _dlgRender(body) {
  const combatantId = _dlgCombatantId;
  const c = atCombatants.find(x => x.id === combatantId);
  if (!c) { atCloseModal(); return; }
  if (!c.slots) c.slots = _newSlots();
  if (typeof _atRestoreStanceSlot === 'function') _atRestoreStanceSlot(c); // a guarding token whose slot was lost (refresh)
  const ent = getEntity(combatantId);
  const attrs = ent?.attrs || {};
  const conds = ent?.conditions || new Set();
  const plan  = _paBodyPlan(ent?.bodyType);
  const round = _atSharedRound();

  // ── Header + condition banner ──────────────────────────────────────────────
  const picked = Object.entries(c.slots).filter(([, s]) => s).map(([, s]) => s.label);
  const staminaCost = picked.reduce((sum, l) => sum + _staminaCostForLabel(l), 0);
  const summary = picked.length
    ? `${picked.join(' · ')}${staminaCost ? ` — ${staminaCost} stamina` : ''}`
    : 'No actions chosen yet';
  // Unconscious and stunned aren't listed here anymore — they each have
  // their own real action (Resuscitate / Shake Off Stun, in the Recover
  // section below) instead of just being a dead end the table has to talk
  // through.
  const blockers = ['dead', 'paralyzed'].filter(k => conds.has(k));
  const banner = blockers.length
    ? `<div style="background:rgba(224,85,85,0.12);border:1px solid #e05555;border-radius:4px;padding:5px 8px;font-size:0.75rem;color:#e05555;margin-bottom:8px;">
        ${_paEsc(c.name)} is ${blockers.join(', ')} — actions recorded anyway; the table decides.
      </div>`
    : '';

  // ── Movement indicator (read-only; movement happens on the map) ────────────
  const mv = c.slots.move;
  const _mvTok   = typeof _pathFindToken === 'function' ? _pathFindToken(combatantId) : null;
  const _carried = typeof _entityCarried === 'function' ? _entityCarried(ent, attrs) : 0;
  const _spd     = typeof _effectiveSpeed === 'function'
    ? _effectiveSpeed(attrs, _carried, _mvTok) : calcMaxSpeed(attrs, 0);
  const maxFeet  = Math.max(1, Math.round((_spd || 5) * 3)); // 3 s of Speed is the most you can move in a turn (a round)
  const usedFeet = mv ? (mv.feet != null ? mv.feet : parseInt((mv.label.match(/\((\d+) ft/) || [])[1] || '0', 10)) : 0;
  const movePct  = Math.min(100, Math.round((usedFeet / maxFeet) * 100));
  const halfUsed = usedFeet >= maxFeet / 2;
  const moveHtml = `
    <div style="margin-top:10px;">
      <div style="display:flex;justify-content:space-between;font-size:0.65rem;color:var(--text-dim);margin-bottom:2px;">
        <span>🏃 Movement this round</span><span>${usedFeet} / ${maxFeet} ft</span>
      </div>
      <div style="background:var(--bg3);border-radius:3px;height:6px;overflow:hidden;">
        <div style="width:${movePct}%;height:100%;background:${halfUsed ? '#c97040' : 'var(--gold)'};"></div>
      </div>
      ${halfUsed ? `<div style="font-size:0.62rem;color:#c97040;margin-top:2px;">Over half movement used this round — a soft warning, not a block.</div>` : ''}
    </div>`;

  // ── Full body section ──────────────────────────────────────────────────────
  const isProne = conds.has('prone');
  let fullChips = '';
  // A dead combatant keeps its prone condition (healing could raise it again) but
  // there's nothing to stand up for until then — don't offer it.
  if (isProne && !conds.has('dead') && c.slots.move?.label !== 'Hop Up failed') {
    fullChips += _dlgChip({
      label: 'Stand Up', sub: '1r', lit: c.slots.move?.label === 'Stand Up',
      title: 'Prone — standing up takes your whole move',
      data: { dact: 'set', slot: 'move', label: 'Stand Up', dur: 2, locks: 0 },
    });
    const hop = _hopUpChance(ent);
    fullChips += _dlgChip({
      label: 'Hop Up', sub: `${hop.pct}% · ${HOP_UP_STAMINA} stam`,
      title: `Acrobatics roll to spring up and keep your movement (${hop.base}%${hop.penalty ? `, -${hop.penalty} for gear carried` : ''}). Costs ${HOP_UP_STAMINA} Stamina; a miss leaves you Prone with your move spent.`,
      data: { dact: 'hopup' },
    });
  }
  fullChips += AT_FULLBODY.map(a => {
    const lit = c.slots.full?.label === a.label;
    // Target needs a ranged weapon actually in hand (can't guard a sector
    // with fists); Sentinel needs some melee option — a real melee weapon,
    // or just a free hand for a bare-handed swing — see
    // _hasRangedWeaponEquipped/_hasMeleeCapability.
    const noWeapon = (a.label === 'Target'   && !_hasRangedWeaponEquipped(ent))
                   || (a.label === 'Sentinel' && !_hasMeleeCapability(ent));
    // Movement no longer hard-blocks any of these (see the movement-bar note
    // above) — half the round's movement is allowed before picking one, past
    // that it's just a soft warning, same as an over-budget Move already is.
    const disabled = noWeapon;
    // Target and Vigilant both need a facing picked on the map before they
    // lock in (a cone, unlike Sentinel's all-around circle) — see
    // enterTargetAimMode/enterVigilantAimMode. Everything else (Infiltrate
    // included — no facing needed to just sneak) sets the slot immediately.
    const setData = a.label === 'Target'   ? { dact: 'aimtarget' }   // combatantId comes from
                  : a.label === 'Vigilant' ? { dact: 'aimvigilant' } // _dlgAct's own `id` param,
                  : { dact: 'set', slot: 'full', label: a.label, dur: a.dur, locks: 1 }; // not this data blob
    return _dlgChip({
      // When active, show the countdown; otherwise the action's total duration.
      label: a.label, sub: lit ? _slotCountdownLabel(c.slots.full) : _dlgDurLabel(a.dur), lit, disabled,
      title: noWeapon
        ? (a.label === 'Target' ? 'Needs a ranged weapon in hand' : 'Needs a melee weapon or a free hand')
        : '',
      data: lit ? { dact: 'off', slot: 'full' } : setData,
    });
  }).join('');

  // ── Channel sections from the body plan ────────────────────────────────────
  const fullActive = !!c.slots.full;

  // Item list for the hand selectors: a character's own carried loadout, or a
  // creature/other-owned entity's own saved loadout (Loadout tab, same as a
  // character's) — never the full weapon catalogue. Whatever's already
  // equipped is unioned in too, so a monster hand-armed straight from
  // held_items (skipping the Loadout tab entirely) doesn't lose the ability
  // to show, or re-select, the very weapon it's already holding.
  const isOwn = ent?.type === 'char' && ent.id === currentCharacterId;
  // Own sheet: the live builder tables AND the saved loadout, so a drift between the two (a stale table after a
  // reload, a drop or pickup) can never hide something Fez is actually carrying.
  const handItems = [...new Set([...(isOwn && typeof getLoadoutItemNames === 'function' ? getLoadoutItemNames() : []),
    ...(ent?.loadout || []), ent?.held?.right, ent?.held?.left].filter(Boolean))];

  // Natural weapons available for a given body-plan slot (Fangs/Claws/... —
  // same MELEE_WEAPONS table as hand weapons, just filtered to rows tagged
  // for this slot instead of listing everything). getWeaponRows/weaponChips
  // below need no changes at all to work for these — a natural weapon row
  // is structurally identical to a held one.
  const naturalItemsFor = (slotKey) =>
    [...new Set(MELEE_WEAPONS.filter(r => r.naturalSlot === slotKey).map(r => r.weapon))];

  // Renders the action chips for whatever a hand holds — empty hands fight with
  // the "Bare Handed" weapon so the row lookup is identical to any real weapon.
  const weaponChips = (itemName, chKey) => {
    const norm = normalizeWeaponName(itemName);
    const spent = !isGM() && _attackedThisRound(combatantId, chKey); // this hand has had its attack
    // Consumables (potions etc.) aren't weapons — one Consume chip, grab-style
    // targeting picks who receives it (including the holder).
    const consumable = (typeof CONSUMABLES !== 'undefined') ? CONSUMABLES.find(c => normalizeWeaponName(c.name) === norm) : null;
    if (consumable && consumable.blastRadius > 0) {
      // A grenade: thrown at a spot on the map (area aiming), ends the round like any ranged attack.
      const cur = c.slots[chKey];
      const lbl = `Throw — ${itemName}`;
      if (cur?.label === lbl) return '';
      const rng = consumable.throwRange > 0 ? consumable.throwRange : 40;
      return _dlgChip({
        label: '💣 Throw', sub: `${rng} ft`, disabled: spent,
        title: `Throw ${itemName} at a spot within ${rng} ft - click where it should land. A bad throw scatters.${consumable.description ? ' — ' + consumable.description : ''}`,
        data: { dact: 'attack', slot: chKey, label: lbl, dur: 3,
                item: itemName, action: 'Throw Grenade', ranged: 1, range: rng },
      });
    }
    if (consumable) {
      const cur = c.slots[chKey];
      const lbl = `Consume — ${itemName}`;
      if (cur?.label === lbl) return '';
      const desc = consumable.description ? ` — ${consumable.description}` : '';
      return _dlgChip({
        label: '🧪 Consume', sub: '1r',
        title: `Administer ${itemName} to a target (yourself or another nearby character)${desc}`,
        data: { dact: 'attack', slot: chKey, label: lbl, dur: 3,
                item: itemName, action: 'Consume', ranged: 0, range: 5 },
      });
    }
    const rangedRows = RANGED_WEAPONS.filter(r => normalizeWeaponName(r.weapon) === norm);
    const rows = [
      ...MELEE_WEAPONS.filter(r => normalizeWeaponName(r.weapon) === norm && (typeof _rowUnlocked !== 'function' || _rowUnlocked(ent?.stats?.Techniques, r))).map(r => ({ r: _naturalRowFor(r, ent?.ref), ranged: false })),
      ...rangedRows.map(r => ({ r, ranged: true })),
    ];
    const cur = c.slots[chKey];
    // A ranged weapon with a reload count gets a Load action FIRST — a nudge to
    // ready it before firing. Firing without loading is still allowed (soft).
    let loadChip = '';
    const reload = rangedRows.map(r => r.reload).find(v => typeof v === 'number' && v > 0);
    if (reload) {
      const loadLbl = `Load — ${itemName}`;
      if (cur?.label !== loadLbl) {
        loadChip = _dlgChip({
          label: '🏹 Load', sub: `${reload}r`,
          title: `Ready ${itemName} — takes ${reload} round${reload > 1 ? 's' : ''}`,
          data: { dact: 'set', slot: chKey, label: loadLbl, dur: reload * 3, locks: 0 },
        });
      }
    }
    const aim = typeof _techniqueAim === 'function' ? _techniqueAim(ent?.stats?.Techniques, itemName) : null;
    // Lunge technique: a defensive move for a stabbing blade - until you attack (or the round ends) a Sentinel doesn't
    // get its reaction attack as you close in.
    let lungeChip = '';
    const lungeName = typeof _techniqueFlag === 'function' ? _techniqueFlag(ent?.stats?.Techniques, itemName, 'lunge') : null;
    const lungeLbl = `Lunge — ${itemName}`;
    if (lungeName && cur?.label !== lungeLbl && rows.some(x => !x.ranged && x.r.damageMax > 0)) {
      lungeChip = _dlgChip({
        label: '🤺 Lunge', sub: 'defense · 1r',
        title: `${lungeName}: close in on a Sentinel without it getting a reaction attack. Your attack on it uses up its Sentinel stance (it can still block or parry) and it attacks normally on its own turn. Lasts until you attack or the round ends.`,
        data: { dact: 'set', slot: chKey, label: lungeLbl, dur: 3, locks: 0 },
      });
    }
    // Ammunition: with more than one kind that fits this weapon, a chip names the one in use and switches to the next.
    let ammoChip = '';
    if (rows.some(x => x.ranged && x.r.damageMax > 0 && x.r.reload !== 'N/A') && typeof _ammoCandidates === 'function') {
      const cands = _ammoCandidates(combatantId, itemName);
      if (cands.length > 1) {
        const cur = _ammoPick(combatantId, itemName);
        ammoChip = _dlgChip({ label: '🏹 ' + cur.name, sub: `${cands.length} kinds · tap to switch`,
          title: 'Which ammunition this weapon fires. Tap to switch to the next kind you carry.', data: { dact: 'ammo-cycle', item: itemName } });
      }
    }
    return ammoChip + loadChip + lungeChip + rows.map(({ r, ranged }) => {
      const lbl = `${r.action} — ${itemName}`;
      if (cur?.label === lbl) return ''; // already shown as the lit chip
      const dur = r.action.toLowerCase().includes('load') || r.action.toLowerCase().includes('nock') ? 3
                : r.action.toLowerCase().includes('aim') ? 2 : 1;
      const sub = (r.damageMax ? `dmg ${_dlgDamageRange(combatantId, ent, itemName, r)}` : ranged && r.rangeIncrement ? `${r.rangeIncrement}ft` : '') || `${dur}r`;
      const defensive = r.action === 'Block' || r.action === 'Parry';
      const kb = (!ranged && typeof _knockbackFor === 'function') ? _knockbackFor(r) : 0;
      // Projectile weapons show the rounds left and can't be used with none (characters only).
      const ammoInfo = ranged && r.damageMax > 0 && !/^Throw\b/i.test(r.action) && r.reload !== 'N/A' && typeof _ammoInfoForRef === 'function'
        ? _ammoInfoForRef(combatantId, itemName) : null;
      const noAmmo = !!ammoInfo && ammoInfo.count < 1;
      // Stealth Kill (a row marked stealthOnly) is offered only while the attacker is hiding or sneaking.
      const _aTok = typeof _pathFindToken === 'function' ? _pathFindToken(combatantId) : null;
      const _aConds = _aTok ? getConditions(_aTok.id) : new Set();
      const stealthLocked = !!r.stealthOnly && !(_aConds.has('hiding') || _aConds.has('infiltrating'));
      const normalChip = _dlgChip({
        label: r.action, sub: ammoInfo ? `${sub} · ${_ammoLabel(ammoInfo)}` : sub,
        disabled: noAmmo || stealthLocked || (spent && !defensive),
        title: spent && !defensive ? 'Already attacked with this this round' : stealthLocked ? 'Only while you are hiding or sneaking' : noAmmo ? `Out of ${ammoInfo.type.unit}` : kb > 0 ? `Knocks the target back (up to ~${kb} ft at full damage; lighter targets fly further, and hitting a wall or another body hurts)` : '',
        data: defensive
          ? { dact: 'set', slot: chKey, label: lbl, dur: 99, locks: 0 } // lock-on stance
          : { dact: 'attack', slot: chKey, label: lbl, dur: dur * 3,
              item: itemName, action: r.action, ranged: ranged ? 1 : 0,
              range: ranged ? (r.rangeIncrement || 5) : (r.reach ?? 0) },
      });
      // Marksmen technique: an extra Aimed variant of each ranged attack - aim time on top of the
      // shot (action slots are whole rounds, so it rounds up), at a reduced range penalty.
      const aimLbl = `Aimed ${r.action} — ${itemName}`;
      const aimedChip = (ranged && aim && r.damageMax > 0 && cur?.label !== aimLbl) ? _dlgChip({
        label: `🎯 Aimed ${r.action}`, sub: `+${aim.aimSec}s · ×${aim.rangeMult} range`, disabled: noAmmo || spent,
        title: `${aim.name}: ${aim.aimSec}s to aim (the action takes ${Math.ceil((dur * 3 + aim.aimSec) / 3)} rounds), range penalty ×${aim.rangeMult}`,
        data: { dact: 'attack', slot: chKey, label: aimLbl, dur: dur * 3 + aim.aimSec,
                item: itemName, action: r.action, ranged: 1, aimed: 1, range: r.rangeIncrement || 5 },
      }) : '';
      // Heavy Blow technique: a variant of each melee damage attack per tier owned - spend Stamina before the
      // roll for extra damage on a hit. Disabled when the combatant can't afford it.
      let heavyChips = '';
      if (!ranged && r.damageMax > 0 && !defensive && typeof _techniqueHeavy === 'function') {
        const haveStam = Math.max(0, Math.round(ent?.attrs?.Stamina || 0) - (ent?.damage?.stamina || 0));
        for (const h of _techniqueHeavy(ent?.stats?.Techniques, itemName)) {
          const hLbl = `Heavy ${r.action} (+${h.dmg}) — ${itemName}`;
          if (cur?.label === hLbl) continue;
          heavyChips += _dlgChip({
            label: `💪 Heavy ${r.action}`, sub: `−${h.stam} Stam · dmg ${_dlgDamageRange(combatantId, ent, itemName, r, h.dmg)}`,
            disabled: haveStam < h.stam || spent,
            title: `${h.name}: spend ${h.stam} Stamina before you roll (lost even on a miss) for +${h.dmg} damage if the attack hits`,
            data: { dact: 'attack', slot: chKey, label: hLbl, dur: dur * 3,
                    item: itemName, action: r.action, ranged: 0, range: r.reach ?? 0, hstam: h.stam, hdmg: h.dmg, hname: h.name },
          });
        }
      }
      // Whirlwind technique: sweep everyone in reach (friends too), 1 Stamina and -1 max damage per target.
      let whirlChip = '';
      const whirlReach = typeof _techniqueWhirlReach === 'function' ? _techniqueWhirlReach(ent?.stats?.Techniques, itemName, r.reach ?? 0) : (r.reach ?? 0);
      if (!ranged && r.damageMax > 0 && !defensive && whirlReach > 0 && typeof _techniqueWhirlwind === 'function' && _techniqueWhirlwind(ent?.stats?.Techniques, itemName)) {
        whirlChip = _dlgChip({
          label: `🌀 Whirlwind ${r.action}`, sub: '1 stam / target', disabled: spent,
          title: `${_techniqueWhirlwind(ent?.stats?.Techniques, itemName)}: attack EVERY living body within ${whirlReach} ft, allies included. Costs 1 Stamina per target attacked, and the damage cap of each swing drops by 1 for each target.`,
          data: { dact: 'whirl', slot: chKey, item: itemName, action: r.action, range: whirlReach },
        });
      }
      return normalChip + aimedChip + heavyChips + whirlChip;
    }).join('');
  };

  // A single weapon in both hands (and not two copies) is held two-handed — its
  // actions show once under "Both Hands" instead of duplicated per arm.
  const twoHanded = _twoHandedGrip(ent);
  const handSelStyle = 'width:100%;font-size:0.72rem;background:var(--bg3);color:var(--text);border:1px solid var(--border);border-radius:3px;padding:3px 6px;margin-bottom:6px;font-family:var(--ui-font);';
  // options/bareLabel default to the hand catalog — natural channels pass
  // their own slot-filtered list and a "— None —" label instead.
  const handSelect = (side, options, bareLabel) => {
    const cur = ent?.held?.[side] || '';
    const opts = ['', ...(options || handItems)].map(n =>
      `<option value="${_paEsc(n)}"${n === cur ? ' selected' : ''}>${_paEsc(n) || (bareLabel || '— Bare Handed —')}</option>`).join('');
    return `<select style="${handSelStyle}" data-dchange="held" data-side="${side}"${fullActive ? ' disabled' : ''} title="Swap what's equipped here — costs this channel's action">${opts}</select>`;
  };

  // A humanoid with a natural weapon set (species default) gets that slot as an extra channel.
  const dlgPlan = plan === BODY_PLANS.Humanoid
    ? [...plan, ...HUMANOID_NATURAL.filter(ch => ent?.held?.[ch.key])]
    : plan;
  // Loot sits under each arm: a selective grab on an incapacitated body, one item per round in combat. Always
  // clickable - if the hand or the surroundings don't allow it, the click says what is needed.
  const lootChip = slot => _dlgChip({
    label: '🎒 Loot', sub: '1 item / round',
    title: 'Search a dead, unconscious or paralyzed body next to you and take one item (it goes in your pack). Needs a bare hand. Ends your round.',
    data: { dact: 'lootcheck', slot },
  });
  const channelHtml = dlgPlan.map(ch => {
    const isArm = ch.key === 'right' || ch.key === 'left';
    if (twoHanded && ch.key === 'left') return ''; // merged into the Both Hands section
    const cur = c.slots[ch.key];
    let chips = '';
    if (cur) {
      chips += _dlgChip({
        label: cur.label, sub: _slotCountdownLabel(cur), lit: true, // rounds remaining
        title: 'Click to clear',
        data: { dact: 'off', slot: ch.key },
      });
    }
    const held = ent?.held?.[ch.key] || '';
    if (isArm) {
      if (twoHanded) {
        // Both hands on one weapon: two selectors, actions once (on the right slot)
        chips += handSelect('right') + handSelect('left');
        chips += weaponChips(held, 'right');
        chips += lootChip('right');
        return _dlgSection(`🤲 Both Hands — ${_paEsc(held)}`, chips, fullActive);
      }
      chips += handSelect(ch.key);
      chips += weaponChips(held || BARE_HANDED, ch.key);
      chips += lootChip(ch.key);
    } else {
      // Natural attack channel — a body part equipped with a natural weapon
      // (Fangs, Claws, Tail Slam, ...) from the same MELEE_WEAPONS table
      // arms use, filtered to rows tagged for this slot. Species defaults
      // pre-fill `held` here (see getEntity/_speciesNaturalDefaults) until
      // a GM picks something different for this specific creature — same
      // override relationship a character's starting loadout has with
      // whatever they later equip by hand.
      if (isGM()) chips += handSelect(ch.key, naturalItemsFor(ch.key), '— None —'); // players fight with what they were born with
      if (held) chips += weaponChips(held, ch.key);
    }
    const heldNote = ` — ${held || (isArm ? 'Bare Handed' : 'None')}`;
    return _dlgSection(`${ch.icon || '⚔'} ${_paEsc(ch.label)}${_paEsc(heldNote)}`, chips, fullActive);
  }).join('');

  // ── Spells (characters OR creatures with a magic-class skill) ───────────────
  // A single "Cast a Spell" chip opens a picker modal listing every spell the
  // caster knows with a live success%/cost preview — showing each one as its
  // own inline chip stopped scaling past a couple of known spells. While a
  // cast is mid-windup, that spell's own lit/complete chip takes over instead.
  let arcaneHtml = '';
  if (ent && typeof SPELLS !== 'undefined' && typeof _knownSpellsFor === 'function') {
    if (_knownSpellsFor(ent).length) {
      const maintaining = typeof _maintainedSpellInfo === 'function' ? _maintainedSpellInfo(combatantId) : null;
      const cur = c.slots.full;
      const inWindup = cur && typeof cur.label === 'string' && cur.label.startsWith('Casting: ');
      let spellChip;
      if (maintaining) {
        // Lasts until stopped or the caster goes unconscious — persists
        // across turns on its own, no re-casting needed each round.
        spellChip = _dlgChip({
          label: `🔮 ${maintaining.spell.name}`, sub: `active · ${_maintainedQuintCost(maintaining)}q/rd`, lit: true,
          title: 'Click to stop maintaining this spell',
          data: { dact: 'stopmaintain' },
        });
      } else if (inWindup) {
        // No fixed casting-time timer any more (see _spellPerRoundBonus,
        // index.html) — Release is live from the round casting starts, and
        // success% just keeps climbing by the same flat amount each round
        // the caster keeps waiting instead. The chip previews both the
        // current round's odds and next round's, so "wait 1 more round" is
        // a number the player can weigh against staying exposed in combat.
        const spellName = cur.label.slice('Casting: '.length);
        const spell = typeof SPELLS !== 'undefined' ? SPELLS.find(s => s.name === spellName) : null;
        // _atSharedRound(), not bare atRound — atRound only advances on the
        // GM's own client; a player's local copy never ticks, which made
        // this preview stick at whatever % round 1 computed to (see
        // atCastSpell/atCompleteCast, index.html, for the matching fix).
        const nowRound = typeof _atSharedRound === 'function' ? _atSharedRound() : (typeof atRound !== 'undefined' ? atRound : 0);
        const roundsWaited = Math.max(1, nowRound - (cur.startRound != null ? cur.startRound : 0) + 1);
        const curPct  = spell && typeof _spellSuccessRoll === 'function' ? _spellSuccessRoll(ent, spell, roundsWaited) : null;
        const nextPct = spell && typeof _spellSuccessRoll === 'function' ? _spellSuccessRoll(ent, spell, roundsWaited + 1) : null;
        spellChip = _dlgChip({
            label: `✨ Release: ${spellName}`, sub: curPct != null ? `${curPct}%` : 'forming', lit: true,
            title: curPct != null
              ? `Cast now at ${curPct}% · wait 1 more round: ${nextPct}% — click to release and roll`
              : 'Click to release and roll',
            data: { dact: 'completecast', spellName },
          }) + _dlgChip({
            label: '✕ Cancel', sub: 'abort',
            title: 'Abandon the casting attempt — no roll, no cost',
            data: { dact: 'off', slot: 'full' },
          });
      } else {
        spellChip = _dlgChip({
          label: '🔮 Cast a Spell', title: 'Choose from spells you know',
          data: { dact: 'openspellpicker' },
        });
      }
      // Dim the section when full-body is locked by something ELSE (Evade,
      // Sentinel, ...) — but not when it's locked by this very cast, since
      // then the Complete chip is the one live, available action.
      arcaneHtml = _dlgSection('✨ Spells', spellChip, fullActive && !inWindup);
    }
  }

  // ── Grappling: break free (held) / take down (holding) ─────────────────────
  let escapeHtml = '';
  if (conds.has('held') || conds.has('holding')) {
    let gchips = '';
    if (conds.has('held'))
      gchips += _dlgChip({
        label: 'Escape', sub: 'contest',
        title: 'Opposed Power + Coordination roll vs the combined hold to break free (spends your action)',
        data: { dact: 'escape' },
      });
    if (conds.has('holding'))
      gchips += _dlgChip({
        label: 'Takedown', sub: 'contest',
        title: 'Opposed Power + Coordination roll to wrestle the held target Prone (spends your action)',
        data: { dact: 'takedown' },
      });
    if (conds.has('holding') && typeof _drainBloodRow === 'function') {
      const dr = _drainBloodRow(ent);
      if (dr) gchips += _dlgChip({
        label: 'Drain Blood', sub: `up to ${dr.drainsBlood}`, iconHtml: _condIco('bleeding'),
        title: `Feed on the held target: takes up to ${dr.drainsBlood} Blood (no roll, ignores armor) and heals your Toughness by the same amount. Spends your action.`,
        data: { dact: 'drainblood' },
      });
    }
    const gtitle = conds.has('held') && conds.has('holding') ? '🤼 Grappling'
                 : conds.has('held') ? '✊ Held — grabbed' : '🤚 Holding';
    escapeHtml = _dlgSection(gtitle, gchips, false);
  }
  // ── Recovery saves (manual roll to shed a condition) ───────────────────────
  // Resuscitate is here too, despite being unconscious — they still roll it
  // themselves (via the GM if it's a creature) to stay engaged rather than
  // it happening silently; the % shown updates live off current Toughness
  // (blood loss makes it harder) via the same calc the roller itself uses.
  let recoverHtml = '';
  const recoverable = [];
  if (conds.has('stunned'))     recoverable.push({ key: 'stunned',     label: 'Shake Off Stun' });
  if (conds.has('bleeding'))    recoverable.push({ key: 'bleeding',    label: 'Stanch Bleeding' });
  if (conds.has('slowed'))      recoverable.push({ key: 'slowed',      label: 'Shake Off Slow' });
  if (conds.has('webbed'))      recoverable.push({ key: 'webbed',      label: 'Break Free' });
  if (conds.has('poisoned'))    recoverable.push({ key: 'poisoned',    label: 'Fight Off Poison' });
  if (conds.has('corroding'))   recoverable.push({ key: 'corroding',   label: 'Neutralize Acid' });
  if (conds.has('burning'))     recoverable.push({ key: 'burning',     label: 'Quench Flame' });
  if (conds.has('diseased'))    recoverable.push({ key: 'diseased',    label: 'Fight Off Disease' });
  // Resuscitate is only for a Toughness knockout — _checkDownedState (index.html)
  // sets unconscious AND dead together once Blood also maxes out (the real
  // death trigger, separate from Toughness), and this action only ever fixed
  // Toughness. Offering it on an already-dead token let a successful roll
  // produce a broken half-revived state: Toughness reset, still flagged dead.
  if (conds.has('unconscious') && !conds.has('dead')) recoverable.push({ key: 'unconscious', label: 'Resuscitate' });
  if (recoverable.length) {
    recoverHtml = _dlgSection('🎲 Recover', recoverable.map(r => {
      const t = (typeof _recoverTarget === 'function' && ent && ent.tokenId) ? _recoverTarget(ent, ent.tokenId, r.key) : null;
      const sub = t ? `${t.pct}%${r.key !== 'unconscious' && r.key !== 'diseased' ? ` (rd ${t.rounds})` : ''}` : 'save';
      const tried = !isGM() && _triedThisRound(combatantId, r.key);
      return _dlgChip({
        label: r.label, sub: tried ? 'tried this round' : sub, iconHtml: _condIco(r.key), disabled: tried,
        title: 'Roll a percentile save to shake off this condition',
        data: { dact: 'recover', key: r.key },
      });
    }).join(''), false);
  }

  // ── Carry / Mount (willing borne-by) ───────────────────────────────────────
  let carryHtml = '';
  const selfTok = typeof _pathFindToken === 'function' ? _pathFindToken(combatantId) : null;
  if (selfTok) {
    const csel = 'font-size:0.72rem;background:var(--bg3);color:var(--text);border:1px solid var(--border);border-radius:3px;padding:3px 6px;margin:0 6px 6px 0;font-family:var(--ui-font);';
    const myConds  = getConditions(selfTok.id);
    const borneOn  = [...myConds].find(cc => cc.startsWith('borneby:')); // I'm being carried/ridden
    const iCarry   = _dependentTokensOf(selfTok).some(d =>
      (Array.isArray(d.conditions) ? d.conditions : []).includes('borneby:' + combatantId));
    let cc = '';
    if (borneOn) cc += _dlgChip({ label: 'Dismount', sub: 'free', data: { dact: 'dismount' } });
    if (iCarry)  cc += _dlgChip({ label: 'Set down', sub: 'free', data: { dact: 'setdown' } });
    // Only living bodies can carry or be carried - not candles, loot piles or other item tokens.
    const others = Object.values(mapTokens).filter(t => t.id !== selfTok.id && (t.entity_type === 'character' || t.entity_type === 'creature'));
    if (others.length) {
      // Placeholder first so nothing is targeted until the user explicitly picks
      // — otherwise the dropdown silently defaults to the first token.
      const opts = ['<option value="">— choose a token —</option>']
        .concat(others.map(t => `<option value="${_paEsc(t.id)}">${_paEsc(t.label || 'token')}</option>`)).join('');
      cc += `<select id="dlg-carry-target" style="${csel}">${opts}</select>`
          + _dlgChip({ label: 'Carry them', sub: 'they ride you', data: { dact: 'carry' } })
          + _dlgChip({ label: 'Mount them', sub: 'you ride them', data: { dact: 'mount' } });
    }
    // Name the actor so it's unmistakable who does the carrying/mounting.
    carryHtml = _dlgSection(`🐴 ${_paEsc(c.name)} — Carry / Mount`, cc, fullActive);
  }

  // ── Custom action + footer ─────────────────────────────────────────────────
  const channelOpts = [`<option value="full">Full body</option>`]
    .concat(plan.map(ch => `<option value="${_paEsc(ch.key)}">${_paEsc(ch.label)}</option>`)).join('');
  const selStyle = 'font-size:0.75rem;background:var(--bg3);color:var(--text);border:1px solid var(--border);border-radius:3px;padding:4px 6px;font-family:var(--ui-font);';

  // A dead combatant can be taken out of the round from here (the GM's call, so only the GM sees it).
  const offerDrop = conds.has('dead') && !c.dropped && isGM();

  body.innerHTML = `
    <h3 style="margin:0 0 2px;">${_paEsc(c.name)} — Round ${round}</h3>
    <div style="font-size:0.72rem;color:var(--text-dim);margin-bottom:8px;">${_paEsc(summary)}</div>
    ${banner}
    ${escapeHtml}
    ${recoverHtml}
    ${moveHtml}
    ${arcaneHtml}
    ${_dlgSection('⚡ Full Body — replaces arm and movement actions', fullChips, false)}
    ${channelHtml}
    ${carryHtml}
    ${_enchantSectionHtml(ent, 'enchact', fullActive)}
    <div style="display:flex;gap:6px;margin-top:14px;">
      <input type="text" id="dlg-custom-label" placeholder="Custom action…" style="${selStyle}flex:1;">
      <select id="dlg-custom-slot" style="${selStyle}">${channelOpts}</select>
      <input type="number" id="dlg-custom-dur" min="1" max="40" value="1" title="rounds" style="${selStyle}width:52px;">
      <button class="at-btn" data-dact="custom">Add</button>
    </div>
    <div style="display:flex;gap:8px;justify-content:flex-end;margin-top:12px;">
      <button class="at-btn" data-dact="close">Close</button>
      <button class="at-btn${offerDrop ? '' : ' primary'}" data-dact="end-turn">✓ End Turn</button>
      ${offerDrop ? '<button class="at-btn primary" data-dact="end-turn-drop" title="Skip them for the rest of the fight - the token stays on the map">✓ End Turn &amp; Drop</button>' : ''}
    </div>`;

  body.dataset.mode = 'combat';
  body.onclick = _dlgClick;
  body.onchange = _dlgChange;
}

// Swapping a hand's item in the action dialog: writes the new item and spends
// that arm's action for the round (the "change weapon" action).
async function _dlgChange(e) {
  const sel = e.target.closest('[data-dchange="held"]');
  if (!sel) return;
  const side = sel.dataset.side;
  const value = sel.value; // '' → back to Bare Handed
  const id = _dlgCombatantId;
  const body = document.getElementById('at-dialog-body');
  const ent = getEntity(id);
  if (!ent) return;
  const prev = ent.held?.[side] || '';
  if ((value || '') === prev) return; // no-op re-select
  // Replacing an item you're holding: stow it (ends the turn) or drop it (instant) — same choice as
  // the Equipment panel. An empty hand just readies the new item on that arm as before.
  let choice = null;
  // A two-handed grip is the exception: the weapon stays in the other hand, so nothing needs stowing or dropping.
  if (prev && !_twoHandedGrip(ent) && _paBodyPlan(ent.bodyType) === BODY_PLANS.Humanoid) {
    choice = await _paStowOrDrop(prev, value);
    if (!choice) { _dlgRender(body); return; } // cancelled: snap the dropdown back
  }
  try {
    const isOwn = ent.type === 'char' && ent.id === currentCharacterId;
    if (choice === 'drop') await dropHeldItem(ent.ref, side);
    if (isOwn && document.getElementById('ps-hand-' + side)) {
      await _playSetHand(side, value);
    } else {
      await _acSetHand(ent.type, ent.id, side, value);
    }
    if (choice === 'stow') {
      await atSetSlot(id, 'full', 'Stow ' + prev, 3, true);
      atCloseModal(); atAcceptAction(id);
      return;
    }
    if (choice !== 'drop') {
      const label = value ? `Ready ${value}` : 'Free hand';
      await atSetSlot(id, side, label, 3, false); // ~1 round, this arm only
    }
    _dlgRender(body);
  } catch (err) {
    console.error('hand change:', err);
    const note = document.createElement('div');
    note.style.cssText = 'background:rgba(224,85,85,0.15);border:1px solid #e05555;border-radius:4px;padding:5px 8px;font-size:0.72rem;color:#e05555;margin-top:8px;';
    note.textContent = 'Could not change item: ' + (err?.message || err);
    body?.appendChild(note);
  }
}

// === EXPLORE (out-of-combat actions) ===
// Same dialog shell and chip look as the combat action dialog, but nothing here is timed or costs
// anything: stances stay until changed, spells are cast from the same picker, and gear swaps are free.
const EXPLORE_STANCES = [
  { label: 'Infiltrate', title: 'Move quietly - a watchful Vigilant character may still spot you' },
  { label: 'Hide',       title: 'Lie still in concealment or darkness - silent, and only sight and smell can find you' },
  { label: 'Search',     title: 'Look carefully for hidden objects - doubles your chance to notice them' },
  { label: 'Vigilant',   title: 'Watch a sector of the map (you aim the cone on the map)' },
  { label: 'Sentinel',   title: 'Guard everything within reach' },
];

// --- Skill checks -----------------------------------------------------------
// The GM sets how hard the table's current checks are; it is shared with every player's Explore dialog.
// Chance multiplier: Easy doubles the odds, Difficult halves them.
var _exploreDifficulty = 'Normal';
var _exploreSkillSel = '';
const EXPLORE_DIFFICULTY = { Easy: 2, Normal: 1, Difficult: 0.5 };
// Education a character can attempt without any points in it, at half the first-point odds.
// (A skill can override this with its own `untrained: true/false`.)
const UNTRAINED_OK = ['Athletics', 'Climbing', 'Swimming', 'Perception', 'Tracking', 'Sneaking', 'Dodge',
  'Navigation', 'Investigation', 'First Aid', 'Intimidation', 'Streetwise', 'Riding', 'Cooking'];
const CHECK_SKIP_TYPES = ['Arcane', 'Deific', 'Demonic', 'Nature']; // magic is cast, not rolled as a check

function _exploreChecks(ent) {
  const attrs = ent.attrs || {};
  const pts = ent.skills || {};
  const mult = EXPLORE_DIFFICULTY[_exploreDifficulty] || 1;
  const out = [];
  for (const s of (typeof SKILLS !== 'undefined' ? SKILLS : [])) {
    if (CHECK_SKIP_TYPES.includes(s.type)) continue;
    const p = pts[s.name] || 0;
    let base, trained = p > 0;
    if (trained) base = calcSkillSuccess(s, attrs, p);
    else {
      const ok = s.untrained != null ? !!s.untrained : UNTRAINED_OK.includes(s.name);
      if (!ok) continue;
      const perPoint = (s.successAttrs || []).reduce((t, k) => t + (attrs[k] || 0), 0);
      base = Math.round(perPoint * 0.5); // half of what a first point would give
    }
    out.push({ name: s.name, trained, base, pct: Math.max(1, Math.min(100, Math.round(base * mult))) });
  }
  return out;
}

// --- Rests -------------------------------------------------------------------
// Catch your breath: anyone, any time out of combat - Stamina back to full.
// Recuperate: GM only - the GM sets how many days of rest are available; each day heals 1 Toughness and
// 1 Blood, and a recuperating character is also back to full Stamina and Quintessence.
var _recupDays = 1;
function _exploreRestHtml(ent) {
  const sMax = Math.max(1, Math.round(ent.attrs?.Stamina ?? 10));
  const sLost = Math.min(sMax, ent.damage?.stamina || 0);
  let chips = _dlgChip({
    label: '😮‍💨 Catch your breath', sub: sLost ? `+${sLost} stamina` : 'already fresh', disabled: !sLost,
    title: 'Rest a moment and recover all Stamina', data: { dact: 'xrest' },
  });
  if (isGM()) {
    const d = _recupDays;
    chips += `<span style="display:inline-flex;align-items:center;gap:4px;font-size:0.78rem;color:var(--text);">Days:
        <button class="at-btn" data-dact="xdays" data-delta="-1" style="padding:2px 8px;">−</button>
        <b style="min-width:1.5em;text-align:center;color:var(--gold2);">${d}</b>
        <button class="at-btn" data-dact="xdays" data-delta="1" style="padding:2px 8px;">+</button></span>`
      + _dlgChip({ label: '🏕 Recuperate', sub: `${d} day${d === 1 ? '' : 's'}`, title: `Rest ${d} day${d === 1 ? '' : 's'}: +${d} Toughness, +${d} Blood, full Stamina and Quintessence`, data: { dact: 'xrestlong' } })
      + _dlgChip({ label: '🏕 Whole party', sub: `${d} day${d === 1 ? '' : 's'}`, title: 'Recuperate every character on the map', data: { dact: 'xrestparty' } });
  }
  return _dlgSection('🛌 Rest - free, untimed', chips, false);
}

// days = 0: catch your breath (Stamina only). days >= 1: recuperate that many days.
async function _exploreRest(id, days, quiet) {
  if (_frozenBlock()) return;
  const ent = getEntity(id);
  if (!ent) return;
  // The dead stay dead: no rest, recuperation or catching of breath.
  if (ent.conditions && ent.conditions.has('dead')) {
    if (!quiet) showToast(`${ent.name} is dead. Rest does not help.`, 'warn');
    return;
  }
  days = Math.max(0, Math.round(days || 0));
  const t0 = ent.damage?.toughness || 0, b0 = ent.damage?.blood || 0;
  const t1 = Math.max(0, t0 - days), b1 = Math.max(0, b0 - days);
  await updateEntity(id, { damage: {
    toughness:    t1,
    stamina:      0,
    blood:        b1,
    quintessence: days ? 0 : (ent.damage?.quintessence || 0),
  }});
  if (!quiet) logCombat(days
    ? `${ent.name} recuperates for ${days} day${days === 1 ? '' : 's'} (Toughness +${t0 - t1}, Blood +${b0 - b1}).`
    : `${ent.name} catches their breath (Stamina restored).`, 'good');
}

// === GM CHECK DIALOG ===
// One place to call for any check: pick who, how hard, an optional +/- to the threshold, and the education or final
// attribute. Every choice is on screen (no drop-down hunting) and the target numbers preview live.
// Call: the players are asked to roll. Silent: rolled here at once and shown only to the GM.
var _chk = { diff: 'Normal', mod: 0, spec: '', filter: '', who: null, callId: null, results: {}, silent: false, label: '' };

// The threshold for one character: { pct, note } - pct null when they cannot attempt it. spec is 's:<skill>' or 'a:<attribute>'.
function _checkPct(ent, spec, diff, mod) {
  const mult = EXPLORE_DIFFICULTY[diff] || 1, attrs = ent.attrs || {}, key = spec.slice(2);
  const clamp = n => Math.max(1, Math.min(100, Math.round(n) + (Math.round(mod) || 0)));
  if (spec.startsWith('a:')) return { pct: clamp((attrs[key] || 0) * 5 * mult), note: `${Math.round((attrs[key] || 0) * 10) / 10} x 5` };
  const s = SKILLS.find(x => x.name === key);
  if (!s) return { pct: null, note: 'unknown' };
  const p = (ent.skills || {})[s.name] || 0;
  if (p > 0) return { pct: clamp(calcSkillSuccess(s, attrs, p) * mult), note: 'trained' };
  const ok = s.untrained != null ? !!s.untrained : UNTRAINED_OK.includes(s.name);
  // Education that cannot normally be tried untrained is still rolled, from 0 (a GM modifier or magic can lift it).
  if (!ok) return { pct: clamp(0), note: 'no training' };
  const perPoint = (s.successAttrs || []).reduce((t, k) => t + (attrs[k] || 0), 0);
  return { pct: clamp(Math.round(perPoint * 0.5) * mult), note: 'untrained' };
}
// Out-of-combat checks: only a 01 always succeeds (every target is at least 1%); combat and saves keep 01-05.
const CHECK_CRIT_MAX = 1;
function _checkPassed(n, pct, critMax = CHECK_CRIT_MAX) { return n <= critMax || (n < 96 && n <= pct); }
function _checkLabel(spec) { return spec.startsWith('a:') ? (ATTRIBUTES.find(a => a.key === spec.slice(2)) || {}).label || spec.slice(2) : spec.slice(2); }
function _checkToks() {
  const seen = new Set();
  return Object.values(mapTokens || {}).filter(t => (t.entity_type === 'character' || t.entity_type === 'creature') && !getConditions(t.id).has('dead'))
    .map(t => ({ t, ref: _refForToken(t), key: t.entity_type === 'character' ? t.entity_id : t.id, pc: t.entity_type === 'character' }))
    .filter(x => !seen.has(x.key) && seen.add(x.key))
    .sort((a, b) => (b.pc - a.pc) || String(a.t.label).localeCompare(String(b.t.label)));
}

async function gmOpenCheck() {
  if (!isGM()) return;
  const toks = _checkToks();
  for (const x of toks) if (x.pc && typeof ensureEntityLoaded === 'function') { try { await ensureEntityLoaded(x.ref); } catch (e) {} }
  if (!_chk.who) _chk.who = new Set(toks.filter(x => x.pc).map(x => x.key));
  document.getElementById('gm-check-modal')?.remove();
  const o = document.createElement('div');
  o.id = 'gm-check-modal';
  o.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,0.65);z-index:3350;display:flex;align-items:center;justify-content:center;';
  o.onclick = e => { if (e.target === o) o.remove(); };
  const inp = 'background:var(--bg3);color:var(--text);border:1px solid var(--border);border-radius:3px;padding:4px 8px;font-family:var(--ui-font);';
  o.innerHTML = `<div style="background:var(--bg2);border:1px solid var(--gold);border-radius:8px;padding:14px 18px;width:900px;max-width:96vw;max-height:92vh;display:flex;flex-direction:column;gap:8px;font-family:var(--ui-font);color:var(--text);">
    <div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap;">
      <div style="font-size:1.05rem;font-weight:bold;color:var(--gold);flex:1;">🎲 Check</div>
      <span id="gmc-diff" style="display:inline-flex;gap:4px;"></span>
      <label style="font-size:0.8rem;" title="Added to every threshold: + makes it easier, - harder">Modifier <input type="number" id="gmc-mod" step="5" value="${_chk.mod}" style="${inp}width:70px;"></label>
      <button class="at-btn" id="gmc-close">Close</button>
    </div>
    <div style="display:flex;gap:12px;min-height:0;flex:1;flex-wrap:wrap;overflow:auto;">
      <div style="flex:3;min-width:320px;display:flex;flex-direction:column;gap:6px;min-height:260px;">
        <input type="text" id="gmc-filter" placeholder="Filter educations and attributes…" value="${_paEsc(_chk.filter)}" style="${inp}">
        <div id="gmc-picks" style="overflow-y:auto;max-height:58vh;padding-right:4px;"></div>
      </div>
      <div style="flex:2;min-width:260px;overflow-y:auto;max-height:64vh;"><div id="gmc-who"></div></div>
    </div>
    <div style="display:flex;gap:8px;justify-content:flex-end;align-items:center;flex-wrap:wrap;">
      <span id="gmc-chosen" style="flex:1;font-size:0.85rem;color:var(--gold2);"></span>
      <button class="at-btn" id="gmc-silent" title="Rolled now; only you see the result. Nothing goes to the players or the Journal.">🤫 Silent roll</button>
      <button class="at-btn primary" id="gmc-call" title="The players are asked to roll; the results show here and in the Journal">📣 Call for roll</button>
    </div>
  </div>`;
  document.body.appendChild(o);
  o.querySelector('#gmc-close').onclick = () => o.remove();
  o.querySelector('#gmc-mod').oninput = e => { _chk.mod = parseInt(e.target.value, 10) || 0; _checkRenderWho(); };
  o.querySelector('#gmc-filter').oninput = e => { _chk.filter = e.target.value; _checkRenderPicks(); };
  o.querySelector('#gmc-silent').onclick = () => _checkRun(true);
  o.querySelector('#gmc-call').onclick = () => _checkRun(false);
  o.firstElementChild.addEventListener('click', e => {
    const b = e.target.closest('[data-gmc]');
    if (!b) return;
    if (b.dataset.gmc === 'diff') { _chk.diff = b.dataset.v; _checkRenderDiff(); _checkRenderWho(); }
    else if (b.dataset.gmc === 'pick') { _chk.spec = b.dataset.v; _chk.results = {}; _chk.callId = null; _checkRenderPicks(); _checkRenderWho(); }
    else if (b.dataset.gmc === 'force') _checkRollNow(b.dataset.v);
  });
  o.firstElementChild.addEventListener('change', e => {
    const c = e.target.closest('input.gmc-char');
    if (!c) return;
    if (c.checked) _chk.who.add(c.value); else _chk.who.delete(c.value);
    _checkRenderWho();
  });
  _checkRenderDiff(); _checkRenderPicks(); _checkRenderWho();
}
function _checkRenderDiff() {
  const el = document.getElementById('gmc-diff');
  if (el) el.innerHTML = Object.keys(EXPLORE_DIFFICULTY).map(d => `<button class="at-btn${d === _chk.diff ? ' primary' : ''}" data-gmc="diff" data-v="${d}">${d}</button>`).join('');
}
function _checkRenderPicks() {
  const el = document.getElementById('gmc-picks');
  if (!el) return;
  const f = _chk.filter.trim().toLowerCase();
  const group = (title, items) => {
    const shown = items.filter(([, label]) => !f || label.toLowerCase().includes(f) || title.toLowerCase().includes(f));
    if (!shown.length) return '';
    return `<div style="font-size:0.74rem;font-weight:bold;text-transform:uppercase;letter-spacing:0.1em;color:var(--gold2);margin:9px 0 4px;">${_paEsc(title)}</div>
      <div style="display:flex;flex-wrap:wrap;gap:4px;">${shown.map(([v, label]) => `<button class="at-btn${v === _chk.spec ? ' primary' : ''}" style="padding:2px 8px;font-size:0.76rem;" data-gmc="pick" data-v="${_paEsc(v)}">${_paEsc(label)}</button>`).join('')}</div>`;
  };
  const attrs = [['physical', 'Physical'], ['movement', 'Movement'], ['cognitive', 'Cognitive'], ['senses', 'Senses']]
    .map(([g, title]) => group(title + ' attributes', ATTRIBUTES.filter(a => a.group === g).map(a => ['a:' + a.key, a.label]))).join('');
  const types = [...new Set(SKILLS.map(s => s.type))].sort();
  const skills = types.map(t => group(t + ' education', SKILLS.filter(s => s.type === t).map(s => ['s:' + s.name, s.name]).sort((a, b) => a[1].localeCompare(b[1])))).join('');
  el.innerHTML = attrs + skills || '<div style="color:var(--text-dim);font-style:italic;">Nothing matches.</div>';
}
function _checkRenderWho() {
  const el = document.getElementById('gmc-who');
  if (!el) return;
  const chosen = document.getElementById('gmc-chosen');
  if (chosen) chosen.textContent = _chk.spec ? `${_checkLabel(_chk.spec)} · ${_chk.diff}${_chk.mod ? ' · ' + (_chk.mod > 0 ? '+' : '') + _chk.mod : ''}` : 'Pick an education or attribute.';
  const row = x => {
    const ent = getEntity(x.ref), on = _chk.who.has(x.key);
    const p = ent && _chk.spec ? _checkPct(ent, _chk.spec, _chk.diff, _chk.mod) : null;
    const num = !p ? '' : p.pct == null ? `<span style="color:#e05555;">${p.note}</span>` : `<b style="color:var(--gold2);">${p.pct}%</b> <span style="color:var(--text-dim);font-size:0.7rem;">${_paEsc(p.note)}</span>`;
    const r = _chk.results[x.key];
    const res = !r ? '' : r.waiting ? `<div style="font-size:0.78rem;color:var(--text-dim);margin-left:24px;">waiting for the roll… <button class="at-btn" style="padding:0 8px;font-size:0.72rem;" data-gmc="force" data-v="${_paEsc(x.key)}">Roll it for them</button></div>`
      : `<div style="font-size:0.8rem;margin-left:24px;color:${r.ok ? '#5adf7a' : '#ff6a5a'};">${r.roll == null ? 'cannot attempt it' : `rolled ${r.roll} against ${r.pct}%`}: <b>${r.ok ? 'passed' : 'failed'}</b>${r.silent ? ' 🤫' : ''}</div>`;
    return `<label style="display:flex;align-items:center;gap:8px;padding:2px 0;font-size:0.85rem;cursor:pointer;"><input type="checkbox" class="gmc-char" value="${_paEsc(x.key)}"${on ? ' checked' : ''}><span style="flex:1;">${_paEsc(x.t.label || '?')}</span><span>${num}</span></label>${res}`;
  };
  const toks = _checkToks(), pcs = toks.filter(x => x.pc), mons = toks.filter(x => !x.pc);
  const head = t => `<div style="font-size:0.74rem;font-weight:bold;text-transform:uppercase;letter-spacing:0.1em;color:var(--gold2);margin:4px 0;">${t}</div>`;
  el.innerHTML = head('Characters') + (pcs.map(row).join('') || '<div style="color:var(--text-dim);font-style:italic;">No characters on the map.</div>')
    + (mons.length ? head('Monsters') + mons.map(row).join('') : '');
}
// Roll one right here (silent checks, monsters, and a player who is away).
function _checkRollNow(key) {
  const x = _checkToks().find(y => y.key === key), ent = x && getEntity(x.ref);
  if (!ent || !_chk.spec) return;
  const prev = _chk.results[key];
  const pct = prev && prev.pct != null ? prev.pct : _checkPct(ent, _chk.spec, _chk.diff, _chk.mod).pct;
  const roll = pct == null ? null : 1 + Math.floor(Math.random() * 100);
  const ok = roll != null && _checkPassed(roll, pct);
  _chk.results[key] = { roll, pct, ok, silent: _chk.silent };
  if (!_chk.silent) logCombat(`${ent.name} ${ok ? 'succeeds at' : 'fails'} a ${_chk.label} check${pct == null ? ' (cannot attempt it)' : ` (${pct}%, rolled ${roll})`}.`, ok ? 'good' : 'bad');
  _checkRenderWho();
}
function _checkRun(silent) {
  if (!_chk.spec) { showToast('Pick an education or attribute first.', 'warn'); return; }
  const picked = _checkToks().filter(x => _chk.who.has(x.key) && getEntity(x.ref));
  if (!picked.length) { showToast('Tick at least one to roll.', 'warn'); return; }
  _chk.silent = silent;
  _chk.label = _checkLabel(_chk.spec);
  _chk.results = {};
  _chk.callId = silent ? null : 'k' + Date.now();
  if (silent) { picked.forEach(x => _checkRollNow(x.key)); return; }
  const targets = {};
  logCombat(`The GM calls for a ${_chk.label} check (${_chk.diff}).`, 'info');
  for (const x of picked) {
    const p = _checkPct(getEntity(x.ref), _chk.spec, _chk.diff, _chk.mod);
    if (x.pc && p.pct != null) { targets[x.key] = p.pct; _chk.results[x.key] = { waiting: true, pct: p.pct }; }
    else _checkRollNow(x.key); // monsters, and anyone who cannot attempt it
  }
  const charIds = Object.keys(targets);
  const stat = _chk.spec.startsWith('a:');
  if (charIds.length) mapChannel?.send({ type: 'broadcast', event: 'call-for-roll', payload: {
    skill: stat ? '' : _chk.spec.slice(2), stat: stat ? _chk.spec.slice(2) : '', level: _chk.diff, charIds, targets, callId: _chk.callId } });
  _checkRenderWho();
}
// A player's called roll came back.
function _checkRollResult(r) {
  if (!r || !_chk.callId || r.callId !== _chk.callId || !_chk.results[r.charId]) return;
  _chk.results[r.charId] = { roll: r.roll, pct: r.pct, ok: r.ok };
  if (document.getElementById('gm-check-modal')) _checkRenderWho();
  else showToast(`${r.name || 'A character'} ${r.ok ? 'passed' : 'failed'} the ${_chk.label} check.`, r.ok ? 'good' : 'warn');
}

// A player's side of the GM's call for a roll: a small prompt with a Roll button for their own character.
// extra (optional): { stat: attribute key to roll instead of a skill, charIds: only these characters are asked,
// callId: results are sent back to the GM under this id }.
function _showCallForRoll(skill, level, extra) {
  if (isGM() || !currentCharacterId) return;
  if (extra && extra.charIds && !extra.charIds.includes(currentCharacterId)) return;
  const ref = 'char::' + currentCharacterId;
  const statDef = extra && extra.stat ? ATTRIBUTES.find(a => a.key === extra.stat) : null;
  if (statDef) skill = statDef.label;
  const report = extra && extra.callId ? (r => _reportCallRoll(extra.callId, ref, r)) : null;
  document.getElementById('cfr-modal')?.remove();
  const o = document.createElement('div');
  o.id = 'cfr-modal';
  o.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,0.55);z-index:10050;display:flex;align-items:center;justify-content:center;';
  o.innerHTML = `<div style="background:var(--bg2);border:1px solid var(--gold);border-radius:8px;padding:18px 22px;max-width:340px;text-align:center;">
      <div style="font-size:1.6rem;">📣</div>
      <div style="margin:6px 0 4px;color:var(--text);">The GM calls for a <b>${_paEsc(skill)}</b> check</div>
      <div style="font-size:0.75rem;color:var(--text-dim);margin-bottom:12px;">Difficulty: ${_paEsc(level)}</div>
      <button class="at-btn primary" id="cfr-roll">Roll</button>
      <button class="at-btn" id="cfr-no" style="margin-left:6px;">Not now</button></div>`;
  document.body.appendChild(o);
  o.querySelector('#cfr-no').onclick = () => o.remove();
  o.querySelector('#cfr-roll').onclick = () => {
    o.remove();
    const pct = extra && extra.targets ? extra.targets[currentCharacterId] : null;
    if (pct != null) { _calledRoll(ref, skill, level, pct, report); return; } // the GM's number (modifier included)
    if (EXPLORE_DIFFICULTY[level]) _exploreDifficulty = level;
    const crit = extra && extra.callId ? 5 : CHECK_CRIT_MAX; // a call without the GM's numbers is a trap save
    if (statDef) _exploreRollStat(ref, statDef, report, crit); else _exploreRollCheck(ref, skill, report, crit);
  };
}

function _calledRoll(ref, label, level, pct, onResult) {
  const ent = getEntity(ref);
  if (!ent) return;
  openRoller({
    label: `${label} check - ${ent.name}`,
    target: pct,
    critMax: CHECK_CRIT_MAX,
    targetLabel: `${level}  or less`,
    onComplete: async (n) => {
      const ok = _checkPassed(n, pct);
      logCombat(`${ent.name} ${ok ? 'succeeds at' : 'fails'} a ${label} check (${level}, ${pct}%).`, ok ? 'good' : 'bad');
      if (onResult) onResult({ label, pct, roll: n, ok });
    },
  });
}

// Tell the GM how a called roll went.
function _reportCallRoll(callId, ref, r) {
  const ent = getEntity(ref);
  if (!ent || typeof mapChannel === 'undefined' || !mapChannel) return;
  mapChannel.send({ type: 'broadcast', event: 'roll-result', payload: Object.assign({ callId, charId: ent.id, name: ent.name }, r) });
}

// A check against a final stat: stat x 5 as a percentage (a 12 is 60%), scaled by the difficulty.
function _exploreRollStat(id, statDef, onResult, critMax = CHECK_CRIT_MAX) {
  const ent = getEntity(id);
  if (!ent) return;
  const mult = EXPLORE_DIFFICULTY[_exploreDifficulty] || 1;
  const pct = Math.max(1, Math.min(100, Math.round((ent.attrs?.[statDef.key] || 0) * 5 * mult)));
  _dlgReopenId = id;
  openRoller({
    label: `${statDef.label} check - ${ent.name}`,
    target: pct,
    critMax,
    targetLabel: `${_exploreDifficulty}, ${statDef.label} x 5  or less`,
    onComplete: async (n) => {
      const ok = _checkPassed(n, pct, critMax);
      logCombat(`${ent.name} ${ok ? 'succeeds at' : 'fails'} a ${statDef.label} check (${_exploreDifficulty}, ${pct}%).`, ok ? 'good' : 'bad');
      if (onResult) onResult({ label: statDef.label, pct, roll: n, ok });
    },
  });
}

function _exploreRollCheck(id, skillName, onResult, critMax = CHECK_CRIT_MAX) {
  const ent = getEntity(id);
  if (!ent) return;
  const chk = _exploreChecks(ent).find(c => c.name === skillName);
  if (!chk) {
    showToast('That check is not available.', 'warn');
    if (onResult) onResult({ label: skillName, pct: 0, roll: null, ok: false }); // no way to attempt it counts as a miss
    return;
  }
  _dlgReopenId = id; // come back to Explore once the roll closes
  openRoller({
    label: `${chk.name} check - ${ent.name}`,
    target: chk.pct,
    critMax,
    targetLabel: `${_exploreDifficulty}${chk.trained ? '' : ', untrained (half)'}  or less`,
    onComplete: async (n) => {
      const ok = _checkPassed(n, chk.pct, critMax);
      logCombat(`${ent.name} ${ok ? 'succeeds at' : 'fails'} a ${chk.name} check (${_exploreDifficulty}, ${chk.pct}%).`, ok ? 'good' : 'bad');
      if (onResult) onResult({ label: chk.name, pct: chk.pct, roll: n, ok });
    },
  });
}

function atOpenExploreDialog(ref) {
  if (_frozenBlock()) return;
  _dlgCombatantId = ref;
  _actExploreId = ref;
  _paShowActions();
}

function _exploreRender(body) {
  const id  = _dlgCombatantId;
  const ent = getEntity(id);
  if (!ent) { atCloseModal(); return; }
  const c = atCombatants.find(x => x.id === id);
  if (c && !c.slots) c.slots = _newSlots();
  const conds = ent.conditions || new Set();

  // Stance
  const cur = c?.slots?.full?.label;
  const stanceChips = EXPLORE_STANCES.map(s => {
    const lit = cur === s.label;
    const noMelee = s.label === 'Sentinel' && !_hasMeleeCapability(ent);
    const disabled = !c || noMelee;
    return _dlgChip({
      label: s.label, lit, disabled,
      title: !c ? 'Not on the map yet' : noMelee ? 'Needs a melee weapon or a free hand' : s.title,
      data: lit ? { dact: 'xoff' } : (s.label === 'Vigilant' ? { dact: 'xaim' } : { dact: 'xset', label: s.label }),
    });
  }).join('');
  const stanceHtml = _dlgSection('🧭 Stance - stays until you change it', stanceChips, false);

  // Spells (same states as the combat dialog: cast / release / maintaining)
  let spellHtml = '';
  if (typeof SPELLS !== 'undefined' && typeof _knownSpellsFor === 'function' && _knownSpellsFor(ent).length) {
    const maintaining = typeof _maintainedSpellInfo === 'function' ? _maintainedSpellInfo(id) : null;
    const inWindup = typeof cur === 'string' && cur.startsWith('Casting: ');
    let chip;
    if (maintaining) {
      chip = _dlgChip({ label: `🔮 ${maintaining.spell.name}`, sub: `active · ${_maintainedQuintCost(maintaining)}q/rd`, lit: true,
        title: 'Click to stop maintaining this spell', data: { dact: 'xstop' } });
    } else if (inWindup) {
      const spellName = cur.slice('Casting: '.length);
      const spell = SPELLS.find(s => s.name === spellName);
      const pct = spell && typeof _castOdds === 'function' ? _castOdds(ent, spell, 1) : null;
      chip = _dlgChip({ label: `✨ Release: ${spellName}`, sub: pct != null ? `${pct}%` : 'forming', lit: true,
          title: 'Release the spell and roll', data: { dact: 'xrelease', spellName } })
        + _dlgChip({ label: '✕ Cancel', sub: 'abort', title: 'Abandon the casting - no roll, no cost', data: { dact: 'xoff' } });
    } else {
      chip = _dlgChip({ label: '🔮 Cast a Spell', disabled: !c, title: c ? 'Choose from spells you know' : 'Not on the map yet',
        data: { dact: 'xcast' } });
    }
    spellHtml = _dlgSection('✨ Spells - non-combat, best odds (no rush)', chip, false);
  }

  // Checks: skill rolls, scaled by the GM's difficulty setting
  const chkSelStyle = "font-size:0.78rem;background:var(--bg3);color:var(--text);border:1px solid var(--border);border-radius:3px;padding:4px 6px;font-family:var(--ui-font);";
  const checks = _exploreChecks(ent);
  const diffChips = isGM()
    ? Object.keys(EXPLORE_DIFFICULTY).map(k => _dlgChip({
        label: k, sub: `x${EXPLORE_DIFFICULTY[k]}`, lit: _exploreDifficulty === k,
        title: k === 'Easy' ? 'Doubles everyone\'s odds' : k === 'Difficult' ? 'Halves everyone\'s odds' : 'Normal odds',
        data: { dact: 'xdiff', level: k },
      })).join('')
    : `<span style="font-size:0.78rem;color:var(--gold2);">Difficulty: ${_paEsc(_exploreDifficulty)} (set by the GM)</span>`;
  const optFor = c => `<option value="${_paEsc(c.name)}"${c.name === _exploreSkillSel ? ' selected' : ''}>${_paEsc(c.name)} - ${c.pct}%</option>`;
  const trainedOpts = checks.filter(c => c.trained).map(optFor).join('');
  const untrainedOpts = checks.filter(c => !c.trained).map(optFor).join('');
  const has = n => checks.some(c => c.name === n);
  const quick = (label, skill, title) => has(skill)
    ? _dlgChip({ label, sub: checks.find(c => c.name === skill).pct + '%', title, data: { dact: 'xroll', skill } }) : '';
  // The GM calls and rolls checks from the Check dialog; here only the difficulty of the players' own rolls remains.
  const gmCheckHtml = `<div style="margin-top:12px;">
      <div style="font-size:0.66rem;text-transform:uppercase;letter-spacing:0.1em;color:var(--text-dim);margin-bottom:5px;">🎲 Checks</div>
      <button class="at-btn primary" data-dact="xgmcheck" title="Call for a check, or roll one silently">🎲 Check…</button>
      <div style="font-size:0.72rem;color:var(--text-dim);margin:8px 0 4px;">Difficulty of the players' own rolls:</div>
      <div style="display:flex;flex-wrap:wrap;gap:5px;align-items:center;">${diffChips}</div></div>`;
  const checkHtml = isGM() ? gmCheckHtml : `<div style="margin-top:12px;">
      <div style="font-size:0.66rem;text-transform:uppercase;letter-spacing:0.1em;color:var(--text-dim);margin-bottom:5px;">🎲 Checks</div>
      <div style="display:flex;flex-wrap:wrap;gap:5px;margin-bottom:6px;align-items:center;">${diffChips}</div>
      <div style="display:flex;flex-wrap:wrap;gap:5px;margin-bottom:6px;">
        ${quick('Notice', 'Perception', 'Perception check')}${quick('Avoid a trap', 'Dodge', 'Dodge check to avoid a trap')}
      </div>
      <div style="display:flex;gap:6px;">
        <select id="xchk-skill" style="${chkSelStyle}flex:1;" data-xchk="1">
          <option value="">- choose a skill -</option>
          ${trainedOpts ? `<optgroup label="Trained">${trainedOpts}</optgroup>` : ''}
          ${untrainedOpts ? `<optgroup label="Untrained (half odds)">${untrainedOpts}</optgroup>` : ''}
        </select>
        <button class="at-btn primary" data-dact="xrollsel">Roll</button>
      </div></div>`;

  // Gear: swap what's in each hand - free, no stow/drop choice out of combat
  const plan = _paBodyPlan(ent.bodyType);
  const isOwn = ent.type === 'char' && ent.id === currentCharacterId;
  const handItems = [...new Set([...(isOwn && typeof getLoadoutItemNames === 'function' ? getLoadoutItemNames() : []),
    ...(ent.loadout || []), ent.held?.right, ent.held?.left].filter(Boolean))];
  const selStyle = 'width:100%;font-size:0.78rem;background:var(--bg3);color:var(--text);border:1px solid var(--border);border-radius:3px;padding:4px 6px;font-family:var(--ui-font);';
  const gearRows = plan.filter(ch => ch.key === 'right' || ch.key === 'left').map(ch => {
    const held = ent.held?.[ch.key] || '';
    const opts = ['', ...handItems].map(n =>
      `<option value="${_paEsc(n)}"${n === held ? ' selected' : ''}>${_paEsc(n) || '- Bare Handed -'}</option>`).join('');
    return `<div style="margin-bottom:6px;"><div style="font-size:0.66rem;color:var(--text-dim);margin-bottom:2px;">${_paEsc(ch.label)}</div>
      <select style="${selStyle}" data-xhand="${ch.key}">${opts}</select></div>`;
  }).join('');
  const gearHtml = gearRows ? `<div style="margin-top:12px;">
      <div style="font-size:0.66rem;text-transform:uppercase;letter-spacing:0.1em;color:var(--text-dim);margin-bottom:5px;">🎒 Gear - swapping is free</div>${gearRows}</div>` : '';

  // Consume: potions and the like carried in the loadout. Taking one is a common downtime action, so it's free
  // and untimed here (the hand/slot cost only applies in combat). Drink = yourself; Give = click someone else.
  let consumeHtml = '';
  if (typeof CONSUMABLES !== 'undefined') {
    const counts = isOwn && typeof getLoadoutItemCounts === 'function' ? getLoadoutItemCounts() : {};
    // Like the action dialog: only what's actually in a hand (swap it in under Gear first), so this section
    // doesn't fill up with every potion in the pack.
    const mine = [...new Set([ent.held?.right, ent.held?.left].filter(Boolean))]
      .filter(n => CONSUMABLES.some(cn => normalizeWeaponName(cn.name) === normalizeWeaponName(n)));
    if (mine.length) {
      const rows = mine.map(n => {
        const cn = CONSUMABLES.find(x => normalizeWeaponName(x.name) === normalizeWeaponName(n));
        const qty = counts[n] > 1 ? ` x${counts[n]}` : '';
        const tip = cn.description ? ` - ${cn.description}` : '';
        if (cn.blastRadius > 0) return _dlgChip({ label: `💣 Throw ${n}${qty}`, sub: 'pick a spot', disabled: !c,
          title: (!c ? 'Not on the map yet' : `Throw ${n} - click where it should land`) + tip, data: { dact: 'xthrow', item: n } });
        return _dlgChip({ label: `🧪 Drink ${n}${qty}`, title: `Use ${n} on yourself${tip}`, data: { dact: 'xdrink', item: n } })
             + _dlgChip({ label: '→ Give', sub: 'to someone', title: `Administer ${n} to another character on the map`, data: { dact: 'xgive', item: n } });
      }).join('');
      consumeHtml = _dlgSection('🧪 Consume - held item, free & untimed', rows, false);
    }
  }

  // Grab: seize someone with a free hand (same bare-handed Grab as in combat, no timing). Once holding or
  // held, the follow-ups (escape / takedown / drain blood) are here too.
  const freeHand = ['right', 'left'].some(s => !ent.held?.[s]);
  let gchips = _dlgChip({
    label: '🤚 Grab', sub: 'pick a target', disabled: !c || !freeHand,
    title: !c ? 'Not on the map yet' : !freeHand ? 'Needs a free hand' : 'Seize another token - click who to grab',
    data: { dact: 'xgrab' },
  });
  gchips += _dlgChip({
    label: '🎒 Loot', sub: 'a body', disabled: !c || !freeHand,
    title: !c ? 'Not on the map yet' : !freeHand ? 'Needs a free hand' : 'Search a dead, unconscious or paralyzed body next to you and take what you want (it goes in your pack)',
    data: { dact: 'xloot' },
  });
  if (conds.has('held'))
    gchips += _dlgChip({ label: 'Escape', sub: 'contest', title: 'Opposed Power + Coordination roll to break free', data: { dact: 'xescape' } });
  if (conds.has('webbed')) {
    const wt = typeof _recoverTarget === 'function' && ent && ent.tokenId ? _recoverTarget(ent, ent.tokenId, 'webbed') : null;
    gchips += _dlgChip({ label: 'Break Free', sub: wt ? `${wt.pct}%` : 'save', iconHtml: _condIco('webbed'),
      title: 'Struggle against the web: a percentile save, a little easier each round', data: { dact: 'xbreakfree' } });
  }
  if (conds.has('holding')) {
    gchips += _dlgChip({ label: 'Takedown', sub: 'contest', title: 'Opposed roll to wrestle the held target Prone', data: { dact: 'xtakedown' } });
    const dr = typeof _drainBloodRow === 'function' ? _drainBloodRow(ent) : null;
    if (dr) gchips += _dlgChip({ label: 'Drain Blood', sub: `up to ${dr.drainsBlood}`, iconHtml: _condIco('bleeding'),
      title: 'Feed on the held target', data: { dact: 'xdrainblood' } });
  }
  const grabHtml = _dlgSection('🤚 Grab', gchips, false);

  const blockers = ['dead', 'unconscious', 'paralyzed'].filter(k => conds.has(k));
  const banner = blockers.length
    ? `<div style="background:rgba(224,85,85,0.12);border:1px solid #e05555;border-radius:4px;padding:5px 8px;font-size:0.75rem;color:#e05555;margin-bottom:8px;">${_paEsc(ent.name)} is ${blockers.join(', ')} - actions recorded anyway; the table decides.</div>` : '';

  body.innerHTML = `
    <h3 style="margin:0 0 2px;">${_paEsc(ent.name)} - Explore</h3>
    <div style="font-size:0.72rem;color:var(--text-dim);margin-bottom:8px;">Out of combat: free and untimed.</div>
    ${banner}<div style="margin-bottom:8px;">${exDoneButtonHtml(id)}</div>${spellHtml}${stanceHtml}${c ? _enchantSectionHtml(ent, 'xenchact', false) : ''}${checkHtml}${grabHtml}${_exploreRestHtml(ent)}${gearHtml}${consumeHtml}
    <div style="display:flex;gap:8px;justify-content:flex-end;margin-top:14px;">
      <button class="at-btn" data-dact="close">Close</button>
    </div>`;
  body.dataset.mode = 'explore';
  body.onclick = _exploreClick;
  body.onchange = _exploreChange;
}

async function _exploreClick(e) {
  if (_frozenBlock()) return;
  const t = e.target.closest('[data-dact]');
  if (!t) return;
  const d = t.dataset, id = _dlgCombatantId;
  const body = document.getElementById('at-dialog-body');
  try {
    switch (d.dact) {
      case 'xset':
        if (d.label === 'Hide' && !_hideCheck(id)) { _exploreRender(body); break; }
        await atSetSlot(id, 'full', d.label, 99, true); // lock-on stance, free
        _exploreRender(body);
        break;
      case 'xoff':
        atClearSlot(id, 'full');
        _exploreRender(body);
        break;
      case 'xaim':
        atCloseModal();
        enterVigilantAimMode(id, false); // false: don't end anyone's turn
        break;
      case 'xcast':
        _openSpellPickerModal(id); // picks, then comes back here (see _openSpellPickerModal)
        break;
      case 'xstop':
        await atStopMaintaining(id);
        _exploreRender(body);
        break;
      case 'xrelease':
        await atCompleteCast(id, d.spellname); // may enter map targeting and close the dialog itself
        break;
      case 'xenchact':
        await atActivateEnchant(id, d.item); // like a released spell: may enter map targeting and close the dialog
        break;
      case 'xdiff':
        if (!isGM()) break;
        _exploreDifficulty = d.level;
        if (typeof mapChannel !== 'undefined' && mapChannel) mapChannel.send({ type: 'broadcast', event: 'explore-difficulty', payload: { level: d.level } });
        _exploreRender(body);
        break;
      case 'xroll':
        atCloseModal();
        _exploreRollCheck(id, d.skill);
        break;
      case 'xdrink': {
        const cn = CONSUMABLES.find(x => normalizeWeaponName(x.name) === normalizeWeaponName(d.item));
        const tok = typeof _entityToken === 'function' ? _entityToken(id) : null;
        if (!cn) { showToast('Unknown consumable.', 'error'); break; }
        if (!tok) { showToast('Not on the map - nothing to administer to.', 'warn'); break; }
        await applyConsumable(cn, tok, d.item, id); // restores, clears conditions, uses the item up, logs it
        _exploreRender(body);
        break;
      }
      case 'xloot':
        atCloseModal();
        _dlgReopenId = id; // back to Explore once the loot dialog closes (see lootClose)
        showToast('Click the body to loot.');
        enterAttackMode(id, 'Bare Handed', 'Loot', false, 0);
        break;
      case 'xthrow':
        atCloseModal(); // Explore reopens itself once the throw has resolved (see _resolveGrenadeThrow)
        showToast(`Click where to throw the ${d.item}.`);
        enterAttackMode(id, d.item, 'Throw Grenade', true, 0);
        break;
      case 'xgive':
        atCloseModal(); // Explore reopens itself once it's administered (see attackTokenClick's Consume branch)
        showToast(`Click who should receive the ${d.item}.`);
        enterAttackMode(id, d.item, 'Consume', false, 5);
        break;
      case 'xgrab':
        _dlgReopenId = id; // back to Explore once the grab resolves
        atCloseModal();
        showToast('Click who to grab.');
        enterAttackMode(id, 'Bare Handed', 'Grab', false, 0);
        break;
      case 'xescape':
        _dlgReopenId = id; atCloseModal(); await atResolveEscape(id);
        break;
      case 'xbreakfree':
        _dlgReopenId = id; atCloseModal(); await atResolveRecovery(id, 'webbed', false);
        break;
      case 'xtakedown':
        _dlgReopenId = id; atCloseModal(); await atResolveTakedown(id);
        break;
      case 'xdrainblood':
        _dlgReopenId = id; atCloseModal(); await atResolveDrainBlood(id);
        break;
      case 'xrest':
        await _exploreRest(id, 0);
        _exploreRender(body);
        break;
      case 'xdays':
        if (!isGM()) break;
        _recupDays = Math.max(1, Math.min(60, _recupDays + parseInt(d.delta, 10)));
        _exploreRender(body);
        break;
      case 'xrestlong':
        if (!isGM()) break;
        await _exploreRest(id, _recupDays);
        _exploreRender(body);
        break;
      case 'xrestparty':
        if (!isGM()) break;
        for (const c of atCombatants) {
          const e = getEntity(c.id);
          if (e && e.type === 'char') await _exploreRest(c.id, _recupDays);
        }
        showToast(`The party recuperates for ${_recupDays} day${_recupDays === 1 ? '' : 's'}.`);
        _exploreRender(body);
        break;
      case 'xgmcheck': {
        if (!isGM()) break;
        atCloseModal();
        _chk.who = new Set([String(id).split('::')[1]]); _chk.results = {}; _chk.callId = null; // start with the one being looked at
        gmOpenCheck();
        break;
      }
      case 'xrollsel': {
        const v = document.getElementById('xchk-skill')?.value;
        if (!v) { showToast('Choose a skill first.'); break; }
        atCloseModal();
        _exploreRollCheck(id, v);
        break;
      }
      case 'close':
        atCloseModal();
        break;
    }
  } catch (err) {
    console.error('explore:', err);
    const note = document.createElement('div');
    note.style.cssText = 'background:rgba(224,85,85,0.15);border:1px solid #e05555;border-radius:4px;padding:5px 8px;font-size:0.72rem;color:#e05555;margin-top:8px;';
    note.textContent = 'Action failed: ' + (err?.message || err);
    body?.appendChild(note);
  }
}

async function _exploreChange(e) {
  if (_frozenBlock()) return;
  if (e.target.closest('[data-xchk]')) { _exploreSkillSel = e.target.value; return; }
  const sel = e.target.closest('[data-xhand]');
  if (!sel) return;
  const side = sel.dataset.xhand, value = sel.value;
  const id = _dlgCombatantId;
  const ent = getEntity(id);
  if (!ent) return;
  if ((value || '') === (ent.held?.[side] || '')) return;
  const isOwn = ent.type === 'char' && ent.id === currentCharacterId;
  try {
    if (isOwn && document.getElementById('ps-hand-' + side)) await _playSetHand(side, value);
    else await _acSetHand(ent.type, ent.id, side, value);
  } catch (err) { console.error('explore gear:', err); showToast('Could not change item.', 'error'); }
  _exploreRender(document.getElementById('at-dialog-body'));
}

async function _dlgClick(e) {
  const t = e.target.closest('[data-dact]');
  if (!t) return;
  const d = t.dataset;
  const id = _dlgCombatantId;
  const body = document.getElementById('at-dialog-body');
  try {
    await _dlgAct(d, id, body);
  } catch (err) {
    console.error('action dialog:', err);
    // Surface the failure instead of dying silently — spec: manage, don't hide
    const note = document.createElement('div');
    note.style.cssText = 'background:rgba(224,85,85,0.15);border:1px solid #e05555;border-radius:4px;padding:5px 8px;font-size:0.72rem;color:#e05555;margin-top:8px;';
    note.textContent = 'Action failed: ' + (err?.message || err);
    body?.appendChild(note);
  }
}

async function _dlgAct(d, id, body) {
  const turnWhy = d.dact !== 'close' && _myTurnRefusal(id);
  if (turnWhy) { showToast(turnWhy, 'warn'); _paRenderActions(); return; }
  switch (d.dact) {
    case 'set': {
      if (d.label === 'Hide' && !_hideCheck(id)) { _dlgRender(body); break; }
      // Sentinel/Evade/Go Prone/Load end the round outright — see
      // _isRoundEndingLabel. Evade additionally cancels an in-progress cast
      // (windup or maintained), so it gets its own confirm wording and a
      // cancel step first, per the design discussion.
      const endsRound = _isRoundEndingLabel(d.label);
      let castInfo = null;
      if (endsRound) {
        let msg = 'Selecting this action will end your round.';
        if (d.label === 'Evade' && typeof _castInProgressInfo === 'function') {
          castInfo = _castInProgressInfo(id);
          if (castInfo) msg = `Selecting this action will cancel the spell casting (${castInfo.spell.name}).`;
        }
        const ok = await styledConfirm(msg);
        if (!ok) { _dlgRender(body); break; }
        if (castInfo) await _cancelCastInProgress(id, castInfo);
      }
      // Force locksAll for these regardless of the chip's own `locks` data —
      // Load in particular is normally a channel-only (non-locking) action;
      // ending the round means it commits the whole turn like the others.
      await atSetSlot(id, d.slot, d.label, +d.dur, endsRound || d.locks === '1');
      if (endsRound) { atCloseModal(); atAcceptAction(id); }
      else _dlgRender(body);
      break;
    }
    case 'off':
      atClearSlot(id, d.slot);
      _dlgRender(body);
      break;
    case 'ammo-cycle':
      _ammoCycle(id, d.item);
      _dlgRender(body);
      break;
    case 'attack': {
      if (!isGM() && d.action !== 'Loot' && d.action !== 'Consume' && _attackedThisRound(id, d.slot)) {
        showToast('You already attacked with that this round.', 'warn'); _dlgRender(body); break;
      }
      // Only a Ranged Attack is in the round-ending list — melee and
      // Consume (both ranged:0) are untouched.
      const endsRound = d.ranged === '1';
      if (endsRound) {
        const ok = await styledConfirm('Selecting this action will end your round.');
        if (!ok) { _dlgRender(body); break; }
      }
      await atSetSlot(id, d.slot, d.label, +d.dur, endsRound);
      _dlgReopenId = id; // reopen once targeting + the roll resolve
      if (endsRound) _dlgRoundEndPendingId = id; // ...or auto-advance instead, see _dlgMaybeReopen
      atCloseModal();
      enterAttackMode(id, d.item, d.action, d.ranged === '1', +d.range, d.aimed === '1',
        +d.hstam > 0 ? { stam: +d.hstam, dmg: +d.hdmg, name: d.hname } : null);
      attackSlot = d.slot;
      break;
    }
    case 'whirl':
      atCloseModal();
      startWhirlwind(id, d.item, d.action, +d.range, d.slot); // the sweep reopens the dialog itself when it ends
      break;
    case 'lootcheck': {
      const why = _lootHandRefusal(id, d.slot);
      if (why) { showToast(why, 'warn'); break; }
      return _dlgAct({ dact: 'attack', slot: d.slot, label: 'Loot', dur: '3', item: 'Bare Handed', action: 'Loot', ranged: '1', range: '0' }, id, body);
    }
    case 'custom': {
      const label  = document.getElementById('dlg-custom-label')?.value.trim();
      const slot   = document.getElementById('dlg-custom-slot')?.value || 'full';
      const rounds = parseInt(document.getElementById('dlg-custom-dur')?.value) || 1;
      if (!label) return;
      await atSetSlot(id, slot, label, rounds * 3, slot === 'full');
      _dlgRender(body);
      break;
    }
    case 'castspell':
      await atCastSpell(id, d.spellname);
      _dlgRender(body);
      break;
    case 'aimtarget': {
      const tTok = typeof _pathFindToken === 'function' ? _pathFindToken(id) : null;
      if (tTok && _targetWeaponRangeFt(tTok) <= 0) {
        showToast('Target needs a ranged weapon in hand.', 'warn');
        _dlgRender(body); break;
      }
      const ok = await styledConfirm('Selecting this action will end your round.');
      if (!ok) { _dlgRender(body); break; }
      atCloseModal();
      enterTargetAimMode(id, true); // true: auto-advance once facing commits
      break;
    }
    case 'aimvigilant': {
      const ok = await styledConfirm('Selecting this action will end your round.');
      if (!ok) { _dlgRender(body); break; }
      atCloseModal();
      enterVigilantAimMode(id, true); // true: auto-advance once facing commits
      break;
    }
    case 'openspellpicker':
      _openSpellPickerModal(id); // opens on top of the still-open dialog; re-renders on pick
      break;
    case 'stopmaintain':
      await atStopMaintaining(id);
      _dlgRender(body);
      break;
    case 'completecast':
      await atCompleteCast(id, d.spellname); // may enter map targeting and close the dialog itself
      break;
    case 'enchact': {
      const ok = await styledConfirm('Activating this item will end your round.');
      if (!ok) { _dlgRender(body); break; }
      await atActivateEnchant(id, d.item); // like a released spell: may enter map targeting and close the dialog
      break;
    }
    case 'escape':
      atCloseModal();
      await atResolveEscape(id); // spends the action only when the roll lands
      break;
    case 'drainblood':
      atCloseModal();
      await atResolveDrainBlood(id);
      break;
    case 'takedown':
      atCloseModal();
      await atResolveTakedown(id); // spends the action only when the roll lands
      break;
    case 'hopup':
      _dlgReopenId = id;
      atCloseModal();
      await atResolveHopUp(id);
      break;
    case 'recover':
      atCloseModal();
      await atResolveRecovery(id, d.key, d.key === 'stunned' || d.key === 'unconscious' || d.key === 'webbed' || d.key === 'diseased'); // manual save roll to shed the condition
      break;
    case 'carry': {
      const depTok = mapTokens[document.getElementById('dlg-carry-target')?.value];
      if (!depTok) { showToast('Pick a token to carry first.'); break; }
      await atSetCarry(id, _tokenCid(depTok), true); _dlgRender(body);
      break;
    }
    case 'mount': {
      const bTok = mapTokens[document.getElementById('dlg-carry-target')?.value];
      if (!bTok) { showToast('Pick a token to mount first.'); break; }
      await atSetCarry(_tokenCid(bTok), id, true); _dlgRender(body);
      break;
    }
    case 'dismount': {
      const selfTok = _pathFindToken(id);
      const link = selfTok && [...getConditions(selfTok.id)].find(cc => cc.startsWith('borneby:'));
      if (link) { await atSetCarry(link.slice('borneby:'.length), id, false); _dlgRender(body); }
      break;
    }
    case 'setdown': {
      const selfTok = _pathFindToken(id);
      if (selfTok) {
        const deps = _dependentTokensOf(selfTok).filter(d =>
          (Array.isArray(d.conditions) ? d.conditions : []).includes('borneby:' + id));
        for (const d of deps) await atSetCarry(id, _tokenCid(d), false);
        _dlgRender(body);
      }
      break;
    }
    case 'end-turn':
      atAcceptAction(id);
      atCloseModal();
      break;
    case 'end-turn-drop':
      atCloseModal();
      atSetDropped(id, true); // also ends the turn when it is theirs; anyone else's turn is left alone
      break;
    case 'close':
      atCloseModal();
      break;
  }
}

// ── Full-body figure ──────────────────────────────────────────────────────────
// Shown in a token's panel. The GM and the character's owner always see it; anyone else only while that
// token is fully visible to them (not a shadow in the dark, not out of sight). A creature with no token on
// the map shows nothing; a character who is simply not on the map (party list) does.
function _figureShown(ent, isOwnSheet) {
  if (isGM() || isOwnSheet) return true;
  if (!ent.tokenId) return ent.type === 'char';
  const el = document.getElementById('token-' + ent.tokenId);
  return !!el && el.style.display !== 'none' && !el.classList.contains('token-shadow');
}
function _paFigureHtml(ent, isOwnSheet) {
  const raw = (isOwnSheet && figureUrl) ? figureUrl : resolveAvatarUrl(ent.figureUrl);
  if (!raw || !_figureShown(ent, isOwnSheet)) return '';
  return `<div class="pa-figure" data-pa="figure" data-name="${_paEsc(ent.name)}" title="Click to enlarge"><img src="${_paEsc(raw)}" alt=""></div>`;
}
function openFigureLightbox(src, name) {
  if (!src) return;
  document.getElementById('figure-lightbox')?.remove();
  const o = document.createElement('div');
  o.id = 'figure-lightbox';
  o.innerHTML = `<img src="${_paEsc(src)}" alt=""><div>${_paEsc(name || '')}</div>`;
  const onKey = ev => { if (ev.key === 'Escape') close(); };
  const close = () => { o.remove(); document.removeEventListener('keydown', onKey); };
  o.onclick = close;
  document.addEventListener('keydown', onKey);
  document.body.appendChild(o);
}
