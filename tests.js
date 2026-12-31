// Grim Toll smoke tests - run by tests.html.
//
// Every test function below is turned into text and evaluated INSIDE the app's frame, so it sees the app's
// own globals (functions, and top-level let/const such as mapTokens or SPELLS) exactly as the app does.
// That means a test must be self-contained: it can use the app's globals and the helper object T, and
// nothing else from this file.
//
// T (defined by TEST_PRELUDE, inside the frame):
//   T.ok(cond, msg)  T.eq(actual, expected, msg)  T.near(actual, expected, tolerance, msg)
//   T.stub('fnName', fn)        replace a global function until the test ends
//   T.stubObj(obj, 'key', fn)   same for a property (e.g. sb.from, Math.random)
//   T.random(v)                 Math.random() returns v
//   T.map()                     a 100 ft x 100 ft map (1000 px, 10 px per foot): 1% = 1 ft
//   T.token(id, x, y, type, entityId, conditions)   adds a token to mapTokens and returns it
//   T.char(id, extra)           adds a character row to the cache, returns its ref ('char::T_<id>')
//   T.row(ref)                  the cached row behind a ref
//   T.geo()                     point-sized tokens, no walls, 5 ft reach; cids resolve to T.token tokens
//   T.senses(byRef)             every entity gets average senses (override per ref)
//   T.fakeWrites()              updateEntity etc. only touch the cache; returns { log:[], toasts:[] }
// Stubs, tokens, cache rows and the globals the helpers touch are all put back after each test.

function TEST_PRELUDE() {
  const stubs = [];
  let saved = null;
  const T = window.__T = {
    ok(cond, msg) { if (!cond) throw new Error(msg || 'expected a true value'); },
    eq(a, b, msg) {
      const ja = JSON.stringify(a), jb = JSON.stringify(b);
      if (ja !== jb) throw new Error((msg ? msg + ': ' : '') + 'got ' + ja + ', expected ' + jb);
    },
    near(a, b, tol, msg) {
      if (!(Math.abs(a - b) <= (tol == null ? 0.01 : tol))) throw new Error((msg ? msg + ': ' : '') + 'got ' + a + ', expected about ' + b);
    },
    stub(name, fn) { stubs.push([window, name, window[name]]); window[name] = fn; },
    stubObj(obj, key, fn) { stubs.push([obj, key, obj[key]]); obj[key] = fn; },
    random(v) { T.stubObj(Math, 'random', () => v); },
    map() { mapImgW = 1000; mapImgH = 1000; mapScalePPF = 10; },
    token(id, x, y, type, entityId, conditions) {
      const t = { id, x_pct: x, y_pct: y, entity_type: type || 'creature', entity_id: entityId || ('E' + id), label: id, conditions: conditions || [] };
      mapTokens[id] = t;
      return t;
    },
    char(id, extra) {
      const rid = 'T_' + id;
      playCharCache[rid] = Object.assign({
        id: rid, name: id, species: Object.keys(RACE_DATA)[0], stats: Object.assign({}, statValues),
        weapons: [], equipment: [], held_items: {}, armor: {},
        damage: { toughness: 0, stamina: 0, blood: 0, quintessence: 0 },
      }, extra || {});
      return 'char::' + rid;
    },
    row(ref) { return _entityCacheRow(ref); },
    // Flat geometry for stance tests: tokens are points (no radius), no walls, 5 ft melee reach, and
    // 'creature::<tokenId>' / 'char::<entityId>' resolve to the tokens added with T.token.
    geo() {
      T.map();
      T.stub('getTokenSize', () => 0);
      T.stub('_sentinelLineOfSight', () => true);
      T.stub('_sentinelMeleeReachFt', () => 5);
      T.stub('_targetWeaponRangeFt', () => 30);
      T.stub('_pathFindToken', cid => {
        const [type, id] = String(cid).split('::');
        return type === 'creature' ? (mapTokens[id] || null) : (Object.values(mapTokens).find(t => t.entity_type === 'character' && t.entity_id === id) || null);
      });
    },
    // Every entity gets these senses unless byRef names one: byRef = { 'creature::m': { Speed: 0 } }.
    senses(byRef) {
      const base = { DayVision: 10, NightVision: 2, Hearing: 50, Smell: 50, Speed: 10, _targetAdj: 1 };
      T.stub('getEntity', ref => ({ ref, name: ref, attrs: Object.assign({}, base, (byRef || {})[ref] || {}), armorNoise: 0, noiseMult: 1 }));
    },
    fakeWrites() {
      const rec = { log: [], toasts: [] };
      T.stub('updateEntity', async (ref, patch) => { const r = _entityCacheRow(ref); if (!r) return false; Object.assign(r, patch); delete r._attrs; return true; });
      T.stub('_syncOwnBuilder', () => {});
      T.stub('refreshUI', () => {});
      T.stub('logCombat', t => rec.log.push(t));
      T.stub('showToast', t => rec.toasts.push(t));
      return rec;
    },
    _begin() {
      saved = { mapTokens, mapImgW, mapImgH, mapScalePPF, known: characterKnownSpells, quick: characterQuickSpells, worn: characterWorn, dark: mapIsDark, combatants: atCombatants };
      mapTokens = {};
    },
    _end() {
      while (stubs.length) { const [o, k, v] = stubs.pop(); o[k] = v; }
      mapTokens = saved.mapTokens; mapImgW = saved.mapImgW; mapImgH = saved.mapImgH; mapScalePPF = saved.mapScalePPF;
      characterKnownSpells = saved.known; characterQuickSpells = saved.quick; characterWorn = saved.worn; mapIsDark = saved.dark; atCombatants = saved.combatants;
      for (const k of Object.keys(playCharCache)) if (k.startsWith('T_')) delete playCharCache[k];
      document.getElementById('loot-modal')?.remove();
      document.querySelectorAll('[id^="token-T_"]').forEach(e => e.remove());
      _lootState = null; _enchantCast = null; _sentinelCheckPending = null; _vigMoveGait = 0; _dlgReopenId = null; _dlgRoundEndPendingId = null;
    },
  };
}

const TESTS = [];
function test(group, name, fn) { TESTS.push({ group, name, fn }); }

// ── Loading & config integrity ───────────────────────────────────────────────
test('App', 'index.html and panels.js load and define the basics', async T => {
  T.ok(/^v\d/.test(VERSION), 'VERSION looks wrong: ' + VERSION);
  for (const f of ['getEntity', 'updateEntity', 'applyDamage', '_dlgRender', '_exploreRender', '_resolveSpellCast', 'attackTokenClick'])
    T.ok(typeof window[f] === 'function', f + ' is missing');
});
test('App', 'default tables have unique names', async T => {
  const dups = arr => arr.filter((n, i) => arr.indexOf(n) !== i);
  T.eq(dups(SPELLS.map(s => s.name)), [], 'duplicate spells');
  T.eq(dups(CONSUMABLES.map(s => s.name)), [], 'duplicate consumables');
  T.eq(dups(EQUIPMENT.map(s => s.name)), [], 'duplicate equipment');
  T.eq(dups(ENCHANTMENTS.map(s => s.name)), [], 'duplicate enchantments');
});
test('App', 'every enchanted item points at a real enchantment, and activated ones at a real spell', async T => {
  for (const it of [...EQUIPMENT, ...ARMOR_PIECES]) if (it.enchant) T.ok(_enchantByName(it.enchant), it.name + ' -> missing enchantment ' + it.enchant);
  for (const e of ENCHANTMENTS) {
    if (e.kind === 'active') T.ok(SPELLS.some(s => s.name === e.spell), e.name + ' -> missing spell ' + e.spell);
    else T.eq(_parseEnchantEffects(e.effects).bad, [], e.name + ' has effects that do not parse');
  }
});

// ── Explosions & knockback ───────────────────────────────────────────────────
test('Blast', 'weight factor: reference body 1x, half weight 2x, capped for tiny bodies', async T => {
  T.near(_weightFactor(BLAST.refWeight), 1);
  T.near(_weightFactor(BLAST.refWeight / 2), 2);
  T.near(_weightFactor(1), BLAST.maxLightBonus);
  T.ok(_weightFactor(600) < 0.3, 'a 600 lb body should barely move');
});
test('Blast', 'Arcane Blast is an explosion; an ordinary area spell is not', async T => {
  const ab = DEFAULT_SPELLS.find(s => s.name === 'Arcane Blast');
  T.ok(ab, 'Arcane Blast is missing from the default spells');
  T.ok(_isBlastSpell(ab));
  T.ok(!_isBlastSpell({ targetType: 'Area', aoeShape: 'Circle' }));
  T.ok(!_isBlastSpell({ targetType: 'Individual', blowback: 10 }));
});
test('Blast', 'damage and push fall off with distance; a save halves damage; Prone halves both', async T => {
  T.map();
  const spell = { name: 'Boom', targetType: 'Area', aoeShape: 'Circle', aoeSize: '10 ft radius', damageMax: 10, damageCategory: 'crush', halfOnSave: true, blowback: 20 };
  const mults = [];
  T.stub('_applyAoeFailure', async (c, s, e, t, opts) => { mults.push(opts.dmgMult); return 'x'; });
  T.stub('_blastTokenWeight', () => BLAST.refWeight);
  const run = async (x, saved, prone) => {
    const st = { spell, center: { xPct: 50, yPct: 50 }, casterEnt: {}, pushes: [] };
    await _applyBlast(st, { conditions: new Set(prone ? ['prone'] : []) }, T.token('v', x, 50), saved);
    return { mult: mults.pop(), push: st.pushes[0] ? st.pushes[0].pushFt : 0 };
  };
  const centre = await run(50, false, false);
  T.near(centre.mult, 1); T.near(centre.push, 20);
  const half = await run(55, false, false); // 5 ft out of 10
  T.near(half.mult, 1 - (1 - BLAST.edgeDamage) * 0.5); T.near(half.push, 20 * (1 - (1 - BLAST.edgePush) * 0.5));
  const edge = await run(60, false, false);
  T.near(edge.mult, BLAST.edgeDamage); T.near(edge.push, 20 * BLAST.edgePush);
  T.near((await run(50, true, false)).mult, 0.5, 0.001, 'save');
  const prone = await run(50, false, true);
  T.near(prone.mult, BLAST.proneDamage, 0.001, 'prone damage'); T.near(prone.push, 20 * BLAST.pronePush, 0.001, 'prone push');
});
test('Blast', 'held / holding / carrying bodies are not thrown', async T => {
  T.map();
  const spell = { name: 'Boom', targetType: 'Area', aoeShape: 'Circle', aoeSize: '10 ft radius', halfOnSave: true, blowback: 20 };
  T.stub('_blastTokenWeight', () => BLAST.refWeight);
  for (const k of ['held', 'holding', 'carrying']) {
    const st = { spell, center: { xPct: 50, yPct: 50 }, casterEnt: {}, pushes: [] };
    await _applyBlast(st, { conditions: new Set([k]) }, T.token('v', 50, 50), false);
    T.eq(st.pushes.length, 0, k);
  }
});
test('Blast', 'a thrown body slides the full distance across open ground', async T => {
  T.map(); T.fakeWrites(); T.random(0);
  const ref = T.char('thrown');
  const tok = T.token('T_a', 50, 50, 'character', 'T_thrown');
  T.stub('_clipRoute', pts => ({ points: pts, stop: null }));
  T.stub('_cancelStancesOnMove', async () => {});
  T.stub('_blowbackFx', () => {});
  T.stub('getConditions', () => new Set());
  T.stubObj(sb, 'from', () => ({ update: () => ({ eq: async () => ({ data: [], error: null }) }) }));
  const r = await _blowbackSlide(tok, ref, 1, 0, 10, 150);
  T.near(r.travel, 10); T.near(tok.x_pct, 60); T.near(tok.y_pct, 50);
  T.eq(r.slamText, ''); T.ok(/keeps their feet/.test(r.proneText), 'a good save keeps them upright');
});
test('Blast', 'a failed landing save leaves the body prone', async T => {
  T.map(); T.fakeWrites(); T.random(0.99);
  const ref = T.char('thrown');
  const tok = T.token('T_a', 50, 50, 'character', 'T_thrown');
  T.stub('_clipRoute', pts => ({ points: pts, stop: null }));
  T.stub('_cancelStancesOnMove', async () => {});
  T.stub('_blowbackFx', () => {});
  T.stub('getConditions', () => new Set());
  let prone = false;
  T.stub('setCondition', async (id, k, on) => { if (k === 'prone' && on) prone = true; });
  T.stubObj(sb, 'from', () => ({ update: () => ({ eq: async () => ({ data: [], error: null }) }) }));
  const r = await _blowbackSlide(tok, ref, 1, 0, 10, 150);
  T.ok(prone && /lands prone/.test(r.proneText), 'a roll of 99 beats any save');
});
test('Hop Up', 'Acrobatics odds drop with gear carried but not with body weight', async T => {
  const base = { Power: 10, PhysCoord: 10, _weight: 150 };
  const sk = SKILLS.find(s => s.name === 'Acrobatics');
  const naked = _hopUpChance({ attrs: base, skills: {}, carriedWeight: 150 });
  T.eq(naked.penalty, 0, 'body weight alone is free');
  T.eq(naked.base, Math.round(0.5 * sk.successAttrs.reduce((t, k) => t + (base[k] || 0), 0)), 'untrained is half a first point');
  const loaded = _hopUpChance({ attrs: base, skills: {}, carriedWeight: 200 });
  T.eq(loaded.penalty, 25, '50 lb of gear against a 100 lb lift limit is -25');
  T.ok(loaded.pct < naked.pct || naked.pct === 1, 'gear lowers the chance');
});
test('Blast', 'hitting a wall stops the slide, deals slam damage and knocks prone', async T => {
  T.map(); T.fakeWrites(); T.random(0.99);
  const ref = T.char('thrown');
  const tok = T.token('T_a', 50, 50, 'character', 'T_thrown');
  T.stub('_clipRoute', pts => ({ points: [pts[0], { x_pct: 55, y_pct: 50 }], stop: 'wall' }));
  T.stub('_cancelStancesOnMove', async () => {});
  T.stub('_blowbackFx', () => {});
  T.stub('getConditions', () => new Set());
  T.stub('getArmorDR', () => 0);
  T.stub('_checkDownedState', async () => null);
  let dmg = 0, prone = false;
  T.stub('applyDamage', async (type, id, d) => { dmg += d; });
  T.stub('setCondition', async (id, k, on) => { if (k === 'prone' && on) prone = true; });
  T.stubObj(sb, 'from', () => ({ update: () => ({ eq: async () => ({ data: [], error: null }) }) }));
  const r = await _blowbackSlide(tok, ref, 1, 0, 15, 150);
  T.near(r.travel, 5); T.near(tok.x_pct, 55);
  T.eq(dmg, Math.max(1, Math.round(10 * BLAST.slamPerFt)), 'slam damage for the 10 ft it had left');
  T.ok(/wall/.test(r.slamText), 'slam text should mention the wall'); T.ok(prone, 'a slam always knocks prone');
});
test('Blast', 'weapon knockback: explicit value wins, non-weapon rows give none', async T => {
  T.eq(_knockbackFor({ knockback: 7 }), 7);
  T.eq(_knockbackFor({ knockback: 0 }), 0);
  T.eq(_knockbackFor({ weapon: 'Not In The Table', action: 'Smash' }), 0);
  T.eq(_knockbackFor(null), 0);
});

// ── Arcane Grenade ───────────────────────────────────────────────────────────
test('Grenade', 'the Arcane Grenade is a blast, and weaker than Arcane Blast', async T => {
  const c = DEFAULT_CONSUMABLES.find(x => x.name === 'Arcane Grenade'), ab = DEFAULT_SPELLS.find(s => s.name === 'Arcane Blast');
  T.ok(c && ab, 'defaults missing');
  const g = _grenadeSpell(c);
  T.ok(g && g._grenade && _isBlastSpell(g));
  T.ok(_parseAoeGeometry(g).radius < _parseAoeGeometry(ab).radius, 'radius');
  T.ok(g.damageMax < ab.damageMax, 'damage'); T.ok(g.blowback < ab.blowback, 'blowback');
  T.ok(_parseSpellRangeFt(g.range) < _parseSpellRangeFt(ab.range), 'range');
  T.eq(_grenadeSpell({ name: 'Water' }), null, 'a plain consumable is not a grenade');
});
test('Grenade', 'throw chance drops with distance and stays within 5-95%', async T => {
  const key = label => HIT_ATTR_MAP.find(x => x[0] === label)[1];
  const mk = v => ({ attrs: { [key('Physical Coordination')]: v, [key('Manual Dexterity')]: v } });
  T.eq(_grenadeThrowTarget(mk(12), 0), 68); T.eq(_grenadeThrowTarget(mk(12), 40), 48);
  T.eq(_grenadeThrowTarget({ attrs: {} }, 400), 5); T.eq(_grenadeThrowTarget(mk(60), 0), 95);
});
test('Grenade', 'the blast catches its own thrower; a spell spares its caster', async T => {
  T.map();
  const me = T.token('me', 50, 50), foe = T.token('foe', 55, 50);
  T.stub('_pathFindToken', () => me);
  const g = _grenadeByName('Arcane Grenade'), ab = SPELLS.find(s => s.name === 'Arcane Blast') || DEFAULT_SPELLS.find(s => s.name === 'Arcane Blast');
  T.eq(_aoeAffectedTokens('x', g, 52, 50).map(t => t.id).sort(), ['foe', 'me']);
  T.eq(_aoeAffectedTokens('x', ab, 52, 50).map(t => t.id), ['foe']);
});
test('Grenade', 'a good throw lands on the spot, uses the item up and resolves the blast', async T => {
  T.map(); const rec = T.fakeWrites();
  const ref = T.char('thrower');
  const me = T.token('T_me', 10, 50, 'character', 'T_thrower'); T.token('foe', 40, 50);
  T.stub('_pathFindToken', () => me);
  T.stub('_clipRoute', pts => ({ points: pts, stop: null }));
  T.stub('_blowbackFxShow', () => {});
  const cap = {};
  T.stub('_expendHeldItem', async (r, n) => { cap.expended = n; });
  T.stub('_resolveAoeFlagged', async (e, s, targets, center) => { cap.targets = targets.map(t => t.id); cap.center = center; });
  T.stub('openRoller', o => { cap.target = o.target; cap.done = o.onComplete(1); });
  await _resolveGrenadeThrow(ref, Object.assign({}, _grenadeByName('Arcane Grenade'), { _item: 'Arcane Grenade' }), { xPct: 38, yPct: 50 });
  await cap.done;
  T.eq(cap.expended, 'Arcane Grenade'); T.eq(cap.targets, ['foe']); T.eq(cap.center, { xPct: 38, yPct: 50 });
  T.ok(cap.target >= 5 && cap.target <= 95);
});
test('Grenade', 'a bad throw scatters at least 3 ft; a wall in the way sets it off early', async T => {
  T.map(); T.fakeWrites(); T.random(0.5);
  const ref = T.char('thrower');
  const me = T.token('T_me', 10, 50, 'character', 'T_thrower');
  T.stub('_pathFindToken', () => me);
  T.stub('_blowbackFxShow', () => {});
  T.stub('_expendHeldItem', async () => {});
  T.stub('showToast', () => {});
  const cap = {};
  T.stub('_aoeAffectedTokens', (c, s, x, y) => { cap.at = { x, y }; return []; });
  T.stub('openRoller', o => { cap.done = o.onComplete(cap.roll); });
  const g = Object.assign({}, _grenadeByName('Arcane Grenade'), { _item: 'Arcane Grenade' });
  T.stub('_clipRoute', pts => ({ points: pts, stop: null }));
  cap.roll = 99; await _resolveGrenadeThrow(ref, g, { xPct: 30, yPct: 50 }); await cap.done;
  T.ok(_pctDistFt(30, 50, cap.at.x, cap.at.y) >= 3, 'missed throw should land at least 3 ft off');
  T.stub('_clipRoute', pts => ({ points: [pts[0], { x_pct: 20, y_pct: 50 }], stop: 'wall' }));
  cap.roll = 1; await _resolveGrenadeThrow(ref, g, { xPct: 30, yPct: 50 }); await cap.done;
  T.eq(cap.at, { x: 20, y: 50 }, 'should burst at the wall');
});

// ── Spell casting ────────────────────────────────────────────────────────────
test('Spells', 'armor (Arcane Impedance) lowers the success cap; Deific spells ignore it', async T => {
  T.eq(_spellSuccessCap({ arcaneImpedance: 0 }, { magicClass: 'Arcane' }), 95);
  T.eq(_spellSuccessCap({ arcaneImpedance: 60 }, { magicClass: 'Arcane' }), 35);
  T.eq(_spellSuccessCap({ arcaneImpedance: 500 }, { magicClass: 'Arcane' }), 1);
  T.eq(_spellSuccessCap({ arcaneImpedance: 60 }, { magicClass: 'Deific' }), 95);
});
test('Spells', 'Quick Cast doubles the odds but never passes the cap', async T => {
  const sp = SPELLS.find(s => s.magicClass !== 'Deific' && s.difficultyStat);
  T.ok(sp, 'no suitable spell');
  const mk = (imp, quick) => ({ attrs: { Knowledge: 10, [sp.difficultyStat]: sp.difficultyValue }, level: 1, skills: {}, arcaneImpedance: imp, stats: { QuickSpells: quick ? [sp.name] : [] } });
  const raw = _spellRawAccum(mk(0, false), sp, 1);
  T.ok(raw > 1, 'test caster should have a positive base chance, got ' + raw);
  T.eq(_spellSuccessRoll(mk(0, false), sp, 1), Math.min(95, Math.round(raw)));
  T.eq(_spellSuccessRoll(mk(0, true), sp, 1), Math.min(95, Math.round(raw * 2)));
  const cap = Math.max(1, Math.round(raw * 2) - 3); // a cap just under the doubled odds
  T.eq(_spellSuccessRoll(mk(95 - cap, true), sp, 1), cap, 'should stop at the cap');
});
test('Spells', 'Quick Cast costs 3x the memory; unlearned spells cost nothing', async T => {
  const sp = SPELLS[0], attrs = calcAttributes(), c = _spellMemoryCost(attrs, sp);
  T.eq(QUICK_CAST_MULT, 3);
  characterKnownSpells = []; characterQuickSpells = [];
  T.eq(_memoryPointsUsed(attrs), 0);
  characterKnownSpells = [sp.name];
  T.eq(_memoryPointsUsed(attrs), c);
  characterQuickSpells = [sp.name];
  T.eq(_memoryPointsUsed(attrs), c * 3, 'basic + the 2x upgrade');
});

test('Spells', 'memory points: class share of Knowledge x Level plus 1 per 10% of the Learn education', async T => {
  const attrs = { Knowledge: 10, Logic: 12, Intuition: 10 };
  const keepL = characterLevel, keepI = skillInvestments;
  try {
    characterLevel = 3; skillInvestments = {};
    T.eq(_memoryPointsBase(attrs, 'Caster'), 30); T.eq(_memoryPointsBase(attrs, 'Primalist'), 30);
    T.eq(_memoryPointsBase(attrs, 'Disciple'), 20); T.eq(_memoryPointsBase(attrs, 'Soulbound'), 20);
    T.eq(_memoryPointsBase(attrs, 'Monk'), 10); T.eq(_memoryPointsBase(attrs, 'Scout'), 10); T.eq(_memoryPointsBase(attrs, 'Warrior'), 0);
    T.ok(SKILLS.some(s => s.name === 'Learn Prayers') && SKILLS.some(s => s.name === 'Learn Earth Song'), 'the four Learn subjects exist');
    skillInvestments = { 'Learn Arcane Spells': 1 };   // Logic 12 x 3 = 36% -> 3 points
    T.eq(_memoryPointsFromEducation(attrs), 3);
    skillInvestments = { 'Learn Arcane Spells': 2, 'Learn Prayers': 1 }; // 54% -> 5, Intuition 10 x 3 = 30% -> 3
    T.eq(_memoryPointsFromEducation(attrs), 8);
    T.eq(_memoryPointsBase(attrs) + 8, _memoryPointsTotal(attrs), 'total adds them');
    T.eq(_spellSkillBonus({ skills: { 'Learn Arcane Spells': 1 }, type: 'char', stats: { CharClass: 'Caster' } }, { magicClass: 'Arcane' }), 0, 'a Learn subject is not magic training');
  } finally { characterLevel = keepL; skillInvestments = keepI; }
});

test('Reach', 'the selected character shows its melee reach, foes inside it are ringed, and a Sentinel does not draw it twice', async T => {
  T.geo(); T.stub('isGM', () => true); T.stub('_fogEntityVisible', () => true);
  const made = !document.getElementById('sentinel-svg');
  const svg = document.getElementById('sentinel-svg') || document.body.appendChild(Object.assign(document.createElementNS('http://www.w3.org/2000/svg', 'svg'), { id: 'sentinel-svg' }));
  const keep = _reachSelId;
  try {
    T.token('me', 50, 50, 'character', 'T_me'); T.token('near', 53, 50, 'creature'); T.token('far', 80, 50, 'creature');
    T.stub('getEntity', ref => ({ ref, name: ref, attrs: {}, held: {} }));
    _reachSelId = null; drawSentinelRanges();
    T.eq(svg.querySelectorAll('path').length, 0, 'nothing selected, nothing drawn');
    _setReachSelected('me');
    T.eq(svg.querySelectorAll('path').length, 1, 'one reach circle');
    T.ok(/5ft/.test(svg.textContent), 'labelled with the reach');
    T.eq(svg.querySelectorAll('circle').length, 1, 'only the foe inside the reach is ringed');
    mapTokens.me.conditions = ['sentinel']; drawSentinelRanges();
    T.eq(svg.querySelectorAll('path').length, 1, 'a Sentinel stance draws its own ring, not a second one');
    T.ok(!/⚔/.test(svg.textContent), 'and this one stays out of it');
    mapTokens.me.conditions = []; T.stub('isGM', () => false); drawSentinelRanges();
    T.eq(svg.querySelectorAll('path').length, 0, 'a player does not see the reach of a character that is not their own');
  } finally { _reachSelId = keep; if (made) svg.remove(); else svg.innerHTML = ''; }
});

// ── Enchanted items ──────────────────────────────────────────────────────────
test('Enchantments', 'effect text parses: attributes, percentages, Noise, and rejects nonsense', async T => {
  const fx = _parseEnchantEffects('Noise -50%, Night Vision +10, Power +10%, Bogus +1, Noise -5');
  T.eq(fx.noisePct, -50);
  T.eq(fx.attrs, [{ key: 'NightVision', amt: 10, pct: false }, { key: 'Power', amt: 10, pct: true }]);
  T.eq(fx.bad, ['Bogus +1', 'Noise -5']);
});
test('Enchantments', 'worn armor, worn jewelry and held items count; unworn jewelry does not', async T => {
  const row = {
    stats: { ArmorOwned: [{ id: 'b1', name: "Thieves' Enchanted Boots" }], ArmorEquipped: { rleg: 'b1', lleg: 'b1' }, Worn: { ringR: 'Ring of Night Eyes', ringL: 'Ring of Night Eyes' } },
    equipment: [{ name: 'Ring of Night Eyes', qty: 1 }, { name: 'Wand of Fire Rose', qty: 1 }], held_items: { right: 'Wand of Fire Rose' },
  };
  T.eq(_entityEnchantItems(row, true).map(x => [x.item, x.ench.name, x.where]),
    [["Thieves' Enchanted Boots", 'Silent Step', 'worn'], ['Ring of Night Eyes', 'Night Eyes', 'worn'], ['Wand of Fire Rose', 'Fire Rose', 'held']],
    'one ring cannot fill both hands, one boot piece counts once');
  T.eq(_entityEnchantItems({ stats: { Worn: {} }, equipment: [{ name: 'Ring of Night Eyes', qty: 1 }], held_items: {} }, true), [], 'a carried but unworn ring does nothing');
  T.eq(_entityEnchantItems({ stats: {}, equipment: [{ name: 'Wand of Fire Rose', qty: 1 }], held_items: {} }, true), [], 'a wand in the pack does nothing');
});
test('Enchantments', 'a creature wears the jewelry it carries (at most two rings)', async T => {
  T.eq(_entityEnchantItems({ stats: {}, equipment: [{ name: 'Ring of Night Eyes', qty: 3 }], held_items: {} }, false).length, 2);
});
test('Enchantments', 'passive effects reach the entity, and copies of one enchantment do not stack', async T => {
  const plain = getEntity(T.char('plain'));
  const one = getEntity(T.char('one', { stats: Object.assign({}, statValues, { Worn: { ringR: 'Ring of Night Eyes' }, ArmorOwned: [{ id: 'b1', name: "Thieves' Enchanted Boots", size: 4 }], ArmorEquipped: { rleg: 'b1' } }), equipment: [{ name: 'Ring of Night Eyes', qty: 1 }] }));
  const two = getEntity(T.char('two', { stats: Object.assign({}, statValues, { Worn: { ringR: 'Ring of Night Eyes', ringL: 'Ring of Night Eyes' } }), equipment: [{ name: 'Ring of Night Eyes', qty: 2 }] }));
  T.near(one.attrs.NightVision - plain.attrs.NightVision, 10);
  T.near(two.attrs.NightVision - plain.attrs.NightVision, 10, 0.01, 'two identical rings');
  T.eq(plain.noiseMult, 1); T.eq(one.noiseMult, 0.5);
  T.near(_infiltratorNoiseScore(one), _noiseScore(one.attrs, one.armorNoise) * 0.5, 0.001);
});
test('Enchantments', 'innate abilities need no item: they activate, apply passives, and ignore unknown names', async T => {
  const row = { stats: { Innate: ['Fire Rose', 'Night Eyes', 'No Such Thing'] }, equipment: [], held_items: {} };
  T.eq(_entityEnchantItems(row, false).map(x => [x.item, x.ench.name, x.where]), [['Fire Rose', 'Fire Rose', 'innate'], ['Night Eyes', 'Night Eyes', 'innate']]);
  const plain = getEntity(T.char('plain2'));
  const inn = getEntity(T.char('inn', { stats: Object.assign({}, statValues, { Innate: ['Fire Rose', 'Night Eyes'] }) }));
  T.near(inn.attrs.NightVision - plain.attrs.NightVision, 10);
  T.eq(_entityActivations(inn).map(x => x.item), ['Fire Rose']);
});
test('Enchantments', 'activation cost: Quintessence first, else 4 Stamina a point, unless it insists on Quintessence', async T => {
  const fr = { kind: 'active', spell: 'Fire Rose', successPct: 80, cost: 1 };
  const ent = (q, usedStam) => ({ attrs: { Quintessence: q }, baseAttrs: { Stamina: 10 }, damage: { stamina: usedStam || 0 } });
  T.eq(ENCHANT_STAMINA_PER_QUINT, 4);
  T.eq(_enchantCostFor(ent(5), fr), { quint: 1, stamina: 0 });
  T.eq(_enchantCostFor(ent(0), fr), { quint: 0, stamina: 4 });
  T.eq(_enchantCostFor(ent(0, 8), fr), null, 'too tired');
  T.eq(_enchantCostFor(ent(0), Object.assign({}, fr, { quintOnly: true })), null);
  T.eq(_enchantCostFor(ent(1), Object.assign({}, fr, { cost: 2 })), { quint: 1, stamina: 4 }, 'mixed payment');
});
test('Enchantments', 'activating a wand rolls its fixed %, charges its own cost, and a failure miscasts', async T => {
  T.fakeWrites();
  const ref = T.char('mage', { equipment: [{ name: 'Wand of Fire Rose', qty: 1 }], held_items: { right: 'Wand of Fire Rose' } });
  const ench = _enchantByName('Fire Rose'), spell = SPELLS.find(s => s.name === ench.spell);
  const cap = {};
  T.stub('openRoller', o => { cap.label = o.label; cap.target = o.target; cap.done = o.onComplete(cap.roll); });
  T.stub('_resolveSpellAoe', async () => { cap.resolved = true; });
  T.stub('_applySpellEffectToTarget', async () => { cap.resolved = true; });
  T.stub('_resolveSpellAttack', async (ce, s, t, th) => { cap.target = th; cap.resolved = true; await _paySpellCost(ce, s); });
  T.stub('_resolveSpellMiscast', async () => { cap.miscast = true; });
  T.stub('_startMaintaining', async () => {});
  T.stub('_pathFindToken', () => ({ id: 'tk', x_pct: 1, y_pct: 1 }));
  T.stub('atCloseModal', () => {}); T.stub('enterAoeCastMode', () => {}); T.stub('enterAttackMode', () => {}); T.stub('enterObstacleCastMode', () => {});
  const expectCost = _enchantCostFor(getEntity(ref), ench);
  T.ok(expectCost, 'the test character should be able to power the wand');

  cap.roll = 1;
  T.ok(await atActivateEnchant(ref, 'Wand of Fire Rose'), 'activation refused');
  if (spell.targetType !== 'Self') await _resolveSpellCast(ref, spell.name, ref, { xPct: 5, yPct: 5 });
  await cap.done;
  T.eq(cap.target, _enchantPct(ench), 'rolled against the item, not the caster');
  T.ok(cap.resolved, 'spell effect did not resolve');
  T.eq([T.row(ref).damage.quintessence, T.row(ref).damage.stamina], [expectCost.quint, expectCost.stamina], 'charged the item cost');
  T.eq(_enchantCast, null, 'pending activation should be consumed');

  cap.roll = 99; cap.miscast = false;
  await atActivateEnchant(ref, 'Wand of Fire Rose');
  if (spell.targetType !== 'Self') await _resolveSpellCast(ref, spell.name, ref, { xPct: 5, yPct: 5 });
  await cap.done;
  if (!(spell.spellType === 'Attack' && spell.hitFormula && spell.targetType !== 'Area')) T.ok(cap.miscast, 'a failed item roll should miscast');
});
test('Enchantments', 'a cancelled activation never leaks into a normal cast', async T => {
  T.fakeWrites();
  const ref = T.char('mage', { equipment: [{ name: 'Wand of Fire Rose', qty: 1 }], held_items: { right: 'Wand of Fire Rose' } });
  T.stub('atCloseModal', () => {}); T.stub('enterAoeCastMode', () => {}); T.stub('enterAttackMode', () => {}); T.stub('enterObstacleCastMode', () => {});
  T.stub('_resolveSpellCast', async () => {});
  await atActivateEnchant(ref, 'Wand of Fire Rose');
  T.ok(_enchantCast, 'activation should be pending');
  await atCompleteCast(ref, 'Fire Rose'); // the player backed out and cast the real spell instead
  T.eq(_enchantCast, null);
});
test('Enchantments', 'the dialog section lists activatable items and always-on effects', async T => {
  const ent = getEntity(T.char('mage', { stats: Object.assign({}, statValues, { Worn: { ringR: 'Ring of Night Eyes' } }), equipment: [{ name: 'Ring of Night Eyes', qty: 1 }, { name: 'Wand of Fire Rose', qty: 1 }], held_items: { right: 'Wand of Fire Rose' } }));
  const html = _enchantSectionHtml(ent, 'enchact', false);
  T.ok(html.includes('Wand of Fire Rose') && html.includes('data-dact="enchact"'), 'activate chip missing');
  T.ok(html.includes('Always on') && html.includes('Ring of Night Eyes'), 'passive line missing');
  T.eq(_enchantSectionHtml(getEntity(T.char('nobody')), 'enchact', false), '');
});

// ── Looting ──────────────────────────────────────────────────────────────────
test('Loot', 'only an incapacitated body within reach, and only with a free hand', async T => {
  T.map();
  const me = T.char('looter', { held_items: { right: 'Torch' } }); T.char('body');
  const meTok = T.token('T_l', 10, 10, 'character', 'T_looter'), b = T.token('T_b', 14, 10, 'character', 'T_body');
  T.stub('_pathFindToken', () => meTok);
  T.ok(/dead, unconscious or paralyzed/.test(_lootRefusal(me, b)), 'a healthy target must be refused');
  for (const k of ['dead', 'unconscious', 'paralyzed']) { b.conditions = [k]; T.eq(_lootRefusal(me, b), '', k); }
  b.x_pct = 40; T.ok(/Too far/.test(_lootRefusal(me, b))); b.x_pct = 14;
  T.row(me).held_items = { right: 'Torch', left: 'Torch' };
  T.ok(/free hand/.test(_lootRefusal(me, b)));
  T.ok(/yourself/.test(_lootRefusal(me, meTok)));
  T.ok(/not a body/.test(_lootRefusal(me, { id: 'i', entity_type: 'item' })));
});
test('Loot', 'natural weapons are never loot', async T => {
  const nat = MELEE_WEAPONS.find(r => r.naturalSlot);
  const ref = T.char('beast', { weapons: [{ name: 'Mace', wt: 6 }].concat(nat ? [{ name: nat.weapon, wt: 0 }] : []), held_items: { right: 'Bare Handed' } });
  T.eq(_lootItems(ref).map(i => i.name), ['Mace']);
});
test('Loot', 'taking items moves them from the body to the looter and adds their weight', async T => {
  T.map(); const rec = T.fakeWrites();
  const me = T.char('looter', { equipment: [{ name: 'Torch', qty: 1, unitWt: 1 }], held_items: { right: 'Torch' } });
  const body = T.char('body', { weapons: [{ name: 'Mace', damage: '', wt: 6, reach: '' }], equipment: [{ name: 'Torch', qty: 2, unitWt: 1 }], held_items: { right: 'Mace', left: 'Mace' } });
  const b = T.token('T_b', 14, 10, 'character', 'T_body', ['dead']);
  let reopened = 0; T.stub('_dlgMaybeReopen', () => { reopened++; });
  T.stub('_atIsCombatActive', () => false);
  const before = getEntity(me).carriedWeight;
  await openLootModal(me, b);
  T.eq(_lootState.items.map(i => [i.name, i.qty, i.held]), [['Mace', 1, true], ['Torch', 2, false]]);
  await lootTake(0);
  await lootTake(_lootState.items.findIndex(i => i.name === 'Torch'));
  T.eq(T.row(body).weapons, []); T.eq(T.row(body).equipment, [{ name: 'Torch', qty: 1, unitWt: 1 }]);
  T.eq(T.row(body).held_items, { right: null, left: null }, 'the mace leaves both of the body\'s hands');
  T.eq(T.row(me).weapons.map(w => w.name), ['Mace']); T.eq(T.row(me).equipment, [{ name: 'Torch', qty: 2, unitWt: 1 }]);
  T.eq(T.row(me).held_items, { right: 'Torch' }, 'loot goes to the pack, not the hand');
  T.near(getEntity(me).carriedWeight - before, 7);
  T.ok(document.getElementById('loot-modal'), 'out of combat the list stays open');
  lootClose();
  T.ok(!document.getElementById('loot-modal')); T.eq(reopened, 1); T.eq(rec.log.length, 2);
});
test('Loot', 'armor pieces can be taken from a character body: they leave its worn slots and land in the pack of the looter', async T => {
  T.map(); T.fakeWrites();
  const piece = { id: 'a1', name: 'Barbute (Bronze)', slot: 'head', material: 'Bronze Plate', size: 4, weight: 4, cost: 800 };
  const me = T.char('looter', { stats: { ArmorOwned: [], ArmorEquipped: {} } });
  const body = T.char('body', { stats: { XP: 50, ArmorOwned: [piece], ArmorEquipped: { head: 'a1' } } });
  const b = T.token('T_b', 14, 10, 'character', 'T_body', ['dead']);
  T.stub('_dlgMaybeReopen', () => {}); T.stub('_atIsCombatActive', () => false);
  T.eq(_lootItems(body, me).filter(i => i.kind === 'armor').map(i => [i.name, i.worn]), [['Barbute (Bronze) (size 4)', true]]);
  T.eq(_lootItems(body).filter(i => i.kind === 'armor').length, 0, 'a looter that cannot carry armor is not offered it');
  await openLootModal(me, b);
  await lootTake(_lootState.items.findIndex(i => i.kind === 'armor'));
  T.eq(T.row(body).stats.ArmorOwned, []); T.eq(T.row(body).stats.ArmorEquipped, {}); T.eq(T.row(body).stats.XP, 50, 'other stats are kept');
  T.eq(T.row(me).stats.ArmorOwned.map(a => a.name), ['Barbute (Bronze)']); T.eq(T.row(me).stats.ArmorEquipped, {}, 'it is carried, not worn');
  lootClose();
});
test('Loot', 'in combat one item closes the list; a refused write changes nothing', async T => {
  T.map(); T.fakeWrites();
  const me = T.char('looter'), body = T.char('body', { weapons: [{ name: 'Mace', wt: 6 }, { name: 'Dagger', wt: 1 }] });
  const b = T.token('T_b', 14, 10, 'character', 'T_body', ['dead']);
  T.stub('_dlgMaybeReopen', () => {}); T.stub('atClearSlot', () => {});
  T.stub('_atIsCombatActive', () => true);
  await openLootModal(me, b);
  await lootTake(0);
  T.ok(!document.getElementById('loot-modal'), 'the list should close after one item in combat');
  T.eq(T.row(me).weapons.length, 1); T.eq(T.row(body).weapons.length, 1);
  // no permission to change the body
  T.stub('updateEntity', async () => false);
  await openLootModal(me, b);
  await lootTake(0);
  T.eq(T.row(me).weapons.length, 1, 'looter must not gain an item the body kept');
  lootClose();
});

// ── Hands ────────────────────────────────────────────────────────────────────
test('Hands', 'letting go of a two-handed item with one hand keeps it in the other, nothing hits the ground', async T => {
  T.fakeWrites();
  const ref = T.char('fighter', { weapons: [{ name: 'Mace', wt: 6 }], held_items: { right: 'Mace', left: 'Mace' } });
  let dropped = 0; T.stub('dropItemOnMap', async () => { dropped++; });
  T.stub('_entityToken', () => ({ id: 'tk' }));
  await dropHeldItem(ref, 'right');
  T.eq(T.row(ref).held_items, { right: null, left: 'Mace' }); T.eq(T.row(ref).weapons.length, 1); T.eq(dropped, 0);
  await dropHeldItem(ref, 'left');
  T.eq(T.row(ref).held_items, { right: null, left: null }); T.eq(T.row(ref).weapons.length, 0); T.eq(dropped, 1);
});

test('Hands', 'a drop that could not be saved leaves nothing on the floor (the item is still in hand)', async T => {
  T.fakeWrites();
  const ref = T.char('fighter', { weapons: [{ name: 'Hammer, War', wt: 6 }], held_items: { right: 'Hammer, War', left: null } });
  let dropped = 0; T.stub('dropItemOnMap', async () => { dropped++; });
  T.stub('_entityToken', () => ({ id: 'tk' }));
  T.stub('updateEntity', async () => false); // the write was refused
  await dropHeldItem(ref, 'right');
  T.eq(dropped, 0, 'no ground copy when the hand could not be emptied');
  T.eq(T.row(ref).held_items.right, 'Hammer, War');
});

test('Hands', 'the Loadout page hand selectors set what is held, and show a two-handed grip', async T => {
  const wl = document.getElementById('weapon-list'), before = wl.innerHTML;
  const r = document.getElementById('ps-hand-right'), l = document.getElementById('ps-hand-left');
  const prev = [r.value, l.value];
  try {
    _appendWeaponRow({ name: 'T_TestBlade', damage: '', wt: 3, reach: '' });
    buildHandSelectors(); buildHandFields();
    const sel = side => document.querySelector(`#hand-fields select[data-hand="${side}"]`);
    T.ok(sel('right') && sel('left'), 'both hand selectors should be on the Loadout page');
    T.ok([...sel('right').options].some(o => o.value === 'T_TestBlade'), 'carried weapon should be offered');
    setLoadoutHand('right', 'T_TestBlade');
    T.eq(getHeldItems().right, 'T_TestBlade');
    T.eq(sel('right').value, 'T_TestBlade', 'selector should show the new choice');
    setLoadoutHand('left', 'T_TestBlade');
    T.ok(/two-handed/i.test(document.getElementById('hand-fields').textContent), 'one copy in both hands is a two-handed grip');
    setLoadoutHand('right', ''); setLoadoutHand('left', '');
    T.eq(getHeldItems(), { right: '', left: '' });
  } finally {
    wl.innerHTML = before; buildHandSelectors(); r.value = prev[0]; l.value = prev[1]; recalc(); buildHandFields();
  }
});

// ── Token health rings ───────────────────────────────────────────────────────
test('Rings', 'the Toughness ring shows the fraction left, and damage pops a number', async T => {
  T.map();
  const ref = T.char('hurt');
  const tok = T.token('T_r', 50, 50, 'character', 'T_hurt');
  const el = document.createElement('div'); el.id = 'token-T_r'; document.body.appendChild(el);
  T.stub('getTokenSize', () => 40);
  delete _hpSeen['T_r'];
  const tMax = Math.max(1, Math.round(getEntity(ref).baseAttrs.Toughness ?? 10));
  const frac = () => {
    const c = el.querySelector('.token-hp circle[stroke="#4a9cf0"]');
    if (!c) return 0;
    const [a, b] = c.getAttribute('stroke-dasharray').split(/[ ,]+/).map(Number);
    return a / b;
  };
  _updateTokenRing('T_r');
  T.near(frac(), 1, 0.001, 'unhurt');
  T.ok(!el.querySelector('.dmg-pop'), 'no number on first sight');
  const hit = Math.max(1, Math.floor(tMax / 2));
  T.row(ref).damage = { toughness: hit, stamina: 0, blood: 0, quintessence: 0 };
  _updateTokenRing('T_r');
  T.near(frac(), 1 - hit / tMax, 0.001, 'after a hit');
  T.eq(el.querySelector('.dmg-pop')?.textContent, '-' + hit);
  T.ok(!el.querySelector('.token-hp circle[stroke="#e04848"]'), 'no Blood ring until Blood is lost');
});
test('Rings', "players do not see monsters' rings", async T => {
  T.map();
  const tok = T.token('T_m', 50, 50, 'creature', 'Em');
  const el = document.createElement('div'); el.id = 'token-T_m'; document.body.appendChild(el);
  T.stub('isGM', () => false);
  _updateTokenRing('T_m');
  T.ok(!el.querySelector('.token-hp'));
});

test('Loot', 'the loot chip under a hand needs that hand bare and a lootable body next to you', async T => {
  T.map();
  const me = T.token('T_me', 50, 50, 'character', 'T_me');
  const ref = T.char('me');
  const body = T.token('T_body', 52, 50, 'creature', 'T_body');
  let conds = new Set(['unconscious']);
  T.stub('getConditions', id => id === body.id ? conds : new Set());
  T.stub('_pathFindToken', () => me);
  T.stub('getEntity', () => ({ held: { right: '', left: 'Sword' } }));
  T.stub('_pctDistFt', () => 5);
  T.eq(_lootHandRefusal(ref, 'right'), '', 'bare right hand next to an unconscious body is fine');
  T.ok(/holding Sword/.test(_lootHandRefusal(ref, 'left')), 'a full hand says what it holds');
  conds = new Set();
  T.ok(/bare hand/.test(_lootHandRefusal(ref, 'right')), 'no lootable body: says what is needed');
  conds = new Set(['dead']); T.stub('_pctDistFt', () => 40);
  T.ok(_lootHandRefusal(ref, 'right') !== '', 'too far away');
});

test('Techniques', 'Whirlwind exists for exactly the five weapon types and is found by weapon name', async T => {
  const ws = TECHNIQUES.filter(t => t.whirlwind && !t.classes); // the Monk's Tornado is class-locked and tested under Monk
  T.eq(ws.map(t => t.weaponType).sort().join(), ['Flail', 'Greatsword', 'Polearm', 'Scimitar', 'Staff'].join());
  const sword = ws.find(t => t.weaponType === 'Greatsword');
  T.ok(_techniqueWhirlwind([sword.id], 'Greatsword'), 'owner of the technique');
  T.eq(_techniqueWhirlwind([], 'Greatsword'), null, 'not owned');
  T.eq(_techniqueWhirlwind([sword.id], 'Dagger'), null, 'wrong weapon type');
});
test('Techniques', 'Whirlwind: targets in reach (allies too, not self, not anyone on the ground), stamina up front, one swing each', async T => {
  T.map();
  const me = T.token('T_me', 50, 50, 'character', 'T_me');
  const a = T.token('T_a', 51, 50, 'character', 'T_a');       // an ally, in reach
  const b = T.token('T_b', 50, 51, 'creature', 'T_b');        // a monster, in reach
  const far = T.token('T_far', 90, 90, 'creature', 'T_far');  // out of reach
  const dead = T.token('T_dead', 50, 49, 'creature', 'T_dead');
  const prone = T.token('T_prone', 49, 50, 'creature', 'T_prone'), out = T.token('T_out', 49, 49, 'creature', 'T_out');
  T.stub('getTokenSize', () => 0);
  T.stub('_pathFindToken', () => me);
  T.stub('getConditions', id => id === dead.id ? new Set(['dead']) : id === prone.id ? new Set(['prone']) : id === out.id ? new Set(['unconscious']) : new Set());
  T.stub('_pctDistFt', () => 3);
  const reachFt = 6 * 0 + 1000 / (mapScalePPF || 1); // wide enough for the near tokens, nothing like 90% away
  const ids = _whirlTargets('char::T_me', 12);
  T.ok(ids.includes(a.id) && ids.includes(b.id), 'ally and monster are swept');
  T.ok(!ids.includes(me.id) && !ids.includes(dead.id) && !ids.includes(far.id), 'not self, the dead, or the far');
  T.ok(!ids.includes(prone.id) && !ids.includes(out.id), 'bodies that are prone or unconscious are skipped');
  // stamina check and the swing chain
  const swings = [];
  T.stub('showToast', () => {});
  T.stub('logCombat', () => {});
  T.stub('_whirlTargets', () => [a.id, b.id]);
  T.stub('_whirlEnd', () => { _whirl = null; });
  T.stub('enterAttackMode', () => {});
  T.stub('exitAttackMode', () => {});
  T.stub('attackTokenClick', id => { swings.push([id, attackWhirl && attackWhirl.n, attackWhirl && attackWhirl.last]); return true; });
  let stam = 1;
  T.stub('getEntity', () => ({ name: 'Me', attrs: { Stamina: stam }, damage: { stamina: 0 } }));
  T.eq(startWhirlwind('char::T_me', 'Greatsword', 'Slash', 4), false, 'one Stamina is not enough for two targets');
  T.eq(swings.length, 0);
  stam = 5;
  T.eq(startWhirlwind('char::T_me', 'Greatsword', 'Slash', 4), true);
  T.eq(JSON.stringify(swings), JSON.stringify([[a.id, 2, false]]), 'first swing carries n=2');
  _whirlNext();
  T.eq(JSON.stringify(swings[1]), JSON.stringify([b.id, 2, true]), 'second swing is flagged last');
});
test('Techniques', 'Numb and Lunge exist for exactly their weapon types', async T => {
  const types = f => TECHNIQUES.filter(t => t[f]).map(t => t.weaponType).sort().join();
  T.eq(types('numb'), ['Club', 'Staff', 'Whip'].join());
  T.eq(types('lunge'), ['Knife', 'Longsword', 'Rapier', 'Short Sword'].join());
  const numb = TECHNIQUES.find(t => t.numb && t.weaponType === 'Whip');
  T.ok(_techniqueFlag([numb.id], 'Whip', 'numb'), 'found by weapon');
  T.eq(_techniqueFlag([numb.id], 'Club', 'numb'), null, 'a different weapon type');
});
test('Techniques', 'Numb: arm and leg Fumble/Slow chances use the d10 even when armor soaked the hit', async T => {
  T.stub('_partRole', (bt, part) => part);
  const base = { toughnessMax: 10, finalDamage: 0, damageType: 'slash', bodyType: 'Humanoid', numbDmg: 10 };
  T.near(_locEffectChance('fumble', Object.assign({ hitPart: 'arm' }, base)), 1, 0.001, 'd10 of 10 on a 10 Toughness target');
  T.near(_locEffectChance('slowed', Object.assign({ hitPart: 'leg' }, base, { numbDmg: 5 })), 0.5, 0.001);
  T.near(_locEffectChance('stunned', Object.assign({ hitPart: 'head' }, base)), 0, 0.001, 'heads are not affected');
  T.near(_locEffectChance('fumble', Object.assign({ hitPart: 'arm' }, base, { finalDamage: 8, numbDmg: 3 })), 0.8, 0.001, 'real damage counts when higher');
  const eff = HIT_EFFECTS.find(e => e.key === 'fumble');
  T.stub('_armHasItem', () => true);
  T.ok(eff.gate(Object.assign({ hitPart: 'arm', conds: new Set() }, base)), 'gate opens on a 0-damage Numb hit');
  T.ok(!eff.gate(Object.assign({ hitPart: 'arm', conds: new Set() }, base, { numbDmg: 0 })), 'but not without Numb');
});
test('Techniques', 'Lunge: a Sentinel does not react to a lunger, and attacking it uses up the stance', async T => {
  T.map();
  const mover = T.token('m', 40, 50, 'creature', 'Em');
  const sent = T.token('s', 50, 50, 'creature', 'Es', ['sentinel']);
  T.stub('_pathFindToken', cid => cid === 'creature::m' ? mover : sent);
  T.stub('_isEnemyOf', () => true);
  T.stub('_sentinelCanReact', () => true);
  T.stub('logCombat', () => {});
  T.stub('_sentinelZoneCheck', (w, x, y) => x >= 45); // entering from x=40 toward 50
  const run = lunging => { T.stub('_isLunging', () => lunging); return _findSentinelCrossings('creature::m', { x_pct: 40, y_pct: 50 }, { x_pct: 50, y_pct: 50 }, false); };
  T.stub('_sentinelMeleeReachFt', () => 6);
  _lungedPast = {};
  T.eq(run(false).length, 1, 'no lunge: the sentinel reacts');
  T.eq(run(true).length, 0, 'lunging: bypassed whatever the reach');
  const rec = _lungedPast['creature::m'];
  T.ok(rec && rec.sentinels.has('creature::s'), 'the sentinel is remembered for the attack');
  T.ok(!_consumeLungedSentinel('creature::m', 'creature::other'), 'an unrelated target does not use up a stance');
  T.ok(_consumeLungedSentinel('creature::m', 'creature::s'), 'attacking it uses up its stance');
  T.ok(!_consumeLungedSentinel('creature::m', 'creature::s'), 'only once');
  _lungedPast = {};
});

test('App integrity', 'update prompt: reads the published VERSION and only shows for a different one', async T => {
  const html = await (await fetch('index.html?_=' + Date.now(), { cache: 'no-store' })).text();
  T.eq(_newVersionFromHtml(html), VERSION, 'the published page names the running version');
  document.getElementById('update-banner')?.remove();
  _showUpdateBanner(VERSION);
  T.ok(!document.getElementById('update-banner'), 'same version: no banner');
  _showUpdateBanner('v9.9.9');
  T.ok(document.getElementById('update-banner') && /v9\.9\.9/.test(document.getElementById('update-banner').textContent), 'newer version: banner');
  document.getElementById('update-later').click();
  T.ok(!document.getElementById('update-banner'), 'dismissed');
  _showUpdateBanner('v9.9.9');
  T.ok(!document.getElementById('update-banner'), 'stays dismissed for that version');
  _showUpdateBanner('v9.9.10');
  T.ok(document.getElementById('update-banner'), 'a still newer version brings it back');
  document.getElementById('update-banner')?.remove(); _updateDismissedFor = '';
});

test('Placement', 'dropped tokens cluster at the center without stacking', async T => {
  T.map();
  T.stub('viewportCenterPlacement', () => ({ x_pct: 50, y_pct: 50 }));
  const saveTokens = mapTokens, saveMap = activeMapId;
  activeMapId = 'm1'; mapTokens = {}; _recentDrops = [];
  const placed = [];
  for (let i = 0; i < 7; i++) {
    const p = clusteredCenterPlacement();
    placed.push(p);
    mapTokens['t' + i] = { id: 't' + i, map_id: 'm1', x_pct: p.x_pct, y_pct: p.y_pct };
  }
  mapTokens = saveTokens; activeMapId = saveMap; _recentDrops = [];
  T.near(placed[0].x_pct, 50, 0.01, 'first token sits at the center');
  let minD = 1e9, maxD = 0;
  for (let i = 0; i < 7; i++) {
    maxD = Math.max(maxD, Math.hypot(placed[i].x_pct - 50, placed[i].y_pct - 50) * 10);
    for (let j = i + 1; j < 7; j++) minD = Math.min(minD, Math.hypot(placed[i].x_pct - placed[j].x_pct, placed[i].y_pct - placed[j].y_pct) * 10);
  }
  T.ok(minD >= TOKEN_SIZE * 0.8, 'no two tokens overlap (min gap ' + minD.toFixed(1) + 'px)');
  T.ok(maxD <= TOKEN_SIZE * 1.3, 'seven tokens stay within one ring of the center');
});

test('Items tool', 'the picker lists weapons, equipment and consumables, and a placed item is a normal ground item', async T => {
  const cat = _itemToolCatalog();
  T.eq(cat.map(g => g.group).join(), 'Weapons,Equipment,Consumables', 'three groups');
  T.ok(cat[0].names.includes('Sword, Long') && cat[1].names.length > 3 && cat[2].names.length > 0, 'each group has items');
  const inserted = [];
  const savedTokens = mapTokens, savedMap = activeMapId, savedCamp = currentCampaignId;
  activeMapId = 'm1'; currentCampaignId = 'c1';
  T.stub('upsertTokenElement', () => {}); T.stub('refreshTokenPanel', () => {});
  T.stubObj(sb, 'from', () => ({ insert: row => { inserted.push(row); return { select: () => ({ single: async () => ({ data: { ...row, id: 'tk1' }, error: null }) }) }; } }));
  try {
    await _placeItemAt('Sword, Long', 40, 60);
    const row = inserted[0];
    T.eq(row.entity_type, 'item'); T.eq(row.label, 'Sword, Long'); T.eq(row.x_pct, 40);
    const payload = JSON.parse(row.conditions[0].slice(5));
    T.eq(payload.kind, 'weapon', 'a weapon is carried as a weapon');
    T.eq(payload.record.name, 'Sword, Long');
    await _placeItemAt(cat[1].names[0], 10, 10);
    T.eq(JSON.parse(inserted[1].conditions[0].slice(5)).kind, 'equipment', 'equipment is carried as equipment');
  } finally { mapTokens = savedTokens; activeMapId = savedMap; currentCampaignId = savedCamp; }
});

test('Preferences', 'quick roll and active-character centering: defaults, saved to the account, and quick roll follows the preference', async T => {
  const saved = currentUser, savedLs = (() => { try { return localStorage.getItem('gt_quickroll'); } catch (e) { return null; } })();
  try { localStorage.removeItem('gt_quickroll'); } catch (e) {}
  const sent = [];
  T.stubObj(sb.auth, 'updateUser', async arg => { sent.push(arg); return { data: { user: Object.assign({}, currentUser, { user_metadata: Object.assign({}, currentUser.user_metadata, arg.data) }) }, error: null }; });
  currentUser = { id: 'u', email: 'x@y.z', user_metadata: {} };
  T.eq(_prefGet('quick_roll'), false, 'quick roll is off by default');
  T.eq(_prefGet('center_active'), true, 'centering is on by default');
  T.eq(await _prefSet('center_active', false), true, 'saving works');
  T.eq(_prefGet('center_active'), false, 'now off');
  T.eq(sent[0].data.prefs.center_active, false, 'sent to the account');
  await _prefSet('quick_roll', true);
  T.eq(_rollerQuick(), true, 'the roller follows the preference');
  T.eq(sent[1].data.prefs.center_active, false, 'saving one preference keeps the other');
  currentUser = saved;
  try { savedLs === null ? localStorage.removeItem('gt_quickroll') : localStorage.setItem('gt_quickroll', savedLs); } catch (e) {}
});

test('Ammunition', 'bows use Arrows, crossbows use Bolts; a bundle opens into single rounds and each shot spends one; creatures are untracked', async T => {
  T.eq(_ammoTypeFor('Bow, Hunting').key, 'Arrows'); T.eq(_ammoTypeFor('Crossbow, Light').key, 'Crossbow Bolts');
  T.eq(_ammoTypeFor('Dart'), null, 'darts and javelins are thrown, not shot'); T.eq(_ammoTypeFor('Sling Stone'), null);
  { const at = _ammoTypeFor('Bow, War 50 Pounds'), bt = _ammoTypeFor('Crossbow, Light');
    T.eq(_ammoCountIn([{ name: 'War Arrow', qty: 1 }, { name: 'War Arrow', qty: 2 }, { name: 'Quiver', qty: 1 }, { name: 'Arrows (×20)', qty: 1 }], at), 23, 'custom arrow names count, bundles too');
    T.eq(_ammoCountIn([{ name: 'Iron Bolt', qty: 5 }, { name: 'War Arrow', qty: 9 }], bt), 5, 'bolts are separate from arrows'); }
  T.eq(_ammoTypeFor('Bow, War 50 Pounds').key, 'Arrows'); T.eq(_ammoTypeFor('Composite Bow').key, 'Arrows'); T.eq(_ammoTypeFor('Longbow').key, 'Arrows');
  T.eq(_ammoTypeFor('Heavy Crossbow').key, 'Crossbow Bolts'); T.eq(_ammoTypeFor('Arbalest').key, 'Crossbow Bolts'); T.eq(_ammoTypeFor('Bowie Knife'), null);
  const row = { equipment: [{ name: 'Arrows (×20)', qty: 2, unitWt: 2 }, { name: 'Backpack', qty: 1, unitWt: 2 }] };
  T.stub('_entityCacheRow', () => row);
  T.stub('_syncOwnBuilder', () => {});
  T.stub('updateEntity', async (ref, patch) => { Object.assign(row, patch); return true; });
  T.eq(_ammoInfoForRef('char::a', 'Bow, War').count, 40, 'two bundles of 20');
  T.eq(_ammoInfoForRef('creature::x', 'Bow, War'), null, 'creatures are not tracked');
  T.eq(_ammoInfoForRef('char::a', 'Sword, Long'), null, 'only projectile weapons');
  T.eq(await _spendAmmo('char::a', 'Bow, War'), true);
  T.eq(_ammoInfoForRef('char::a', 'Bow, War').count, 39, 'one arrow gone');
  const single = row.equipment.find(e => e.name === 'Arrows');
  T.eq(single.qty, 19, 'the opened bundle became 19 single arrows'); T.near(single.unitWt, 0.1, 0.001, 'at a twentieth of the bundle weight');
  T.eq(row.equipment.find(e => e.name === 'Arrows (×20)').qty, 1, 'one sealed bundle left');
  for (let i = 0; i < 38; i++) await _spendAmmo('char::a', 'Bow, War');
  T.eq(_ammoInfoForRef('char::a', 'Bow, War').count, 1, 'down to the last arrow');
  T.eq(await _spendAmmo('char::a', 'Bow, War'), true);
  T.eq(_ammoInfoForRef('char::a', 'Bow, War').count, 0);
  T.ok(!row.equipment.some(e => /Arrows/.test(e.name)), 'the empty stack is removed');
  T.eq(await _spendAmmo('char::a', 'Bow, War'), false, 'nothing left to fire');
  T.ok(row.equipment.some(e => e.name === 'Backpack'), 'other gear untouched');
});

test('Ammunition', 'catalog ammunition fits by type, adjusts the damage, is bought by the number as one stack, and a hit round lodges in the target', async T => {
  const saved = EQUIPMENT.slice();
  EQUIPMENT.push({ name: 'Fire Arrow', wt: 0.1, price: 5, ammoFor: 'Bow, Arrows', ammoType: 'burn', ammoDmg: 2 });
  EQUIPMENT.push({ name: 'Bodkin Bolt', wt: 0.1, price: 4, ammoFor: 'Crossbow', ammoDmg: -1 });
  try {
    T.ok(_ammoDef('Fire Arrow') && !_ammoDef('Backpack'), 'only items with an ammunition list are ammunition');
    T.ok(_ammoFitsWeapon(_ammoDef('Fire Arrow'), 'Bow, War'), 'a bow takes arrows');
    T.ok(!_ammoFitsWeapon(_ammoDef('Fire Arrow'), 'Crossbow, Light'), 'a crossbow does not');
    T.ok(_ammoFitsWeapon(_ammoDef('Bodkin Bolt'), 'Crossbow, Light'), 'a crossbow takes bolts by its type');
    const adj = _ammoAdjustedRow({ damageMax: 10, damageType: 'pierce' }, _ammoDef('Fire Arrow'));
    T.eq(adj.damageMax, 12, 'the adjustment lands on the weapon maximum'); T.eq(adj.damageType, 'burn', 'its own damage type');
    T.eq(_ammoAdjustedRow({ damageMax: 10 }, _ammoDef('Bodkin Bolt')).damageMax, 9, 'negative adjustments lower it');
    const row = { equipment: [{ name: 'Fire Arrow', qty: 3, unitWt: 0.1 }, { name: 'Arrows', qty: 5, unitWt: 0.1 }], stats: {} };
    const trow = { equipment: [{ name: 'Sack', qty: 1, unitWt: 1 }] };
    T.stub('_entityCacheRow', ref => ref === 'char::a' ? row : ref === 'char::t' ? trow : null);
    T.stub('_syncOwnBuilder', () => {});
    T.stub('updateEntity', async (ref, patch) => { Object.assign(ref === 'char::a' ? row : trow, patch); return true; });
    T.eq(_ammoInfoForRef('char::a', 'Bow, War').count, 8, 'catalog and plain arrows both count');
    T.eq(_ammoPick('char::a', 'Bow, War').name, 'Fire Arrow', 'the catalog stack is used first');
    T.eq(await _spendAmmo('char::a', 'Bow, War', 'Fire Arrow'), true);
    T.eq(row.equipment.find(e => e.name === 'Fire Arrow').qty, 2, 'a round of the named stack is spent');
    await _lodgeAmmo({ ammoItem: { name: 'Fire Arrow', wt: 0.1 }, targetEntityType: 'character', targetEntityId: 't' });
    await _lodgeAmmo({ ammoItem: { name: 'Fire Arrow', wt: 0.1 }, targetEntityType: 'character', targetEntityId: 't' });
    T.eq(trow.equipment.find(e => e.name === 'Fire Arrow').qty, 2, 'rounds that hit pile up as ONE stack in the target');
    T.ok(trow.equipment.some(e => e.name === 'Sack'), 'their other gear is untouched');
    await _lodgeAmmo({ ammoItem: null, targetEntityType: 'character', targetEntityId: 't' });
    T.eq(trow.equipment.length, 2, 'a thrown weapon lodges nothing');
    _ammoChoice['char::a|Bow, War'] = 'Arrows';
    row.equipment.push({ name: 'Fire Arrow', qty: 0, unitWt: 0.1 });
    T.eq(_ammoPick('char::a', 'Bow, War').name, 'Fire Arrow', 'a stack the player did not choose is still available when only it has rounds');
  } finally { EQUIPMENT.length = 0; saved.forEach(e => EQUIPMENT.push(e)); }
});

test('Ammunition', 'a round that hits a spawned monster is carried by it and shows in its loot', async T => {
  const mrow = { equipment: [], weapons: [], held_items: {}, stats: {} };
  T.stub('_entityCacheRow', ref => ref === 'creature::m1' ? mrow : null);
  T.stub('_syncOwnBuilder', () => {});
  T.stub('updateEntity', async (ref, patch) => { Object.assign(mrow, patch); return true; });
  await _lodgeAmmo({ ammoItem: { name: 'Arrows', wt: 0.1 }, targetEntityType: 'creature', targetEntityId: 'm1' });
  await _lodgeAmmo({ ammoItem: { name: 'Arrows', wt: 0.1 }, targetEntityType: 'creature', targetEntityId: 'm1' });
  T.eq(mrow.equipment.length, 1, 'one stack'); T.eq(mrow.equipment[0].qty, 2, 'two rounds');
  const loot = _lootItems('creature::m1', 'char::a');
  T.ok(loot.some(l => l.name === 'Arrows' && l.qty === 2), 'the loot window offers them');
  const old = { weapons: [] };
  T.stub('_entityCacheRow', () => old);
  await _lodgeAmmo({ ammoItem: { name: 'Arrows', wt: 0.1 }, targetEntityType: 'creature', targetEntityId: 'x' });
  T.ok(!old.equipment, 'a creature row without the equipment column is left alone, not written to');
});

test('Ammunition', 'the GM can add gear to a spawned monster and remove it again', async T => {
  const row = { equipment: [{ name: 'Rope', qty: 1, unitWt: 5 }], weapons: [{ name: 'Rusty Knife' }], held_items: {} };
  T.stub('_entityCacheRow', () => row);
  T.stub('updateEntity', async (ref, patch) => { Object.assign(row, patch); return true; });
  const ent = { ref: 'creature::g1' };
  await _paGearAdd(ent, 'Rope', 2);
  T.eq(row.equipment.find(e => e.name === 'Rope').qty, 3, 'equipment stacks');
  await _paGearAdd(ent, 'Torch', 4);
  T.eq(row.equipment.find(e => e.name === 'Torch').qty, 4, 'a new stack with its quantity');
  await _paGearRemove(ent, 'equipment', 0);
  T.ok(!row.equipment.some(e => e.name === 'Rope'), 'a stack comes off');
  await _paGearRemove(ent, 'weapon', 0);
  T.eq(row.weapons.length, 0, 'and so does a weapon');
  T.ok(_paGearEditHtml(ent).includes('Gear it carries'), 'the editor renders');
});

test('Leveling', 'the GM can set XP for a monster template or an NPC; players and characters of other people stay read-only', async T => {
  const w = window;
  const d = w.document, chk = d.getElementById('is-template-chk'), input = d.getElementById('char-xp-input');
  const was = chk.checked;
  try {
    T.stub('isGM', () => true);
    chk.checked = true;
    gmSetXp('192');
    T.eq(d.getElementById('char-level').textContent, '3', 'the level follows the XP');
    T.eq(d.getElementById('char-xp-display').textContent, '192');
    T.eq(input.style.display, '', 'the GM gets a box to type in');
    chk.checked = false; w.eval("_charOwnerId = 'someone-else'");
    T.eq(_canSetXp(), false, 'not for the character of another person');
    T.stub('isGM', () => false); chk.checked = true;
    T.eq(_canSetXp(), false, 'never for a player');
  } finally {
    chk.checked = was;
    w.eval('_charOwnerId = null; _xpGmEdited = false; characterXP = 0; _refreshLevelFromXp();');
  }
});

test('Characters', 'saving a character never changes its owner, even when the GM saves it', async T => {
  const row = { user_id: 'gm', name: 'Grimey', stats: { PlayerName: 'The GM', XP: 5 } };
  const out = _charUpdateRow(row, { user_id: 'matt', stats: { PlayerName: 'Matt' } }, 'gm');
  T.ok(!('user_id' in out), 'the owner is not written');
  T.eq(out.stats.PlayerName, 'Matt', 'the player keeps their name on the sheet');
  T.eq(out.stats.XP, 5); T.eq(out.name, 'Grimey');
  T.eq(row.user_id, 'gm', 'the row used for a first save is untouched');
  T.eq(_charUpdateRow(row, { user_id: 'gm', stats: {} }, 'gm').stats.PlayerName, 'The GM', 'your own character takes your current name');
});

test('Checks', 'the GM check dialog numbers: difficulty, modifier, attributes, trained and untrained; silent rolls stay with the GM', async T => {
  const ent = { name: 'Pip', attrs: { Intuition: 12, ManualDex: 14, Logic: 15, Knowledge: 15 }, skills: { Archery: 1 } };
  T.eq(_checkPct(ent, 'a:Intuition', 'Normal', 0).pct, 60, 'attribute x 5');
  T.eq(_checkPct(ent, 'a:Intuition', 'Difficult', 0).pct, 30);
  T.eq(_checkPct(ent, 'a:Intuition', 'Normal', -15).pct, 45, 'the modifier moves the threshold');
  T.eq(_checkPct(ent, 'a:Intuition', 'Easy', 50).pct, 100, 'never above 100');
  T.eq(_checkPct(ent, 's:Archery', 'Normal', 0).note, 'trained');
  T.eq(_checkPct(ent, 's:Alchemy', 'Normal', 0).pct, 1, 'education that needs training still has the 1% floor'); T.eq(_checkPct(ent, 's:Alchemy', 'Normal', 20).pct, 20, 'plus a GM bonus');
  T.eq(_checkPct(ent, 's:Dodge', 'Normal', 0).note, 'untrained');
  const sent = [], logged = [];
  T.stub('_checkToks', () => [{ t: { label: 'Pip' }, ref: 'char::p', key: 'p', pc: true }]);
  T.stub('getEntity', () => ent);
  T.stub('logCombat', x => logged.push(x));
  const savedCh = mapChannel; mapChannel = { send: m => sent.push(m) };
  try {
  _chk.who = new Set(['p']); _chk.spec = 'a:Intuition'; _chk.diff = 'Normal'; _chk.mod = 0;
  _checkRun(true);
  T.eq(sent.length, 0, 'silent sends nothing'); T.eq(logged.length, 0, 'and logs nothing');
  T.ok(_chk.results.p && _chk.results.p.roll >= 1, 'but the GM has the roll');
  _chk.mod = 5; _checkRun(false);
  const call = sent.find(m => m.event === 'call-for-roll');
  T.eq(call.payload.targets.p, 65, 'the call carries the number with the modifier');
  T.ok(_chk.results.p.waiting, 'waiting on the player');
  _checkRollResult({ callId: _chk.callId, charId: 'p', roll: 10, pct: 65, ok: true, name: 'Pip' });
  T.eq(_chk.results.p.ok, true, 'the result comes back');
  _chk.who = null; _chk.results = {}; _chk.callId = null; _chk.spec = ''; _chk.mod = 0;
  } finally { mapChannel = savedCh; }
});

test('Checks', 'the final attributes are listed under their own group headings, none left out', async T => {
  const d = document.createElement('div'); d.id = 'gmc-picks'; document.body.appendChild(d);
  try {
    _chk.filter = ''; _checkRenderPicks();
    for (const h of ['Physical attributes', 'Movement attributes', 'Cognitive attributes', 'Senses attributes']) T.ok(d.textContent.includes(h), h);
    T.eq(d.querySelectorAll('[data-v^="a:"]').length, ATTRIBUTES.length, 'every attribute has a button');
  } finally { d.remove(); }
});

test('Checks', 'out of combat only a 01 always succeeds; combat rolls keep 01-05, on the roller too', async T => {
  T.eq(_checkPassed(1, 1), true); T.eq(_checkPassed(3, 1), false, 'a 3 is no free success on a check');
  T.eq(_checkPassed(3, 1, 5), true, 'but is in combat or on a save');
  T.eq(_checkPassed(96, 100), false, '96 and up always fails');
  let opts = null;
  T.stub('getEntity', () => ({ name: 'Pip', attrs: {} }));
  T.stub('openRoller', o => { opts = o; });
  _calledRoll('char::p', 'Alchemy', 'Normal', 1, null);
  T.eq(opts.critMax, 1, 'the roller is told it is a check');
});

test('Monk', 'Catch and Return to Sender: offered against missiles to a Monk with a free hand; a caught weapon changes hands', async T => {
  T.eq(_catchChance({ ManualDex: 14, PhysCoord: 15 }), 29, 'Dex plus Coordination');
  T.ok(_isEmptyHand(null) && _isEmptyHand('Bare Handed') && _isEmptyHand('Bare Handed (Innate)') && !_isEmptyHand('Knife'), 'a Bare Handed entry is still an empty hand');
  T.ok(_techniqueSummary({ catch: true }) !== 'no effect' && _techniqueSummary({ returnToSender: true }) !== 'no effect', 'described on the Techniques list');
  T.eq(_chosenDefense('Catch (29% to catch)', 0).reduction, 0, 'a player who picks Catch is not treated as No Defense'); T.eq(_catchModeFromLabel('Return to Sender (29% to catch)'), 'return'); T.eq(_chosenDefense('No Defense', 0), null); T.eq(_catchableMissile('Bow, War', false, null), 'Arrows'); T.eq(_catchableMissile('Knife', true, null), 'Knife');
  const rows = { 'char::m': { held_items: {}, weapons: [], equipment: [] }, 'char::a': { held_items: { right: 'Knife' }, weapons: [{ name: 'Knife', wt: 1 }], equipment: [] } };
  const held = ref => ({ name: ref, held: { right: rows[ref].held_items.right || null, left: rows[ref].held_items.left || null }, attrs: { ManualDex: 14, PhysCoord: 15 } });
  T.stub('getEntity', held); T.stub('_entityCacheRow', ref => rows[ref]); T.stub('_syncOwnBuilder', () => {});
  T.stub('updateEntity', async (ref, p) => { Object.assign(rows[ref], p); return true; });
  T.stub('_handHoldingWeapon', () => 'right');
  T.stub('getConditions', () => new Set());
  let ids = ['monk-catch', 'monk-return'];
  T.stub('_combatantTechIds', () => ids);
  const tok = { id: 't', entity_type: 'character', entity_id: 'm' };
  const offer = thrown => { const o = []; _addCatchOptions(o, tok, { catchState: {}, missile: 'x', thrown }); return o.map(x => x.label.split(' (')[0]).join(','); };
  T.eq(offer('Knife'), 'Catch,Return to Sender');
  T.eq(offer(null), 'Catch', 'arrows and bolts do not go back');
  ids = []; T.eq(offer('Knife'), '', 'not without the technique');
  await _takeCaughtMissile({ missile: 'Knife', thrown: 'Knife', attackerCombatantId: 'char::a' }, 'char::m', 'left');
  T.eq(rows['char::m'].held_items.left, 'Knife', 'in the hand'); T.eq(rows['char::m'].weapons.length, 1, 'and carried');
  T.eq(rows['char::a'].weapons.length, 0, 'gone from the thrower'); T.eq(rows['char::a'].held_items.right, null);
  await _takeCaughtMissile({ missile: 'Arrows', thrown: null, ammoItem: { wt: 0.1 } }, 'char::m', 'right');
  T.eq(rows['char::m'].equipment[0].qty, 1, 'a caught arrow joins the pack');
});

test('Web', 'a web holds its target until it breaks free; strength scales with the spinner; a stronger web wins; fire burns it away', async T => {
  T.eq(_webStrength({ attrs: { Power: 80 } }, 'natural'), 80, 'a natural web is as strong as the spider\'s Power');
  T.eq(_webStrength({ attrs: { Power: 5 } }, 'natural'), WEB.minStrength, 'a weak spinner still holds');
  T.eq(_webStrength({ attrs: { Quintessence: 55, Power: 10 } }, 'spell'), 55, 'a spell web is as strong as the caster\'s Quintessence');
  T.token('v', 50, 50, 'creature', 'V', []);
  T.stub('_atSharedRound', () => 3);
  T.stub('setConditions', async (id, ch) => {
    const t = mapTokens[id], set = new Set(t.conditions);
    for (const [c, on] of ch) on ? set.add(c) : set.delete(c);
    t.conditions = [...set];
  });
  await applyWeb('v', 60);
  T.ok(mapTokens.v.conditions.includes('webbed') && mapTokens.v.conditions.includes('web:60:3'), 'webbed with its strength and round');
  await applyWeb('v', 40);
  T.eq(mapTokens.v.conditions.filter(c => c.startsWith('web:')).join(), 'web:60:3', 'a weaker second web does not loosen the first');
  await applyWeb('v', 90);
  T.eq(mapTokens.v.conditions.filter(c => c.startsWith('web:')).join(), 'web:90:3', 'a stronger one tightens it, and there is still only one marker');
  await applyWeb('v', 60); // (stays 90)
  mapTokens.v.conditions = ['webbed', 'web:60:3'];
  const strong = { attrs: { Power: 60 }, baseAttrs: { Power: 60 } }, weak = { attrs: { Power: 20 }, baseAttrs: { Power: 20 } };
  T.eq(_recoverTarget(strong, 'v', 'webbed').pct, 50, 'equal Power and web strength: even odds');
  T.eq(_recoverTarget(weak, 'v', 'webbed').pct, 25, 'a weaker victim struggles longer');
  T.stub('_atSharedRound', () => 5);
  T.eq(_recoverTarget(weak, 'v', 'webbed').pct, 45, 'two more rounds stuck: +10% each');
  T.eq(_recoverTarget({ attrs: { Power: 1 }, baseAttrs: { Power: 1 } }, 'v', 'webbed').pct >= WEB.floorPct, true, 'never below the floor');
  const a = _clipRoute([{ x_pct: 10, y_pct: 10 }, { x_pct: 20, y_pct: 10 }], { stuck: true });
  T.eq(a.points.length, 1, 'a webbed token cannot move'); T.eq(a.stop, 'web');
  T.eq(_clipRoute([{ x_pct: 10, y_pct: 10 }, { x_pct: 20, y_pct: 10 }], {}).points.length, 2, 'free to move without it');
  const s = new Set(['webbed', 'web:60:3', 'prone']); _burnAwayWeb(s);
  T.eq([...s].join(), 'prone', 'fire burns the web away');
  T.ok(SPELLS.concat(DEFAULT_SPELLS).some(x => x.name === 'Web' && x.setsCondition === 'webbed'), 'the Web spell exists');
  T.ok(DEFAULT_MELEE_WEAPONS.some(x => x.weapon === 'Spinnerets' && x.webs > 0 && x.naturalSlot === 'tail'), 'Spinnerets is a natural weapon that webs');
  T.eq(DEFAULT_RACE_DATA['Giant Spider'].BodyType, 'Insect');
  T.ok(DEFAULT_ENCHANTMENTS.some(x => x.spell === 'Web'), 'an enchantment casts it');
});

test('Grenade', 'Molotov, Bottled Lightning and Acid Vial are throwables with their own damage type and a condition on a failed save', async T => {
  const want = { 'Molotov Cocktail': ['burn', 'burning'], 'Bottled Lightning': ['shock', 'stunned'], 'Acid Vial': ['corrode', 'corroding'] };
  for (const [name, [cat, cond]] of Object.entries(want)) {
    const c = DEFAULT_CONSUMABLES.find(x => x.name === name);
    T.ok(c, name + ' exists');
    const g = _grenadeSpell(c);
    T.eq(g.damageCategory, cat, name + ' damage type'); T.eq(g.setsCondition, cond, name + ' condition');
    T.ok(g.secondaryChance > 0 && g.secondaryChance <= 100, name + ' chance'); T.eq(g.blowback, 0, name + ' does not throw bodies about');
    T.ok(_isBlastSpell(g), name + ' resolves as a blast (halves on a save)');
    T.ok(CONDITION_DEFS.some(d => d.key === cond), cond + ' is a real condition');
  }
  T.eq(_grenadeSpell(DEFAULT_CONSUMABLES.find(x => x.name === 'Arcane Grenade')).setsCondition, '', 'the Arcane Grenade sets none');
});

// ── Full-body figure ─────────────────────────────────────────────────────────
test('Figure', 'a full-body figure shows to the GM and owner always, to others only while the token is fully visible', async T => {
  T.token('T_figtok', 10, 10, 'creature');
  const el = document.createElement('div');
  el.id = 'token-T_figtok';
  document.body.appendChild(el); // T._end removes [id^="token-T_"]
  const mk = over => Object.assign({ type: 'creature', tokenId: 'T_figtok', figureUrl: 'a/b.webp' }, over);

  T.stub('isGM', () => false);
  T.ok(_figureShown(mk(), false), 'a fully visible token shows it');
  el.classList.add('token-shadow');
  T.ok(!_figureShown(mk(), false), 'a shadow in the dark hides it');
  el.classList.remove('token-shadow');
  el.style.display = 'none';
  T.ok(!_figureShown(mk(), false), 'a token out of sight hides it');
  T.ok(_figureShown(mk(), true), "the owner's own sheet always shows it");
  T.ok(!_figureShown(mk({ tokenId: null }), false), 'a creature that is not on the map shows nothing');
  T.ok(_figureShown(mk({ tokenId: null, type: 'char' }), false), 'a party character who is not on the map still shows it');
  T.stub('isGM', () => true);
  T.ok(_figureShown(mk(), false), 'the GM always sees it');

  T.stub('isGM', () => false);
  T.eq(_paFigureHtml(mk({ figureUrl: '' }), false), '', 'no image, no card');
  el.style.display = '';
  T.ok(_paFigureHtml(mk(), false).includes('pa-figure'), 'a visible token renders the figure card');
});

// ── Scout / class-limited techniques ────────────────────────────────────────
test('Scout', 'the Scout class, its allowance, and the techniques manager class picker', async T => {
  T.ok(TECHNIQUE_CLASSES.includes('Scout'), 'Scout is a class');
  T.eq(DEFAULT_TECHNIQUE_ALLOWANCE.Scout, 3, 'a Scout gets 3 techniques per level');
  T.ok([...document.querySelectorAll('#sel-charclass option')].some(o => o.value === 'Scout'), 'the class picker offers Scout');
  const saved = TECHNIQUES.map(t => JSON.parse(JSON.stringify(t)));
  try {
    const i = TECHNIQUES.findIndex(t => t.id === 'bow-1'); T.ok(i >= 0, 'bow-1 exists');
    delete TECHNIQUES[i].classes;
    T.ok(_techAvailableToClass(TECHNIQUES[i], 'Caster'), 'no classes = open to everybody');
    T.stub('writeConfigToDisk', () => {});
    setTechniqueClass(i, 'Scout', true, null); setTechniqueClass(i, 'Warrior', true, null);
    T.eq(TECHNIQUES[i].classes, ['Warrior', 'Scout'], 'ticking classes writes them in class order');
    T.ok(_techAvailableToClass(TECHNIQUES[i], 'Scout') && !_techAvailableToClass(TECHNIQUES[i], 'Caster'), 'limited to the ticked classes');
    setTechniqueClass(i, 'Scout', false, null); setTechniqueClass(i, 'Warrior', false, null);
    T.ok(TECHNIQUES[i].classes === undefined, 'unticking every class opens it to everybody again');
    T.ok(_techClassPicker(i, TECHNIQUES[i]).includes('Scout'), 'the picker lists Scout');
  } finally { TECHNIQUES.length = 0; TECHNIQUES.push(...saved); }
});

test('Scout', 'class-dependent level bonuses: three class stats plus one chosen stat per level', async T => {
  T.eq(_levelBonusMap('Scout', 1, []), {}, 'level 1 has no bonus');
  T.eq(_levelBonusMap('Scout', 3, ['Strength', 'Memory']), { Endurance: 2, Agility: 2, Senses: 2, Strength: 1, Memory: 1 }, 'Scout level 3 with two picks');
  T.eq(_levelBonusMap('Warrior', 2, ['Senses']), { Endurance: 1, Strength: 1, Agility: 1, Senses: 1 }, 'Warrior level 2');
  T.eq(_levelBonusMap('Caster', 2, ['Endurance']), { Endurance: 1, Quintessence: 1, Intellect: 1 }, 'a pick of a class stat is ignored');
  T.eq(_levelBonusMap('Monk', 3, ['Senses', 'Senses']).Senses, 2, 'the same stat can be picked on different levels');
  T.eq(_levelBonusMap('Scout', 3, ['Strength']).Strength, 1, 'an unchosen pick adds nothing yet');
  T.eq(_levelPickChoices('Disciple').length, 4, 'four stats are left to choose from');
  for (const c of TECHNIQUE_CLASSES) T.eq(_classLevelStats(c).length, 3, c + ' has three class stats');
});

test('Spells', 'the spell book learn list has an (i) button that expands the full spell card', async T => {
  const savedQ = statValues.Quintessence, savedF = spellBookFilter;
  try {
    statValues.Quintessence = 5; spellBookFilter = 'All'; _spellBookOpen.clear();
    T.stub('buildSpellBookFilters', () => {});
    buildSpellBookPanel();
    const box = document.getElementById('spellbook-list');
    T.ok(box.querySelector('button[onclick^="toggleSpellBookDetail"]'), 'every spell has an (i) button');
    T.ok(!box.querySelector('.ps-row'), 'details start collapsed');
    toggleSpellBookDetail(SPELLS[0].name);
    T.ok(box.querySelectorAll('.ps-row').length > 3, 'the card opens with the spell details');
    T.ok(box.innerHTML.includes('Range'), 'the card shows the range');
    toggleSpellBookDetail(SPELLS[0].name);
    T.ok(!box.querySelector('.ps-row'), 'and closes again');
  } finally { statValues.Quintessence = savedQ; spellBookFilter = savedF; _spellBookOpen.clear(); }
});

test('Import', 'an exported character file keeps its spells, quick spells and purse (top-level fields)', async T => {
  const saved = { k: [...characterKnownSpells], q: [...characterQuickSpells], p: characterPence, id: currentCharacterId };
  try {
    applyCharacterData({ name: 'Imported', knownSpells: ['Fire Rose', 'Misted Form'], quickSpells: ['Fire Rose', 'Nope'], pence: 42, stats: { Strength: 10, Endurance: 10, Agility: 10, Memory: 10, Intellect: 10, Senses: 10, Quintessence: 5 } });
    T.eq(characterKnownSpells, ['Fire Rose', 'Misted Form'], 'known spells survive an import');
    T.eq(characterQuickSpells, ['Fire Rose'], 'quick spells survive (only known ones)');
    T.eq(characterPence, 42, 'the purse survives');
  } finally { characterKnownSpells = saved.k; characterQuickSpells = saved.q; characterPence = saved.p; currentCharacterId = saved.id; }
});

test('Enchantments', "the builder's Final Attributes include a worn ring's passive effect (Night Eyes: Night Vision +10)", async T => {
  const list = document.getElementById('equip-list');
  const savedWorn = { ...characterWorn };
  const tr = document.createElement('tr'); tr.innerHTML = '<td>Ring of Night Eyes</td><td>1</td><td>0</td>';
  try {
    const base = calcAttributes();
    list.appendChild(tr);
    characterWorn = {};
    T.eq(Math.round(calcAttributesWithEnchants(base).NightVision), Math.round(base.NightVision), 'carried but not worn: no effect');
    characterWorn = { ringR: 'Ring of Night Eyes' };
    T.near(calcAttributesWithEnchants(base).NightVision, base.NightVision + 10, 0.01, 'worn: Night Vision +10');
    T.near(calcAttributesWithEnchants(base).DayVision, base.DayVision, 0.01, 'other attributes unchanged');
  } finally { tr.remove(); characterWorn = savedWorn; }
});

test('Armor', 'worn armor Dexterity / Coordination modifiers apply by slot and add up', async T => {
  const owned = [
    { id: 'a', dexMod: -10, coordMod: -4, visionMod: 0, hearingMod: 0 },
    { id: 'b', dexMod: -10, coordMod: -4 },
    { id: 'c', dexMod: -10, coordMod: -4 },
    { id: 'd', dexMod: -10, coordMod: -4, visionMod: -20 },
  ];
  const tot = _armorModTotals(owned, { rarm: 'a', larm: 'b', torso: 'c', head: 'd' });
  T.eq(tot.dex, -20, 'Dexterity counts only on the two arm slots');
  T.eq(tot.coord, -12, 'Coordination counts on torso and arms, not the head');
  T.eq(tot.vision, -20, 'vision still counts on the head');
  const out = _applyArmorMods({ ManualDex: 20, PhysCoord: 50, DayVision: 10, NightVision: 10, Hearing: 10 }, tot);
  T.near(out.ManualDex, 16, 0.001, 'Manual Dexterity -20%');
  T.near(out.PhysCoord, 44, 0.001, 'Physical Coordination -12%');
  T.near(out.NightVision, 8, 0.001, 'Night Vision -20%');
  T.ok(!_armorModsAny(_armorModTotals([], {})), 'no armor, no modifiers');
});

test('Damage', 'bonus damage applies before armor; technique damage is added after the weapon cap', async T => {
  T.random(0.99);
  T.stub('applyDamage', async (ty, id, d) => { got = d; });
  T.stub('getArmorDR', () => 3);
  T.stub('getEntity', () => ({ bodyType: 'Humanoid' }));
  T.stub('_combatantTechBonus', () => ({ damage: 2, dmgNames: ['Knife'] }));
  let got = null, role = 'torso';
  T.stub('_partRole', () => role);
  const ctx = { targetEntityType: 'creature', targetEntityId: 'x', targetTokenId: null, atkPower: 8,
    weaponRow: { weapon: 'Knife', action: 'Stab', damageMax: 5, maxPowerMod: 0.5 }, actionLabel: 'Stab', attackerCombatantId: 'a' };
  await _applyDamageAfterHit(Object.assign({}, ctx), 'Torso', 'Torso', 50);
  T.eq(got, 3, 'torso: roll ~4 - 3 armor, +2 technique');
  role = 'head'; got = null;
  await _applyDamageAfterHit(Object.assign({}, ctx), 'Head', 'Head', 50);
  T.eq(got, 9, 'head: (roll ~4 x2 - 3 armor) + 2 x2 technique');
  role = 'torso'; got = null;
  await _applyDamageAfterHit(Object.assign({}, ctx, { stealth: true }), 'Torso', 'Torso', 50);
  T.eq(got, 9, 'stealth doubles before armor too');
  T.stub('getConditions', () => new Set(['unconscious', 'asleep']));
  T.stub('_runHitEffects', async () => {}); T.stub('_checkDownedState', async () => null); T.stub('logCombat', () => {});
  T.stub('getEntity', () => ({ bodyType: 'Humanoid', baseAttrs: { Toughness: 10 }, conditions: new Set() }));
  got = null;
  await _applyDamageAfterHit(Object.assign({}, ctx, { targetTokenId: 't' }), 'Torso', 'Torso', 50);
  T.eq(got, 9, 'an unconscious target takes an extra helping of damage');
  T.stub('getConditions', () => new Set());
  T.stub('_combatantTechBonus', () => ({ damage: 10, dmgNames: ['x'] }));
  got = null;
  await _applyDamageAfterHit(Object.assign({}, ctx), 'Torso', 'Torso', 50);
  T.eq(got, 11, 'technique damage is not limited by the weapon max (1 + 10)');
});

test('Cover', 'missile cover takes a share off the target number; 90% cover rolls hits as head shots', async T => {
  const opts = [{ label: 'Evade', reduction: 20 }].concat(COVERAGE_OPTIONS.map(c => ({ label: c.label, reduction: 0, coverage: c.pct, coverName: c.label, locBias: c.locBias || null })));
  const priced = _coverageOptions(opts, 60);
  T.eq(priced[0].reduction, 20, 'other defenses are untouched');
  T.eq(priced[1].reduction, 30, '50% of 60'); T.ok(/Half Coverage \(50%\) \(−30\)/.test(priced[1].label), priced[1].label);
  T.eq(priced[2].reduction, 54, '90% of 60'); T.eq(priced[2].locBias, 'head');
  T.eq(priced[1].locBias, null, 'half cover does not steer the hit');
  T.eq(_coverageBiasPart('Humanoid', 'head'), 'head');
  T.eq(_coverageBiasPart('Humanoid', null), null);
  let legs = 0, heads = 0;
  for (let i = 0; i < 400; i++) { const k = rollHitLocation('Humanoid', _coverageBiasPart('Humanoid', 'head')); if (/leg/.test(k)) legs++; if (k === 'head') heads++; }
  T.eq(legs, 0, 'no leg hits behind 90% cover'); T.ok(heads > 160, 'mostly head hits: ' + heads + '/400');
  T.eq(_coverageOptions(opts, null), opts, 'no number, no change');
});

test('Speed', 'a quarter of the body plus all the gear cuts Top Speed proportionally; people of every size land in a believable range', async T => {
  // Real-world anchor: a sustained run is about 9-12 ft/s for an average adult, 13-16 for a fit one (see the speed research).
  const body = (w, spd = 10) => ({ Speed: spd, Power: 11, PhysCoord: 12, _weight: w }); // capacity = 10 x 34 = 340
  T.near(calcMaxSpeed(body(184), 184), 10 * (1 - 46 / 340), 0.001, 'an unburdened body costs a quarter of its weight');
  T.near(calcMaxSpeed(body(184), 184 + 34), 10 * (1 - 80 / 340), 0.001, '34 lb of gear adds its full weight to the load');
  T.near(calcMaxSpeed(body(184, 20), 184 + 34), 2 * calcMaxSpeed(body(184), 184 + 34), 0.001, 'twice the Top Speed loses the same share, not the same feet');
  T.near(calcMaxSpeed(body(184), 100), 10 * (1 - 25 / 340), 0.001, 'a carried total below body weight counts as a lighter body, never as gear');
  T.near(calcMaxSpeed({ Speed: 10, Power: 10, PhysCoord: 10 }, 3000), 1, 0.001, 'crushed by load: it crawls at 10% of Top Speed, never stops');
  T.eq(calcMaxSpeed({ Speed: 12, Power: 0, PhysCoord: 0 }, 50), 12, 'no capacity known: no penalty');
  // Human, Halfling, and the species the GM tunes down (Ogre x0.7, Firbolg x0.9) carrying 30 lb of gear
  const folk = [
    { n: 'Halfling', a: { Speed: 9, Power: 8.8, PhysCoord: 12, _weight: 25 }, lo: 7, hi: 10 },
    { n: 'Human', a: { Speed: 10, Power: 11, PhysCoord: 12, _weight: 182 }, lo: 7, hi: 10 },
    { n: 'Ogre', a: { Speed: 9.8, Power: 27.7, PhysCoord: 9, _weight: 722 }, lo: 5, hi: 8 },
    { n: 'Firbolg', a: { Speed: 12.6, Power: 23.1, PhysCoord: 10, _weight: 531 }, lo: 8, hi: 11 },
  ];
  for (const f of folk) {
    const v = calcMaxSpeed(f.a, f.a._weight + 30);
    T.ok(v >= f.lo && v <= f.hi, `${f.n} moves ${v.toFixed(1)} ft/s, expected ${f.lo}-${f.hi}`);
  }
  T.ok(calcMaxSpeed(folk[2].a, 752) < calcMaxSpeed(folk[1].a, 212), 'a heavy, slow species is slower than a human');
});

test('Movement', 'a round is 3 seconds: three gaits, and a move never goes past 3 seconds of Speed', async T => {
  T.eq(GAITS.map(g => g.name), ['Walk', 'Jog', 'Run'], 'no fourth gait');
  T.eq(GAITS.map(g => g.cost), [0, 1, 2]);
  T.eq(MOVE_MAX_SECS, 3);
  T.eq([0.5, 1, 1.5, 2, 2.5, 3, 4].map(_gaitForSecs), [0, 0, 1, 1, 2, 2, 2], 'seconds map to Walk / Jog / Run and never past Run');
  T.eq(VIGILANT_GAIT_NOISE.length, GAITS.length, 'one noise multiplier per gait');
});

test('Config', 'config tables sort A-Z, case-insensitively, keeping the order of rows that share a name', async T => {
  const rows = [{ weapon: 'sword', action: 'Slash' }, { weapon: 'Axe', action: 'Chop' }, { weapon: 'Sword', action: 'Stab' }, { weapon: 'axe', action: 'Hook' }];
  _alphaSort(rows, 'weapon');
  T.eq(rows.map(r => r.action), ['Chop', 'Hook', 'Slash', 'Stab'], 'by name, ties keep their order');
  T.eq(_alphaSort([['wolf', 1], ['Bat', 2], ['ogre', 3]], e => e[0]).map(e => e[1]), [2, 3, 1], 'a key function works for entries');
  T.eq(_alphaSort([{ name: 'b' }, {}, { name: 'a' }], 'name').map(r => r.name), [undefined, 'a', 'b'], 'a missing name sorts first, no crash');
});

test('Cover', 'standing in cover you see out of it; what is outside shows only as a shape', async T => {
  T.map();
  const area = { type: 'conceal', name: 'Thicket', hide: 25, points: [{ x_pct: 40, y_pct: 40 }, { x_pct: 60, y_pct: 40 }, { x_pct: 60, y_pct: 60 }, { x_pct: 40, y_pct: 60 }] };
  T.stub('_concealAreas', () => [area]);
  const me = T.token('me', 50, 50), mate = T.token('mate', 55, 55), out = T.token('out', 80, 50);
  T.ok(!_fogOccluderSegments({ x: 500, y: 500 }).some(s => s[0].x === 400 || s[1].x === 400), 'the viewer in the patch has no wall from its edges');
  T.ok(_fogOccluderSegments({ x: 100, y: 100 }).length >= 4, 'from outside the patch still blocks sight');
  T.ok(!_viewerInCoverSeesShape(mate, me), 'a token in the same patch is seen clearly');
  T.ok(_viewerInCoverSeesShape(out, me), 'a token outside the patch is a shape');
  T.ok(!_viewerInCoverSeesShape(me, out), 'a viewer in the open sees normally');
});

test('Config', 'the spell list filters by class and by type, and keeps real row indices', async T => {
  const keep = [SPELLS.slice(), spellMgrClass, spellMgrType];
  try {
    const mk = (name, c, t) => ({ name, magicClass: c, spellType: t, cost: 1, castingTime: 0, memory: 1, difficulty: 1 });
    SPELLS.length = 0;
    SPELLS.push(mk('Zap', 'Fire', 'Attack'), mk('Bless', 'Light', 'Buff/Debuff'), mk('Blaze', 'Fire', 'Buff/Debuff'));
    spellMgrClass = 'Fire'; spellMgrType = 'All';
    T.eq(SPELLS.filter(_spellMgrMatches).map(s => s.name).sort(), ['Blaze', 'Zap']);
    spellMgrType = 'Attack';
    T.eq(SPELLS.filter(_spellMgrMatches).map(s => s.name), ['Zap'], 'both filters apply together');
    spellMgrClass = 'All'; spellMgrType = 'All';
    T.eq(SPELLS.filter(_spellMgrMatches).length, 3, 'All shows everything');
  } finally { SPELLS.length = 0; keep[0].forEach(s => SPELLS.push(s)); spellMgrClass = keep[1]; spellMgrType = keep[2]; }
});

test('Clock', 'the game clock formats, adds time in every unit and rejects nonsense', async T => {
  T.eq(formatGameClock(0), 'Day 1 · 00:00'); T.eq(formatGameClock(28800), 'Day 1 · 08:00');
  T.eq(formatGameClock(86400 + 3600 * 14 + 60 * 30), 'Day 2 · 14:30');
  T.eq(_gameClockParts(3 * 604800 + 5), { day: 22, hh: 0, mm: 0, ss: 5 });
  T.eq(_gameTimeSeconds(8, 'hour'), 28800, 'a nights sleep'); T.eq(_gameTimeSeconds(7, 'days'), 604800, 'a week, plural unit');
  T.eq(_gameTimeSeconds(1.5, 'hour'), 5400, 'fractions work'); T.eq(_gameTimeSeconds(10, 'minute'), 600);
  T.eq(_gameTimeSeconds(0, 'hour'), 0); T.eq(_gameTimeSeconds(-3, 'hour'), 0); T.eq(_gameTimeSeconds('x', 'hour'), 0); T.eq(_gameTimeSeconds(5, 'fortnight'), 0);
  T.eq(COMBAT_ROUND_SECONDS, 3, 'a round is three seconds');
  T.eq(_gameTimePhrase(1, 'hour'), '1 hour'); T.eq(_gameTimePhrase(8, 'hours'), '8 hours');
  T.ok(GAME_TIME_PRESETS.every(q => _gameTimeSeconds(q.n, q.unit) > 0), 'every preset is a real amount of time');
});

test('Effects', 'spell effect durations: units, the old buff-minutes text, maintained spells, readable time left', async T => {
  T.eq(_fxSpellSeconds({ durationN: 10, durationUnit: 'rounds' }), 30, '10 rounds is 30 seconds');
  T.eq(_fxSpellSeconds({ durationN: 2, durationUnit: 'hours' }), 7200); T.eq(_fxSpellSeconds({ durationN: 3, durationUnit: 'days' }), 259200);
  T.eq(_fxSpellSeconds({ maintained: true, durationN: 5, durationUnit: 'hours' }), 0, 'a maintained spell has no timer');
  T.eq(_fxSpellSeconds({ name: 'x' }), 0, 'no duration, no timer');
  T.eq(_fxSpellSeconds({ buffAttr: 'Power', buffMinutes: '20' }), 1200, 'the old buff minutes still work');
  const r = _fxSpellSeconds({ buffAttr: 'Power', buffMinutes: '10-100' }); T.ok(r >= 600 && r <= 6000, 'a range is rolled: ' + r);
  T.eq(_fxTimeLeft(130, 100), '10 rounds'); T.eq(_fxTimeLeft(103, 100), '1 round'); T.eq(_fxTimeLeft(100 + 1500, 100), '25 min');
  T.eq(_fxTimeLeft(100 + 3600 * 5 + 600, 100), '5 hr 10 min'); T.eq(_fxTimeLeft(100 + 86400 * 4, 100), '4 days'); T.eq(_fxTimeLeft(50, 100), '1 round', 'never negative');
  const rec = { s: 'Fire Shield', c: 'Betty', ct: 'tk1', e: 500, k: 'timed', cond: 'glow' };
  const parsed = _fxParse(new Set(['bleeding', 'fx:' + JSON.stringify(rec), 'fx:{broken', 'buff:Power:3']));
  T.eq(parsed.length, 1, 'only valid fx markers'); T.eq(parsed[0].s, 'Fire Shield'); T.eq(parsed[0].c, 'Betty');
});
test('Effects', 'a timed effect ends when the clock passes it, unwinding its condition and buff', async T => {
  T.map();
  const tk = T.token('t1', 50, 50);
  const old = JSON.stringify({ s: 'Mage Light', c: 'Betty', ct: 'c1', e: 100, k: 'timed', cond: 'magelight' });
  const live = JSON.stringify({ s: 'Haste', c: 'Betty', ct: 'c1', e: 9999, k: 'timed', buff: 'Speed:3' });
  const held = JSON.stringify({ s: 'Ice Shield', c: 'Betty', ct: 'c1', e: null, k: 'maintained' });
  tk.conditions = ['fx:' + old, 'fx:' + live, 'fx:' + held, 'magelight', 'buffed', 'buff:Speed:3'];
  const calls = [];
  T.stub('setCondition', async (id, key, on) => { calls.push((on ? '+' : '-') + key.slice(0, 12)); tk.conditions = tk.conditions.filter(c => c !== key); if (on) tk.conditions.push(key); });
  T.stub('logCombat', () => {});
  const before = gameSeconds; gameSeconds = 200;
  try { await _expireSpellEffects(); } finally { gameSeconds = before; }
  T.ok(calls.some(c => c === '-magelight'), 'its condition is cleared: ' + calls.join(','));
  T.ok(!tk.conditions.some(c => c.startsWith('fx:') && c.includes('Mage Light')), 'its record is gone');
  T.ok(tk.conditions.some(c => c.includes('Haste')), 'a later effect stays'); T.ok(tk.conditions.some(c => c.includes('Ice Shield')), 'a maintained one stays');
  T.ok(tk.conditions.includes('buffed') && tk.conditions.includes('buff:Speed:3'), 'a buff that has not ended is untouched');
});

test('Effects', 'the token callout lists each effect with its caster and time left', async T => {
  T.map();
  const tk = T.token('t1', 50, 50);
  tk.conditions = ['fx:' + JSON.stringify({ s: 'Haste', c: 'Betty', ct: 'c1', e: gameSeconds + 600, k: 'timed' }), 'fx:' + JSON.stringify({ s: 'Ice Shield', c: 'Orin', ct: 'c2', e: null, k: 'maintained' }), 'bleeding'];
  const html = _fxCalloutHTML('t1');
  T.ok(html.includes('Haste') && html.includes('cast by Betty') && html.includes('10 min left'), 'timed row');
  T.ok(html.includes('Ice Shield') && html.includes('maintained') && html.includes('data-caster="c2"'), 'maintained row names its caster token');
  T.ok(!html.includes('bleeding'), 'ordinary conditions are not listed');
  const el = document.createElement('div'); document.body.appendChild(el);
  try { _fxRefreshBadge('t1', el, getConditions('t1')); T.eq(el.querySelector('.token-fx-badge')?.textContent, '✨2', 'badge shows the count'); }
  finally { el.remove(); }
});

test('Clock', 'night runs 19:00 to 06:00 and a clock-following map is dark by the clock, other maps by their own setting', async T => {
  T.eq(_isNightTime(5 * 3600 + 59 * 60), true, '05:59 is night'); T.eq(_isNightTime(6 * 3600), false, '06:00 is day');
  T.eq(_isNightTime(18 * 3600 + 59 * 60), false, '18:59 is day'); T.eq(_isNightTime(19 * 3600), true, '19:00 is night');
  T.eq(_isNightTime(86400 * 3 + 2 * 3600), true, 'works on later days');
  const keep = [gameSeconds, _gameClockOk, mapDarkFlag, mapFollowClock];
  try {
    _gameClockOk = true; gameSeconds = 12 * 3600;
    mapFollowClock = false; mapDarkFlag = true; T.eq(_effectiveMapDark(), true, 'always dark stays dark at noon');
    mapDarkFlag = false; T.eq(_effectiveMapDark(), false, 'always day');
    mapFollowClock = true; T.eq(_effectiveMapDark(), false, 'clock at noon is day'); gameSeconds = 22 * 3600; T.eq(_effectiveMapDark(), true, 'clock at 22:00 is night');
    _gameClockOk = false; T.eq(_effectiveMapDark(), false, 'no clock available: falls back to the map flag');
  } finally { [gameSeconds, _gameClockOk, mapDarkFlag, mapFollowClock] = keep; }
});

test('Effects', 'potion durations: a number, a range, or a unit, rolled when drunk', async T => {
  T.eq(_fxParseDurationText('20'), 1200, 'bare number is minutes'); T.eq(_fxParseDurationText('2 hours'), 7200); T.eq(_fxParseDurationText('10 rounds'), 30);
  T.eq(_fxParseDurationText('1 day'), 86400); T.eq(_fxParseDurationText(''), 0); T.eq(_fxParseDurationText('a while'), 0); T.eq(_fxParseDurationText('5 fortnights'), 0);
  T.random(0); T.eq(_fxParseDurationText('2-4 hours'), 7200, 'bottom of the range'); T.random(0.999999); T.ok(_fxParseDurationText('2-4 hours') >= 14390, 'top of the range');
  T.eq(_fxSpellSeconds({ name: 'Night Eyes', buffAttr: 'Night Vision', buffMinutes: '30' }), 1800, 'a potion record uses the same rule');
  T.eq(_fxSpellSeconds({ name: 'Plain', buffMinutes: '30' }), 0, 'no buff, no timer');
  T.ok(_fxByLine({ c: 'Betty', i: 1 }).startsWith('from Betty') && _fxByLine({ c: 'Betty' }).startsWith('cast by Betty'), 'items are "from", spells "cast by"');
});

test('Effects', 'a Frost Fang slow ending keeps real leg wounds and clears its own markers', async T => {
  T.map();
  const tk = T.token('t1', 50, 50);
  tk.conditions = ['fx:' + JSON.stringify({ s: 'Frost Fang', c: 'Betty', ct: 'c1', e: 100, k: 'timed', cond: 'slowed' }), 'slowed', 'legdmg:frostbite', 'legdmg:LeftLeg', 'slowsince:4'];
  T.stub('setCondition', async (id, key, on) => {
    if (!on && key === 'slowed') tk.conditions = tk.conditions.filter(c => c !== 'slowed' && !c.startsWith('legdmg:')); // the real sweep
    else tk.conditions = tk.conditions.filter(c => c !== key);
    if (on) tk.conditions.push(key);
  });
  T.stub('logCombat', () => {});
  const before = gameSeconds; gameSeconds = 200;
  try { await _expireSpellEffects(); } finally { gameSeconds = before; }
  T.ok(!tk.conditions.includes('slowed') && !tk.conditions.includes('legdmg:frostbite') && !tk.conditions.some(c => c.startsWith('slowsince:')), 'the spell is fully gone: ' + tk.conditions.join(','));
  T.ok(tk.conditions.includes('legdmg:LeftLeg'), 'a real leg wound stays');
});

test('Effects', 'a Web spell with a duration is tracked and dissolves on the clock', async T => {
  T.map();
  const tk = T.token('t1', 50, 50); tk.conditions = [];
  T.stub('applyWeb', async () => { tk.conditions.push('webbed', 'web:30:1'); return true; });
  T.stub('setCondition', async (id, key, on) => { if (!on && key === 'webbed') tk.conditions = tk.conditions.filter(c => c !== 'webbed' && !c.startsWith('web:')); else tk.conditions = tk.conditions.filter(c => c !== key); if (on) tk.conditions.push(key); });
  T.stub('logCombat', () => {});
  const keep = [gameSeconds, _gameClockOk]; _gameClockOk = true; gameSeconds = 1000;
  try {
    await _applySpellCondition('t1', 'webbed', { name: 'Betty', tokenId: 'c1' }, { name: 'Web', durationN: 3, durationUnit: 'rounds' });
    T.eq(_fxParse(tk.conditions).length, 1, 'the web gets an effect record');
    gameSeconds = 1010; await _expireSpellEffects();
    T.ok(!tk.conditions.includes('webbed') && !tk.conditions.some(c => c.startsWith('web:') || c.startsWith('fx:')), 'it dissolves: ' + tk.conditions.join(','));
  } finally { [gameSeconds, _gameClockOk] = keep; }
});

test('Ranged', 'a missed missile strays on a bell curve: never inside the target, mostly near misses, rarely wild', async T => {
  let seed = 12345; const lcg = () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; };
  T.stubObj(Math, 'random', lcg);
  const N = 4000, half = 4, miss = 30, sigma = STRAY_SIGMA_BASE_DEG + STRAY_SIGMA_PER_POINT_DEG * miss;
  let min = 1e9, max = 0, within1 = 0, within2 = 0, left = 0;
  for (let i = 0; i < N; i++) {
    const d = _strayDeviation(miss, half);
    min = Math.min(min, d.deg); max = Math.max(max, d.deg);
    if (d.deg - half <= sigma) within1++;
    if (d.deg - half <= 2 * sigma) within2++;
    if (d.side < 0) left++;
  }
  T.ok(min >= half, 'never closer than the edge of the target: ' + min.toFixed(2));
  T.ok(max <= half + STRAY_MAX_SIGMAS * sigma + 0.001, 'capped at 3 sigma: ' + max.toFixed(1));
  T.ok(within1 / N > 0.62 && within1 / N < 0.74, 'about 68% within one sigma: ' + (within1 / N).toFixed(3));
  T.ok(within2 / N > 0.92 && within2 / N < 0.98, 'about 95% within two: ' + (within2 / N).toFixed(3));
  T.ok(left / N > 0.45 && left / N < 0.55, 'left and right are even: ' + (left / N).toFixed(3));
  // a worse miss widens the bell
  let a = 0, b = 0; for (let i = 0; i < 2000; i++) { a += _strayDeviation(2, 0).deg; b += _strayDeviation(80, 0).deg; }
  T.ok(b > a * 2, 'a terrible miss strays further than a close one: ' + (a / 2000).toFixed(1) + ' vs ' + (b / 2000).toFixed(1));
  T.ok(_strayDeviation(10, 99).deg >= STRAY_MAX_HALF_ANGLE_DEG, 'a huge near target is capped, not 90 degrees');
});

test('Classes', 'Soulbound and Primalist exist and each class has its own school of magic', async T => {
  T.ok(TECHNIQUE_CLASSES.includes('Soulbound') && TECHNIQUE_CLASSES.includes('Primalist'), 'both classes are listed');
  T.eq(CLASS_MAGIC, { Caster: 'Arcane', Disciple: 'Deific', Soulbound: 'Demonic', Primalist: 'Nature' });
  T.ok(_classLevelStats('Soulbound').length === 3 && _classLevelStats('Primalist').length === 3, 'they level three stats like every class');
  T.ok(DEFAULT_TECHNIQUE_ALLOWANCE.Soulbound > 0 && DEFAULT_TECHNIQUE_ALLOWANCE.Primalist > 0, 'they have a technique allowance');
});
test('Classes', 'in your own school education counts double; outside it, Quintessence and Memory Points double', async T => {
  const demon = { name: 'Hellfire', magicClass: 'Demonic', cost: 5, difficultyStat: 'Logic', difficultyValue: 10 };
  const nature = { name: 'Thorns', magicClass: 'Nature', cost: 4, difficultyStat: 'Logic', difficultyValue: 10 };
  const sk = SKILLS.filter(s => s.type === 'Demonic').slice(0, 1).map(s => s.name);
  T.ok(sk.length === 1, 'there is a Demonic skill to test with');
  const mk = (cls, type) => ({ type: type || 'char', stats: { CharClass: cls }, skills: Object.fromEntries(sk.map(n => [n, 1])), attrs: { Logic: 10 } });
  T.eq(_spellSkillBonus(mk('Soulbound'), demon), 10, 'Soulbound: Demonic education is double (+10)');
  T.eq(_spellSkillBonus(mk('Caster'), demon), 5, 'another class gets the normal +5');
  T.eq(_spellQuintCost(mk('Soulbound'), demon), 5, 'own school: listed cost'); T.eq(_spellQuintCost(mk('Soulbound'), nature), 8, 'other school: double');
  T.eq(_spellQuintCost(mk('Primalist'), nature), 4); T.eq(_spellQuintCost(mk('Warrior'), nature), 8, 'a class with no school pays double for everything');
  T.eq(_spellQuintCost(mk('Soulbound', 'creature'), nature), 4, 'creatures cast at the listed cost');
  T.eq(_spellQuintCost(mk('Caster'), { ...nature, _ench: {} }), 4, 'an enchanted item is not a class spell');
  const attrs = { Logic: 10 };
  T.eq(_spellMemoryCost(attrs, demon, 'Soulbound'), 5, 'own school: normal Memory Points'); T.eq(_spellMemoryCost(attrs, demon, 'Primalist'), 10, 'off school: double');
  T.eq(_spellMemoryCost({ Logic: 8 }, demon, 'Primalist'), 14, 'the deficiency surcharge doubles too ((5+2)x2)');
});

test('Classes', 'a spell listed for a class costs normal for it, without the doubled education; Soulbound feel armor half as much', async T => {
  const heal = { name: 'Minor Heal', magicClass: 'Deific', cost: 4, difficultyStat: 'Logic', difficultyValue: 10, alsoClasses: ['Monk'] };
  const monk = { type: 'char', stats: { CharClass: 'Monk' }, skills: {}, attrs: { Logic: 10 } };
  const scout = { type: 'char', stats: { CharClass: 'Scout' }, skills: {}, attrs: { Logic: 10 } };
  T.eq(_spellQuintCost(monk, heal), 4, 'a Monk pays the listed cost for a spell listed for Monks'); T.eq(_spellQuintCost(scout, heal), 8, 'a Scout does not');
  T.eq(_spellMemoryCost({ Logic: 10 }, heal, 'Monk'), 4, 'normal Memory Points too'); T.eq(_spellMemoryCost({ Logic: 10 }, heal, 'Scout'), 8);
  T.eq(_spellMemoryCost({ Logic: 10 }, { ...heal, alsoClasses: undefined }, 'Monk'), 8, 'an empty list changes nothing');
  const sk = SKILLS.filter(s => s.type === 'Deific').slice(0, 1).map(s => s.name);
  const monkEd = { ...monk, skills: Object.fromEntries(sk.map(n => [n, 1])) };
  T.eq(_spellSkillBonus(monkEd, heal), 5, 'a listed spell gets the normal education bonus, not double');
  T.eq(_classImpedanceMult('Soulbound'), 0.5); T.eq(_classImpedanceMult('Caster'), 1); T.eq(_classImpedanceMult('Warrior'), 1);
});

test('Classes', 'worn armor hinders a Soulbound casting demonic magic only half as much', async T => {
  // A made-up piece name, so no armor template overrides the impedance: 4 x size 5 = 20%.
  const armor = { ArmorOwned: [{ id: 'zzp', name: 'Zz Test Plate', size: 5, impedance: 4 }], ArmorEquipped: { torso: 'zzp' } };
  const mk = cls => getEntity(T.char('zz' + cls, { stats: Object.assign({ CharClass: cls }, armor) }));
  const demon = { magicClass: 'Demonic' };
  const warlock = mk('Soulbound'), caster = mk('Caster');
  T.eq(caster.arcaneImpedance, 20, 'full interference for another class');
  T.eq(warlock.arcaneImpedance, 10, 'half for a Soulbound');
  T.eq(_spellSuccessCap(caster, demon), 75, 'Caster casting demonic magic');
  T.eq(_spellSuccessCap(warlock, demon), 85, 'Soulbound casting demonic magic');
});

test('Builder', 'leaving the character builder only asks about saving when the sheet has changed', async T => {
  let sheet = { name: 'Droz', stats: { Strength: 10 } };
  T.stub('gatherCharacterData', () => sheet);
  let asked = 0;
  T.stub('styledConfirm', async () => { asked++; return false; });
  _charBaseline = null;
  T.eq(_charIsDirty(), true, 'with no baseline (an import, or nothing loaded) it counts as unsaved');
  _charMarkClean();
  T.eq(_charIsDirty(), false, 'right after a load or save it is clean');
  T.eq(await _offerSaveBeforeLeavingCharDesign(), true, 'clean: lets you through'); T.eq(asked, 0, '...without asking');
  sheet = { name: 'Droz', stats: { Strength: 11 } };
  T.eq(_charIsDirty(), true, 'a stat change makes it dirty');
  await _offerSaveBeforeLeavingCharDesign(); T.eq(asked, 1, 'dirty: asks to save');
  _charBaseline = null;
});

// ── Monk ─────────────────────────────────────────────────────────────────────
test('Monk', 'the Monk class, its class-locked techniques, the bare-handed Block / Iron Fist unlocks and Soul Armor', async T => {
  T.ok(TECHNIQUE_CLASSES.includes('Monk'), 'Monk is a class');
  T.eq(DEFAULT_TECHNIQUE_ALLOWANCE.Monk, 2, 'a Monk gets 2 techniques per level');
  const ids = ['monk-block-1', 'monk-block-2', 'monk-block-3', 'monk-iron-fist', 'monk-soul-armor', 'monk-tornado'];
  for (const id of ids) T.ok(DEFAULT_TECHNIQUES.some(x => x.id === id), id + ' is a default technique');
  const lvl = id => DEFAULT_TECHNIQUES.find(x => x.id === id).minLevel;
  T.eq(lvl('monk-iron-fist'), 2, 'Iron Fist is level 2'); T.eq(lvl('monk-soul-armor'), 3, 'Soul Armor is level 3'); T.eq(lvl('monk-tornado'), 4, 'Tornado is level 4');
  const th = id => DEFAULT_TECHNIQUES.find(x => x.id === id);
  T.ok(_techAvailableToClass(th('monk-tornado'), 'Monk'), 'a Monk can choose Tornado');
  T.ok(!_techAvailableToClass(th('monk-tornado'), 'Warrior'), 'a Warrior cannot');
  T.ok(_techAvailableToClass(th('unarmed-1'), 'Warrior'), 'a normal technique stays open to every class');

  const row = (w, a) => MELEE_WEAPONS.find(r => r.weapon === w && r.action === a);
  const block = row('Bare Handed', 'Block'), fist = row('Bare Handed', 'Iron Fist');
  T.ok(block && block.reqTechnique === 'monk-block-1', 'the default bare-handed Block requires Monk Block I');
  T.ok(fist && fist.reqTechnique === 'monk-iron-fist' && fist.damageType === 'crush', 'the default Iron Fist requires its technique and is Smash damage');
  T.ok(!_rowUnlocked([], block), 'no technique, no bare-handed Block');
  T.ok(_rowUnlocked(['monk-block-1'], block), 'Monk Block I unlocks it');
  T.ok(!_rowUnlocked(['monk-block-2'], block), 'tier II alone does not');
  T.ok(!_rowUnlocked([], fist) && _rowUnlocked(['monk-iron-fist'], fist), 'Iron Fist needs its technique');
  T.ok(!_rowUnlocked(null, fist), 'a monster (no techniques) never gets it');
  T.ok(_rowUnlocked([], row('Bare Handed', 'Smash')) && _rowUnlocked(null, { weapon: 'Sword, Long', action: 'Slash' }), 'rows without a Req. Technique are open to everybody');
  T.ok(_rowUnlocked(['x-1'], { weapon: 'Knife', action: 'Backstab', reqTechnique: 'x-1' }), 'any weapon can have a technique-only action');
  T.eq(_rowDamageCategory({ damageType: 'burn' }, 'Slash'), 'burn', 'a set Damage Type wins over the action name');
  T.eq(_rowDamageCategory({}, 'Slash'), 'slash', 'blank: guessed from the name (slash)');
  T.eq(_rowDamageCategory({}, 'Iron Fist'), 'crush', 'blank: anything unrecognised is smash');

  T.eq(_soulArmorType(['monk-soul-armor'], 'None'), 'Soul Armor', 'a bare body area gets Soul Armor');
  T.eq(_soulArmorType(['monk-soul-armor'], 'Steel Plate'), 'Steel Plate', 'worn armor wins');
  T.eq(_soulArmorType([], 'None'), 'None', 'without the technique nothing changes');
  T.ok(getArmorDR('Soul Armor', 'slash') > 0, 'Soul Armor has protection');
  T.ok(!ARMOR_PIECES.some(p => p.material === 'Soul Armor'), 'Soul Armor is not sold as a piece');

  T.eq(_techniqueWhirlReach(['monk-tornado'], 'Bare Handed', 0), 5, 'Tornado reaches 5 ft bare-handed');
  T.eq(_techniqueWhirlReach(['monk-tornado'], 'Bare Handed', 8), 8, 'a weapon keeps its own reach');
});

// ── Wall import ──────────────────────────────────────────────────────────────
test('Walls', 'import accepts good walls, skips bad ones, and gives fresh ids', async T => {
  const good = { type: 'line', points: [{ x_pct: 10, y_pct: 10 }, { x_pct: 50, y_pct: 10 }, { x_pct: 50, y_pct: 60.5 }] };
  const txt = JSON.stringify({ format: 'grim-toll-walls', version: 1, walls: [
    good, { ...good, id: 'x' },
    { type: 'line', points: [{ x_pct: 10, y_pct: 10 }] },                                   // one point
    { type: 'line', points: [{ x_pct: -5, y_pct: 10 }, { x_pct: 20, y_pct: 10 }] },         // out of range
    { type: 'spiral', points: [{ x_pct: 1, y_pct: 1 }, { x_pct: 2, y_pct: 2 }] },           // unknown type
    { type: 'rect', points: [{ x_pct: 1, y_pct: 1 }, { x_pct: 2, y_pct: 2 }, { x_pct: 3, y_pct: 3 }] }, // rect needs 2
    { type: 'line', points: [{ x_pct: 20, y_pct: 20 }, { x_pct: 30, y_pct: 20 }], door: true, blocksVision: false },
  ] });
  const r = _wallsFromImport(txt);
  T.eq(r.walls.length, 3, 'usable count');
  T.eq(r.skipped, 4, 'skipped count');
  T.ok(r.walls[0].id !== r.walls[1].id && r.walls[1].id !== 'x', 'ids not fresh');
  T.ok(r.walls[0].blocksVision === true && r.walls[0].blocksMovement === true, 'defaults should block');
  T.ok(r.walls[2].door === true && r.walls[2].open === false && r.walls[2].blocksVision === false, 'door flags');
  T.eq(_wallsFromImport(JSON.stringify([good])).walls.length, 1, 'bare array');
  T.ok(_wallsFromImport('not json').error, 'bad json');
  T.ok(_wallsFromImport('{"a":1}').error, 'no walls list');
});

test('Walls', 'a consumable with a custom name still gets potion art', async T => {
  CONSUMABLES.push({ name: 'Zz Test Blessing', restoreToughness: 0, restoreStamina: 0, restoreBlood: 0, buffAttr: 'Quintessence', buffAmount: 2 });
  try {
    T.eq(_itemIconUrl('Zz Test Blessing'), 'icons/items/potion-4.png', 'buff potion');
    T.eq(_itemIconUrl('Healing Potion'), 'icons/items/potion-1.png', 'name match still wins');
  } finally { CONSUMABLES.pop(); }
});

test('Walls', "a player's heal on another character is handed to the GM instead of being rolled back", async T => {
  const ref = T.char('Pal', { damage: { toughness: 6, stamina: 0, blood: 0, quintessence: 0 } });
  T.stub('refreshUI', () => {}); T.stub('showToast', () => {}); T.stub('_writeErrorToast', () => { throw new Error('should not toast an error'); });
  T.stub('isGM', () => false);
  const sent = [];
  const savedCh = mapChannel; mapChannel = { send: m => sent.push(m.event) };
  T.stubObj(sb, 'from', () => ({ update: () => ({ eq: () => ({ select: async () => ({ data: [], error: null }) }) }) }));
  try {
    const ok = await updateEntity(ref, { damage: { toughness: 1, stamina: 0, blood: 0, quintessence: 0 } });
    T.ok(ok, 'should report success');
    T.eq(T.row(ref).damage.toughness, 1, 'optimistic change kept');
    T.ok(sent.includes('entity-patch-request'), 'request to GM not sent: ' + sent);
  } finally { mapChannel = savedCh; }
});

test('Walls', "a player's wall change is flagged for the GM to save when the database refuses it", async T => {
  T.stub('isGM', () => false); T.stub('scheduleLights', () => {});
  const savedMap = activeMapId; activeMapId = 'T_map';
  const sent = [];
  const savedCh = mapChannel; mapChannel = { send: m => sent.push(m) };
  T.stubObj(sb, 'from', () => ({ update: () => ({ eq: () => ({ select: async () => ({ data: [], error: null }) }) }) }));
  try {
    await saveMapWalls();
    T.ok(sent.length && sent[0].payload.persist === true, 'persist flag missing');
  } finally { mapChannel = savedCh; activeMapId = savedMap; }
});
test('Walls', 'a roller never names a player by their email', async T => {
  T.stub('isGM', () => false);
  const savedUser = currentUser, savedChar = currentCharacterId;
  currentUser = { email: 'someone@example.com', user_metadata: {} }; currentCharacterId = null;
  try { T.ok(!/@/.test(_rollerWho()), 'email leaked: ' + _rollerWho()); } finally { currentUser = savedUser; currentCharacterId = savedChar; }
});
test('Walls', "a waivable save shows Don't resist and counts as failed", async T => {
  T.stub('_rollerBroadcast', () => {});
  let got = null;
  openRoller({ label: 'T save', target: 99, waive: true, onComplete: n => { got = n; } });
  try {
    T.eq(document.getElementById('roller-waive').style.display, 'inline-block', 'button hidden');
    _rollerWaive();
    await new Promise(r => setTimeout(r, 1700));
    T.ok(got === 100, 'waived roll should be an automatic fail, got ' + got);
    T.eq(document.getElementById('roller-result-label').textContent, 'NOT RESISTING', 'label');
  } finally { closeRoller(); }
});
test('Walls', 'Enter roll: a typed number becomes the roll, bad numbers are refused', async T => {
  T.stub('_rollerBroadcast', () => {});
  const savedOn = _rollerManualOn; _rollerManualOn = true;
  let got = null;
  openRoller({ label: 'T manual', target: 50, onComplete: n => { got = n; } });
  try {
    T.eq(_roller.phase, 'manual', 'should wait for a typed number');
    const inp = document.getElementById('roller-manual-val');
    inp.value = '150'; _rollerManualSubmit();
    T.eq(_roller.phase, 'manual', 'out-of-range number should be refused');
    inp.value = '42'; _rollerManualSubmit();
    await new Promise(r => setTimeout(r, 1700));
    T.eq(got, 42, 'typed value should be the roll');
    T.eq(document.getElementById('roller-result-label').textContent, 'SUCCESS', '42 vs 50 should succeed');
  } finally { closeRoller(); _rollerManualOn = savedOn; }
});
test('Walls', "area saves: a player may roll only their own flagged token; the auto button leaves players waiting", async T => {
  T.stub('isGM', () => false);
  const savedTok = mapTokens, savedFlags = aoeFlaggedIds, savedName = _aoeSpellName, savedChar = currentCharacterId;
  mapTokens = { a: { id: 'a', entity_type: 'character', entity_id: 'me' }, b: { id: 'b', entity_type: 'character', entity_id: 'other' } };
  aoeFlaggedIds = new Set(['a', 'b']); _aoeSpellName = 'Fireball'; currentCharacterId = 'me';
  try {
    T.ok(_aoeMyFlaggedToken('a'), 'own flagged token should be rollable');
    T.ok(!_aoeMyFlaggedToken('b'), "someone else's token should not");
  } finally { mapTokens = savedTok; aoeFlaggedIds = savedFlags; _aoeSpellName = savedName; currentCharacterId = savedChar; }
  const savedSt = aoeResolveState;
  aoeResolveState = { spell: {}, remaining: [{ id: 'p', entity_type: 'character', entity_id: 'x' }], pushes: [] };
  try { await _aoeResolveRemainingFast(false); T.eq(aoeResolveState.remaining.length, 1, 'player should still be waiting'); }
  finally { aoeResolveState = savedSt; }
});
test('Walls', 'Character Mode warns a GM when the loaded character is not the one on the map', async T => {
  T.stub('isGM', () => true);
  const s = { cc: currentCharacterId, camp: currentCampaignId, map: activeMapId, toks: mapTokens, cache: playCharCache };
  const nav = document.getElementById('gm-config-nav'), navDisp = nav && nav.style.display; if (nav) nav.style.display = 'none';
  const nameEl = document.getElementById('char-name'), savedName = nameEl.value;
  try {
    currentCharacterId = 'lv4'; currentCampaignId = 'c'; activeMapId = 'm'; nameEl.value = 'Fez';
    mapTokens = { t1: { id: 't1', entity_type: 'character', entity_id: 'lv1', label: 'Fez' } };
    playCharCache = { lv1: { name: 'Fez', stats: { XP: 0 } } };
    updateCharMapBanner();
    const el = document.getElementById('char-map-banner');
    T.ok(el.style.display !== 'none' && /different/.test(el.textContent), 'twin warning missing: ' + el.textContent);
    T.ok(/Open the one on the map/.test(el.innerHTML), 'button missing');
    mapTokens = { t1: { id: 't1', entity_type: 'character', entity_id: 'lv4', label: 'Fez' } };
    updateCharMapBanner();
    T.eq(el.style.display, 'none', 'no banner when the loaded character is on the map');
    // after leaving Play Mode the live tokens are gone; the snapshot taken at exit is used instead
    mapTokens = {}; _offPlayCharTokens = [{ entity_id: 'lv1', label: 'Fez' }];
    updateCharMapBanner();
    T.ok(el.style.display !== 'none' && /different/.test(el.textContent), 'banner should use the exit snapshot');
    _offPlayCharTokens = [];
  } finally {
    currentCharacterId = s.cc; currentCampaignId = s.camp; activeMapId = s.map; mapTokens = s.toks; playCharCache = s.cache;
    nameEl.value = savedName; if (nav) nav.style.display = navDisp; updateCharMapBanner();
  }
});
test('Walls', 'a dead token shows a small skull at its upper right and hides other condition icons', async T => {
  T.stub('getTokenSize', () => 100);
  T.stub('_dlgRefreshIfOpenFor', () => {}); T.stub('_updateTokenRing', () => {}); T.stub('scheduleLights', () => {});
  T.stub('_fogApplyTokenVisibility', () => {});
  const el = document.createElement('div');
  el.id = 'token-zz-dead'; el.innerHTML = '<span class="token-label">Zz</span>';
  document.body.appendChild(el);
  const saved = mapTokens;
  mapTokens = { 'zz-dead': { id: 'zz-dead', entity_type: 'item', conditions: ['dead', 'prone'] } };
  try {
    _refreshTokenBadges('zz-dead');
    const ov = el.querySelector('.token-cond-overlay'), img = ov && ov.querySelector('img');
    T.ok(img && img.style.width === '70px', 'skull should be 70% of the token size, got ' + (img && img.style.width));
    T.ok(/\+ 35px/.test(ov.style.left) && /- 35px/.test(ov.style.top), 'skull offset: ' + ov.style.left + ' / ' + ov.style.top);
    T.ok(Number(ov.style.zIndex) > 21, 'skull should sit above the health rings');
    T.ok(!el.querySelector('.token-label-icons'), 'other condition icons should be hidden on a dead token');
    mapTokens['zz-dead'].conditions = ['prone'];
    _refreshTokenBadges('zz-dead');
    T.ok(el.querySelector('.token-label-icons'), 'icons come back when the token is revived');
  } finally { mapTokens = saved; el.remove(); }
});
test('Walls', "a player looking at a monster sees its name, health, conditions and held items only", async T => {
  T.stub('isGM', () => false);
  T.token('zzfoe', 10, 10, 'creature', 'ZZE1', ['prone']);
  sessionCreatureCache['ZZE1'] = { id: 'ZZE1', name: 'Zz Foe', species: 'Goblin', body_type: 'Humanoid', stats: {}, skills: {}, features: {},
    damage: { toughness: 2, stamina: 0, blood: 0, quintessence: 0 }, weapons: [], equipment: [], armor: {}, held_items: { right: 'Axe, Hatchet' } };
  const el = document.createElement('div');
  const saved = currentCharacterId; currentCharacterId = 'someone-else';
  try {
    renderEntityPanel('creature::zzfoe', { container: el, header: 'mini' });
    const t = el.innerText;
    T.ok(/Zz Foe/.test(t) && /Toughness/.test(t) && /Prone/.test(t) && /Axe, Hatchet/.test(t), 'name, health, condition and held item should show: ' + t.slice(0, 200));
    T.ok(!/Quintessence/.test(t), 'no Quintessence');
    T.ok(!/Power|Day Vision|Education|Language|View All|Height|Weight/i.test(t), 'no stat sheet: ' + t.slice(0, 300));
  } finally { currentCharacterId = saved; delete sessionCreatureCache['ZZE1']; }
});
test('Walls', 'only the GM can pass a character on; the change sets the owner and the Player name', async T => {
  const sent = [];
  T.stubObj(sb, 'from', () => ({ update: p => ({ eq: () => ({ select: async () => { sent.push(p); return { data: [{ id: 'zzc', user_id: p.user_id }], error: null }; } }) }) }));
  T.stub('showToast', () => {}); T.stub('logCombat', () => {}); T.stub('buildTokensCharFilters', () => {});
  const savedCache = _tokensCharsCache, savedGm = currentCampaignGmId;
  _tokensCharsCache = [{ id: 'zzc', name: 'Zz Char', user_id: 'old', stats: { PlayerName: 'Old', Power: 5 } }];
  currentCampaignGmId = 'gmid';
  try {
    T.stub('isGM', () => false);
    T.eq(await transferCharacter('zzc', 'new', 'New Player'), false, 'a player must be refused');
    T.eq(sent.length, 0, 'nothing should be written for a player');
    T.stub('isGM', () => true);
    T.eq(await transferCharacter('zzc', 'new', 'New Player'), true, 'GM transfer');
    T.eq(sent[0].user_id, 'new', 'owner changed');
    T.eq(sent[0].stats.PlayerName, 'New Player', 'Player name follows the owner');
    T.eq(sent[0].stats.Power, 5, 'the rest of the stats are kept');
    await transferCharacter('zzc', 'gmid', 'ignored');
    T.eq(sent[1].stats.PlayerName, '', 'passing back to the GM clears the Player name');
  } finally { _tokensCharsCache = savedCache; currentCampaignGmId = savedGm; }
});

test('Walls', 'the character list names the owner by profile name and refreshes after a pass', async T => {
  let drawn = 0;
  T.stubObj(sb, 'from', () => ({ update: p => ({ eq: () => ({ select: async () => ({ data: [{ id: 'zzc', user_id: p.user_id }], error: null }) }) }) }));
  T.stubObj(sb, 'rpc', async () => ({ data: [{ user_id: 'new', display_name: ' Mayhem ' }], error: null }));
  T.stub('showToast', () => {}); T.stub('logCombat', () => {}); T.stub('buildTokensCharFilters', () => {});
  T.stub('renderTokensCharList', () => { drawn++; }); T.stub('isGM', () => true);
  const savedCache = _tokensCharsCache, savedCamp = currentCampaignId, savedNames = _memberNames;
  _tokensCharsCache = [{ id: 'zzc', name: 'Zz Char', user_id: 'old', stats: {} }];
  currentCampaignId = 'zzcamp';
  try {
    await _loadMemberNames();
    T.eq(_ownerName({ id: 'zzc', user_id: 'new', stats: { PlayerName: 'Stale' } }), 'Mayhem', 'profile name wins');
    T.eq(_ownerName({ id: 'zzd', user_id: 'other', stats: { PlayerName: 'Sheet' } }), 'Sheet', 'sheet name is the fallback');
    await transferCharacter('zzc', 'new', 'Mayhem');
    T.eq(drawn, 1, 'list redrawn after the pass');
  } finally { _tokensCharsCache = savedCache; currentCampaignId = savedCamp; _memberNames = savedNames; }
});

test('Builder', 'the side menu collapses, and picking a page closes it only on a phone', async T => {
  const layout = document.querySelector('.app-layout'), was = layout.classList.contains('nav-collapsed');
  const active = (document.querySelector('.panel.active')?.id || 'panel-overview').slice(6);
  const shut = () => layout.classList.contains('nav-collapsed');
  try {
    T.stub('_narrowScreen', () => false);
    setSidebarCollapsed(false);
    toggleSidebar(); T.ok(shut(), 'the toggle closes it');
    toggleSidebar(); T.ok(!shut(), 'and opens it again');
    showPanel('overview'); T.ok(!shut(), 'a wide screen keeps it open');
    T.stub('_narrowScreen', () => true);
    showPanel('overview'); T.ok(shut(), 'a phone closes it after picking a page');
  } finally { T.stub('_narrowScreen', () => false); showPanel(active); setSidebarCollapsed(was); }
});

test('Enchanted items', 'an enchanted weapon is a copy of every row, works while held and is hidden from players in the Shop', async T => {
  const melee = MELEE_WEAPONS.slice(), ranged = RANGED_WEAPONS.slice(), ench = ENCHANTMENTS.slice();
  try {
    ENCHANTMENTS.push({ name: 'Zz Keen', kind: 'passive', effects: 'Night Vision +5' });
    const knife = r => normalizeWeaponName(r.weapon) === 'Knife';
    const nMelee = MELEE_WEAPONS.filter(knife).length, nRanged = RANGED_WEAPONS.filter(knife).length;
    T.eq(makeEnchantedWeapon('Knife', 'Zz Keen', 'Zz Fang'), '', 'copy made');
    const copy = r => normalizeWeaponName(r.weapon) === 'Zz Fang';
    T.eq(MELEE_WEAPONS.filter(copy).length, nMelee, 'every melee action'); T.eq(RANGED_WEAPONS.filter(copy).length, nRanged, 'and the throw');
    T.eq(getWeaponType('Zz Fang'), getWeaponType('Knife'), 'techniques still apply');
    T.ok(!MELEE_WEAPONS.filter(knife).some(r => r.enchant), 'the plain Knife stays plain');
    T.ok(makeEnchantedWeapon('Knife', 'Zz Keen', 'zz fang'), 'a taken name is refused');
    T.ok(!_enchantableWeapons().includes('Zz Fang') && !_enchantableWeapons().includes('Bare Handed'), 'no copies of copies or fists');

    const plain = getEntity(T.char('zzplain'));
    const armed = getEntity(T.char('zzarmed', { held_items: { right: 'Zz Fang' } }));
    T.near(armed.attrs.NightVision - plain.attrs.NightVision, 5); // the enchantment works in the hand

    T.eq(makeEnchantedWeapon('Bow, War', 'Zz Keen', 'Zz Stormcaller'), '');
    T.eq(_ammoKind('Zz Stormcaller'), 'arrow', 'a renamed bow still shoots arrows');

    T.stub('isGM', () => false); buildShopPanel();
    T.ok(!document.getElementById('shop-melee-list').textContent.includes('Zz Fang'), 'players do not see it');
    T.stub('isGM', () => true); buildShopPanel();
    T.ok(document.getElementById('shop-melee-list').textContent.includes('Zz Fang'), 'the GM does');
  } finally {
    replaceArrayContents(MELEE_WEAPONS, melee); replaceArrayContents(RANGED_WEAPONS, ranged); replaceArrayContents(ENCHANTMENTS, ench);
    buildShopPanel();
  }
});

test('Enchanted items', "a weapon's Hit and Damage enchantment applies to that weapon only, after armor", async T => {
  const melee = MELEE_WEAPONS.slice(), ranged = RANGED_WEAPONS.slice(), ench = ENCHANTMENTS.slice();
  try {
    ENCHANTMENTS.push({ name: 'Zz True', kind: 'passive', effects: 'Hit +10, Damage +2' });
    T.eq(_parseEnchantEffects('Hit +10, Damage +2').bad, [], 'both are understood');
    T.eq(_parseEnchantEffects('Damage +10%').bad.length, 1, 'no percentages');
    T.eq(makeEnchantedWeapon('Knife', 'Zz True', 'Zz Fang'), '');
    T.eq([_weaponEnchantBonus('Zz Fang').hit, _weaponEnchantBonus('Zz Fang').damage], [10, 2]);
    T.eq(_weaponEnchantBonus('Knife').damage, 0, 'the plain Knife gets nothing');

    let got = null, role = 'torso', dr = 3;
    T.random(0.99);
    T.stub('applyDamage', async (ty, id, d) => { got = d; });
    T.stub('getArmorDR', () => dr);
    T.stub('getEntity', () => ({ bodyType: 'Humanoid' }));
    T.stub('_combatantTechBonus', () => ({ damage: 0, dmgNames: [] }));
    T.stub('_partRole', () => role);
    const hit = async weapon => { got = null; await _applyDamageAfterHit({ targetEntityType: 'creature', targetEntityId: 'x', targetTokenId: null, atkPower: 8,
      weaponRow: { weapon, action: 'Stab', damageMax: 5, maxPowerMod: 0.5 }, actionLabel: 'Stab', attackerCombatantId: 'a' }, 'Torso', 'Torso', 50); return got; };
    T.eq(await hit('Knife'), 1, 'plain: roll ~4 - 3 armor');
    T.eq(await hit('Zz Fang'), 3, 'enchanted: +2 once through the armor');
    role = 'head'; T.eq(await hit('Zz Fang'), 9, 'doubled on a head hit');
    T.stub('_isHelpless', () => true);
    T.eq(await hit('Zz Fang'), 15, 'helpless head hit: damage x3 (not x4)');
    role = 'torso'; T.eq(await hit('Zz Fang'), 9, 'helpless alone: x2');
    T.stub('_isHelpless', () => false);
    role = 'torso'; dr = 20; T.eq(await hit('Zz Fang'), 0, 'nothing if the armor stops the blow');
  } finally { replaceArrayContents(MELEE_WEAPONS, melee); replaceArrayContents(RANGED_WEAPONS, ranged); replaceArrayContents(ENCHANTMENTS, ench); }
});

test('Enchanted items', "a weapon's elemental damage is cut by armor's resistance to that element, even if the blade is stopped, and conditions roll by chance", async T => {
  const melee = MELEE_WEAPONS.slice(), ranged = RANGED_WEAPONS.slice(), ench = ENCHANTMENTS.slice();
  try {
    const fx = _parseEnchantEffects('Fire +4, Slowed +30%, Frost +2');
    T.eq(fx.elem, [{ cat: 'burn', amt: 4 }, { cat: 'freeze', amt: 2 }], 'fire and frost are burn and freeze');
    T.eq(fx.conds, [{ key: 'slowed', pct: 30 }]);
    T.eq(fx.bad, []);
    T.eq(_weaponEnchantExtras(fx), '+4 burn, +2 freeze, 30% slowed', 'the sheet text');
    T.eq(_weaponEnchantExtras({ hit: 1, damage: 1, elem: [], conds: [] }), '');
    T.eq(_parseEnchantEffects('Burn +25%').bad.length, 1, 'extra damage is a plain number');
    T.eq(_parseEnchantEffects('Slowed +3').bad.length, 1, 'a condition chance needs a %');
    T.eq(_parseEnchantEffects('Slowed +150%').bad.length, 1, 'chance is at most 100%');

    T.stub('getArmorDR', (t, cat) => cat === 'burn' ? 1 : 20);
    T.eq(_enchantElementDamage([{ cat: 'burn', amt: 4 }], 'Plate', 1, false).total, 3, 'armor takes off its resistance to that element');
    T.eq(_enchantElementDamage([{ cat: 'burn', amt: 4 }], 'Plate', 2, false).total, 7, 'doubled on a head hit, then armor');
    T.eq(_enchantElementDamage([{ cat: 'burn', amt: 4 }], 'Plate', 1, true).total, 4, 'a gap lets it through whole');
    T.eq(_enchantElementDamage([{ cat: 'shock', amt: 4 }], 'Plate', 1, false).total, 0, 'resisted entirely');

    ENCHANTMENTS.push({ name: 'Zz Ember', kind: 'passive', effects: 'Burn +4, Stunned +40%' });
    T.eq(makeEnchantedWeapon('Knife', 'Zz Ember', 'Zz Cinder'), '');

    let got = null; const set = [];
    T.random(0.99);
    T.stub('applyDamage', async (ty, id, d) => { got = d; });
    T.stub('getEntity', () => ({ bodyType: 'Humanoid', baseAttrs: { Toughness: 10 }, name: 'T' }));
    T.stub('_combatantTechBonus', () => ({ damage: 0, dmgNames: [] }));
    T.stub('_partRole', () => 'torso');
    T.stub('_runHitEffects', async () => {});
    T.stub('_checkDownedState', async () => null);
    T.stub('_applySpellCondition', async (tok, key) => { set.push(key); });
    T.stub('getConditions', () => new Set());
    const hit = async (rnd, token) => { got = null; set.length = 0; T.random(rnd); await _applyDamageAfterHit({ targetEntityType: 'creature', targetEntityId: 'x', targetTokenId: token, atkPower: 8,
      weaponRow: { weapon: 'Zz Cinder', action: 'Stab', damageMax: 5, maxPowerMod: 0.5 }, actionLabel: 'Stab', attackerCombatantId: 'a' }, 'Torso', 'Torso', 50); return got; };
    T.eq(await hit(0.99, null), 3, 'the blade is stopped by armor but the fire still burns for 4 - 1');
    T.eq(await hit(0.0, 'tok'), 3, 'a low roll: same damage');
    T.eq(set, ['stunned'], 'a low roll sets the condition');
    await hit(0.99, 'tok'); T.eq(set, [], 'a high roll does not');
  } finally { replaceArrayContents(MELEE_WEAPONS, melee); replaceArrayContents(RANGED_WEAPONS, ranged); replaceArrayContents(ENCHANTMENTS, ench); }
});

test('Combat', 'dropping the combatant whose turn it is ends their turn; dropping anyone else does not', async T => {
  const savedC = atCombatants, savedIdx = atActiveIdx, savedActive = atCombatActive;
  try {
    const mk = (id, init) => ({ id, name: id, initiative: init, slots: _newSlots() });
    atCombatants = [mk('char::a', 20), mk('char::b', 10), mk('char::c', 5)];
    atActiveIdx = 1; atCombatActive = true;
    let advanced = 0;
    T.stub('isGM', () => true);
    T.stub('atNext', async () => { advanced++; });
    T.stub('renderAtList', () => {});
    atSetDropped('char::a', true);
    T.eq(advanced, 0, "dropping someone else's slot leaves the turn alone");
    atSetDropped('char::b', true);
    T.eq(advanced, 1, 'dropping the active combatant moves on');
    atSetDropped('char::b', false);
    T.eq(advanced, 1, 'bringing them back does not');
    atCombatants.forEach(c => c.dropped = false); atCombatants[1].dropped = false;
    atCombatActive = false;
    atSetDropped('char::b', true);
    T.eq(advanced, 1, 'nothing advances outside combat');
  } finally { atCombatants = savedC; atActiveIdx = savedIdx; atCombatActive = savedActive; }
});

test('Combat', 'the GM can End Turn & Drop a dead combatant from the action dialog', async T => {
  const savedC = atCombatants, savedIdx = atActiveIdx, savedActive = atCombatActive;
  const box = document.createElement('div');
  try {
    atCombatants = [{ id: 'char::a', name: 'A', initiative: 20, slots: _newSlots() }, { id: 'char::b', name: 'B', initiative: 10, slots: _newSlots() }];
    atActiveIdx = 0; atCombatActive = true;
    let advanced = 0, gm = true;
    const conds = new Set(['dead']);
    T.stub('isGM', () => gm);
    T.stub('atNext', async () => { advanced++; });
    T.stub('renderAtList', () => {}); T.stub('atCloseModal', () => {});
    T.stub('getEntity', () => ({ type: 'creature', id: 'a', ref: 'char::a', name: 'A', conditions: conds, held: {}, attrs: {}, stats: {}, damage: {}, skills: {}, bodyType: 'Humanoid' }));
    const has = () => { _dlgCombatantId = 'char::a'; _dlgRender(box); return !!box.querySelector('[data-dact="end-turn-drop"]'); };
    T.ok(has(), 'offered to the GM for the dead');
    gm = false; T.ok(!has(), 'not to players'); gm = true;
    conds.clear(); T.ok(!has(), 'not for the living'); conds.add('dead');
    has();
    await _dlgClick({ target: box.querySelector('[data-dact="end-turn-drop"]') });
    T.ok(atCombatants[0].dropped, 'dropped');
    T.eq(advanced, 1, 'and the turn moved on, once');
    T.ok(!has(), 'not offered once dropped');
  } finally { atCombatants = savedC; atActiveIdx = savedIdx; atCombatActive = savedActive; }
});

test('Map', "the 'map not calibrated' warning waits until the map's saved scale has been read", async T => {
  const saved = { ppf: mapScalePPF, ready: _mapScaleReadyFor, warned: _lightScaleWarnedMap, mid: activeMapId, w: mapImgW, h: mapImgH };
  let tmpSvg = null;
  try {
    if (!document.getElementById('light-svg')) { tmpSvg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); tmpSvg.id = 'light-svg'; document.body.appendChild(tmpSvg); }
    mapImgW = 1000; mapImgH = 800;
    T.stub('_fogOccluderSegments', () => []);
    T.stub('_paintDarkness', () => {});
    const toasts = [];
    T.stub('showToast', m => toasts.push(m));
    T.stub('isGM', () => true);
    T.stub('_lightEmitters', () => [{ x_pct: 50, y_pct: 50, ft: 20 }]);
    activeMapId = 'zzmap'; mapScalePPF = 0; _lightScaleWarnedMap = null;
    _mapScaleReadyFor = null;
    drawLights();
    T.eq(toasts.length, 0, 'still loading the scale: no warning');
    _mapScaleReadyFor = 'zzmap';
    drawLights();
    T.eq(toasts.length, 1, 'scale read and really missing: warns once');
  } finally {
    mapScalePPF = saved.ppf; _mapScaleReadyFor = saved.ready; _lightScaleWarnedMap = saved.warned; activeMapId = saved.mid; mapImgW = saved.w; mapImgH = saved.h;
    if (tmpSvg) tmpSvg.remove();
  }
});

test('Weapon editor', 'only arithmetic is run from a hit formula', async T => {
  window.zzRan = 0;
  T.eq(calcHitValue('(Physical Coordination + Manual Dexterity)*.5', { PhysCoord: 20, ManualDex: 10 }), 15);
  T.eq(calcHitValue('zzRan=1', {}), null);
  T.eq(calcHitValue('window.zzRan=1, 5', {}), null);
  T.eq(window.zzRan, 0, 'nothing ran');
  delete window.zzRan;
});

test('Weapon editor', 'every built-in weapon, ranged and thrown included, saves back unchanged', async T => {
  const melee = MELEE_WEAPONS.slice(), ranged = RANGED_WEAPONS.slice();
  try {
    replaceArrayContents(MELEE_WEAPONS, DEFAULT_MELEE_WEAPONS.map(r => ({ ...r })));
    replaceArrayContents(RANGED_WEAPONS, DEFAULT_RANGED_WEAPONS.map(r => ({ ...r })));
    // price and weight are one per weapon, so a thrown row takes its melee weapon's: compared separately
    const val = r => JSON.stringify([r.weapon, r.action, r.reach ?? null, r.minReach ?? null, r.rangeIncrement ?? null, r.maxRange ?? null, r.reload ?? null, r.hitFormula, r.material, r.minStr, r.damageMax, r.maxPowerMod, r.weaponType || '', r.naturalSlot || '', r.reqTechnique || '', r.damageType || '', r.gapMult || 0, !!r.stealthOnly, r.webs || 0, r.drainsBlood || 0]);
    const all = () => [...MELEE_WEAPONS, ...RANGED_WEAPONS].map(val).sort();
    const prices = () => MELEE_WEAPONS.map(r => r.weapon + ' ' + r.price).sort();
    const before = all(), priced = prices();
    for (const name of [..._wedGroups().keys()]) T.eq(_wedCommit(_wedDraft(_wedGroups().get(name), name)), '', name);
    T.eq(all(), before);
    T.eq(prices(), priced);
    const stats = { PhysCoord: 30, ManualDex: 17, Power: 13, DayVision: 11, Logic: 7 };
    for (const r of [...MELEE_WEAPONS, ...RANGED_WEAPONS]) {
      if (!r.hitFormula) continue;
      const f = _wedParseFormula(r.hitFormula);
      T.ok(f, 'pickers read ' + r.hitFormula);
      T.eq(calcHitValue(_wedComposeFormula(f), stats), calcHitValue(r.hitFormula, stats), r.hitFormula);
    }
    T.eq(_wedParseFormula('Power + Logic * 2'), null, 'an unusual shape stays as text');
  } finally { replaceArrayContents(MELEE_WEAPONS, melee); replaceArrayContents(RANGED_WEAPONS, ranged); }
});

test('Weapon editor', 'copying and renaming take every action along, ranged ones too', async T => {
  const melee = MELEE_WEAPONS.slice(), ranged = RANGED_WEAPONS.slice();
  try {
    replaceArrayContents(MELEE_WEAPONS, [{ weapon: 'Zz Pick', action: 'Stab', price: 100, enchant: 'Zz E' }, { weapon: 'Zz Pick', action: 'Parry', price: 100 }]);
    replaceArrayContents(RANGED_WEAPONS, [{ weapon: 'Zz Pick (Thrown)', action: 'Throw (Stab)', reload: 'N/A' }]);
    const copy = _wedDraft(_wedGroups().get('Zz Pick'), null);
    Object.assign(copy, { copyOf: 'Zz Pick', name: 'Zz Spike' });
    copy.shared.price = '250';
    T.eq(_wedCommit(copy), '');
    T.eq(_wedGroups().get('Zz Spike').map(r => [r.action, r.price]), [['Stab', 250], ['Parry', 250], ['Throw (Stab)', 250]]);
    T.eq(RANGED_WEAPONS.map(r => r.weapon), ['Zz Pick (Thrown)', 'Zz Spike (Thrown)']);

    const edit = _wedDraft(_wedGroups().get('Zz Pick'), 'Zz Pick');
    edit.name = 'Zz Spike'; T.ok(_wedCommit(edit), 'a taken name is refused');
    edit.name = 'Zz Adze'; T.eq(_wedCommit(edit), '');
    T.ok(!_wedGroups().has('Zz Pick'), 'no row left under the old name');
    T.eq(_wedGroups().get('Zz Adze')[0].enchant, 'Zz E', 'the enchantment is kept');
    T.ok(RANGED_WEAPONS.some(r => r.weapon === 'Zz Adze (Thrown)'));
    edit.orig = 'Zz Adze';
    edit.actions[2].action = 'Lob'; T.ok(_wedCommit(edit), 'a thrown action must start with Throw');
    edit.actions[2].action = 'Throw (Stab)'; edit.actions[1].action = 'stab';
    T.ok(_wedCommit(edit), 'two actions with one name are refused');
  } finally { replaceArrayContents(MELEE_WEAPONS, melee); replaceArrayContents(RANGED_WEAPONS, ranged); }
});

test('Weapon editor', 'enchanted weapons are marked in the list and can be filtered', async T => {
  const melee = MELEE_WEAPONS.slice(), ranged = RANGED_WEAPONS.slice();
  try {
    replaceArrayContents(MELEE_WEAPONS, [{ weapon: 'Zz Plain', action: 'Slash' }, { weapon: 'Zz Keen Blade', action: 'Slash', enchant: 'Zz Keen' }]);
    replaceArrayContents(RANGED_WEAPONS, []);
    const names = () => [...document.querySelectorAll('#meleemgr-list .wed-item')].map(b => b.textContent);
    const filter = document.getElementById('wed-filter'), search = document.getElementById('wed-search');
    search.value = 'Zz '; filter.value = '';
    buildMeleeWeaponsManagerTable();
    T.eq(names().length, 2);
    T.ok(names().find(n => n.startsWith('Zz Keen Blade')).includes('✨'), 'marked');
    T.ok(!names().find(n => n.startsWith('Zz Plain')).includes('✨'), 'plain is not');
    filter.value = 'enchanted'; buildMeleeWeaponsManagerTable();
    T.eq(names().length, 1);
  } finally {
    document.getElementById('wed-filter').value = ''; document.getElementById('wed-search').value = '';
    replaceArrayContents(MELEE_WEAPONS, melee); replaceArrayContents(RANGED_WEAPONS, ranged); buildMeleeWeaponsManagerTable();
  }
});

test('Weapon editor', 'a new bow and a new throwing action save to the ranged list', async T => {
  const melee = MELEE_WEAPONS.slice(), ranged = RANGED_WEAPONS.slice(), saved = _wed;
  try {
    replaceArrayContents(MELEE_WEAPONS, [{ weapon: 'Zz Hatchet', action: 'Slash', damageMax: 6, maxPowerMod: 0.5 }]);
    replaceArrayContents(RANGED_WEAPONS, []);
    _wed = _wedDraft([], null);
    _wed.name = 'Zz Bow';
    _wed.actions = [_wedPresetAction('Shoot (arrow or bolt)')];
    T.eq(_wedCommit(_wed), '');
    T.eq(RANGED_WEAPONS.map(r => [r.weapon, r.action, r.reload, r.maxRange]), [['Zz Bow', 'Stab', 1, null]]);
    _wed = _wedDraft(_wedGroups().get('Zz Hatchet'), 'Zz Hatchet');
    _wed.actions.push(_wedPresetAction('Throw (Stab)'));
    T.eq(_wedCommit(_wed), '');
    T.eq(RANGED_WEAPONS.filter(r => r.action === 'Throw (Stab)').map(r => [r.weapon, r.reload, r.damageMax]), [['Zz Hatchet (Thrown)', 'N/A', 6]]);
    T.eq(MELEE_WEAPONS.length, 1);
  } finally { _wed = saved; replaceArrayContents(MELEE_WEAPONS, melee); replaceArrayContents(RANGED_WEAPONS, ranged); }
});

test('Weapon editor', 'preset actions follow the weapon, and the preview warns about likely mistakes', async T => {
  const saved = _wed;
  try {
    _wed = _wedDraft([], null);
    _wed.actions = [_wedBlankAction()];
    _wed.actions.push(_wedPresetAction('Slash'));
    _wed.actions.shift();
    Object.assign(_wed.actions[0], { damageMax: 8, maxPowerMod: 0.7, reach: 2 });
    const stab = _wedPresetAction('Stab');
    T.eq([stab.damageMax, stab.maxPowerMod, stab.reach], [8, 0.7, 2], 'copies the damaging action');
    T.eq(_wedPresetAction('Parry').damageMax, 0);
    T.eq(_wedPresetAction('Slash').action, 'Slash 2', 'names stay unique');
    T.eq(_wedPresetAction('Smash (Pommel)').damageMax, 4);

    Object.assign(_wed.shared, { weaponType: 'Axe', price: 100, wt: 2 });
    T.eq(_wedWarnings(_wed), []);
    T.ok(_wedDescribe(_wed.actions[0]).includes('up to 8 slash damage'), _wedDescribe(_wed.actions[0]));
    Object.assign(_wed.actions[0], { maxPowerMod: 0, minReach: 5 });
    _wed.shared.price = 0;
    T.eq(_wedWarnings(_wed).length, 3, 'no price, no power mod, reach backwards');
  } finally { _wed = saved; }
});

test('Diary', 'entries save with player and date, newest first, and only the owner or GM can change them', async T => {
  const sent = [];
  const savedCamp = currentCampaignId, savedUser = currentUser;
  currentCampaignId = 'zzcamp'; currentUser = { id: 'me', user_metadata: { display_name: 'Mayhem' } };
  T.stub('loadDocuments', async () => [{ id: 'old', created_by: 'other', author_name: 'Matt', entry_date: '2026-01-02', title: '', body: 'We met a spider.' }]);
  T.stub('saveDocument', async d => { sent.push(d); return { ...d, id: 'new1', created_by: 'me' }; });
  T.stub('showToast', () => {}); T.stub('isGM', () => false);
  try {
    await openCampaignDiary();
    const modal = () => document.getElementById('diary-modal');
    T.ok(/Matt/.test(modal().textContent) && !/Edit/.test(modal().textContent), "another player's entry is read-only");
    _diaryEdit('new');
    T.eq(document.getElementById('diary-author').value, 'Mayhem', 'player is filled in');
    T.eq(document.getElementById('diary-date').value, _diaryToday(), 'date is today');
    document.getElementById('diary-body').value = 'Found the crypt.';
    await _diarySave();
    T.eq([sent[0].scope, sent[0].campaign_id, sent[0].author_name, sent[0].entry_date], ['diary', 'zzcamp', 'Mayhem', _diaryToday()]);
    T.eq(_diaryEntries.map(e => e.id), ['new1', 'old'], 'newest first');
    T.ok(_diaryCanChange(_diaryEntries[0]) && !_diaryCanChange(_diaryEntries[1]), 'own entry only');
    T.stub('isGM', () => true);
    T.ok(_diaryCanChange(_diaryEntries[1]), 'the GM may change any');
  } finally { document.getElementById('diary-modal')?.remove(); _diaryEditing = null; _diaryEntries = []; currentCampaignId = savedCamp; currentUser = savedUser; }
});

test('Spells', 'spell text cannot smuggle markup or script into the page', async T => {
  const keep = SPELLS.slice();
  const evil = '<img src=x onerror=alert(1)>';
  try {
    replaceArrayContents(SPELLS, [{ name: "Hunter's " + evil, magicClass: evil, spellType: 'a" onmouseover="x', targetType: '&#39;);x\\', range: evil, description: evil, alsoClasses: [evil], cost: 2 }]);
    const sp = SPELLS[0];
    const all = JSON.stringify([sp.name, sp.magicClass, sp.spellType, sp.targetType, sp.range, sp.description, sp.alsoClasses]);
    T.ok(!/[<>]|&#/.test(all) && !sp.spellType.includes('"') && !sp.targetType.includes('\\'), 'neutralised: ' + all);
    T.ok(sp.name.startsWith("Hunter's ") && sp.cost === 2, 'apostrophes and numbers are left alone');
  } finally { replaceArrayContents(SPELLS, keep); }
  T.eq(_cleanSpell({ description: 'Fire & Ice' }).description, 'Fire & Ice');
});

test('Diary', 'note formatting cannot smuggle script through a crafted link or image', async T => {
  const nasty = ['![a]([x](https://e.com/ onerror=window.zz=1))', '![a]([[x]])', '[[![a](b" onerror="1)]]', '[x](https://e.com/![a](onerror=1))', '<img src=x onerror=1>', '**![a](*x*)**'];
  for (const text of nasty) {
    const box = document.createElement('template');
    box.innerHTML = renderDocumentBody(text, []);
    const bad = [...box.content.querySelectorAll('*')].flatMap(el => [...el.attributes].map(a => a.name)).filter(n => /^on/i.test(n));
    T.eq(bad, [], 'no event handlers from ' + text);
  }
  const ok = renderDocumentBody('**bold** [site](https://e.com) ![pic](https://e.com/a.png)', []);
  T.ok(/<strong>bold<\/strong>/.test(ok) && /href="https:\/\/e.com"/.test(ok) && /<img src="https:\/\/e.com\/a.png"/.test(ok), 'normal formatting still works: ' + ok);
});

// ── Import Spells (merge) ────────────────────────────────────────────────────
test('Spell import', 'accepts one spell, a list, or a "spells" list, and fills blanks like the spell form', async T => {
  const one = _spellsFromImport({ name: 'Spark' });
  T.eq(one.errors, []); T.eq(one.spells.length, 1);
  T.eq(one.spells[0].targetType, 'Self'); T.eq(one.spells[0].cost, 0); T.eq(one.spells[0].igniteRadius, 0); T.eq(one.spells[0].alsoClasses, []);
  T.eq(_spellsFromImport([{ name: 'A' }, { name: 'B' }]).spells.map(s => s.name), ['A', 'B']);
  T.eq(_spellsFromImport({ _version: 1, spells: [{ name: 'C' }] }).spells.map(s => s.name), ['C']);
  T.ok(_spellsFromImport({ foo: 1 }).errors.length === 1, 'a file with no spells is reported');
  const n = _spellsFromImport({ name: ' Bolt ', cost: '4', halfOnSave: 'true', futureField: 'kept' }).spells[0];
  T.eq([n.name, n.cost, n.halfOnSave, n.futureField], ['Bolt', 4, true, 'kept'], 'trimmed, coerced, unknown fields kept');
});
test('Spell import', 'bad entries are skipped with a reason; the good ones still come in', async T => {
  const r = _spellsFromImport([{ name: 'Good' }, { cost: 3 }, { name: 'Odd', targetType: 'Planet' }, { name: 'NaN', cost: 'lots' }, 'text']);
  T.eq(r.spells.map(s => s.name), ['Good']);
  T.eq(r.errors.length, 4, r.errors.join(' | '));
  T.ok(r.errors.some(e => /Planet/.test(e)) && r.errors.some(e => /cost should be a number/.test(e)) && r.errors.some(e => /no name/.test(e)));
  const dup = _spellsFromImport([{ name: 'Twice', cost: 1 }, { name: 'twice', cost: 2 }]);
  T.eq(dup.spells.length, 1); T.eq(dup.spells[0].cost, 2, 'the last copy wins'); T.eq(dup.errors.length, 1);
});
test('Spell import', 'merge adds new spells at the end and never drops existing ones', async T => {
  const have = [{ name: 'Glow', cost: 1 }, { name: 'Web', cost: 3 }];
  const keep = _mergeSpells(have, [{ name: 'web', cost: 9 }, { name: 'Fireball', cost: 6 }], false);
  T.eq(keep.merged.map(s => s.name + s.cost), ['Glow1', 'Web3', 'Fireball6']);
  T.eq([keep.added, keep.replaced, keep.skipped], [['Fireball'], [], ['web']]);
  const repl = _mergeSpells(have, [{ name: 'web', cost: 9 }], true);
  T.eq(repl.merged.map(s => s.name + s.cost), ['Glow1', 'web9'], 'replaced in place');
  T.eq(have.length, 2, 'the original list is not changed');
});
test('Spell import', 'the sample content/spells/fireball.json imports cleanly as a castable blast', async T => {
  const res = await fetch('content/spells/fireball.json');
  T.ok(res.ok, 'sample file not found');
  const { spells, errors } = _spellsFromImport(await res.json());
  T.eq(errors, []); T.eq(spells.length, 1);
  const fb = spells[0];
  T.eq([fb.name, fb.targetType, fb.aoeShape, fb.damageCategory], ['Fireball', 'Area', 'Circle', 'burn']);
  T.ok(_BUILT_AOE_SHAPES.includes(fb.aoeShape), 'shape is buildable');
  T.ok(_isBlastSpell(fb), 'half on save + falloff');
  T.eq(fb.blowback, 0);
  T.eq(_parseAoeGeometry(fb).radius, 20);
  T.ok(fb.igniteRadius > 0 && fb.igniteRadius < 20, 'ignites only near the centre');
});

// ── Fire on the ground (igniteRadius) ────────────────────────────────────────
test('Fire', 'items on the ground are never area-spell targets; opts.items asks for them instead', async T => {
  const _fireSpell = { name: 'Fireball', targetType: 'Area', aoeShape: 'Circle', aoeSize: '20 ft radius', damageMax: 14, damageCategory: 'burn', halfOnSave: true, igniteRadius: 5 };
  T.map();
  T.token('caster', 10, 10); T.token('orc', 50, 50); T.token('rope', 51, 50, 'item');
  T.stub('_pathFindToken', () => mapTokens.caster);
  T.eq(_aoeAffectedTokens('creature::caster', _fireSpell, 50, 50).map(t => t.id), ['orc']);
  T.eq(_aoeAffectedTokens('creature::caster', _fireSpell, 50, 50, { items: true }).map(t => t.id), ['rope']);
});
test('Fire', 'material comes from the item record, then its Game Config row, then its name', async T => {
  const tok = (label, record) => ({ label, conditions: record ? ['item:' + JSON.stringify({ kind: 'equipment', record })] : [] });
  const got = names => names.map(n => _itemMaterial(tok(n)));
  T.eq(got(['Spellbook', 'Scroll Case', 'Rope, Hemp', 'Bedroll', 'Bow, Hunting', 'Arrows (×20)', 'Staff', 'Potion of Healing', 'Oil Flask', 'Gold Ring', 'Sling Pellet', 'Sling Stone', 'Chalk']),
       ['paper', 'paper', 'cloth', 'cloth', 'wood', 'wood', 'wood', 'glass', 'glass', 'softmetal', 'softmetal', 'stone', 'stone']);
  T.eq(_itemMaterial(tok('Axe, Hatchet')), 'metal', 'weapon row material "Steel; Iron; ..."');
  const bronze = ARMOR_PIECES.find(p => /bronze/i.test(p.material || ''));
  if (bronze) T.eq(_itemMaterial(tok(bronze.name)), 'softmetal', 'armor piece material ' + bronze.material);
  T.eq(_itemMaterial(tok('Mystery Box', { name: 'Mystery Box', material: 'glass' })), 'glass', 'record.material wins');
  T.eq(_itemMaterial(tok('Idol', { name: 'Idol', material: 'Carved Bone' })), 'wood', 'free text material');
  T.eq(_itemMaterial(tok('Thingamajig')), null, 'unknown: left alone');
});
test('Fire', 'the heat save: pass unharmed, fail damaged, fail badly (or 96+, or already damaged) destroyed; hard metal only warps', async T => {
  const o = (m, r, d) => _fireOutcome(m, r, d);
  T.eq([o('wood', 3), o('wood', 40), o('wood', 41), o('wood', 69), o('wood', 70), o('wood', 96)], ['unharmed', 'unharmed', 'damaged', 'damaged', 'destroyed', 'destroyed']);
  T.eq([o('paper', 5), o('paper', 6), o('paper', 35)], ['unharmed', 'damaged', 'destroyed'], 'paper rarely survives');
  T.eq([o('metal', 80), o('metal', 81), o('metal', 100), o('metal', 85, 'warped')], ['unharmed', 'damaged', 'damaged', 'damaged'], 'steel never melts');
  T.eq(o('glass', 55, 'cracked'), 'destroyed', 'a cracked bottle shatters next time');
  T.eq([o('stone', 100), o(null, 100)], ['unharmed', 'unharmed']);
});
test('Fire', 'only items near the centre with a material that can burn are rolled; light sources and burning items are skipped', async T => {
  const _fireSpell = { name: 'Fireball', targetType: 'Area', aoeShape: 'Circle', aoeSize: '20 ft radius', damageMax: 14, damageCategory: 'burn', halfOnSave: true, igniteRadius: 5 };
  T.map();
  T.token('caster', 10, 10);
  T.stub('_pathFindToken', () => mapTokens.caster);
  const mk = (id, label, x, conds) => { const t = T.token(id, x, 50, 'item', null, conds); t.label = label; return t; };
  mk('a', 'Rope, Hemp', 52);          // 2 ft from centre
  mk('b', 'Spellbook', 55);           // 5 ft: on the line
  mk('c', 'Bedroll', 56);             // 6 ft: hot, but not the hottest part
  mk('d', 'Sword, Long', 50);         // metal: rolled (it may warp)
  mk('e', 'Torch', 51);               // already a light
  mk('f', 'Oil Flask', 49, ['burning']);
  mk('g', 'Sling Stone', 50);         // stone
  T.eq(_igniteTargets('creature::caster', _fireSpell, { xPct: 50, yPct: 50 }, { xPct: 50, yPct: 50 }).map(t => t.id).sort(), ['a', 'b', 'd']);
  T.eq(_igniteTargets('creature::caster', Object.assign({}, _fireSpell, { igniteRadius: 0 }), { xPct: 50, yPct: 50 }, { xPct: 50, yPct: 50 }), [], 'no igniteRadius, no fire');
});
test('Fire', 'each material fails its own way: ash, flames, melting, shattering, charring, warping', async T => {
  const _fireSpell = { name: 'Fireball', targetType: 'Area', aoeShape: 'Circle', aoeSize: '20 ft radius', damageMax: 14, damageCategory: 'burn', halfOnSave: true, igniteRadius: 5 };
  T.map(); const rec = T.fakeWrites();
  const q = { update: () => q, delete: () => q, eq: async () => ({ error: null }) };
  T.stubObj(sb, 'from', () => q);
  T.stub('isGM', () => true); T.stub('drawSentinelRanges', () => {});
  T.stubObj(window, '_gameClockOk', true); T.stubObj(window, 'gameSeconds', 1000);
  const removed = [];
  T.stub('removeToken', async id => { removed.push(id); delete mapTokens[id]; });
  T.token('caster', 10, 10);
  T.stub('_pathFindToken', () => mapTokens.caster);
  const mk = (id, label) => { const t = T.token(id, 50, 50, 'item', null, ['item:' + JSON.stringify({ kind: 'equipment', record: { name: label, wt: 2 } })]); t.label = label; return t; };
  const caster = { ref: 'creature::caster', name: 'Zed', tokenId: 'caster' };
  const aim = { xPct: 50, yPct: 50 };
  // A roll of 100 is the worst result for everything.
  T.random(0.999);
  mk('book', 'Spellbook'); mk('rope', 'Rope, Hemp'); mk('ring', 'Gold Ring'); mk('vial', 'Potion of Healing'); mk('sword', 'Sword, Long');
  const res = await _igniteItems(caster, _fireSpell, aim, aim);
  T.eq(res.length, 5);
  T.eq(removed.sort(), ['book', 'vial'], 'paper to ash, glass shattered');
  T.ok(_itemIsBurning(mapTokens.rope), 'rope catches fire');
  T.eq(_fxParse(mapTokens.rope.conditions)[0].e, 1000 + FIRE_DAMAGE.burnSeconds);
  T.ok(_lightEmitters().some(L => L.ft === FIRE_DAMAGE.lightFt), 'a burning rope sheds light');
  T.eq([mapTokens.ring.label, _itemPayload(mapTokens.ring).record.fireDamage, _itemPayload(mapTokens.ring).kind], ['Melted Gold Ring', 'melted', 'equipment']);
  T.eq(_itemPayload(mapTokens.sword).record.fireDamage, 'warped', 'steel warps, never melts');
  T.ok(rec.log.some(t => /Spellbook \(paper, saves on 5%\) rolls 100 - burns to ash/.test(t)), rec.log.join(' | '));
  // Damaged, not destroyed: a roll a little over the save.
  T.random(0.5); // roll 51: wood (40) fails by 11
  mk('bow', 'Bow, Hunting');
  await _igniteItems(caster, _fireSpell, aim, aim);
  T.eq(_itemPayload(mapTokens.bow).record.fireDamage, 'charred');
  T.ok(!_itemIsBurning(mapTokens.bow), 'charred, not burning');
  // The melted ring is stone now: never rolled again.
  T.ok(!_igniteTargets(caster.ref, _fireSpell, aim, aim).some(t => t.id === 'ring'));
});
test('Fire', 'a burning item burns away when the game clock passes its timer', async T => {
  T.map(); const rec = T.fakeWrites();
  const q = { update: () => q, delete: () => q, eq: async () => ({ error: null }) };
  T.stubObj(sb, 'from', () => q);
  T.stub('isGM', () => true); T.stub('drawSentinelRanges', () => {});
  T.stubObj(window, 'gameSeconds', 1000);
  const removed = [];
  T.stub('removeToken', async id => { removed.push(id); delete mapTokens[id]; });
  const marker = 'fx:' + JSON.stringify({ s: 'Fireball', e: 1060, k: 'timed', cond: 'burning', burnup: 1 });
  const rope = T.token('rope', 50, 50, 'item', null, ['burning', marker]); rope.label = 'Rope, Hemp';
  await _expireSpellEffects();
  T.eq(removed, [], 'still burning before its time');
  gameSeconds = 1060;
  await _expireSpellEffects();
  T.eq(removed, ['rope'], 'burned away');
  T.ok(rec.log.some(t => /burns away/.test(t)), rec.log.join(' | '));
});
test('Fire', 'a burning item cannot be picked up; the GM can douse it and it survives, charred', async T => {
  T.map(); const rec = T.fakeWrites();
  const q = { update: () => q, eq: async () => ({ error: null }) };
  T.stubObj(sb, 'from', () => q);
  T.stub('isGM', () => true); T.stub('drawSentinelRanges', () => {}); T.stub('renderItemPanel', () => {});
  const marker = 'fx:' + JSON.stringify({ s: 'Fireball', e: 5000, k: 'timed', cond: 'burning', burnup: 1 });
  const rope = T.token('rope', 50, 50, 'item', null, ['burning', marker, 'item:' + JSON.stringify({ kind: 'equipment', record: { name: 'Rope, Hemp' } })]); rope.label = 'Rope, Hemp';
  await pickUpItem('rope', 'char::nobody');
  T.ok(rec.toasts.some(t => /on fire/.test(t)), 'refused: ' + rec.toasts.join(' | '));
  await douseItem('rope');
  const conds = mapTokens.rope.conditions;
  T.ok(!conds.includes('burning') && !conds.some(c => c.startsWith('fx:')), 'fire and its burn-away timer are both gone: ' + conds.join(', '));
  T.eq(_itemPayload(mapTokens.rope).record.fireDamage, 'charred');
});

// ── Teleport spells ──────────────────────────────────────────────────────────
test('Teleport', 'the four spells exist, and only Blink and Fiendish Dodge are defenses', async T => {
  const tp = DEFAULT_SPELLS.filter(s => s.teleportFt);
  T.eq(tp.map(s => s.name).sort(), ['Blink', 'Dimension Step', 'Far Step', 'Fiendish Dodge']);
  T.eq(tp.filter(s => s.reaction).map(s => s.name).sort(), ['Blink', 'Fiendish Dodge']);
  T.eq(tp.filter(s => !s.teleportSight).map(s => s.name), ['Far Step']);
});
test('Teleport', 'a destination must be in range and in sight; a defense click is pulled back to range', async T => {
  T.map(); T.token('me', 10, 10);
  const sp = { name: 'Blink', teleportFt: 30, teleportSight: true };
  const pctFt = ft => ft * mapScalePPF / mapImgW * 100;
  T.eq(_teleportAim(mapTokens.me, sp, 10 + pctFt(20), 10).ok, true);
  T.ok(/Out of range/.test(_teleportAim(mapTokens.me, sp, 10 + pctFt(40), 10).why));
  const c = _teleportAim(mapTokens.me, sp, 10 + pctFt(40), 10, { clamp: true });
  T.ok(c.ok && Math.abs(_tpFt(10, 10, c.xPct, c.yPct) - 30) < 0.1, 'clamped to 30 ft');
  T.stub('_sentinelLineOfSight', () => false);
  T.ok(/line of sight/.test(_teleportAim(mapTokens.me, sp, 10 + pctFt(5), 10).why));
  T.stub('_tpExplored', () => false);
  const far = { name: 'Far Step', teleportFt: 500, teleportSight: false };
  T.ok(/already seen/.test(_teleportAim(mapTokens.me, far, 10 + pctFt(5), 10).why), 'players: explored ground only');
  T.ok(_teleportAim(mapTokens.me, far, 10 + pctFt(5), 10, { isGm: true }).ok, 'the GM may pick anywhere');
});
test('Teleport', 'a defense is offered only with the action unspent, the Quintessence, and able to act', async T => {
  const savedC = atCombatants;
  try {
    T.map(); T.token('me', 10, 10);
    let afford = 10;
    T.stub('getEntity', () => ({ type: 'creature', ref: 'creature::me', name: 'Me', conditions: new Set(), attrs: {}, stats: {}, skills: {} }));
    T.stub('_knownSpellsFor', () => DEFAULT_SPELLS.filter(s => s.teleportFt));
    T.stub('_totalCastableResource', () => afford);
    T.stub('_spellSuccessRoll', () => 40);
    const names = () => _reactionDefenses(mapTokens.me).map(o => o.react).filter(r => r !== EVASION.react).sort();
    atCombatants = [{ id: _tokenCid(mapTokens.me), slots: _newSlots() }];
    T.eq(names(), ['Blink', 'Fiendish Dodge']);
    atCombatants[0].slots.move = { label: 'Move', startRound: _atSharedRound(), durationRounds: 1 };
    T.eq(names().length, 2, 'having moved does not spend the action');
    atCombatants[0].slots.right = { label: 'Slash', startRound: _atSharedRound(), durationRounds: 1 };
    T.eq(names(), [], 'action already used');
    atCombatants[0].slots.right = null; afford = 1;
    T.eq(names(), ['Fiendish Dodge'], 'only what they can pay for');
    mapTokens.me.conditions = ['stunned']; T.eq(names(), [], 'stunned');
  } finally { atCombatants = savedC; }
});
test('Teleport', 'a failed defensive cast miscasts and does not move; a good one pays and jumps', async T => {
  const savedC = atCombatants;
  try {
    T.map(); T.token('me', 10, 10); atCombatants = [{ id: _tokenCid(mapTokens.me), slots: _newSlots() }];
    const log = [];
    let roll = false;
    T.stub('getEntity', () => ({ type: 'creature', ref: 'creature::me', name: 'Me' }));
    T.stub('_tpRollCast', async () => roll);
    T.stub('atSetSlot', async (c, slot) => { log.push('slot ' + slot); });
    T.stub('_resolveSpellMiscast', async () => { log.push('miscast'); });
    T.stub('_paySpellCost', async () => { log.push('pay'); });
    T.stub('startTeleportPick', async () => { log.push('jump'); return true; });
    T.stub('logCombat', () => {}); T.stub('refreshUI', () => {});
    T.eq(await resolveReaction(mapTokens.me, 'Blink'), null);
    T.eq(log.splice(0), ['slot full', 'miscast']);
    roll = true;
    T.eq((await resolveReaction(mapTokens.me, 'Blink')).dodged, true);
    T.eq(log.splice(0), ['slot full', 'pay', 'jump']);
    roll = null;
    T.eq(await resolveReaction(mapTokens.me, 'Blink'), null);
    T.eq(log, [], 'a cancelled roll costs nothing');
  } finally { atCombatants = savedC; }
});

test('Shields', 'each class shield uses its own attribute and nullifies its own damage types', async T => {
  const by = n => DEFAULT_SPELLS.find(s => s.name === n);
  const ent = { attrs: { Logic: 14, SocialSkills: 11, Knowledge: 12, Intuition: 9 } };
  const got = ['Mystic Shield', 'Divine Shield', 'Demonic Shield', "Nature's Shield"].map(n => [by(n).magicClass, _shieldReduction(ent, by(n)), _shieldNullifies(by(n)).join('+')]);
  T.eq(got, [['Arcane', 70, 'shock+quint'], ['Deific', 55, 'slash+pierce'], ['Demonic', 60, 'burn+corrode'], ['Nature', 45, 'crush+freeze']]);
  T.eq(_shieldNullifies({ nullifies: 'Stab & Smash' }), ['pierce', 'crush']);
});
test('Shields', 'a raised shield lowers the hit chance and takes the action; a failed one gives nothing', async T => {
  const savedC = atCombatants;
  try {
    T.map(); T.token('me', 10, 10); atCombatants = [{ id: _tokenCid(mapTokens.me), slots: _newSlots() }];
    let roll = true; const log = [];
    T.stub('getEntity', () => ({ type: 'creature', ref: 'creature::me', name: 'Me', attrs: { Logic: 14 } }));
    T.stub('_tpRollCast', async () => roll);
    T.stub('atSetSlot', async () => { log.push('slot'); });
    T.stub('_paySpellCost', async () => { log.push('pay'); });
    T.stub('_resolveSpellMiscast', async () => { log.push('miscast'); });
    T.stub('logCombat', () => {}); T.stub('refreshUI', () => {});
    const got = await resolveReaction(mapTokens.me, 'Mystic Shield');
    T.eq([got.reduction, got.nullify, got.dodged], [70, ['shock', 'quint'], undefined]);
    T.eq(log.splice(0), ['slot', 'pay']);
    roll = false;
    T.eq(await resolveReaction(mapTokens.me, 'Mystic Shield'), null);
    T.eq(log, ['slot', 'miscast']);
  } finally { atCombatants = savedC; }
});
test('Shields', 'nullified damage does nothing when the hit lands; other damage still does', async T => {
  T.map(); T.token('me', 10, 10, 'creature', 'me');
  let dealt = null;
  T.stub('applyDamage', async (a, b, dmg) => { dealt = dmg; });
  T.stub('getEntity', () => null); T.stub('_rollerBroadcast', () => {});
  T.random(0.99);
  const ctx = (cat, nullify) => ({ targetEntityType: 'creature', targetEntityId: 'me', targetTokenId: 'me', atkPower: 20,
    weaponRow: { damageMax: 8, maxPowerMod: 1 }, actionLabel: 'Bolt', damageCategory: cat, shield: nullify && { nullify } });
  await _applyDamageAfterHit(ctx('shock', ['shock', 'quint']), 'torso', 'Torso', 50);
  T.eq(dealt, 0, 'shock is nullified');
  await _applyDamageAfterHit(ctx('burn', ['shock', 'quint']), 'torso', 'Torso', 50);
  T.ok(dealt > 0, 'burn is not: ' + dealt);
});

test('Shields', 'area spells: only a shield that stops the damage type is offered, and it nullifies damage and condition', async T => {
  T.map(); T.token('me', 10, 10, 'creature', 'me');
  const sh = n => DEFAULT_SPELLS.find(s => s.name === n);
  T.ok(_shieldStops(sh('Mystic Shield'), { damageCategory: 'shock', damageMax: 10 }));
  T.ok(_shieldStops(sh('Mystic Shield'), { drainAttribute: 'Quintessence' }));
  T.ok(!_shieldStops(sh('Demonic Shield'), { damageCategory: 'shock', damageMax: 10 }));
  let dealt = 0, conds = 0;
  T.stub('applyDamage', async (a, b, dmg) => { dealt += dmg; });
  T.stub('_applySpellCondition', async () => { conds++; });
  T.stub('_checkDownedState', async () => null); T.stub('getEntity', () => null); T.stub('logCombat', () => {});
  const ent = { id: 'me', type: 'creature', name: 'Me', ref: 'creature::me' };
  const spell = { name: 'Blast', damageCategory: 'burn', damageMax: 10, setsCondition: 'burning', secondaryChance: 100 };
  const text = await _applyAoeFailure({ attrs: {} }, spell, ent, { id: 'me' }, { nullify: ['burn', 'corrode'] });
  T.eq([text, dealt, conds], ['shield nullifies it', 0, 0]);
  T.random(0.99);
  await _applyAoeFailure({ attrs: {} }, spell, ent, { id: 'me' }, { nullify: ['shock'] });
  T.ok(dealt > 0 && conds === 1);
});

test('Spell Book', 'the type filter narrows the list and combines with the class filter', async T => {
  const saved = [spellBookFilter, spellBookType, statValues.Quintessence];
  try {
    statValues.Quintessence = 3;
    const shown = () => document.getElementById('spellbook-list').innerText;
    spellBookFilter = 'All'; spellBookType = 'Defense'; buildSpellBookPanel();
    T.ok(shown().includes('Mystic Shield') && shown().includes('Blink') && !shown().includes('Far Step'));
    spellBookFilter = 'Deific'; buildSpellBookPanel();
    T.ok(shown().includes('Divine Shield') && !shown().includes('Mystic Shield'));
    const sel = document.getElementById('spellbook-type');
    sel.value = 'All'; sel.onchange({ target: sel });
    T.eq(spellBookType, 'All');
  } finally { [spellBookFilter, spellBookType, statValues.Quintessence] = saved; }
});

test('Spell Book', 'every reaction spell is type Defense, and nothing else is', async T => {
  T.eq(DEFAULT_SPELLS.filter(s => s.spellType === 'Defense').map(s => s.name).sort(), DEFAULT_SPELLS.filter(s => s.reaction).map(s => s.name).sort());
  T.eq(DEFAULT_SPELLS.filter(s => s.reaction).length, 6);
});

test('Shields', 'picking a shield or a dodge rolls the cast at once', async T => {
  let stops = 0;
  T.stub('_rollerBeginStop', () => { stops++; });
  T.stub('_rollerBroadcast', () => {});
  const ent = { name: 'Me', attrs: { Logic: 14 }, skills: {}, level: 1, stats: {} };
  const manual = _rollerManualOn, quick = _rollerQuick;
  try {
    _rollerManualOn = false;
    T.stub('_rollerQuick', () => false);
    for (const [name, want] of [['Mystic Shield', 1], ['Blink', 1]]) {
      stops = 0;
      const p = _tpRollCast(ent, DEFAULT_SPELLS.find(s => s.name === name));
      T.eq(stops, want, name);
      cancelRoller(); await p;
    }
  } finally { _rollerManualOn = manual; }
});

test('Armor', 'a generic piece worn by a humanoid becomes that slot\'s piece; other body types keep it generic', async T => {
  const gen = { id: 'g1', name: 'Steel Plate (Generic)', slot: null, material: 'Steel Plate', size: 10, gap: 5, weight: 13, cost: 500 };
  const r = _convertGenericArmor([gen], { torso: 'g1' }, 'Humanoid');
  const p = r.owned[0];
  T.eq([p.name, p.slot, p.tpl, p.cost, r.equipped.torso], ['Steel Plate (Torso)', 'torso', 'Steel Plate (Generic)', 500, 'g1']);
  T.eq(Math.round(p.weight * 10), Math.round(3 * 10 * (ARMOR_TYPE_DATA['Steel Plate'] || DEFAULT_ARMOR_TYPE_DATA['Steel Plate']).weightPerMod * 10));
  T.eq(_convertGenericArmor([gen], { body: 'g1' }, 'Dragon'), null);
  T.eq(_convertGenericArmor(r.owned, r.equipped, 'Humanoid'), null, 'converting twice changes nothing');
});
test('Armor', 'one generic worn in several slots (older saves) becomes one piece per slot, and keeps its enchantment', async T => {
  const gen = { id: 'g1', name: "Thieves' Enchanted Boots", slot: null, material: 'Leather/Hide', size: 10, gap: 5, weight: 1, cost: 0 };
  const r = _convertGenericArmor([gen], { rleg: 'g1', lleg: 'g1' }, 'Humanoid');
  T.eq(r.owned.map(o => o.name).sort(), ["Thieves' Enchanted Boots (L Leg)", "Thieves' Enchanted Boots (R Leg)"]);
  T.eq(new Set(Object.values(r.equipped)).size, 2);
  T.eq(r.owned.every(o => _armorPieceEnchantName(o) === 'Silent Step'), true);
  const stats = _genericToSlotStats({ ArmorOwned: [gen], ArmorEquipped: { rleg: 'g1' }, Other: 1 }, 'Humanoid');
  T.eq([stats.Other, stats.ArmorOwned[0].slot], [1, 'rleg']);
});
test('Armor', 'wearing a generic piece in the builder converts it in place', async T => {
  const list = document.getElementById('armor-owned-list');
  const saved = list.innerHTML, bt = document.getElementById('sel-bodytype').value;
  try {
    document.getElementById('sel-bodytype').value = 'Humanoid';
    list.innerHTML = '';
    _appendArmorRow({ id: 'g1', name: 'Iron Plate (Generic)', slot: null, material: 'Iron Plate', size: Math.round(calcAttributes()._targetAdj), gap: 5, weight: 1, cost: 100 });
    buildArmorFields();
    document.getElementById('armor-torso').value = 'g1';
    _armorSlotChanged();
    const rows = _ownedArmorPieces();
    T.eq([rows.length, rows[0].name, rows[0].slot, document.getElementById('armor-torso').value], [1, 'Iron Plate (Torso)', 'torso', 'g1']);
  } finally { list.innerHTML = saved; document.getElementById('sel-bodytype').value = bt; buildArmorFields(); recalc(); }
});

test('Play', 'the exhaustion warning appears at a tenth of Stamina, turns critical at 2 left, and clears on rest', async T => {
  const playEl = document.getElementById('play-mode'), had = playEl.classList.contains('active');
  const savedId = currentCharacterId;
  try {
    T.eq([_exhaustionLevel(40, 40), _exhaustionLevel(10, 40), _exhaustionLevel(4, 40), _exhaustionLevel(3, 40), _exhaustionLevel(2, 40), _exhaustionLevel(0, 40), _exhaustionLevel(1, 10)], [0, 0, 1, 1, 2, 0, 2]);
    playEl.classList.add('active'); currentCharacterId = 'c1';
    let dmg = 0; const toasts = [];
    T.stub('getEntity', () => ({ baseAttrs: { Stamina: 40 }, damage: { stamina: dmg }, conditions: new Set() }));
    T.stub('showToast', (m, k) => toasts.push(k));
    const banner = () => document.getElementById('exhaustion-warning')?.style.display;
    _exhaustionSeen = 0; dmg = 5; _exhaustionWatch(); T.ok(banner() !== 'block');
    dmg = 36; _exhaustionWatch(); _exhaustionWatch();
    T.eq([banner(), toasts], ['block', ['warn']]);
    dmg = 38; _exhaustionWatch();
    T.eq(toasts, ['warn', 'error']);
    dmg = 5; _exhaustionWatch();
    T.eq(banner(), 'none');
  } finally { playEl.classList.toggle('active', had); currentCharacterId = savedId; _exhaustionSeen = 0; _exhaustionWatch(); }
});

test('Play', 'a panel width is remembered and restored within its limits', async T => {
  const panel = document.getElementById('play-gm-panel');
  const savedW = panel.style.width, savedKey = localStorage.getItem('gt_panel_w_right');
  try {
    localStorage.setItem('gt_panel_w_right', '9999');
    _restorePanelWidths();
    const cap = parseInt(getComputedStyle(panel).maxWidth) || 600;
    T.ok(parseInt(panel.style.width) <= cap, 'a huge remembered width is held to the panel maximum: ' + panel.style.width);
    localStorage.setItem('gt_panel_w_right', '5');
    _restorePanelWidths();
    T.ok(parseInt(panel.style.width) >= 160, 'a tiny one is raised to the minimum');
    panel.style.width = '333px';
    _savePanelWidth('right');
    T.ok(panel.offsetWidth === 0 || localStorage.getItem('gt_panel_w_right') !== null);
  } finally {
    panel.style.width = savedW;
    if (savedKey === null) localStorage.removeItem('gt_panel_w_right'); else localStorage.setItem('gt_panel_w_right', savedKey);
  }
});

test('Play', 'the exhaustion warning is put away when combat ends and returns only if Stamina gets worse', async T => {
  const playEl = document.getElementById('play-mode'), had = playEl.classList.contains('active');
  const savedId = currentCharacterId, savedAct = atCombatActive, savedGM = isGM;
  try {
    playEl.classList.add('active'); currentCharacterId = 'c1';
    window.isGM = () => true;
    let dmg = 0;
    T.stub('getEntity', () => ({ baseAttrs: { Stamina: 40 }, damage: { stamina: dmg }, conditions: new Set() }));
    T.stub('showToast', () => {});
    const banner = () => document.getElementById('exhaustion-warning')?.style.display;
    atCombatActive = true; _exhaustionSeen = 0; _exhaustionDismissedAt = 0; _exhaustionCombatWas = false;
    dmg = 36; _exhaustionWatch(); T.eq(banner(), 'block');
    atCombatActive = false; _exhaustionWatch();
    T.eq(banner(), 'none', 'cleared when combat ends');
    _exhaustionWatch(); T.eq(banner(), 'none', 'and stays cleared');
    dmg = 38; _exhaustionWatch(); T.eq(banner(), 'block', 'a worse level brings it back');
  } finally { playEl.classList.toggle('active', had); currentCharacterId = savedId; atCombatActive = savedAct; window.isGM = savedGM; _exhaustionSeen = 0; _exhaustionDismissedAt = 0; _exhaustionCombatWas = false; _exhaustionWatch(); }
});

test('Combat', 'the GM follows the turn: the view centers and the info opens once per new active combatant, whatever the Profile says', async T => {
  const savedAct = atCombatActive, savedKey = _gmFollowKey;
  try {
    const pans = [], infos = [];
    T.stub('isGM', () => true);
    T.stub('_prefGet', () => false); // centering switched off in the GM's Profile
    T.stub('_panToToken', id => pans.push(id));
    T.stub('showTokenInfo', id => { infos.push(id); });
    let active = { id: 'creature::a' }, tokenFor = { 'creature::a': 't1', 'creature::b': 't2' };
    T.stub('_atSharedActive', () => active);
    T.stub('_atFindTokenId', cid => tokenFor[cid]);
    atCombatActive = true; _gmFollowKey = null;
    _atUpdateBlink(); _atUpdateBlink();
    T.eq([pans, infos], [['t1'], ['t1']], 'once for the first turn');
    active = { id: 'creature::b' }; _atUpdateBlink();
    T.eq([pans, infos], [['t1', 't2'], ['t1', 't2']], 'again when the turn passes');
    atCombatActive = false; _atUpdateBlink();
    T.eq(_gmFollowKey, null, 'reset when combat ends');
  } finally { atCombatActive = savedAct; _gmFollowKey = savedKey; }
});

test('Combat', 'attack chips show the real damage range: 1 to the cap, plus flat technique and Heavy Blow damage', async T => {
  const ent = { attrs: { Power: 40 } };
  const row = { damageMax: 16, maxPowerMod: 0.5 };
  T.stub('_combatantTechBonus', () => ({ damage: 0 }));
  T.stub('_weaponEnchantBonus', () => ({ damage: 0 }));
  T.eq(_dlgDamageRange('char::x', ent, 'Greataxe', row), '1\u201316');
  T.eq(_dlgDamageRange('char::x', ent, 'Greataxe', row, 6), '7\u201322');
  T.stub('_combatantTechBonus', () => ({ damage: 2 }));
  T.eq(_dlgDamageRange('char::x', ent, 'Greataxe', row, 6), '9\u201324');
  T.stub('_combatantTechBonus', () => ({ damage: 0 }));
  T.eq(_dlgDamageRange('char::x', { attrs: { Power: 6 } }, 'Greataxe', row), '1\u20133', 'a weak attacker is held to Power x modifier');
  T.eq(_dlgDamageRange('char::x', ent, 'Grab', { damageMax: 0 }), '');
});

test('Combat', 'shields block by coverage: base 90 prorated by shield size over body size, capped at full', async T => {
  T.eq(_shieldBlockValue('Shield, Small', 2), 90);
  T.eq(_shieldBlockValue('Shield, Large', 7), 51);
  T.eq(_shieldBlockValue('Shield, Large', 6), 60);
  T.eq(_shieldBlockValue('Shield, Large', 2), 90, 'a shield bigger than the body is capped');
  T.eq(_shieldBlockValue('Shield, Buckler', 4), 23);
  T.eq(_shieldBlockValue('Greataxe', 6), null, 'not a shield');
});

test('Combat', 'a shield size set in the weapon editor overrides the built-in one', async T => {
  const saved = MELEE_WEAPONS.slice();
  try {
    MELEE_WEAPONS.push({ weapon: 'Shield, Tower', action: 'Block', coverSize: 6, hitFormula: '', damageMax: 0 });
    T.eq(_shieldBlockValue('Shield, Tower', 12), 45);
    const i = MELEE_WEAPONS.findIndex(r => r.weapon === 'Shield, Large' && r.action === 'Block');
    const old = MELEE_WEAPONS[i];
    MELEE_WEAPONS[i] = { ...old, coverSize: 5 };
    T.eq(_shieldBlockValue('Shield, Large', 10), 45, 'edited size wins over the table');
    MELEE_WEAPONS[i] = old;
  } finally { MELEE_WEAPONS.length = 0; saved.forEach(r => MELEE_WEAPONS.push(r)); }
});

test('Play', 'Character Mode leaves GM Config Mode even when Play Mode was entered from it', async T => {
  const nav = document.getElementById('gm-config-nav'), was = nav.style.display;
  const calls = [];
  T.stub('isGM', () => false);
  T.stub('exitPlayMode', () => calls.push('play'));
  T.stub('exitConfigMode', () => calls.push('config'));
  T.stub('updateCharMapBanner', () => {});
  try {
    nav.style.display = ''; await openCharacterMode();
    T.eq(calls, ['play', 'config']);
    calls.length = 0; nav.style.display = 'none'; await openCharacterMode();
    T.eq(calls, ['play'], 'nothing extra when Config Mode was not up');
  } finally { nav.style.display = was; }
});

test('Techniques', 'Technique gives +5 hit; Lethality raises both damage limits', async T => {
  const list = _techniquesForTypes(['Axe'], []);
  const hit = list.find(t => t.id === 'axe-1'), leth = list.find(t => t.id === 'axe-lethality-1');
  T.eq([hit.hit, hit.damage, leth.maxDmg], [5, 0, 1]);
  T.stub('_combatantTechBonus', () => ({ damage: 0, maxDmg: 3 }));
  T.stub('_weaponEnchantBonus', () => ({ damage: 0 }));
  T.eq(_dlgDamageRange('char::x', { attrs: { Power: 40 } }, 'Greataxe', { damageMax: 16, maxPowerMod: 0.5 }), '1\u201319', 'held back by the weapon');
  T.eq(_dlgDamageRange('char::x', { attrs: { Power: 10 } }, 'Greataxe', { damageMax: 16, maxPowerMod: 0.5 }), '1\u20138', 'held back by Power');
});
test('Techniques', 'a saved config is split once, leaving changed values alone', async T => {
  const saved = TECHNIQUES.slice();
  try {
    TECHNIQUES.length = 0;
    TECHNIQUES.push({ id: 'axe-1', weaponType: 'Axe', hit: 10, damage: 1 }, { id: 'axe-2', weaponType: 'Axe', hit: 7, damage: 2 },
      { id: 'monk-block-1', weaponType: 'Unarmed', hit: 0, damage: 0 });
    _splitTechniqueDamage(); _splitTechniqueDamage();
    T.eq(TECHNIQUES.map(t => t.id), ['axe-1', 'axe-2', 'monk-block-1', 'axe-lethality-1', 'axe-lethality-2']);
    T.eq([TECHNIQUES[0].hit, TECHNIQUES[0].damage, TECHNIQUES[1].hit, TECHNIQUES[1].damage], [5, 0, 7, 2]);
  } finally { TECHNIQUES.length = 0; saved.forEach(t => TECHNIQUES.push(t)); }
});
test('Spells', 'copying a spell fills a new form and saves a separate entry', async T => {
  const saved = SPELLS.slice();
  T.stub('writeConfigToDisk', () => {});
  const said = [];
  T.stub('alert', m => said.push(m));
  try {
    const src = SPELLS[0];
    copySpell(0);
    T.eq(document.getElementById('spell-form-title').textContent, 'Copy Spell');
    T.eq(document.getElementById('spf-name').value, src.name + ' (copy)');
    T.eq(SPELLS.length, saved.length, 'nothing added before saving');
    document.getElementById('spf-name').value = src.name;
    saveSpell();
    T.eq([SPELLS.length, said.length], [saved.length, 1], 'a taken name is refused');
    document.getElementById('spf-name').value = src.name + ' (copy)';
    saveSpell();
    T.eq(SPELLS.length, saved.length + 1);
    T.ok(SPELLS.includes(src), 'the original is untouched');
    T.eq(SPELLS.find(s => s.name === src.name + ' (copy)').magicClass, src.magicClass);
  } finally { closeSpellForm(); replaceArrayContents(SPELLS, saved); buildSpellManagerTable(); }
});
test('Evasion', 'takes Coordination + Speed + Intuition, moves up to half Speed, uses the movement but not the action', async T => {
  const savedC = atCombatants;
  try {
    T.map(); T.token('me', 10, 10);
    const cid = _tokenCid(mapTokens.me);
    let dmg = 0;
    T.stub('getEntity', () => ({ type: 'creature', ref: 'creature::me', name: 'Me', attrs: { PhysCoord: 12, Intuition: 9 }, baseAttrs: { Stamina: 10 }, damage: { stamina: dmg } }));
    T.stub('pathGetSpeed', () => 16);
    T.stub('_knownSpellsFor', () => []);
    const picks = [], paid = [];
    T.stub('startTeleportPick', async (c, sp, o) => { picks.push([sp.teleportFt, o.walk]); return true; });
    T.stub('_deductStamina', async (c, n) => { paid.push(n); });
    T.stub('logCombat', () => {}); T.stub('refreshUI', () => {}); T.stub('renderAtList', () => {});
    atCombatants = [{ id: cid, slots: _newSlots() }];
    atCombatants[0].slots.right = { label: 'Slash', startRound: atRound, durationRounds: 1 };
    const opts = _reactionDefenses(mapTokens.me);
    T.eq(opts.map(o => o.label), ['Evasion — dodge −37, move 8 ft (2 stam)'], 'offered even with the action spent');
    T.eq(await resolveReaction(mapTokens.me, opts[0].react), { label: 'Evasion', reduction: 37 });
    T.eq([picks, paid], [[[8, true]], [2]]);
    T.eq(_moveRemainingFeet(cid), 0, 'all movement used');
    T.eq(_reactionDefenses(mapTokens.me), [], 'not offered with no movement left');
    atCombatants = [{ id: cid, slots: _newSlots() }];
    atCombatants[0].slots.move = { label: 'Move', startRound: atRound, durationRounds: 1, feet: 45 };
    T.eq(_evasionInfo(mapTokens.me).feet, 3, 'capped by what is left of the movement');
    dmg = 9; T.eq(_evasionInfo(mapTokens.me), null, 'not enough stamina');
    mapTokens.me.conditions = ['evading']; T.eq(_evasionInfo(mapTokens.me).stamina, 0, 'a declared Evade already paid');
    mapTokens.me.conditions = ['prone']; T.eq(_evasionInfo(mapTokens.me), null, 'prone');
  } finally { atCombatants = savedC; }
});
test('Evasion', 'a click beyond reach is pulled back to the dodge distance, and the token moves there', async T => {
  T.map(); T.token('me', 10, 10);
  const aim = _evasionAim(mapTokens.me, 8, 60, 10);
  T.ok(aim.ok);
  T.eq([Math.round(_pctDistFt(10, 10, aim.xPct, aim.yPct)), aim.yPct], [8, 10]);
  let moved;
  T.stub('_moveTokenTo', async (t, x, y) => { moved = [x, y]; });
  await _evasionMove(_tokenCid(mapTokens.me), aim);
  T.eq(moved, [aim.xPct, aim.yPct]);
});
test('Evasion', 'sits with the other defense buttons; picking it puts the roll away and brings it back', async T => {
  const got = [];
  T.stub('resolveReaction', async (t, react) => { got.push(react); return { label: 'Evasion', reduction: 37 }; });
  T.stub('cancelRoller', () => got.push('closed'));
  const block = { label: 'Block', reduction: 20 };
  const opts = _localDefenseOptions([block, { label: 'Evasion', reduction: 0, react: EVASION.react, preSelected: true }], {}, c => got.push(c.reduction));
  T.ok(opts[0] === block);
  T.eq(opts[1].preSelected, false);
  await opts[1].onSelect();
  T.eq(got, ['closed', EVASION.react, 37]);
});
test('Characters', 'the owner is named after a character that is not yours', async T => {
  const me = currentUser, gm = currentCampaignGmId, names = _memberNames, id = _charOwnerId, tag = _charOwnerTag;
  try {
    currentUser = { id: 'u-me', user_metadata: {} }; currentCampaignGmId = 'u-gm'; _memberNames = { 'u-sam': 'Sam' };
    T.eq([_ownerTag('u-me', 'Me'), _ownerTag(null, 'x'), _ownerTag('u-sam', 'old'), _ownerTag('u-bo', 'Bo'), _ownerTag('u-gm', '')], ['', '', 'Sam', 'Bo', 'GM']);
    _charOwnerId = 'u-sam'; _charOwnerTag = 'Sam'; _updateNavCharCard('Arthur');
    T.eq(document.getElementById('nav-card-name').textContent, 'Arthur (Sam)');
    _charOwnerId = 'u-me'; _updateNavCharCard('Arthur');
    T.eq(document.getElementById('nav-card-name').textContent, 'Arthur');
  } finally { currentUser = me; currentCampaignGmId = gm; _memberNames = names; _charOwnerId = id; _charOwnerTag = tag; _updateNavCharCard(); }
});
test('Parry', 'skill x 3 x leverage: force is Power x root of weight, two hands x1.5, tiers win some back', async T => {
  const ents = {
    'char::d': { attrs: { Power: 15, _targetAdj: 6 }, held: { right: 'Sword, Long' } },
    'creature::a': { attrs: { Power: 30, _targetAdj: 8 }, held: { right: 'Greataxe', left: 'Greataxe' } },
  };
  let ids = [];
  T.stub('getEntity', ref => ents[ref] || null);
  T.stub('_combatantTechIds', () => ids);
  T.stub('getWeaponRows', () => []);
  T.stub('getWeaponType', () => 'Longsword');
  const axe = { cid: 'creature::a', weapon: 'Greataxe' };
  const value = attacker => _parryValue('char::d', ents['char::d'].attrs, 'Sword, Long', 30, attacker).value;
  T.eq(value(null), 90, 'no melee weapon to overpower it');
  T.eq(value({ cid: 'creature::a', weapon: 'Knife' }), 90, 'never above 100%');
  const ratio = (15 * Math.sqrt(3.5)) / (30 * Math.sqrt(12) * 1.5);
  T.eq(value(axe), Math.round(90 * ratio), 'overpowered by a two-handed greataxe');
  ids = [_techSlug('Longsword') + '-1', _techSlug('Longsword') + '-2', _techSlug('Longsword') + '-3'];
  T.eq(value(axe), Math.round(90 * (ratio + (1 - ratio) * 0.3)), 'three tiers win back three tenths');
  T.eq(_parryWeight('Bite', 8), 4, 'natural weapons weigh half the body size');
});
test('Maps', 'moving a map renumbers the whole list; renaming saves the new name', async T => {
  const saved = currentCampaignId;
  try {
    currentCampaignId = 'c1';
    const writes = [];
    T.stub('isGM', () => true);
    T.stub('_fetchMapList', async () => [{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }, { id: 'c', name: 'C' }]);
    T.stub('loadMapLibrary', () => {});
    T.stub('prompt', () => '  Cellar  ');
    T.stubObj(sb, 'from', () => ({ update: row => ({ eq: async (k, id) => { writes.push([id, row]); return {}; } }) }));
    await moveMap('c', -1);
    T.eq(writes.splice(0), [['a', { sort_order: 1 }], ['c', { sort_order: 2 }], ['b', { sort_order: 3 }]]);
    await moveMap('a', -1);
    T.eq(writes, [], 'already at the top');
    await renameMap('b');
    T.eq(writes, [['b', { name: 'Cellar' }]]);
  } finally { currentCampaignId = saved; }
});
// ── Starter spells (content/spells/starter-spells.json) ──────────────────────
test('Starter spells', 'the file imports cleanly: six spells, each castable the way it is meant to be', async T => {
  const res = await fetch('content/spells/starter-spells.json');
  T.ok(res.ok, 'starter-spells.json not found');
  const { spells, errors } = _spellsFromImport(await res.json());
  T.eq(errors, []);
  T.eq(spells.map(s => s.name), ['Mage Hand', 'Minor Illusion', 'Sorcerous Burst', 'Witch Bolt', 'Sleep', 'Hold Person']);
  for (const gone of ['Light', 'Chromatic Orb', 'Misty Step']) T.ok(!spells.some(s => s.name === gone), gone + ' was dropped (near-duplicate)');
  const by = Object.fromEntries(spells.map(s => [s.name, s]));
  for (const s of spells) {
    T.ok(s.targetType !== 'Item', s.name + ' would be greyed out (Item spells are not built)');
    if (s.targetType === 'Area') T.ok(_BUILT_AOE_SHAPES.includes(s.aoeShape), s.name + ' shape');
    if (s.setsCondition) T.ok(CONDITION_DEFS.some(d => d.key === s.setsCondition), s.name + ' condition ' + s.setsCondition);
    T.ok(s.cost > 0 && s.difficultyValue > 0 && s.description.length > 40, s.name + ' basics');
  }
  for (const n of ['Sorcerous Burst', 'Witch Bolt']) {
    const s = by[n];
    T.ok(s.spellType === 'Attack' && s.targetType === 'Individual' && s.hitFormula && s.damageMax > 0 && s.damageCategory, n + ' is a bolt that does damage');
  }
  const sleep = by['Sleep'];
  T.eq([sleep.targetType, sleep.aoeShape, sleep.aoeSize, sleep.setsCondition], ['Area', 'Circle', '15 ft radius', 'asleep'], 'Sleep: a 15 ft radius circle');
  T.ok(sleep.saveFormula && !sleep.noCastRoll && !sleep.damageMax, 'Sleep: cast with a roll, targets save');
  const holdS = by['Hold Person'];
  T.ok(holdS.spellType === 'Control' && holdS.saveFormula && !holdS.damageMax && !holdS.damageStat, 'Hold Person is a save-or-condition, no damage');
  T.ok(calcHitValue(holdS.saveFormula, { Logic: 12, Intuition: 11, Knowledge: 10 }) > 0, 'Hold Person save formula reads');
  const hold = by['Hold Person'];
  T.ok(hold.targetType === 'Individual' && !hold.hitFormula && _spellTargetSaves(hold), 'Hold Person: one target, who saves');
  T.ok(hold.maintained && hold.saveRepeats && !hold.durationN, 'held while maintained, retried each turn');
  T.eq(_fxSpellSeconds(by['Sleep']), 60);
  T.ok(by['Sorcerous Burst'].cost === 1 && by['Sorcerous Burst'].damageMax === 6, 'the cheap cantrip');
  T.ok(by['Witch Bolt'].lockOn && by['Witch Bolt'].maintained && !by['Sorcerous Burst'].lockOn, 'Witch Bolt locks on');
});

// ── Saves for one target, and Save Each Turn ─────────────────────────────────
test('Save each turn', 'only a single-target spell with a save and no hit roll goes to the target\'s save', async T => {
  const hold = { name: 'Hold Person', targetType: 'Individual', saveFormula: 'Logic + Intuition', hitFormula: '' };
  T.ok(_spellTargetSaves(hold));
  T.ok(!_spellTargetSaves(Object.assign({}, hold, { hitFormula: 'Day Vision + Logic' })), 'an attack-roll spell is unchanged');
  T.ok(!_spellTargetSaves(Object.assign({}, hold, { saveFormula: '' })), 'a buff with no save still lands');
  T.ok(!_spellTargetSaves(Object.assign({}, hold, { targetType: 'Area' })), 'area spells keep their own path');
});
test('Save each turn', 'a failed save marks the condition as retryable; other spells leave no mark', async T => {
  const hold = { name: 'Hold Person', targetType: 'Individual', spellType: 'Control', saveFormula: 'Logic + Intuition + Knowledge', setsCondition: 'paralyzed', maintained: true, saveRepeats: true, cost: 2 };
  T.map(); T.fakeWrites();
  const q = { update: () => q, eq: async () => ({ error: null }) };
  T.stubObj(sb, 'from', () => q); T.stub('drawSentinelRanges', () => {});
  T.token('orc', 50, 50); T.token('elf', 60, 50);
  await _applySpellCondition('orc', 'paralyzed', { name: 'Zed', tokenId: 'caster' }, hold);
  T.ok(getConditions('orc').has('paralyzed'));
  T.eq(_resaveMarkers('orc').map(r => [r.s, r.cond, r.ct]), [['Hold Person', 'paralyzed', 'caster']]);
  await _applySpellCondition('elf', 'paralyzed', { name: 'Zed', tokenId: 'caster' }, Object.assign({}, hold, { saveRepeats: false }));
  T.eq(_resaveMarkers('elf'), [], 'no Save Each Turn, no retry');
});
test('Save each turn', 'a retry that succeeds breaks the hold and ends the caster\'s maintenance; a failure changes nothing', async T => {
  const hold = { name: 'Hold Person', targetType: 'Individual', spellType: 'Control', saveFormula: 'Logic + Intuition + Knowledge', setsCondition: 'paralyzed', maintained: true, saveRepeats: true, cost: 2 };
  T.map(); T.fakeWrites();
  const q = { update: () => q, eq: async () => ({ error: null }) };
  T.stubObj(sb, 'from', () => q); T.stub('drawSentinelRanges', () => {});
  const stopped = [];
  T.stub('atStopMaintaining', async ref => { stopped.push(ref); });
  T.stub('_maintainedSpellInfo', ref => ref === 'creature::caster' ? { spell: hold, targetRef: 'creature::orc' } : null);
  T.token('caster', 10, 10);
  const marker = 'resave:' + JSON.stringify({ s: 'Hold Person', cond: 'paralyzed', ct: 'caster' });
  const orc = T.token('orc', 50, 50, 'creature', null, ['paralyzed', marker]);
  const st = { spell: hold, casterEnt: { name: 'Zed', tokenId: 'caster' }, resave: _resaveMarkers('orc')[0] };
  T.eq(await _aoeSaveOutcome(st, null, orc, false, null), 'still Paralyzed');
  T.ok(getConditions('orc').has('paralyzed') && _resaveMarkers('orc').length === 1, 'a failed retry keeps the hold');
  T.eq(stopped, []);
  T.eq(await _aoeSaveOutcome(st, null, orc, true, null), 'breaks free of Hold Person');
  T.ok(!getConditions('orc').has('paralyzed') && !_resaveMarkers('orc').length, 'free, and nothing left to retry');
  T.eq(stopped, ['creature::caster'], 'the caster stops paying for a hold that has ended');
});
test('Save each turn', 'resisting the first save frees the caster too', async T => {
  const hold = { name: 'Hold Person', targetType: 'Individual', spellType: 'Control', saveFormula: 'Logic + Intuition + Knowledge', setsCondition: 'paralyzed', maintained: true, saveRepeats: true, cost: 2 };
  T.map(); T.fakeWrites();
  const stopped = [];
  T.stub('atStopMaintaining', async ref => { stopped.push(ref); });
  T.stub('_maintainedSpellInfo', ref => ref === 'creature::caster' ? { spell: hold, targetRef: 'creature::orc' } : null);
  T.token('caster', 10, 10); const orc = T.token('orc', 50, 50);
  T.eq(await _aoeSaveOutcome({ spell: hold, casterEnt: { name: 'Zed', tokenId: 'caster' }, resave: null }, null, orc, true, null), '');
  T.eq(stopped, ['creature::caster']);
});
test('Save each turn', 'at the end of the target\'s turn the GM opens its retry; a stale mark is just dropped', async T => {
  const hold = { name: 'Hold Person', targetType: 'Individual', spellType: 'Control', saveFormula: 'Logic + Intuition + Knowledge', setsCondition: 'paralyzed', maintained: true, saveRepeats: true, cost: 2 };
  T.map(); T.fakeWrites();
  const q = { update: () => q, eq: async () => ({ error: null }) };
  T.stubObj(sb, 'from', () => q); T.stub('drawSentinelRanges', () => {});
  T.stub('isGM', () => true); T.stub('_renderAoeResolvePanel', () => {}); T.stub('_aoeBroadcastFlags', () => {});
  const had = SPELLS.some(x => x.name === 'Hold Person');
  if (!had) SPELLS.push(hold);
  try {
    const marker = 'resave:' + JSON.stringify({ s: 'Hold Person', cond: 'paralyzed', ct: 'caster' });
    T.token('stale', 30, 30, 'creature', null, [marker]); // its paralysis already ended
    T.eq(await _resaveAtTurnEnd('creature::stale'), true);
    T.eq(_resaveMarkers('stale'), [], 'dropped');
    T.token('orc', 50, 50, 'creature', null, ['paralyzed', marker]);
    const pending = _resaveAtTurnEnd('creature::orc');
    await new Promise(r => setTimeout(r, 0));
    T.ok(aoeResolveState && aoeResolveState.resave && aoeResolveState.resave.cond === 'paralyzed', 'retry flow open');
    T.eq(aoeResolveState.remaining.map(t => t.id), ['orc']);
    const st = aoeResolveState; aoeResolveState = null; aoeFlaggedIds = new Set(); st.resolve();
    T.eq(await pending, true);
  } finally {
    if (!had) SPELLS.splice(SPELLS.indexOf(hold), 1);
  }
});

// ── Lock On (Witch Bolt) ─────────────────────────────────────────────────────
test('Lock on', 'a hit locks on: the caster maintains the spell and remembers the target and round', async T => {
  const bolt = { name: 'Witch Bolt', targetType: 'Individual', spellType: 'Attack', range: '60 feet', damageCategory: 'shock', damageMax: 8, hitFormula: 'Day Vision + Logic', maintained: true, lockOn: true, cost: 2 };
  T.map(); T.fakeWrites();
  const q = { update: () => q, eq: async () => ({ error: null }) };
  T.stubObj(sb, 'from', () => q); T.stub('drawSentinelRanges', () => {});
  T.stub('_atSharedRound', () => 4);
  const started = [];
  T.stub('_startMaintaining', async (c, sp, ref) => { started.push([c.ref, sp.name, ref]); });
  T.token('caster', 10, 10); T.token('orc', 40, 10);
  T.stub('getEntity', ref => ({ ref, name: ref, tokenId: ref.split('::')[1], attrs: { Power: 10 }, conditions: new Set() }));
  await _lockOnStart({ attackerCombatantId: 'creature::caster', targetTokenId: 'orc', spell: bolt });
  T.eq(started, [['creature::caster', 'Witch Bolt', 'creature::orc']]);
  const lock = _lockOnMarker('caster');
  T.eq([lock.s, lock.t, lock.r], ['Witch Bolt', 'orc', 4]);
});
test('Lock on', 'it strikes automatically from the caster\'s next turn, not on the turn it hit', async T => {
  const bolt = { name: 'Witch Bolt', targetType: 'Individual', spellType: 'Attack', range: '60 feet', damageCategory: 'shock', damageMax: 8, hitFormula: 'Day Vision + Logic', maintained: true, lockOn: true, cost: 2 };
  T.map(); T.fakeWrites();
  T.stub('isGM', () => true);
  let round = 4;
  T.stub('_atSharedRound', () => round);
  T.stub('_maintainedSpellInfo', ref => ref === 'creature::caster' ? { spell: bolt, targetRef: 'creature::orc' } : null);
  T.stub('getEntity', ref => ({ ref, name: ref, attrs: { Power: 10 }, conditions: new Set() }));
  const hits = [];
  T.stub('_applyDamageAfterHit', async (ctx, part, label, roll) => { hits.push({ ctx, part, roll }); });
  T.token('caster', 10, 10, 'creature', null, ['lockon:' + JSON.stringify({ s: 'Witch Bolt', t: 'orc', r: 4 })]);
  T.token('orc', 40, 10); // 30 ft away
  await _lockOnAtTurnEnd('creature::caster');
  T.eq(hits.length, 0, 'the casting turn already struck');
  round = 5;
  await _lockOnAtTurnEnd('creature::caster');
  T.eq(hits.length, 1, 'automatic hit');
  const h = hits[0];
  T.eq([h.ctx.targetTokenId, h.ctx.damageCategory, h.ctx.weaponRow.damageMax, h.ctx.lockOnTick, h.roll], ['orc', 'shock', 8, true, null]);
  T.ok(Object.keys(getHitLocData('Humanoid').parts).includes(h.part), 'a real hit location');
});
test('Lock on', 'the lock breaks out of range or when the hold has ended', async T => {
  const bolt = { name: 'Witch Bolt', targetType: 'Individual', spellType: 'Attack', range: '60 feet', damageCategory: 'shock', damageMax: 8, hitFormula: 'Day Vision + Logic', maintained: true, lockOn: true, cost: 2 };
  T.map(); const rec = T.fakeWrites();
  const q = { update: () => q, eq: async () => ({ error: null }) };
  T.stubObj(sb, 'from', () => q); T.stub('drawSentinelRanges', () => {});
  T.stub('isGM', () => true); T.stub('_atSharedRound', () => 9);
  let maintaining = true;
  T.stub('_maintainedSpellInfo', ref => maintaining && ref === 'creature::caster' ? { spell: bolt, targetRef: 'creature::orc' } : null);
  T.stub('getEntity', ref => ({ ref, name: ref, attrs: { Power: 10 }, conditions: new Set() }));
  const stopped = [], hits = [];
  T.stub('atStopMaintaining', async ref => { stopped.push(ref); });
  T.stub('_applyDamageAfterHit', async ctx => { hits.push(ctx); });
  const marker = 'lockon:' + JSON.stringify({ s: 'Witch Bolt', t: 'orc', r: 4 });
  T.token('caster', 10, 10, 'creature', null, [marker]);
  T.token('orc', 80, 10); // 70 ft: out of 60 ft range
  await _lockOnAtTurnEnd('creature::caster');
  T.eq([hits.length, stopped], [0, ['creature::caster']]);
  T.ok(!_lockOnMarker('caster'), 'lock dropped');
  T.ok(rec.log.some(t => /out of range/.test(t)), rec.log.join(' | '));
  maintaining = false;
  T.token('caster2', 10, 20, 'creature', null, [marker.replace('"orc"', '"orc"')]);
  T.stub('_maintainedSpellInfo', () => null);
  await _lockOnAtTurnEnd('creature::caster2');
  T.eq(hits.length, 0); T.ok(!_lockOnMarker('caster2'), 'a lock with no hold behind it is dropped');
});

// ── Asleep and Sleep ────────────────────────────────────────────────────────
test('Sleep', 'Asleep rides on Unconscious; clearing it wakes them unless they are truly down', async T => {
  T.map(); T.fakeWrites();
  const q = { update: () => q, eq: async () => ({ error: null }) };
  T.stubObj(sb, 'from', () => q); T.stub('drawSentinelRanges', () => {});
  let dmg = 0;
  T.stub('getEntity', ref => ({ ref, name: 'orc', tokenId: 'orc', baseAttrs: { Toughness: 10 }, damage: { toughness: dmg }, conditions: getConditions('orc') }));
  T.token('orc', 50, 50);
  await setConditions('orc', [['asleep', true]]);
  T.ok(getConditions('orc').has('asleep') && getConditions('orc').has('unconscious'), 'asleep means unconscious');
  await setCondition('orc', 'asleep', false);
  T.ok(!getConditions('orc').has('unconscious'), 'woken');
  await setConditions('orc', [['asleep', true]]);
  dmg = 10; // knocked to 0 Toughness while asleep
  await setCondition('orc', 'asleep', false);
  T.ok(!getConditions('orc').has('asleep') && getConditions('orc').has('unconscious'), 'still down for real');
});
test('Sleep', 'any Toughness damage wakes a sleeper, and its spell timer goes with the sleep', async T => {
  T.map(); const rec = T.fakeWrites();
  const q = { update: () => q, eq: async () => ({ error: null }) };
  T.stubObj(sb, 'from', () => q); T.stub('drawSentinelRanges', () => {});
  const row = { damage: { toughness: 0, stamina: 0, blood: 0 } };
  T.stub('getEntity', ref => ({ ref, name: 'orc', tokenId: 'orc', baseAttrs: { Toughness: 10 }, damage: row.damage, conditions: getConditions('orc') }));
  T.stub('updateEntity', async (ref, patch) => { Object.assign(row, patch); return true; });
  const fx = 'fx:' + JSON.stringify({ s: 'Sleep', e: 999, k: 'timed', cond: 'asleep' });
  T.token('orc', 50, 50, 'creature', null, ['asleep', 'unconscious', fx]);
  await applyDamage('creature', 'orc', 0, 3); // stamina only: still asleep
  T.ok(getConditions('orc').has('asleep'), 'stamina loss does not wake');
  await applyDamage('creature', 'orc', 2, 0);
  const c = getConditions('orc');
  T.ok(!c.has('asleep') && !c.has('unconscious') && !_fxParse(c).length, 'awake, timer gone: ' + [...c].join(', '));
  T.ok(rec.log.some(t => /wakes up/.test(t)), rec.log.join(' | '));
});
test('Sleep', 'No Casting Roll: no roller opens and the cost is paid', async T => {
  const spell = { name: 'Test Lull', targetType: 'Individual', spellType: 'Control', range: '60 feet', setsCondition: 'asleep', noCastRoll: true, cost: 3 };
  T.map(); T.fakeWrites();
  SPELLS.push(spell);
  try {
    T.stub('getEntity', ref => ({ ref, name: ref.split('::')[1], attrs: { Logic: 10 }, conditions: new Set() }));
    let rolled = 0, paid = 0; const landed = [];
    T.stub('openRoller', () => { rolled++; });
    T.stub('_paySpellCost', async () => { paid++; return { quint: 3 }; });
    T.stub('_applySpellEffectToTarget', async (sp, ref) => { landed.push(ref); });
    T.token('caster', 10, 10); T.token('gob1', 50, 50);
    await _resolveSpellCast('creature::caster', 'Test Lull', 'creature::gob1');
    T.eq([rolled, paid, landed], [0, 1, ['creature::gob1']]);
  } finally { SPELLS.splice(SPELLS.indexOf(spell), 1); }
});
test('Sleep', 'healing a sleeper does not let them act', async T => {
  const cleared = [];
  T.stub('getEntity', () => ({ tokenId: 'orc', damage: { toughness: 3 }, conditions: new Set(['asleep', 'unconscious']) }));
  T.stub('updateEntity', async () => true);
  T.stub('setCondition', async (id, c, on) => { if (!on) cleared.push(c); });
  await _setCurrentHp('creature', 'orc', 'toughness', 9, 10);
  T.eq(cleared, []);
});
test('Lock on', 'the lock breaks without line of sight; a second Next during the first is ignored', async T => {
  T.map(); T.token('caster', 10, 10); T.token('foe', 20, 10);
  const stopped = [], struck = [];
  T.stub('isGM', () => true);
  T.stub('_lockOnMarker', () => ({ marker: 'lockon:x', s: 'Witch Bolt', t: 'foe', r: -1 }));
  T.stub('_maintainedSpellInfo', () => ({ spell: { name: 'Witch Bolt', range: '60 feet' } }));
  T.stub('getEntity', () => ({ name: 'x', conditions: new Set(), attrs: {} }));
  T.stub('_sentinelLineOfSight', () => false);
  T.stub('atStopMaintaining', async () => { stopped.push(1); });
  T.stub('setCondition', async () => {});
  T.stub('_applyDamageAfterHit', async () => { struck.push(1); });
  T.stub('logCombat', () => {});
  await _lockOnAtTurnEnd('creature::caster');
  T.eq([stopped.length, struck.length], [1, 0]);
  let turns = 0;
  T.stub('_atNextTurn', async () => { turns++; });
  await Promise.all([atNext(), atNext()]);
  T.eq(turns, 1);
});
test('Hands', 'changing one hand of a two-handed grip needs no stow or drop; replacing a different weapon still asks', async T => {
  let held = { right: 'Scimitar', left: 'Scimitar' };
  const asked = [], set = [];
  T.stub('getEntity', () => ({ ref: 'creature::x', type: 'creature', id: 'x', bodyType: 'Humanoid', held }));
  T.stub('_paStowOrDrop', async (o, n) => { asked.push([o, n]); return 'drop'; });
  T.stub('_acSetHand', async (ty, id, side, v) => { set.push([side, v]); });
  T.stub('dropHeldItem', async () => {});
  T.stub('atSetSlot', async () => {});
  T.stub('_dlgRender', () => {});
  _dlgCombatantId = 'creature::x';
  const pick = value => _dlgChange({ target: { closest: () => ({ dataset: { dchange: 'held', side: 'left' }, value }) } });
  await pick('Knife');
  T.eq([asked, set], [[], [['left', 'Knife']]]);
  held = { right: 'Scimitar', left: 'Dagger' }; set.length = 0;
  await pick('Knife');
  T.eq([asked, set], [[['Dagger', 'Knife']], [['left', 'Knife']]]);
});

// ── Spell effects (animations) ───────────────────────────────────────────────
test('Spell effects', 'an effect plays here and is broadcast; a bolt from a hidden caster shows only its impact; a hidden target shows nothing', async T => {
  T.map();
  const keep = { ch: mapChannel, map: activeMapId, sc: mapScale };
  const sent = [];
  mapChannel = { send: m => sent.push(m) }; activeMapId = 'm-test'; mapScale = 1;
  const canvas = document.getElementById('map-canvas');
  const mk = (id, x, y, hidden) => { T.token(id, x, y); const d = document.createElement('div'); d.id = 'token-' + id; d.className = 'map-token'; if (hidden) d.style.display = 'none'; canvas.appendChild(d); };
  try {
    T.stub('_sfxReduced', () => false);
    mk('T_mage', 10, 10); mk('T_orc', 50, 50); mk('T_sneak', 20, 20, true); mk('T_unseen', 80, 80, true);
    spellFx({ kind: 'flare', from: 'T_mage', to: 'T_orc', cat: 'shock' });
    T.eq(sent.length, 1); T.eq([sent[0].event, sent[0].payload.kind, sent[0].payload.mapId], ['spell-fx', 'flare', 'm-test']);
    const top = document.getElementById('sfx-top');
    T.ok(top && top.querySelectorAll('path').length === 3, 'a three-layer streak');
    top.innerHTML = '';
    const g = _spellFxShow({ kind: 'flare', from: 'T_sneak', to: 'T_orc', cat: 'burn', mapId: 'm-test' });
    T.ok(g && !g.querySelector('path') && g.querySelector('line'), 'impact only: the hidden caster is not given away');
    T.eq(_spellFxShow({ kind: 'flare', from: 'T_mage', to: 'T_unseen', cat: 'burn', mapId: 'm-test' }), null, 'nothing at an unseen target');
    T.eq(_spellFxShow({ kind: 'flare', from: 'T_mage', to: 'T_orc', mapId: 'another-map' }), null, 'another map: ignored');
    T.stub('_sfxReduced', () => true);
    T.eq(_spellFxShow({ kind: 'flare', from: 'T_mage', to: 'T_orc', mapId: 'm-test' }), null, 'reduce motion: no passing effects');
  } finally {
    mapChannel = keep.ch; activeMapId = keep.map; mapScale = keep.sc;
    document.getElementById('sfx-top')?.remove(); document.getElementById('sfx-ground')?.remove();
  }
});
test('Spell effects', 'area effects sit under the fog; a damaging circle gets a blast ring, a harmless one (Sleep) a mist', async T => {
  T.map();
  const keep = { ch: mapChannel, map: activeMapId };
  const sent = [];
  mapChannel = { send: m => sent.push(m.payload) }; activeMapId = 'm-test';
  try {
    T.stub('_sfxReduced', () => false);
    T.token('T_mage', 10, 10);
    const caster = { tokenId: 'T_mage' };
    _sfxAfterCast({ name: 'Fireball', targetType: 'Area', aoeShape: 'Circle', aoeSize: '20 ft radius', damageMax: 14, damageCategory: 'burn' }, caster, { xPct: 40, yPct: 40 });
    _sfxAfterCast({ name: 'Sleep', targetType: 'Area', aoeShape: 'Circle', aoeSize: '15 ft radius', setsCondition: 'asleep' }, caster, { xPct: 60, yPct: 60 });
    T.eq(sent.map(f => [f.kind, f.r, f.cat]), [['ring', 20, 'burn'], ['mist', 15, '']]);
    const ground = document.getElementById('sfx-ground');
    T.ok(ground && ground.nextElementSibling?.id === 'fog-canvas', 'the area layer is drawn just under the fog');
    T.ok(ground.querySelectorAll('circle').length >= 6, 'ring and mist drawn');
  } finally {
    mapChannel = keep.ch; activeMapId = keep.map;
    document.getElementById('sfx-top')?.remove(); document.getElementById('sfx-ground')?.remove();
  }
});
test('Spell effects', 'cast flourishes: Mage Hand and Minor Illusion by name or castFx; castFx none switches a spell off', async T => {
  T.map();
  const keep = { ch: mapChannel };
  const sent = [];
  mapChannel = { send: m => sent.push(m.payload) };
  try {
    T.stub('_spellFxShow', () => null);
    const caster = { tokenId: 'T_mage' };
    _sfxAfterCast({ name: 'Mage Hand', targetType: 'Self' }, caster, null);          // an older import with no castFx
    _sfxAfterCast({ name: 'Veil', targetType: 'Self', castFx: 'illusion' }, caster, null);
    _sfxAfterCast({ name: 'Glow', targetType: 'Self' }, caster, null);               // nothing to show
    _sfxAfterCast({ name: 'Quiet Blast', targetType: 'Area', aoeShape: 'Circle', aoeSize: '10 ft radius', damageMax: 5, castFx: 'none' }, caster, { xPct: 5, yPct: 5 });
    T.eq(sent.map(f => [f.kind, f.token]), [['hand', 'T_mage'], ['illusion', 'T_mage']]);
    T.eq(_sfxCastFx({ name: 'Minor Illusion' }), 'illusion');
    T.ok(_spellsFromImport({ name: 'X', castFx: 'sparkles' }).errors.length === 1, 'unknown animations are refused on import');
  } finally { mapChannel = keep.ch; }
});
test('Spell effects', 'lasting markers follow conditions: shackles for a retryable hold, z\'s for a sleeper, a tether for a lock', async T => {
  T.map();
  const canvas = document.getElementById('map-canvas');
  const mk = id => { T.token(id, 30, 30); const d = document.createElement('div'); d.id = 'token-' + id; d.className = 'map-token'; canvas.appendChild(d); return d; };
  try {
    T.stub('_sfxReduced', () => true); // markers still show, standing still
    const orc = mk('T_orc'), ogre = mk('T_ogre'); mk('T_mage'); mk('T_gob');
    mapTokens.T_orc.conditions = ['paralyzed'];
    _sfxSyncToken('T_orc');
    T.ok(!orc.querySelector('.sfx-shackles'), 'paralyzed by other means: no shackles');
    mapTokens.T_orc.conditions = ['paralyzed', 'resave:' + JSON.stringify({ s: 'Hold Person', cond: 'paralyzed', ct: 'T_mage' })];
    _sfxSyncToken('T_orc');
    T.ok(orc.querySelector(':scope > .sfx-shackles'), 'held: shackles');
    mapTokens.T_ogre.conditions = ['asleep', 'unconscious'];
    _sfxSyncToken('T_ogre');
    T.eq(ogre.querySelectorAll(':scope > .sfx-zzz span').length, 3);
    mapTokens.T_mage.conditions = ['lockon:' + JSON.stringify({ s: 'Witch Bolt', t: 'T_gob', r: 1 }), 'maintaining:' + JSON.stringify({ spell: 'Witch Bolt', target: 'creature::T_gob' })];
    _sfxSyncToken('T_mage');
    T.eq(document.querySelectorAll('#sfx-tethers path').length, 2, 'tether drawn');
    T.ok(_sfxTetherTimer, 'kept up to date while the lock lasts');
    mapTokens.T_orc.conditions = []; mapTokens.T_ogre.conditions = []; mapTokens.T_mage.conditions = [];
    ['T_orc', 'T_ogre', 'T_mage'].forEach(_sfxSyncToken);
    T.ok(!orc.querySelector('.sfx-shackles') && !ogre.querySelector('.sfx-zzz') && !document.querySelectorAll('#sfx-tethers path').length, 'all gone with their conditions');
    await new Promise(r => setTimeout(r, 200));
    T.ok(!_sfxTetherTimer, 'the tether timer stops itself');
  } finally {
    if (_sfxTetherTimer) { clearInterval(_sfxTetherTimer); _sfxTetherTimer = null; }
    document.getElementById('sfx-top')?.remove(); document.getElementById('sfx-ground')?.remove();
  }
});
test('Spell effects', 'the moments that play: a hold breaking shatters, a failed retry tightens, a woken sleeper jolts', async T => {
  T.map(); T.fakeWrites();
  const q = { update: () => q, eq: async () => ({ error: null }) };
  T.stubObj(sb, 'from', () => q); T.stub('drawSentinelRanges', () => {});
  const fx = [];
  T.stub('spellFx', f => fx.push([f.kind, f.token]));
  T.stub('_releaseCasterHold', async () => {});
  const hold = { name: 'Hold Person', targetType: 'Individual', saveFormula: 'Logic + Intuition', setsCondition: 'paralyzed', saveRepeats: true };
  const marker = 'resave:' + JSON.stringify({ s: 'Hold Person', cond: 'paralyzed', ct: 'caster' });
  const orc = T.token('orc', 50, 50, 'creature', null, ['paralyzed', marker]);
  const st = { spell: hold, casterEnt: { name: 'Zed', tokenId: 'caster' }, resave: _resaveMarkers('orc')[0] };
  await _aoeSaveOutcome(st, null, orc, false, null);
  await _aoeSaveOutcome(st, null, orc, true, null);
  T.stub('getEntity', ref => ({ ref, name: 'ogre', tokenId: 'ogre', baseAttrs: { Toughness: 10 }, damage: { toughness: 2 }, conditions: getConditions('ogre') }));
  T.token('ogre', 60, 60, 'creature', null, ['asleep', 'unconscious']);
  await _wakeOnHurt('creature::ogre');
  T.eq(fx, [['tighten', 'orc'], ['shatter', 'orc'], ['wake', 'ogre']]);
});
test('Spell effects', 'a sleeper\'s markers stay inside its own token circle; Sleep\'s mist is clipped to the real radius', async T => {
  T.map();
  const keep = { map: activeMapId, sc: mapScale };
  activeMapId = 'm-test'; mapScale = 1;
  const canvas = document.getElementById('map-canvas');
  const mk = id => { T.token(id, 30, 30); const d = document.createElement('div'); d.id = 'token-' + id; d.className = 'map-token'; canvas.appendChild(d); return d; };
  try {
    T.stub('_sfxReduced', () => false);
    const el = mk('T_ogre'), tp = getTokenSize(mapTokens.T_ogre);
    mapTokens.T_ogre.conditions = ['asleep'];
    _sfxSyncToken('T_ogre');
    const zz = el.querySelector(':scope > .sfx-zzz');
    const top = parseFloat(zz.style.top), rise = parseFloat(zz.style.getPropertyValue('--sfx-zy')), sway = parseFloat(zz.style.getPropertyValue('--sfx-zx'));
    T.near(top, tp / 2, 0.5, 'the z\'s start at the middle of the token');
    T.near(-rise, tp * 0.75, 0.5, 'and rise to half a radius past its rim');
    T.ok(Math.abs(sway) <= tp * 0.15, 'and barely sway sideways');
    mapTokens.T_ogre.conditions = [];
    _sfxSyncToken('T_ogre');
    T.ok(!el.querySelector('.sfx-zzz'), 'gone on waking');
    const g = _spellFxShow({ kind: 'mist', x: 50, y: 50, r: 15, mapId: 'm-test' }), R = 15 * mapScalePPF;
    const clip = g.querySelector('clipPath circle');
    T.ok(clip && Math.abs(parseFloat(clip.getAttribute('r')) - R) < 0.01, 'clipped to the spell radius');
    T.eq(g.querySelectorAll('[clip-path] circle').length, 5, 'every puff is inside the clip');
    T.ok(g.querySelector('.sfx-edge'), 'and the edge is drawn');
  } finally {
    activeMapId = keep.map; mapScale = keep.sc;
    document.getElementById('sfx-top')?.remove(); document.getElementById('sfx-ground')?.remove();
  }
});
test('Spell effects', 'condition markers beyond spells: grey z\'s for the knocked out, circling sparkles for the stunned, none for the dead', async T => {
  T.map();
  const canvas = document.getElementById('map-canvas');
  const mk = id => { T.token(id, 30, 30); const d = document.createElement('div'); d.id = 'token-' + id; d.className = 'map-token'; canvas.appendChild(d); return d; };
  T.stub('_sfxReduced', () => true);
  const el = mk('T_brute'), tp = getTokenSize(mapTokens.T_brute);
  mapTokens.T_brute.conditions = ['unconscious'];
  _sfxSyncToken('T_brute');
  const st = el.querySelector(':scope > .sfx-stars');
  T.eq(st && st.querySelectorAll('i').length, 4, 'unconscious: four twinkling stars');
  T.ok(!el.querySelector('.sfx-zzz'), 'and no z\'s');
  mapTokens.T_brute.conditions = ['asleep', 'unconscious'];
  _sfxSyncToken('T_brute');
  T.ok(el.querySelector('.sfx-zzz') && !el.querySelector('.sfx-stars'), 'asleep: z\'s only, even though sleeping also sets Unconscious');
  mapTokens.T_brute.conditions = ['stunned'];
  _sfxSyncToken('T_brute');
  T.ok(!el.querySelector('.sfx-zzz') && !el.querySelector('.sfx-stars'), 'stunned alone has no marker of its own');
  mapTokens.T_brute.conditions = ['unconscious'];
  _sfxSyncToken('T_brute');
  T.ok(parseFloat(st.style.width) <= tp, 'circling within the token\'s width');
  mapTokens.T_brute.conditions = ['dead', 'unconscious', 'stunned'];
  _sfxSyncToken('T_brute');
  T.ok(!el.querySelector('.sfx-stars') && !el.querySelector('.sfx-zzz'), 'the dead get no markers');
});
test('Spell effects', 'cones and beams start at the caster and point where the spell was aimed', async T => {
  T.map();
  const keep = { ch: mapChannel, map: activeMapId };
  const sent = [];
  mapChannel = { send: m => sent.push(m.payload) }; activeMapId = 'm-test';
  try {
    T.stub('_sfxReduced', () => false);
    const caster = { tokenId: 'T_mage' }, from = { xPct: 20, yPct: 20 };
    _sfxAfterCast({ name: 'Fire Rose', targetType: 'Area', aoeShape: 'Sector', aoeSize: '45°, 15 ft radius', damageMax: 8, damageCategory: 'burn' }, caster, from, { xPct: 40, yPct: 20 });
    _sfxAfterCast({ name: 'Lightning Bolt', targetType: 'Area', aoeShape: 'Line', aoeSize: '60 ft long, 5 ft wide', damageMax: 10, damageCategory: 'shock' }, caster, from, { xPct: 20, yPct: 60 });
    _sfxAfterCast({ name: 'Ice Shield', targetType: 'Area', aoeShape: 'Line', aoeSize: '10 ft long, 1 ft wide' }, caster, from, { xPct: 20, yPct: 60 });
    _sfxAfterCast({ name: 'Quiet Cone', targetType: 'Area', aoeShape: 'Sector', aoeSize: '90°, 10 ft radius', damageMax: 3, castFx: 'none' }, caster, from, { xPct: 40, yPct: 20 });
    T.eq(sent.map(f => [f.kind, f.x, f.y, f.r || f.len, f.spread || f.w, f.dmg]),
      [['cone', 20, 20, 15, 45, true], ['beam', 20, 20, 60, 5, true], ['beam', 20, 20, 10, 1, false]]);
    T.ok(Math.abs(sent[0].ang) < 1e-9, 'aimed east');
    T.ok(Math.abs(sent[1].ang - Math.PI / 2) < 1e-9, 'aimed south');
    const ground = document.getElementById('sfx-ground');
    T.ok(ground.querySelector('.sfx-fan path') && ground.querySelectorAll('.sfx-fan line').length === 5, 'a cone with flame tongues');
    T.ok(ground.querySelector('.sfx-fan rect') && ground.querySelectorAll('path.sfx-draw').length === 4, 'two beams, each with a glow and a core');
  } finally {
    mapChannel = keep.ch; activeMapId = keep.map;
    document.getElementById('sfx-top')?.remove(); document.getElementById('sfx-ground')?.remove();
  }
});
test('Spell effects', 'a teleport plays a column where the caster leaves and where they arrive, unless its spell is set to none', async T => {
  T.map(); T.fakeWrites();
  const fx = [];
  T.stub('spellFx', f => fx.push(f));
  T.stub('_moveTokenTo', async (tok, x, y) => { tok.x_pct = x; tok.y_pct = y; });
  T.stub('logCombat', () => {});
  T.token('T_mage', 10, 10);
  T.stub('_pathFindToken', () => mapTokens.T_mage);
  T.stub('getEntity', () => ({ name: 'Zed' }));
  await _teleportMove('character::mage', { name: 'Blink', teleportFt: 30 }, 30, 10);
  T.eq(fx.map(f => [f.kind, f.token, f.from, f.to]), [['teleport', 'T_mage', { x: 10, y: 10 }, { x: 30, y: 10 }]]);
  await _teleportMove('character::mage', { name: 'Quiet Step', teleportFt: 30, castFx: 'none' }, 40, 10);
  T.eq(fx.length, 1, 'castFx none: no columns');
  T.eq([mapTokens.T_mage.x_pct, mapTokens.T_mage.y_pct], [40, 10], 'the move itself still happens');
});
test('Spell effects', 'a caster mid-windup gets a glyph in the color of the spell\'s magic, growing each round, gone on release', async T => {
  T.map();
  const keep = { list: atCombatants, active: atCombatActive };
  const canvas = document.getElementById('map-canvas');
  const d = document.createElement('div'); d.id = 'token-T_mage'; d.className = 'map-token'; canvas.appendChild(d);
  try {
    T.token('T_mage', 30, 30);
    T.stub('_pathFindToken', cid => (cid === 'character::mage' ? mapTokens.T_mage : null));
    let round = 3;
    T.stub('_atSharedRound', () => round);
    T.stubObj(SPELLS, 'find', fn => [{ name: 'Hellfire', magicClass: 'Demonic' }, { name: 'Hush', magicClass: 'Arcane', castFx: 'none' }].find(fn));
    atCombatActive = true; T.stub('_atIsCombatActive', () => atCombatActive);
    atCombatants = [{ id: 'character::mage', slots: { full: { label: 'Casting: Hellfire', startRound: 3 } } }];
    _sfxSyncGlyph('T_mage');
    let gl = d.querySelector(':scope > .sfx-glyph');
    T.ok(gl && gl.innerHTML.includes(SFX_GLYPH.Demonic), 'a red glyph for demonic magic');
    T.eq([gl.querySelectorAll('.sfx-orbit').length, gl.querySelectorAll('.sfx-gather').length], [0, 4], 'first round: the seal and a few sparks');
    round = 5; _sfxSyncGlyph('T_mage');
    gl = d.querySelector(':scope > .sfx-glyph');
    T.eq([gl.querySelectorAll('.sfx-orbit').length, gl.querySelectorAll('.sfx-gather').length], [2, 10], 'two rounds on: two rings and more sparks');
    atCombatants[0].slots.full = null; _sfxSyncGlyph('T_mage');
    T.ok(!d.querySelector('.sfx-glyph'), 'released: gone');
    atCombatants[0].slots.full = { label: 'Casting: Hush', startRound: 5 }; _sfxSyncGlyph('T_mage');
    T.ok(!d.querySelector('.sfx-glyph'), 'castFx none: no glyph');
    atCombatants[0].slots.full = { label: 'Casting: Hellfire', startRound: 5 }; atCombatActive = false; _sfxSyncGlyph('T_mage');
    T.ok(!d.querySelector('.sfx-glyph'), 'out of combat: no glyph');
  } finally { atCombatants = keep.list; atCombatActive = keep.active; }
});
test('Containers', 'a pile or chest reads back from its marker; only a chest can be locked; junk is ignored', async T => {
  const mk = d => ({ entity_type: 'item', conditions: ['x', 'container:' + JSON.stringify(d)] });
  T.eq(_containerOf(mk({ type: 'chest', locked: true, coins: 250.4, items: [{ kind: 'weapon', record: { name: 'Mace' } }, { nope: 1 }] })),
    { type: 'chest', locked: true, coins: 250, items: [{ kind: 'weapon', record: { name: 'Mace' } }] });
  T.eq(_containerOf(mk({ type: 'pile', locked: true })).locked, false, 'a pile has no lock');
  T.eq(_containerOf({ entity_type: 'item', conditions: ['container:{broken'] }), null);
  T.eq(_containerOf({ entity_type: 'item', conditions: ['item:{}'] }), null, 'an ordinary ground item');
  T.eq(_containerOf({ entity_type: 'creature', conditions: ['container:{}'] }), null);
});
test('Containers', 'opening: a locked chest refuses a player but not the GM; reach, a free hand and your own turn in combat apply', async T => {
  T.map();
  const me = T.char('looter', { held_items: {} });
  T.token('T_me', 10, 10, 'character', 'T_looter');
  const chest = T.token('chest', 12, 10, 'item', 'c1', ['container:' + JSON.stringify({ type: 'chest', locked: true, coins: 0, items: [] })]);
  const near = T.token('pile', 12, 11, 'item', 'c2', ['container:' + JSON.stringify({ type: 'pile', coins: 0, items: [] })]);
  const far = T.token('farpile', 80, 80, 'item', 'c3', ['container:' + JSON.stringify({ type: 'pile', coins: 0, items: [] })]);
  T.stub('_atIsCombatActive', () => false);
  T.stub('isGM', () => false);
  T.ok(/locked/i.test(_containerRefusal(chest, me)), 'locked');
  T.eq(_containerRefusal(near, me), '');
  T.ok(/too far/i.test(_containerRefusal(far, me)), 'reach');
  T.row(me).held_items = { right: 'Mace', left: 'Shield' };
  T.ok(/free hand/i.test(_containerRefusal(near, me)), 'hands');
  T.row(me).held_items = {};
  T.stub('isGM', () => true);
  T.eq(_containerRefusal(chest, me), '', 'the GM can look inside a locked chest');
  T.stub('isGM', () => false);
  T.stub('_atIsCombatActive', () => true);
  T.stub('_atSharedActive', () => ({ id: 'char::someone-else' }));
  T.ok(/own turn/i.test(_containerRefusal(near, me)), 'not your turn');
  T.stub('_atSharedActive', () => ({ id: me }));
  T.eq(_containerRefusal(near, me), '');
});
test('Containers', 'taking an item, a stack and the coins; an emptied pile disappears, an emptied chest stays', async T => {
  T.map(); T.fakeWrites();
  const me = T.char('looter', { held_items: {}, stats: Object.assign({}, statValues, { Pence: 50 }) });
  T.token('T_me', 10, 10, 'character', 'T_looter');
  const q = { update: () => q, eq: () => q, select: async () => ({ data: [{}], error: null }) };
  T.stubObj(sb, 'from', () => q);
  T.stub('isGM', () => false); T.stub('_atIsCombatActive', () => false); T.stub('refreshUI', () => {});
  const removed = []; T.stub('removeToken', async id => { removed.push(id); delete mapTokens[id]; });
  const stock = { coins: 175, items: [{ kind: 'weapon', record: { name: 'Mace', wt: 6 } }, { kind: 'equipment', record: { name: 'Torch', qty: 3, unitWt: 1 } }] };
  const pile = T.token('pile', 12, 10, 'item', 'c1', ['container:' + JSON.stringify(Object.assign({ type: 'pile' }, stock))]);
  const chest = T.token('chest', 12, 11, 'item', 'c2', ['container:' + JSON.stringify(Object.assign({ type: 'chest', locked: false }, stock))]);
  for (const [id, type] of [['pile', 'pile'], ['chest', 'chest']]) {
    T.ok(openContainer(id, me), type + ' opens');
    await containerTake(0, false);                       // the mace
    T.eq(T.row(me).weapons.map(w => w.name).filter(n => n === 'Mace').length, id === 'pile' ? 1 : 2);
    await containerTake(0, false);                       // one torch
    T.eq(_containerOf(mapTokens[id]).items[0].record.qty, 2);
    await containerTakeCoins();
    await containerTake(0, true);                        // the rest of the torches
    if (id === 'pile') T.eq(removed, ['pile'], 'an empty pile is gone');
    else { T.eq(_containerOf(mapTokens.chest).items, [], 'an empty chest stays'); T.ok(mapTokens.chest); }
    containerClose();
  }
  T.eq(T.row(me).equipment, [{ name: 'Torch', qty: 6, unitWt: 1 }]);
  T.eq(T.row(me).stats.Pence, 50 + 175 + 175);
});
test('Containers', 'a player who may not update an item token has the container replaced by an identical new one', async T => {
  T.map(); T.fakeWrites();
  const inserted = []; const removed = [];
  const q = { update: () => q, eq: () => q, select: async () => ({ data: [], error: null }), insert: row => { inserted.push(row); return { select: () => ({ single: async () => ({ data: Object.assign({ id: 'new1' }, row), error: null }) }) }; } };
  T.stubObj(sb, 'from', () => q);
  T.stub('isGM', () => false); T.stub('upsertTokenElement', () => {});
  T.stub('removeToken', async id => { removed.push(id); });
  const pile = T.token('pile', 12, 10, 'item', 'c1', ['container:' + JSON.stringify({ type: 'pile', coins: 5, items: [] })]);
  const id = await _saveContainer('pile', { type: 'pile', coins: 0, items: [] });
  T.eq(id, 'new1'); T.eq(removed, ['pile']);
  T.eq(_containerOf(mapTokens.new1).coins, 0);
  T.eq(inserted[0].entity_type, 'item');
});
test('Containers', 'armor: stocked at a size with its weight and cost, taken as an owned piece with its own id; monsters can too', async T => {
  T.map(); T.fakeWrites();
  const piece = ARMOR_PIECES.find(p => p.slot) || ARMOR_PIECES[0];
  const inst = _newArmorInstance(piece, 6);
  T.ok(inst.id && inst.size === 6 && inst.name === piece.name && inst.weight > 0, 'a real instance');
  const { id, ...rec } = inst;
  const me = T.char('looter', { stats: Object.assign({}, statValues, { ArmorOwned: [], ArmorEquipped: {} }) });
  const beast = T.char('beast2');
  const entry = { kind: 'armor', record: rec };
  T.eq(await _addEntryToEntity(me, entry, 1), true);
  const owned = T.row(me).stats.ArmorOwned;
  T.eq([owned.length, owned[0].name, owned[0].size, owned[0].weight], [1, piece.name, 6, inst.weight]);
  T.ok(owned[0].id && owned[0].id !== id, 'it gets its own id');
  await _addEntryToEntity(me, entry, 1);
  T.ok(T.row(me).stats.ArmorOwned[0].id !== T.row(me).stats.ArmorOwned[1].id, 'two copies, two ids');
  sessionCreatureCache['ZZA1'] = { id: 'ZZA1', name: 'Zz Orc', species: 'Goblin', body_type: 'Humanoid', stats: {}, skills: {}, weapons: [], equipment: [], held_items: {}, armor: {} };
  try {
    T.eq(await _addEntryToEntity('creature::ZZA1', entry, 1), true, 'a humanoid monster can carry armor');
    T.eq(sessionCreatureCache.ZZA1.stats.ArmorOwned.map(p => p.name), [piece.name]);
  } finally { delete sessionCreatureCache.ZZA1; }
  T.eq(_containerItemLabel(entry), `${piece.name} (size 6)`);
});
test('Containers', 'random stocking: each kind rolls from its own pool; armor sizes bell-curve around 5 and stay within 1-10', async T => {
  const sizes = Array.from({ length: 4000 }, () => _randomArmorSize());
  const mean = sizes.reduce((a, b) => a + b, 0) / sizes.length;
  T.near(mean, 5, 0.15, 'centred on 5');
  T.ok(sizes.every(s => s >= 1 && s <= 10 && Number.isInteger(s)), 'whole sizes within 1-10');
  const share = n => sizes.filter(s => s === n).length / sizes.length;
  T.ok(share(5) > share(3) && share(5) > share(7) && share(3) > share(1) && share(7) > share(9), 'most are near 5, few at the edges');
  const c = { type: 'pile', coins: 0, items: [] };
  _containerPutRandom(c, 'armor', 6);
  T.eq([c.items.length, c.items.every(i => i.kind === 'armor' && i.record.size >= 1 && i.record.weight >= 0 && !i.record.id)], [6, true]);
  const w = { type: 'pile', coins: 0, items: [] };
  _containerPutRandom(w, 'weapon', 5);
  T.ok(w.items.length === 5 && w.items.every(i => i.kind === 'weapon'), 'weapons only');
  let n = 0; const seen = new Set();
  const rng = () => ((n++ * 0.37) % 1);
  for (let i = 0; i < 60; i++) { const r = _randomContainerPick('any', rng); seen.add(r.armor != null ? 'armor' : _lookupItemKind(r.name)); }
  T.ok(seen.has('armor') && seen.has('weapon') && seen.has('equipment'), 'anything covers armor, weapons and gear: ' + [...seen]);
});
test('Walls', 'holding Ctrl locks the next wall point to horizontal or vertical from the last point', async T => {
  const saved = wallDrawPoints;
  try {
    wallDrawPoints = [{ x: 100, y: 100 }];
    T.eq(_wallConstrain({ ctrlKey: true }, 180, 110), { x: 180, y: 100 }, 'mostly sideways -> horizontal');
    T.eq(_wallConstrain({ ctrlKey: true }, 110, 190), { x: 100, y: 190 }, 'mostly down -> vertical');
    T.eq(_wallConstrain({ ctrlKey: false }, 180, 110), { x: 180, y: 110 }, 'no Ctrl -> free');
    wallDrawPoints = [];
    T.eq(_wallConstrain({ ctrlKey: true }, 50, 60), { x: 50, y: 60 }, 'first point is free');
  } finally { wallDrawPoints = saved; }
});
test('Clock', 'passing time heals a Regenerating character a round per 3 seconds, capped at a minute while a spell is maintained', async T => {
  T.map(); T.fakeWrites();
  const tok = T.token('regenTok', 50, 50, 'creature', 'ZZR1');
  T.stub('getConditions', id => new Set(id === tok.id ? ['regenerating', 'maintaining:x'] : []));
  T.stub('getEntity', ref => ({ ref, name: 'Nev', damage: { toughness: 30, blood: 5 } }));
  const calls = [];
  T.stub('applyRegenTick', async (ent, a, b) => { calls.push([a, b]); });
  T.stub('logCombat', () => {});
  await _regenForTimePass(60);
  T.eq(calls, [[20, 20]], 'a minute is 20 rounds');
  calls.length = 0; await _regenForTimePass(600);
  T.eq(calls, [[20, 20]], 'maintained spell heals no more than a minute');
  calls.length = 0; await _regenForTimePass(2);
  T.eq(calls, [], 'under a round does nothing');
});
test('Tomes', 'a book in hand: odds come from literacy at half speed; no literacy means no reading; not held means normal odds', async T => {
  const spell = SPELLS[0];
  EQUIPMENT.push({ name: 'Zz Tome', wt: 1, price: 0, tome: { kind: 'book', language: 'Realm', spells: [spell.name] } });
  EQUIPMENT.push({ name: 'Zz Odd', wt: 1, price: 0, tome: { kind: 'scroll', language: 'Barbaric', spells: [spell.name] } });
  const saved = _tomeCast;
  try {
    const reader = { ref: 'char::zz', attrs: { Knowledge: 10, Logic: 10 }, level: 1, skills: { 'Literacy of the Realm': 1 }, held: { right: 'Zz Tome' }, stats: {} };
    T.eq(_literacyPct(reader, 'Realm'), 20, 'one point = Knowledge + Logic');
    T.eq(_tomePerRound(reader, 'Realm'), 10, 'half speed');
    T.eq(_literacyPct(reader, 'Ancients'), 0, 'no literacy in that language');
    T.eq(_literacyPct(reader, 'Barbaric'), 0, 'Barbaric has no written form');
    T.eq(_heldTomes(reader).map(b => b.name), ['Zz Tome']);
    T.eq(_heldTomes({ ...reader, held: { right: 'Zz Odd' } }), [], 'a tome in an unwritten language does not count');
    _tomeCast = { ref: 'char::zz', spellName: spell.name, book: 'Zz Tome', language: 'Realm' };
    T.eq(_spellPerRoundBonus(reader, spell), 10, 'book odds apply while reading');
    T.eq(_spellSuccessRoll(reader, spell, 3), 30, 'three rounds of reading');
    const normal = (_tomeCast = null, _spellPerRoundBonus(reader, spell));
    T.ok(normal !== 10, 'ordinary casting is unchanged: ' + normal);
    _tomeCast = { ref: 'char::zz', spellName: spell.name, book: 'Zz Tome', language: 'Realm' };
    T.eq(_tomeActiveFor({ ...reader, held: {} }, spell), false, 'put the book down and it no longer applies');
    T.eq(_tomeActiveFor({ ...reader, ref: 'char::other' }, spell), false, 'only for the reader');
  } finally { _tomeCast = saved; EQUIPMENT.splice(EQUIPMENT.findIndex(e => e.name === 'Zz Tome'), 1); EQUIPMENT.splice(EQUIPMENT.findIndex(e => e.name === 'Zz Odd'), 1); }
});
test('Tomes', 'a reader short of reserves drains Quintessence, Stamina and Toughness (not Blood) and collapses; one with enough does not', async T => {
  T.map(); T.fakeWrites();
  const spell = SPELLS.find(s => _spellQuintCost({ attrs: {}, stats: {} }, s) >= 1) || SPELLS[0];
  const cost = 40;
  T.stub('_spellQuintCost', () => cost);
  const calls = []; T.stub('_payQuintessence', async (e, c) => { calls.push(c); return {}; });
  T.stub('logCombat', () => {}); T.stub('showToast', () => {});
  const mk = (qd, sd, td) => ({ ref: 'char::zz', name: 'Reader', attrs: { Quintessence: 10 }, baseAttrs: { Stamina: 10, Toughness: 10 }, damage: { quintessence: qd, stamina: sd, toughness: td, blood: 0 } });
  const full = mk(0, 0, 0), qMax = _quintMax(10);
  T.eq(await _tomeCollapse(full, spell), qMax + 20 < cost, 'collapse when the cost exceeds Quint + Stamina + Toughness');
  if (calls.length) T.eq(calls[0], qMax + 20, 'drains exactly those three pools');
  calls.length = 0;
  T.stub('_spellQuintCost', () => 3);
  T.eq(await _tomeCollapse(full, spell), false, 'enough reserves: no collapse');
  T.eq(calls, [], 'nothing paid here');
});
test('Characters', 'Monster NPC unlocks monster species and shows under its own filter, not under NPCs', async T => {
  const mon = Object.keys(RACE_DATA).find(k => RACE_DATA[k].monsterOnly);
  T.ok(mon, 'there is a monster-only species to test with');
  const chk = document.getElementById('is-monsternpc-chk'), tmpl = document.getElementById('is-template-chk'), sel = document.getElementById('sel-race');
  const was = [chk.checked, tmpl.checked, sel.value];
  try {
    chk.checked = false; tmpl.checked = false; buildCharSelects();
    T.ok(![...sel.options].some(o => o.value === mon), 'an ordinary character cannot pick a monster species');
    chk.checked = true; buildCharSelects();
    T.ok([...sel.options].some(o => o.value === mon), 'a Monster NPC can');
    chk.checked = false; buildCharSelects();
    applyCharacterData({ name: 'Zz Orc Captain', race: mon, stats: { MonsterNpc: true } });
    T.eq([chk.checked, sel.value], [true, mon], 'loading a saved Monster NPC restores the box and its species');
    T.eq(gatherCharacterData().monsterNpc, true, 'and it is saved');
  } finally { chk.checked = was[0]; tmpl.checked = was[1]; buildCharSelects(); sel.value = was[2]; }
});
test('Spells', 'the Spell Book "at home for" filter keeps a class\'s own school and the spells listed for it', async T => {
  const sp = SPELLS.find(s => s.magicClass);
  const savedAlso = sp.alsoClasses, savedFilter = spellBookHome;
  try {
    sp.alsoClasses = ['Monk'];
    T.ok(_classSpellMatch('Monk', sp), 'listed for Monk');
    T.ok(!_classSpellMatch('Warrior', sp) || CLASS_MAGIC.Warrior === sp.magicClass, 'not for an unrelated class');
    spellBookHome = 'Monk'; buildSpellBookFilters();
    const selEl = document.getElementById('spellbook-home');
    T.ok(selEl && [...selEl.options].some(o => o.value === 'Scout') && selEl.value === 'Monk', 'the filter lists the classes and shows the choice');
  } finally { sp.alsoClasses = savedAlso; spellBookHome = savedFilter; buildSpellBookFilters(); }
});
test('Characters', 'Load Character list: kind filter and search by name, species or player', async T => {
  const rows = [
    { id: '1', name: 'Nev Kamrath', species: 'Orc', player_name: 'Sam', kind: 'player' },
    { id: '2', name: 'Barkeep', species: 'Human', kind: 'npc' },
    { id: '3', name: 'Orc Captain', species: 'Orc', kind: 'monsternpc' },
    { id: '4', name: 'Zombie', species: 'Zombie', kind: 'template' },
  ];
  const ids = (f, q) => rows.filter(c => _charListMatches(c, f, q)).map(c => c.id);
  T.eq(ids('All', ''), ['1', '2', '3', '4']);
  T.eq(ids('player', ''), ['1']);
  T.eq(ids('monsternpc', ''), ['3']);
  T.eq(ids('All', 'orc'), ['1', '3'], 'search matches species too, any case');
  T.eq(ids('All', 'sam'), ['1'], 'and the player name');
  T.eq(ids('template', 'orc'), [], 'filter and search combine');
});
test('Config', 'with a campaign open, its own configuration row is loaded and saved to; one without a row never borrows another\'s id', async T => {
  const saved = [currentCampaignId, currentConfigId];
  const asked = [];
  let ownRows = [{ id: 'cfg-own', config: {} }];
  T.stubObj(sb, 'from', () => {
    const q = { select: () => q, eq: (k, v) => { asked.push([k, v]); q._own = q._own || k === 'campaign_id'; return q; }, order: () => q,
      limit: async () => ({ data: q._own ? ownRows : [{ id: 'cfg-other', config: {} }], error: null }),
      single: async () => ({ data: { id: 'cfg-other', config: {} }, error: null }) };
    return q;
  });
  const applied = [];
  T.stub('_applyLoadedConfig', async c => { applied.push(c); });
  T.stub('setConfigStatus', () => {});
  try {
    currentCampaignId = 'camp-1'; currentConfigId = 'stale-id';
    await loadConfigFromSupabase();
    T.eq(currentConfigId, 'cfg-own');
    T.ok(asked.some(([k, v]) => k === 'campaign_id' && v === 'camp-1'), 'asked for this campaign\'s row');
    ownRows = []; currentConfigId = 'stale-id';
    await loadConfigFromSupabase();
    T.eq(currentConfigId, null, 'no row of its own: a save will create one, not overwrite another campaign');
  } finally { currentCampaignId = saved[0]; currentConfigId = saved[1]; }
});
test('Reports', 'a player\'s bug report is inserted without reading it back (they are not allowed to see it)', async T => {
  const sent = [];
  T.stubObj(sb, 'from', table => ({ insert: async row => { sent.push([table, row]); return { error: null }; } })); // no select(): calling it would throw
  T.stub('_writeErrorToast', () => {});
  T.eq(await _insertReport({ scope: 'campaign', title: 'x', visible_to_players: false }), true);
  T.eq([sent.length, sent[0][0], sent[0][1].visible_to_players], [1, 'documents', false]);
});
test('Techniques', 'the Selected view lists only the chosen techniques, whatever the class', async T => {
  const saved = [characterTechniques, techniqueView];
  const a = TECHNIQUES[0], b = TECHNIQUES.find(t => t.name !== a.name && t.weaponType !== a.weaponType) || TECHNIQUES[1];
  try {
    characterTechniques = [b.id]; techniqueView = 'Selected'; buildTechniquesPanel();
    const text = document.getElementById('techniques-list').textContent;
    T.ok(text.includes(b.name), 'the chosen one is listed');
    T.eq(document.querySelectorAll('#techniques-list .ps-block').length, 1, 'and nothing else');
    T.ok(document.getElementById('techniques-filters').textContent.includes('Selected (1)'), 'with its count');
    characterTechniques = []; buildTechniquesPanel();
    T.ok(document.getElementById('techniques-list').textContent.includes('No techniques selected'), 'empty message');
  } finally { characterTechniques = saved[0]; techniqueView = saved[1]; buildTechniquesPanel(); }
});
test('Natural weapons', 'species sets them; only a GM override changes a character\'s, and a player-picked held_items entry is ignored', async T => {
  const race = Object.keys(RACE_DATA)[0], saved = RACE_DATA[race].NaturalHead;
  try {
    RACE_DATA[race].NaturalHead = 'Fangs';
    T.eq(_naturalHeld(race, {}).head, 'Fangs');
    T.eq(_naturalHeld(race, { head: 'Beak' }).head, 'Beak');
    T.eq(_naturalHeld(race, { head: '' }).head, undefined);
    const ref = T.char('nat', { species: race, held_items: { head: 'Horns', right: null }, stats: {} });
    T.eq(getEntity(ref).held.head, 'Fangs', 'held_items cannot override a character\'s bite');
    T.stub('isGM', () => false);
    T.stub('updateEntity', async () => { throw new Error('a player must not change a natural weapon'); });
    await _acSetHand('char', ref.slice(6), 'head', 'Beak');
  } finally { RACE_DATA[race].NaturalHead = saved; }
});
test('Rules pictures', 'species pictures move to the store and leave a link; a failed upload keeps the picture', async T => {
  const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
  const saved = Object.assign({}, RACE_DATA);
  let fail = false, uploads = [];
  T.stubObj(sb.storage, 'from', () => ({ upload: async path => { uploads.push(path); return { error: fail ? { message: 'no bucket' } : null }; },
    getPublicUrl: path => ({ data: { publicUrl: 'https://store.example/' + path } }) }));
  T.stub('writeConfigToSupabase', async () => ({}));
  try {
    for (const k of Object.keys(RACE_DATA)) delete RACE_DATA[k];
    RACE_DATA.A = { avatarUrl: png }; RACE_DATA.B = { avatarUrl: 'https://already.example/x.png' };
    let r = await moveRulesPicturesToStore();
    T.eq([r.moved, r.failed, uploads.length], [1, 0, 1]);
    T.ok(/^https:\/\/store\.example\/species\/[0-9a-f]{32}\.png$/.test(RACE_DATA.A.avatarUrl), RACE_DATA.A.avatarUrl);
    T.eq(resolveAvatarUrl(RACE_DATA.A.avatarUrl), RACE_DATA.A.avatarUrl);
    fail = true; RACE_DATA.A = { avatarUrl: png };
    r = await moveRulesPicturesToStore();
    T.eq([r.moved, r.failed, RACE_DATA.A.avatarUrl], [0, 1, png]);
  } finally { for (const k of Object.keys(RACE_DATA)) delete RACE_DATA[k]; Object.assign(RACE_DATA, saved); }
});
test('Species pictures', 'the default portrait follows the species; a portrait of the character\'s own stays', async T => {
  const sel = document.getElementById('sel-race');
  const [a, b] = [...sel.options].map(o => o.value);
  const saved = [sel.value, avatarUrl, avatarStoragePath, RACE_DATA[a].avatarUrl, RACE_DATA[b].avatarUrl];
  try {
    RACE_DATA[a].avatarUrl = 'https://x.example/a.png'; RACE_DATA[b].avatarUrl = 'https://x.example/b.png';
    avatarStoragePath = ''; setAvatarUrl('');
    sel.value = a; applySpeciesDefaultAvatar(); T.eq(avatarUrl, 'https://x.example/a.png');
    sel.value = b; applySpeciesDefaultAvatar(); T.eq(avatarUrl, 'https://x.example/b.png');
    setAvatarUrl('https://x.example/mine.png');
    sel.value = a; applySpeciesDefaultAvatar(); T.eq(avatarUrl, 'https://x.example/mine.png');
  } finally {
    sel.value = saved[0]; avatarStoragePath = saved[2]; setAvatarUrl(saved[1]);
    RACE_DATA[a].avatarUrl = saved[3]; RACE_DATA[b].avatarUrl = saved[4]; applySpeciesDefaultAvatar(); setAvatarUrl(saved[1]);
  }
});
test('Shared rules', 'play uses the published rules and saves nothing; the publisher\'s config mode edits the draft', async T => {
  const saved = [sharedRulesVersion, configIsDraft, _corePublisher, currentUser, localStorage.getItem(RULES_CACHE_KEY)];
  const writes = [], applied = [];
  T.stubObj(sb, 'from', table => {
    const q = { select: () => q, eq: () => q, order: () => q,
      limit: async () => ({ data: table === 'core_rules' ? [{ version: 7 }] : [{ config: { from: 'draft' }, dirty: true }], error: null }),
      single: async () => ({ data: { config: { from: 'published' } }, error: null }),
      upsert: async row => { writes.push([table, row.dirty]); return { error: null }; } };
    return q;
  });
  let inConfig = false;
  for (const [n, f] of [['_inConfigMode', () => inConfig], ['_refreshCorePublisher', async () => {}], ['applyConfigData', c => applied.push(c.from)],
    ['gatherConfigData', () => ({})], ['rebuildAllConfigUI', () => {}], ['buildSpeciesManagerTable', () => {}], ['setConfigStatus', () => {}], ['recalc', () => {}]]) T.stub(n, f);
  try {
    localStorage.removeItem(RULES_CACHE_KEY);
    currentUser = { id: 'u1' }; _corePublisher = true;
    T.eq(await _loadSharedRules(), true);
    T.eq([sharedRulesVersion, configIsDraft, applied.at(-1)], [7, false, 'published']);
    await writeConfigToSupabase();
    T.eq(writes.length, 0, 'playing saves nothing');
    inConfig = true; await _loadSharedRules();
    T.eq([configIsDraft, applied.at(-1)], [true, 'draft']);
    writeConfigToDisk(); inConfig = false; await _leaveDraft();
    T.eq([writes, configIsDraft, applied.at(-1)], [[['core_rules_draft', true]], false, 'published'], 'a pending edit is saved on the way out');
    _corePublisher = false; inConfig = true; await _loadSharedRules();
    T.eq(configIsDraft, false, 'someone else never gets the draft');
    T.eq(_canEditRules(true), false, 'and a GM who is not a publisher cannot edit');
  } finally {
    [sharedRulesVersion, configIsDraft, _corePublisher, currentUser] = saved;
    if (saved[4] === null) localStorage.removeItem(RULES_CACHE_KEY); else localStorage.setItem(RULES_CACHE_KEY, saved[4]);
  }
});
test('Stray shot', 'a stray spell keeps its spell, so whoever it hits gets the effect', async T => {
  const spell = SPELLS.find(x => x.name === 'Web') || { name: 'Web', setsCondition: 'webbed' };
  T.token('atk', 10, 50, 'creature', 'a'); T.token('tgt', 50, 50, 'creature', 'b');
  let got = null;
  T.stub('getTokensInPath', () => [{ token: { id: 'other', entity_type: 'creature', entity_id: 'c', label: 'Friend', species: '' } }]);
  T.stub('drawStrayRay', () => {}); T.stub('_showStrayPrompt', (t, d, th, loc, dmg) => { got = dmg; });
  const ppf = mapScalePPF, ch = mapChannel;
  try {
    mapScalePPF = 10; mapChannel = null;
    _triggerStrayShot(90, 40, { atkImgX: 0, atkImgY: 0, tgtImgX: 100, tgtImgY: 0, tgtTokenId: 'tgt', atkTokenId: 'atk', hitValue: 10, rangeFt: 30,
      weaponRow: { damageMax: 0 }, actionLabel: 'Web', spell, damageCategory: undefined });
    await new Promise(r => setTimeout(r, 600));
    T.ok(got && got.spell === spell, 'the spell reached the stray hit');
    const eff = HIT_EFFECTS.find(e => e.key === 'webbed');
    T.ok(eff.gate({ conds: new Set(), weaponRow: got.weaponRow, spell: got.spell }), 'so the web can take hold');
  } finally { mapScalePPF = ppf; mapChannel = ch; }
});
test('Lock on', 'ending the maintained spell or the combat ends the lock and its tether', async T => {
  T.map();
  T.token('T_cast', 20, 20, 'creature', 'cast'); T.token('T_prey', 40, 20, 'creature', 'prey');
  const lock = 'lockon:' + JSON.stringify({ s: 'Witch Bolt', t: 'T_prey', r: 1 });
  const keep = SPELLS.some(x => x.name === 'Witch Bolt');
  if (!keep) SPELLS.push({ name: 'Witch Bolt', lockOn: true });
  const maint = 'maintaining:' + JSON.stringify({ spell: 'Witch Bolt', target: 'creature::prey' });
  T.stub('_addMaintainedEffect', async () => {}); T.stub('_removeSpellEffects', async () => {}); T.stub('refreshUI', () => {});
  T.stub('setCondition', async (id, c, on) => { const t = mapTokens[id]; t.conditions = (t.conditions || []).filter(x => x !== c); if (on) t.conditions.push(c); });
  try {
    mapTokens.T_cast.conditions = [maint, lock];
    T.eq(_sfxTethers().length, 1, 'a held lock draws a tether');
    mapTokens.T_cast.conditions = [lock];
    T.eq(_sfxTethers().length, 0, 'but a lock that is no longer maintained does not');
    mapTokens.T_cast.conditions = [maint, lock];
    await atStopMaintaining('creature::T_cast', { silent: true });
    T.ok(!mapTokens.T_cast.conditions.some(c => c.startsWith('lockon:') || c.startsWith('maintaining:')), 'stopping the spell removes the lock');
    mapTokens.T_cast.conditions = [lock];
    await _lockOnEnd('creature::T_cast', 'test');
    T.ok(!mapTokens.T_cast.conditions.some(c => c.startsWith('lockon:')), 'a leftover lock is cleared too');
  } finally { if (!keep) SPELLS.splice(SPELLS.findIndex(x => x.name === 'Witch Bolt'), 1); }
});
test('View as', 'the combat list shows initiative, name, then the GM telescope', async T => {
  T.map(); T.token('T_pov', 10, 10, 'creature', 'pov');
  let gm = true;
  T.stub('isGM', () => gm);
  const saved = atCombatants;
  atCombatants = [{ id: 'creature::T_pov', name: 'Pov', type: 'creature', initiative: 12, slots: _newSlots() }];
  try {
    renderAtList();
    const head = () => [...document.querySelector('#at-list .at-comb-header').children].map(e => e.className.split(' ').pop());
    T.eq(head().slice(0, 3), ['at-comb-init', 'at-comb-name', 'at-comb-pov']);
    gm = false; renderAtList();
    T.ok(!document.querySelector('#at-list .at-comb-pov'), 'players have no telescope');
  } finally { atCombatants = saved; gm = true; renderAtList(); }
  T.ok(!renderOnMapTokens.toString().includes('setPovToken'), 'not on the Tokens tab');
});
test('Disease', 'a spell can set Diseased, which drains 1 Blood each round', async T => {
  T.map(); T.token('T_sick', 10, 10, 'creature', 'sick');
  let lost = 0;
  T.stub('applyBloodLoss', async (ent, n) => { lost += n; });
  T.stub('getEntity', () => ({ ref: 'creature::T_sick', name: 'Sick', conditions: new Set(), attrs: {}, baseAttrs: {}, damage: {} }));
  T.stub('_checkDownedState', async () => null);
  T.stub('setConditions', async (id, ch) => { mapTokens[id].conditions = ch.filter(c => c[1]).map(c => c[0]); });
  await _applySpellCondition('T_sick', 'Disease', null, null);
  T.eq(mapTokens.T_sick.conditions, ['diseased']);
  await _tickHitEffects('creature::T_sick');
  T.eq(lost, 1);
});
test('Disease', 'fighting it off is a flat Toughness roll that clears it', async T => {
  T.map(); T.token('T_sick', 10, 10, 'creature', 'sick', ['diseased']);
  T.stub('getEntity', () => ({ ref: 'creature::T_sick', name: 'Sick', conditions: new Set(['diseased']), attrs: { Toughness: 14 }, baseAttrs: { Toughness: 14 }, damage: {} }));
  T.eq(_recoverTarget(getEntity('creature::T_sick'), 'T_sick', 'diseased').pct, 14);
  let cleared = null, roll;
  T.stub('openRoller', o => { roll = o; });
  T.stub('setCondition', async (id, c, on) => { if (!on) cleared = c; });
  await atResolveRecovery('creature::T_sick', 'diseased', false);
  await roll.onComplete(50);
  T.eq(cleared, null);
  await roll.onComplete(9);
  T.eq(cleared, 'diseased');
});
test('Bleeding', 'wounds bleed 1 to 3 a round and pile up', async T => {
  T.map(); T.token('T_cut', 10, 10, 'creature', 'cut');
  T.eq([_woundBleed(2, 12), _woundBleed(4, 12), _woundBleed(8, 12)], [1, 2, 3]);
  const eff = HIT_EFFECTS.find(e => e.key === 'bleeding');
  T.eq(Math.round(eff.chance({ category: 'pierce', finalDamage: 3, toughnessMax: 12 }) * 100), 50);
  T.eq(Math.round(eff.chance({ category: 'slash', finalDamage: 4, toughnessMax: 12 }) * 100), 50);
  T.stub('setConditions', async (id, ch) => { const set = new Set(mapTokens[id].conditions || []); ch.forEach(([c, on]) => on ? set.add(c) : set.delete(c)); mapTokens[id].conditions = [...set]; });
  const hit = () => eff.onHit({ targetTokenId: 'T_cut', finalDamage: 5, toughnessMax: 12 });
  await hit(); T.eq(_bleedRate(getConditions('T_cut')), 2);
  await hit(); T.eq(_bleedRate(getConditions('T_cut')), 3);
  T.ok(!eff.gate({ category: 'slash', finalDamage: 1, conds: getConditions('T_cut') }), 'no more once at 3');
  let lost = 0; T.stub('applyBloodLoss', async (e, n) => { lost = n; });
  await eff.onTick({}, mapTokens.T_cut);
  T.eq(lost, 3);
});
test('Interrupted casting', 'a hurt caster rolls to miscast, and loses the spell above 50', async T => {
  const spell = SPELLS.find(s => !s.noCastRoll);
  const saved = atCombatants;
  let roll = null, cleared = 0;
  T.stub('getEntity', () => ({ ref: 'creature::m', name: 'Mage', conditions: new Set(), attrs: {} }));
  T.stub('_resolveSpellMiscast', async (e, sp, o) => { roll = o.onRoll; });
  T.stub('atClearSlot', () => { cleared++; });
  atCombatants = [{ id: 'creature::m', slots: { full: { label: 'Casting: ' + spell.name } } }];
  try {
    await _castInterrupt('creature::m', 'hurt');
    roll(40); T.eq(cleared, 0, 'holds on a low roll');
    await _castInterrupt('creature::m', 'running');
    roll(75); T.eq(cleared, 1, 'lost on a high roll');
    atCombatants = [{ id: 'creature::m', slots: {} }];
    T.eq(_castInterrupt('creature::m', 'hurt'), null, 'nothing building, no roll');
  } finally { atCombatants = saved; }
});
test('Fetch', 'lists loose objects in range and sight, and brings one over with no free hand', async T => {
  T.map(); T.token('T_f', 10, 10, 'creature', 'f');
  T.token('T_near', 12, 10, 'item', null); T.token('T_far', 90, 90, 'item', null); T.token('T_wall', 10, 12, 'item', null);
  mapTokens.T_near.label = 'Key'; mapTokens.T_far.label = 'Gem'; mapTokens.T_wall.label = 'Ring';
  T.stub('_pctDistFt', (ax, ay, bx, by) => Math.hypot(ax - bx, ay - by));
  T.stub('_sentinelLineOfSight', (ax, ay, bx, by) => by !== 12);
  const spell = { name: 'Fetch', fetch: true, range: '60 feet', targetType: 'Item' };
  T.eq(_fetchTargets('creature::T_f', spell).map(o => o.name), ['Key']);
  T.ok(!_spellNotBuilt(spell), 'an Item-target Fetch spell can be cast');
  let patch = null, gone = null, moved = null;
  T.stub('getEntity', () => ({ name: 'F', held: { right: 'A', left: 'B' } }));
  T.stub('_entityCacheRow', () => ({ weapons: [], equipment: [] }));
  T.stub('updateEntity', async (ref, p) => { patch = p; return true; });
  T.stub('removeToken', async id => { gone = id; });
  T.stub('_syncOwnBuilder', () => {}); T.stub('refreshUI', () => {}); T.stub('_lookupItemKind', () => 'equipment');
  await pickUpItem('T_near', 'creature::T_f', { noHand: true });
  T.eq(gone, 'T_near'); T.eq(patch.equipment.map(e => e.name), ['Key']); T.eq(patch.held_items, { right: 'A', left: 'B' });
  T.stub('_entityCacheRow', () => ({}));
  T.stub('_moveItemTo', async id => { moved = id; });
  await pickUpItem('T_far', 'creature::T_f', { noHand: true });
  T.eq(moved, 'T_far', 'no pack and hands full: it lands at their feet');
});
test('Stray shot', 'a stray stops at a wall and cannot hit anyone behind it', async T => {
  T.map(); T.token('T_a', 10, 50, 'creature', 'a'); T.token('T_t', 20, 80, 'creature', 't'); T.token('T_b', 60, 50, 'creature', 'b');
  const at = p => ({ x: p[0] / 100 * mapImgW, y: p[1] / 100 * mapImgH });
  const a = at([10, 50]), b = at([60, 50]);
  const saved = mapWalls;
  let ray = null, asked = null, waited = [];
  T.stub('_strayDeviation', () => ({ deg: 0, side: 1 }));
  T.stub('drawStrayRay', (x0, y0, x1) => { ray = x1; });
  T.stub('getTokenSize', () => 40);
  T.stub('setTimeout', fn => { waited.push(fn); });
  const ctx = { atkTokenId: 'T_a', tgtTokenId: 'T_t', atkImgX: a.x, atkImgY: a.y, tgtImgX: b.x, tgtImgY: b.y, rangeFt: 100 };
  try {
    mapWalls = [];
    _triggerStrayShot(50, 30, ctx);
    T.eq(waited.length, 1, 'with no wall, the bystander is in the path');
    const x = (a.x + b.x) / 2;
    mapWalls = [{ type: 'line', blocksVision: true, points: [{ x_pct: x / mapImgW * 100, y_pct: 30 }, { x_pct: x / mapImgW * 100, y_pct: 70 }] }];
    _triggerStrayShot(50, 30, ctx);
    T.eq(waited.length, 1, 'behind a wall, nobody is hit');
    T.near(ray, x, 1, 'and the drawn ray ends at the wall');
  } finally { mapWalls = saved; }
});
test('Defense', 'the defense prompt names the attacking creature, not the person running it', async T => {
  let sent = null;
  T.stub('getEntity', () => ({ name: 'Giant Spider Lurker 2' }));
  T.stub('_rollerWho', () => 'Johnny Profit');
  T.stub('_rollerBroadcast', (ev, p) => { sent = p; });
  T.stub('_showDefenseWaiting', () => {});
  const saved = _pendingDefense;
  _requestRemoteDefense({ id: 't', label: 'Betty' }, [], 50, () => {}, 'creature::x');
  _pendingDefense = saved;
  T.eq(sent.attackerName, 'Giant Spider Lurker 2');
  T.eq(_attackerName(null), 'Johnny Profit', 'no attacker known: the person rolling');
});
test('Aim preview', "someone else's area aim stays on its spot when I pan or zoom", async T => {
  const drawn = [];
  T.stub('_aoeDrawShape', (cid, spell, range, x, y) => drawn.push([x, y]));
  const saved = _remoteAoePreview;
  try {
    _remoteAoePreview = { casterCid: 'c', spell: {}, rangeFt: 30 };
    _aoeRedrawRemote(40, 55);
    refreshAoeOverlay();
    T.eq(drawn, [[40, 55], [40, 55]]);
    T.ok(applyMapTransform.toString().includes('refreshAoeOverlay'), 'redrawn with the view');
  } finally { _remoteAoePreview = saved; }
});
test('My character', 'after a reload the right one is chosen, and the banner offers one who is on the map', async T => {
  const a = { id: 'a', name: 'Valencia' }, b = { id: 'b', name: 'Walter' };
  T.eq(_pickCharacterToOpen('b', [a, b], [a, b]), 'b', 'the remembered one, when it is on the map');
  T.eq(_pickCharacterToOpen('b', [a, b], [a]), 'a', 'else the only one of mine that is');
  T.eq(_pickCharacterToOpen('b', [a, b], []), 'b', 'else still the remembered one');
  T.eq(_pickCharacterToOpen(null, [a, b], [a, b]), null, 'no guessing between two');
  T.map(); T.token('T_v', 10, 10, 'character', 'a');
  const saved = _myChars;
  try {
    _myChars = [a, b];
    _noTokenSwitch();
    T.eq([...document.querySelectorAll('#no-token-switch [data-play]')].map(x => x.dataset.play), ['a']);
    T.ok(document.getElementById('no-token-title').textContent.includes('Valencia is on this map'));
  } finally { _myChars = saved; _noTokenSwitch(); }
});
test('Fog memory', "a player's explored area survives a reload and is forgotten on Reset Fog", async T => {
  T.stub('isGM', () => false); T.stub('drawFog', () => {});
  T.stub('_fogStoreKey', () => 'gt_fog:test:map1:c');
  const make = () => { const c = document.createElement('canvas'); c.width = 1200; c.height = 800; return c; };
  const alpha = (c, x, y) => c.getContext('2d').getImageData(x, y, 1, 1).data[3];
  const saved = _fogStore;
  try {
    localStorage.removeItem('gt_fog:test:map1:c');
    const first = make(); await _fogOpenStore(first);
    first.getContext('2d').fillRect(100, 100, 300, 300);
    _fogSaveNow();
    _fogStore = null;
    const again = make(); await _fogOpenStore(again);
    T.ok(alpha(again, 250, 250) > 200, 'explored ground is back');
    T.eq(alpha(again, 900, 600), 0, 'the rest is still dark');
    _fogForgetMap('map1');
    T.eq(localStorage.getItem('gt_fog:test:map1:c'), null);
  } finally { _fogStore = saved; localStorage.removeItem('gt_fog:test:map1:c'); }
});
test('Placing', 'the GM clicks where a new token goes; a drag pans and Esc cancels', async T => {
  T.map();
  const vp = document.getElementById('map-viewport');
  const r = vp.getBoundingClientRect();
  const ev = (type, x, y) => vp.dispatchEvent(new MouseEvent(type, { bubbles: true, button: 0, clientX: r.left + x, clientY: r.top + y }));
  const scale = mapScale, ox = mapOffsetX, oy = mapOffsetY;
  mapScale = 1; mapOffsetX = 0; mapOffsetY = 0;
  try {
    let spot = 'waiting';
    const p = _pickPlacement('Valencia').then(v => spot = v);
    ev('mousedown', 10, 10); ev('mouseup', 80, 10);
    await Promise.resolve();
    T.eq(spot, 'waiting', 'a drag does not place');
    ev('mousedown', mapImgW / 4, mapImgH / 2); ev('mouseup', mapImgW / 4, mapImgH / 2);
    await p;
    T.near(spot.x_pct, 25, 0.5); T.near(spot.y_pct, 50, 0.5);
    T.ok(!document.getElementById('place-note'), 'the prompt is gone');
    const q = _pickPlacement('Walter');
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    T.eq(await q, null);
  } finally { mapScale = scale; mapOffsetX = ox; mapOffsetY = oy; }
});
test('Labels', 'the action and Explore dialogs say Right Hand and Left Hand, like the rest of the site', T => {
  T.eq(_paBodyPlan('Humanoid').map(c => c.label), ['Right Hand', 'Left Hand']);
});
test('Bug report', 'the dialog steps aside for the screenshot and comes back, even if it is cancelled', async T => {
  const media = document.getElementById('modal-bug-report');
  const devices = navigator.mediaDevices, was = devices.getDisplayMedia;
  let seen;
  devices.getDisplayMedia = async () => { seen = media.style.visibility; throw new Error('cancelled'); };
  try {
    await _bugReportCaptureScreenshot();
    T.eq(seen, 'hidden', 'out of the way while the picture is taken');
    T.eq(media.style.visibility, '', 'and back afterwards');
  } finally { devices.getDisplayMedia = was; }
});
test('Spell effects', 'a single-target spell that takes hold binds its target with runes; area and teleport spells do not', async T => {
  T.map();
  const keep = { ch: mapChannel, map: activeMapId };
  const sent = [];
  mapChannel = { send: m => sent.push(m.payload) }; activeMapId = 'm-test';
  const canvas = document.getElementById('map-canvas');
  const mk = (id, x, y) => { T.token(id, x, y); const d = document.createElement('div'); d.id = 'token-' + id; d.className = 'map-token'; canvas.appendChild(d); };
  try {
    T.stub('_sfxReduced', () => false);
    mk('T_mage', 10, 10); mk('T_orc', 50, 50);
    T.stub('_pathFindToken', ref => mapTokens[ref] || null);
    const caster = { tokenId: 'T_mage' };
    _sfxAfterCast({ name: 'Hex', magicClass: 'Demonic', targetType: 'Individual' }, caster, null, null, 'T_orc');
    T.eq(sent.map(f => [f.kind, f.from, f.to, f.col]), [['runes', 'T_mage', 'T_orc', SFX_GLYPH.Demonic]]);
    const top = document.getElementById('sfx-top');
    T.eq([top.querySelectorAll('.sfx-rb-rune').length, top.querySelectorAll('.sfx-rb-seal').length], [4, 1], 'runes fly, then the seal');
    top.innerHTML = '';
    _spellFxShow({ kind: 'runes', from: 'T_mage', to: 'T_mage', mapId: 'm-test' });
    T.eq([top.querySelectorAll('.sfx-rb-rune').length, top.querySelectorAll('.sfx-rb-seal').length], [0, 1], 'on oneself: just the seal');
    _sfxAfterCast({ name: 'Blink', targetType: 'Self', teleportFt: 30 }, caster, null, null, 'T_mage');
    _sfxAfterCast({ name: 'Quiet', targetType: 'Individual', castFx: 'none' }, caster, null, null, 'T_orc');
    T.eq(sent.length, 1, 'nothing more for a teleport or a silenced spell');
  } finally {
    mapChannel = keep.ch; activeMapId = keep.map;
    document.getElementById('sfx-top')?.remove();
  }
});
test('Techniques', 'the Eligible filter keeps only what this class can learn at this level', async T => {
  const saved = [characterTechniques, techniqueView, characterLevel, characterClass];
  const mk = (id, minLevel, classes) => ({ id, name: id, weaponType: 'Zz', minLevel, classes });
  const added = [mk('zz-one', 1), mk('zz-three', 3), mk('zz-monk', 1, ['Monk'])];
  TECHNIQUES.push(...added);
  try {
    characterClass = 'Warrior'; characterLevel = 2; characterTechniques = []; techniqueView = 'Eligible';
    buildTechniquesPanel();
    const text = () => document.getElementById('techniques-list').textContent;
    T.eq([text().includes('zz-one'), text().includes('zz-three'), text().includes('zz-monk')], [true, false, false]);
    characterLevel = 3; buildTechniquesPanel();
    T.ok(text().includes('zz-three'), 'opens up with the level');
    T.eq(document.querySelectorAll('#techniques-filters .filter-btn').length, 3);
  } finally {
    added.forEach(a => TECHNIQUES.splice(TECHNIQUES.indexOf(a), 1));
    [characterTechniques, techniqueView, characterLevel, characterClass] = saved; buildTechniquesPanel();
  }
});
test('Techniques', 'a new weapon type gets Lethality I, II and III at levels 1, 3 and 5', T => {
  T.eq([1, 2, 3].map(n => _lethalityTechnique('Zz', n).minLevel), [1, 3, 5]);
});
test('Roller', 'the slow-down is about a second and the click plays', T => {
  const waited = ROLLER_STOP_STEPS.slice(0, -1).reduce((a, b) => a + b, 0);
  T.ok(waited >= 900 && waited <= 1100, 'stops in about a second: ' + waited + ' ms');
  _rollerClick(0.8);
  T.ok(_rollerClickBuf && _rollerClickBuf.duration < 0.02, 'a very short burst');
});
test('Immobile', 'held, webbed, paralyzed and sleeping targets are immobile; prone or stunned ones are not', T => {
  T.map(); T.token('x', 10, 10);
  for (const c of IMMOBILE_CONDS) { mapTokens.x.conditions = [c]; T.ok(_isImmobile('x'), c); }
  mapTokens.x.conditions = ['prone', 'stunned', 'sentinel']; T.ok(!_isImmobile('x'));
});
test('Immobile', 'stunned, paralyzed, asleep and unconscious targets get no defense; held and webbed ones still can', T => {
  T.map(); T.token('x', 10, 10);
  for (const c of NO_DEFENSE_CONDS) { mapTokens.x.conditions = [c]; T.ok(_cantDefend('x'), c); T.eq(_buildDefenseOptions(mapTokens.x, false, 50).defenseOptions.length, 0, c); }
  mapTokens.x.conditions = ['held', 'webbed']; T.ok(!_cantDefend('x'));
});
test('Frozen', 'a frozen game stops players but not the GM, and buys or acquires nothing', T => {
  T.map(); T.token('x', 10, 10, 'character', 'me');
  T.stub('currentCharacterId', 'me'); T.stub('showToast', () => {});
  T.stub('isGM', () => false); T.stub('_playFrozen', true);
  T.ok(!canMoveToken(mapTokens.x), 'no moving'); T.ok(_frozenBlock(), 'blocked'); T.eq(_playMode(), 'frozen');
  const rows = () => document.querySelectorAll('#weapon-list tr').length, before = rows();
  addWeapon(); _buyWeapon('Knife', true); T.eq(rows(), before, 'nothing acquired');
  T.stub('isGM', () => true);
  T.ok(canMoveToken(mapTokens.x) && !_frozenBlock(), 'the GM is unrestricted');
});
test('Page', 'no id is used twice, and drawing the Explore/Combat/Frozen label leaves the Play screen intact', T => {
  const ids = [...document.querySelectorAll('[id]')].map(e => e.id);
  T.eq(ids.filter((id, i) => ids.indexOf(id) !== i).join(','), '', 'duplicate ids');
  T.stub('currentCampaignId', 'c'); renderPlayMode();
  T.ok(document.getElementById('play-mode').children.length > 0, 'Play screen still has its contents');
});
test('Explore', 'a round limits movement, counts Done, and ends only when the GM and everyone are done', async T => {
  T.map(); T.token('a', 10, 10, 'character', 'me'); T.token('b', 20, 20, 'character', 'you');
  const camp = currentCampaignId, fighting = atCombatActive; currentCampaignId = 'c'; atCombatActive = false;
  try {
  T.stub('isGM', () => true); T.stub('_playFrozen', false); 
  T.stub('pathGetSpeed', () => 4); T.stub('showToast', () => {}); T.stub('logCombat', () => {});
  T.stub('_exPublish', () => {}); T.stub('_exLastingHarm', async () => {});
  let passed = 0; T.stub('advanceGameClock', async s => { passed += s; }); T.stub('renderAtList', () => {});
  T.stub('_ex', { on: true, mapId: activeMapId, round: 1, done: {}, used: {}, gmDone: false });
  T.ok(exActive()); T.eq(exMode(), 'explore'); T.eq(exRemainingFeet('char::me'), 12, '3 seconds of Speed');
  exApply({ cid: 'char::me', feet: 5, round: 1 }); T.eq(exRemainingFeet('char::me'), 7);
  exApply({ cid: 'char::me', feet: 5, round: 7 }); T.eq(exRemainingFeet('char::me'), 7, 'a stale message is ignored');
  exApply({ cid: 'char::me', done: true, round: 1 }); exToggleGmDone(); T.eq(_ex.round, 1, 'still waiting for one');
  exApply({ cid: 'char::you', done: true, round: 1 });
  await new Promise(r => setTimeout(r, 0));
  T.eq(_ex.round, 2); T.eq(passed, 3); T.eq(exRemainingFeet('char::me'), 12, 'movement is back'); T.ok(!_ex.gmDone);
  } finally { currentCampaignId = camp; atCombatActive = fighting; }
});

test('Explore', 'jogging and running cost Stamina once a round, and walls bind the GM', async T => {
  T.map(); T.token('a', 10, 10, 'character', 'me');
  const camp = currentCampaignId, fighting = atCombatActive; currentCampaignId = 'c'; atCombatActive = false;
  try {
  let paid = 0;
  T.stub('isGM', () => true); T.stub('_playFrozen', false); T.stub('pathGetSpeed', () => 4);
  T.stub('logCombat', () => {}); T.stub('_exPublish', () => {}); T.stub('_deductStamina', async (c, n) => { paid += n; });
  T.stub('_ex', { on: true, mapId: activeMapId, round: 1, done: {}, used: {}, gmDone: false });
  exMoved('char::me', 4); T.eq(paid, 0, 'a walk is free');
  exMoved('char::me', 4); T.eq(paid, 1, 'now a jog');
  exMoved('char::me', 4); T.eq(paid, 2, 'now a run, paying only the difference');
  T.eq(exRemainingFeet('char::me'), 0);
  T.ok(!_moveBypass(), 'walls stop the GM in Explore');
  _ex.on = false; T.eq(exMode(), 'free'); T.ok(_moveBypass());
  atCombatActive = true; T.eq(exMode(), 'encounter');
  } finally { currentCampaignId = camp; atCombatActive = fighting; }
});

test('Triggers', 'a foe noticing the party starts one Encounter, unless triggers are off or it already noticed', async T => {
  T.map(); T.token('hero', 10, 50, 'character', 'me'); T.token('orc', 80, 50, 'creature', 'o1');
  const camp = currentCampaignId, fighting = atCombatActive; currentCampaignId = 'c'; atCombatActive = false;
  const ppf = mapScalePPF; mapScalePPF = 8;
  try {
  const noticed = []; let starts = 0, stopAt = null;
  T.stub('isGM', () => true); T.stub('_playFrozen', false); T.stub('logCombat', () => {}); T.stub('showToast', () => {});
  T.stub('_ex', { on: false, mapId: activeMapId, round: 1, done: {}, used: {}, gmDone: false });
  T.stub('getEntity', ref => ({ name: ref }));
  T.stub('_vigilantDetects', (w, m) => ({ detected: !noticed.includes(w.id + m.id) && Math.abs(w.x_pct - m.x_pct) < 30, sense: 'SEEN' }));
  T.stub('_markNoticed', async (w, m) => { noticed.push(w.id + m.id); });
  T.stub('_findHiderNotices', () => []);
  T.stub('_moveTokenTo', async (t, x) => { stopAt = x; });
  T.stub('atAutoAddMapTokens', async () => {}); T.stub('atStartCombat', async () => { starts++; atCombatActive = true; });
  const walk = [{ x_pct: 10, y_pct: 50 }, { x_pct: 70, y_pct: 50 }];
  _ex.triggers = false; await encMoved('hero', walk); T.eq(starts, 0, 'off');
  _ex.triggers = true; mapTokens.hero.x_pct = 10; await encMoved('hero', walk);
  T.eq(starts, 1, 'noticed on the way'); T.ok(stopAt > 50 && stopAt < 55, 'stops where noticed');
  atCombatActive = false; await encMoved('hero', walk); T.eq(starts, 1, 'already noticed: no second start');
  await encHostile('char::me', mapTokens.orc, 'attacks'); T.eq(starts, 2, 'an attack starts one');
  } finally { currentCampaignId = camp; atCombatActive = fighting; mapScalePPF = ppf; }
});

test('Surprise', 'an unaware side rolls to act, at double in round 2, and is free of it in round 3', async T => {
  T.map(); T.token('hero', 10, 50, 'character', 'me'); T.token('orc', 80, 50, 'creature', 'o1');
  const ppf = mapScalePPF, savedC = atCombatants; mapScalePPF = 8; atCombatants = [];
  try {
  T.stub('logCombat', () => {}); T.stub('getEntity', ref => ({ name: ref, attrs: { PhysCoord: 10, Intuition: 10 } }));
  T.stub('setCondition', async (id, k, on) => { const c = new Set(mapTokens[id].conditions || []); on ? c.add(k) : c.delete(k); mapTokens[id].conditions = [...c]; });
  T.stub('_vigilantVisionRangeFt', () => 500); T.stub('_sentinelLineOfSight', () => true);
  T.random(0.3); // rolls 31: misses 20, makes 40
  await _encSurprise(['hero']);
  T.ok(getConditions('orc').has('surprised'), 'the orc had noticed nobody'); T.ok(!getConditions('hero').has('surprised'));
  T.ok(_isImmobile('orc') && _cantDefend('orc') && _atSkipped({ id: 'creature::orc' }), 'no turn, no defense, easy to hit');
  await encSurpriseRound(2); T.ok(!getConditions('orc').has('surprised'), 'passes at double');
  mapTokens.orc.conditions = ['surprised']; await encSurpriseRound(3); T.ok(!getConditions('orc').has('surprised'));
  mapTokens.hero.conditions = ['noticedby:orc']; await _encSurprise(['hero']); T.ok(!getConditions('orc').has('surprised'), 'an orc that noticed is ready');
  } finally { mapScalePPF = ppf; atCombatants = savedC; }
});
test('Possessions', 'identical weapons are listed once with a count', async T => {
  const list = document.getElementById('weapon-list'), before = list.innerHTML;
  try {
  list.innerHTML = '';
  for (let i = 0; i < 3; i++) _appendWeaponRow({ name: 'Sling Stone', damage: 'max 5 dmg', wt: 0.25, reach: 3 });
  _appendWeaponRow({ name: 'Knife', damage: 'max 3 dmg', wt: 0.5, reach: 1 });
  _groupWeaponRows();
  const shown = [...list.rows].filter(r => r.style.display !== 'none');
  T.eq(shown.length, 2); T.eq(shown[0].cells[0].dataset.n, '3'); T.eq(shown[0].cells[0].textContent, 'Sling Stone');
  T.eq(list.rows.length, 4, 'each item is still its own row');
  } finally { list.innerHTML = before; }
});

test('Possessions', 'the playsheet armor table shows what each location stops', async T => {
  const html = _armorTableHtml([{ label: 'Torso', lbs: 20, type: 'Iron Chainmail', piece: 'Hauberk', gap: 7 }, { label: 'Head', lbs: 0, type: 'None', piece: '' }]);
  const box = document.createElement('div'); box.innerHTML = html;
  const cells = r => [...box.querySelectorAll('tbody tr')[r].cells].slice(1).map(c => c.textContent);
  T.eq(cells(0)[0], String(getArmorDR('Iron Chainmail', 'slash'))); T.eq(cells(0)[8], '7%');
  T.ok(cells(1).every(v => v === '–'), 'bare: nothing stopped');
});

test('Spells', 'restore and damage values can come from the caster\'s stats', async T => {
  const caster = { attrs: { Intuition: 13, ManualDex: 9 } };
  T.eq(_parseSpellRestore('intuition'), 'Intuition'); T.eq(_parseSpellRestore('5'), 5); T.eq(_parseSpellRestore(''), 0); T.eq(_parseSpellRestore('charm'), null);
  T.eq(_spellRestoreAmount('Intuition', caster), 13); T.eq(_spellRestoreAmount(4, caster), 4);
  T.eq(_spellStatValue('Manual Dexterity', caster), 9, 'the Damage Stat list uses labels');
  let wrote = null;
  T.stub('getEntity', () => ({ name: 'Bo', attrs: {}, baseAttrs: { Toughness: 30, Stamina: 20 }, damage: { toughness: 20 }, conditions: new Set() }));
  T.stub('updateEntity', async (ref, p) => { wrote = p; }); T.stub('logCombat', () => {});
  await _applySpellEffectToTarget({ name: 'Healing Wave', restoreToughness: 'Intuition' }, 'creature::x', { casterEnt: caster });
  T.eq(wrote.damage.toughness, 7);
  const r = _spellsFromImport({ name: 'Wave', restoreToughness: 'intuition' });
  T.eq(r.errors, []); T.eq(r.spells[0].restoreToughness, 'Intuition');
});

test('Species', 'a species keeps its description and gives its innate abilities to everyone of that kind', async T => {
  const saved = RACE_DATA['Testling'], ench = ENCHANTMENTS.slice();
  T.stub('writeConfigToDisk', () => {}); T.stub('alert', () => {});
  try {
    ENCHANTMENTS.push({ name: 'Cat Eyes', kind: 'passive', effects: 'Night Vision +10' });
    openSpeciesForm(null);
    document.getElementById('smgr-name').value = 'Testling';
    document.getElementById('smgr-description').value = 'Small and sharp-eyed.';
    document.getElementById('smgr-innate-add').value = 'Cat Eyes'; addSpeciesInnate();
    saveSpecies();
    T.eq([RACE_DATA.Testling.description, RACE_DATA.Testling.innate], ['Small and sharp-eyed.', ['Cat Eyes']]);
    const found = _entityEnchantItems({ species: 'Testling', stats: { Innate: ['Cat Eyes'] } }, true);
    T.eq(found.map(x => [x.item, x.where]), [['Cat Eyes', 'innate']], 'once, even if also given personally');
  } finally {
    closeSpeciesForm(); replaceArrayContents(ENCHANTMENTS, ench);
    if (saved) RACE_DATA.Testling = saved; else delete RACE_DATA.Testling;
    buildCharSelects(); buildSpeciesManagerTable();
  }
});

test('Conditions', 'poison drains Toughness and Blood together and gets easier to shake off', async T => {
  T.map(); T.token('p', 5, 5);
  let wrote = null;
  T.stub('updateEntity', async (ref, p) => { wrote = p; }); T.stub('_wakeOnHurt', async () => {});
  await applyPoisonTick({ ref: 'creature::p', baseAttrs: { Toughness: 12 }, damage: { toughness: 3, blood: 2 } });
  T.eq([wrote.damage.toughness, wrote.damage.blood], [4, 3]);
  const conds = new Set(['poisoned']); _markCondStarts(conds);
  T.ok([...conds].some(c => c.startsWith('poisonsince:')), 'start round recorded however it was applied');
  T.ok(CONDITION_DEFS.some(d => d.key === 'poisoned') && HIT_EFFECTS.some(e => e.key === 'poisoned'));
  T.eq(_parseEnchantEffects('').attrs.length, 0);
});

test('Explore', 'bleeding out in an Explore round kills and stops the drain, as in combat', async T => {
  T.map(); T.token('b', 5, 5);
  mapTokens.b.conditions = ['bleeding'];
  const cleared = [], said = [];
  T.stub('getEntity', () => ({ name: 'Bo', ref: 'creature::b' }));
  T.stub('applyBloodLoss', async () => {}); T.stub('_checkDownedState', async () => 'dead');
  T.stub('setCondition', async (id, c, on) => { cleared.push([c, on]); }); T.stub('logCombat', m => said.push(m));
  await _exLastingHarm();
  T.eq(cleared, [['bleeding', false]]);
  T.ok(said.some(m => /bled out/.test(m)));
});

test('App', 'turn box and actions are on the right, the journal under the character sheet', async T => {
  const right = document.getElementById('play-gm-panel'), left = document.getElementById('play-char-panel');
  for (const id of ['play-active-banner', 'at-dialog-body', 'gm-tab-turn']) T.ok(right.contains(document.getElementById(id)), id + ' belongs in the right column');
  T.ok(left.contains(document.getElementById('combat-log-wrap')), 'the journal is in the character panel');
  T.ok(right.firstElementChild.id === 'play-active-banner', 'the turn box leads the right column');
  T.ok(!document.getElementById('gm-tab-content-actions').contains(document.getElementById('at-dialog-body')), 'the actions are not buried in the Encounter tab');
});

test('Combat', 'a hand attacks once a round, players only on their turn, and saves get one try', async T => {
  const save = [atCombatants, atCombatActive, atRound, atActiveIdx];
  T.stub('isGM', () => false); T.stub('renderPlayCharacter', () => {});
  T.stub('_atIsCombatActive', () => true); T.stub('_atSharedRound', () => atRound);
  T.stub('_atSharedActive', () => atCombatants[0]);
  atCombatants = [{ id: 'char::a', slots: _newSlots() }, { id: 'char::b', slots: _newSlots() }]; atRound = 2;
  try {
    T.ok(!_myTurnRefusal('char::a'), 'the active player may act');
    T.ok(_myTurnRefusal('char::b'), 'nobody else may');
    _markAttack('char::a', ['right']);
    T.ok(_attackedThisRound('char::a', 'right'), 'right hand used');
    T.ok(!_attackedThisRound('char::a', 'left'), 'left hand still free');
    _unmarkAttack('char::a');
    T.ok(!_attackedThisRound('char::a', 'right'), 'a cancelled roll gives it back');
    _markTried('char::a', 'burning');
    T.ok(_triedThisRound('char::a', 'burning'), 'one try');
    atRound = 3;
    T.ok(!_triedThisRound('char::a', 'burning'), 'a new try next round');
    const conds = new Set(['burning', 'slowsince:1']);
    _markCondStarts(conds);
    T.ok(conds.has('burnsince:3'), 'fire applied any way records its starting round');
    T.ok(!conds.has('slowsince:1'), 'a leftover marker is dropped');
  } finally { [atCombatants, atCombatActive, atRound, atActiveIdx] = save; }
});

test('Combat', 'a second swing with the same hand is refused at the target click', async T => {
  const save = [atCombatants, atCombatActive, atRound, mapTokens];
  mapTokens = {}; T.geo();
  const me = T.char('swinger', { held_items: { right: 'Scimitar', left: 'Knife' } });
  T.token('me', 10, 10, 'character', me.split('::')[1]); T.token('foe', 10.3, 10);
  T.stub('isGM', () => false); T.stub('renderPlayCharacter', () => {}); T.stub('_frozenBlock', () => false);
  T.stub('_atIsCombatActive', () => true); T.stub('_atSharedRound', () => 1); T.stub('_atSharedActive', () => atCombatants[0]);
  let rolls = 0;
  T.stub('_openCalledShotModal', () => { rolls++; }); T.stub('switchGmTab', () => {}); T.stub('atSetSlot', async () => {});
  T.stub('encHostile', () => {});
  atCombatants = [{ id: me, name: 'swinger', slots: _newSlots() }];
  const swing = (weapon, hand) => { enterAttackMode(me, weapon, 'Slash', false, 5); attackSlot = hand; return attackTokenClick('foe'); };
  try {
    swing('Scimitar', 'right'); T.eq(rolls, 1, 'first swing rolls');
    swing('Scimitar', 'right'); T.eq(rolls, 1, 'no second swing with that hand');
    swing('Knife', 'left'); T.eq(rolls, 2, 'the other hand still gets its attack');
  } finally { exitAttackMode(); [atCombatants, atCombatActive, atRound, mapTokens] = save; }
});

test('Encounter', 'the message says whether the foe saw, heard or smelled you', async T => {
  const saveTokens = mapTokens; mapTokens = {};
  try {
    T.geo();
    T.token('pc', 10, 10, 'character', 'c1'); T.token('z', 20, 10);
    T.stub('_isEnemyOf', () => true); T.stub('_isTokenFoe', t => t.id === 'z'); T.stub('_encAwake', () => true);
    T.stub('_vigilantDetects', () => ({ detected: true, sense: 'hearing', distFt: 40, reachFt: 60, walled: true }));
    const hit = _encScan(mapTokens.pc, [{ x_pct: 10, y_pct: 10 }, { x_pct: 12, y_pct: 10 }]);
    T.ok(/ hears /.test(hit.reason), hit.reason);
  } finally { mapTokens = saveTokens; }
});

test('Encounter', 'a wall between halves how far hearing carries', async T => {
  const saveTokens = mapTokens; mapTokens = {};
  try {
    T.geo();
    const w = T.token('w', 10, 50), m = T.token('m', 50, 50); // 40 ft apart on this flat test map
    T.stub('getEntity', () => ({ attrs: { Hearing: 15, Smell: 0, DayVision: 0, NightVision: 0, Speed: 100 }, armorNoise: 0 })); // hears 60 ft
    T.random(0);
    _detectStage = {}; T.eq(_vigilantDetects(w, m, 50, 50).reachFt, 60, 'open ground: full reach');
    T.stub('_sentinelLineOfSight', () => false);
    _detectStage = {}; T.eq(_vigilantDetects(w, m, 50, 50).detected, false, 'through a wall it only reaches 30 ft');
  } finally { mapTokens = saveTokens; _detectStage = {}; }
});

test('Spell effects', "the casting glyph shows on a player's screen too", async T => {
  const save = [atCombatants, atCombatActive, mapTokens];
  mapTokens = {}; T.map();
  try {
    T.token('mage', 10, 10, 'character', 'c1');
    T.stub('isGM', () => false); T.stub('_atIsCombatActive', () => true); T.stub('_atSharedRound', () => 2);
    atCombatActive = false; // only the GM's browser ever sets this
    atCombatants = [{ id: 'char::c1', slots: { full: { label: 'Casting: ' + SPELLS[0].name, startRound: 1 } } }];
    T.eq(_sfxWindup('mage')?.rounds, 1);
  } finally { [atCombatants, atCombatActive, mapTokens] = save; }
});

test('Spell effects', 'any held spell ties its caster to the target; effects wait for the roll window', async T => {
  const saveTokens = mapTokens; mapTokens = {};
  const spell = SPELLS.find(sp => !sp.castFx && !sp.lockOn);
  try {
    T.map();
    T.token('mage', 10, 10, 'creature', 'x', ['maintaining:' + JSON.stringify({ spell: spell.name, target: 'creature::foe' })]);
    T.token('foe', 40, 10);
    T.eq(_sfxTethers().map(l => [l.from, l.to, l.hold]), [['mage', 'foe', true]]);
    mapTokens.mage.conditions = ['maintaining:' + JSON.stringify({ spell: spell.name, target: 'creature::mage' })];
    T.eq(_sfxTethers().length, 0, 'no line to yourself');
    let shown = 0;
    T.stub('_spellFxShow', () => { shown++; });
    const saveRoller = _roller, waiting = _rollerCloseCbs.splice(0);
    try {
      _roller = { mirror: false };
      spellFx({ kind: 'flare', to: 'foe' });
      T.eq(shown, 0, 'held back while the roll is up');
      _roller = null;
      _rollerCloseCbs.splice(0).forEach(f => f());
      T.eq(shown, 1, 'played once it is dismissed');
    } finally { _roller = saveRoller; _rollerCloseCbs.splice(0); _rollerCloseCbs.push(...waiting); }
  } finally { mapTokens = saveTokens; }
});

test('Explore', 'the GM can mark an NPC done, so the round can end', async T => {
  const saveTokens = mapTokens, saveEx = _ex; mapTokens = {}; _ex = { on: true, round: 4, done: {}, used: {}, gmDone: false };
  try {
    T.token('npc', 10, 10, 'character', 'c9');
    T.stub('isGM', () => true); T.stub('exActive', () => true); T.stub('_exPublish', () => {}); T.stub('_exMaybeAdvance', () => {});
    T.ok(!_exEveryoneDone(), 'the round is waiting on the NPC');
    T.ok(exDoneButtonHtml('char::c9').includes('Mark done'), 'the GM has a button for them');
    exToggleDoneFor('char::c9');
    T.ok(_exEveryoneDone(), 'and now it is not');
    T.stub('isGM', () => false);
    T.eq(exDoneButtonHtml('char::c9'), '', 'players get no such button');
  } finally { mapTokens = saveTokens; _ex = saveEx; }
});

test('Natural weapons', 'one definition scales with size; bites can grab', async T => {
  const bite = MELEE_WEAPONS.find(r => r.weapon === 'Fangs' && r.naturalSlot);
  const human = _naturalRow(bite, 6, 'Human'), wolf = _naturalRow(bite, 3, 'x'), dragon = _naturalRow(bite, 48, 'x');
  T.eq([human.damageMax, human.reach], [bite.damageMax, bite.reach], 'human size is the written entry');
  T.ok(wolf.damageMax < human.damageMax && dragon.damageMax > 2 * human.damageMax, 'smaller hits less, bigger more');
  T.ok(dragon.reach > human.reach, 'and reaches further');
  T.eq([6, 12, 25].map(s => _naturalRow({ ...bite, reach: 0.5 }, s, 'x').reach), [0.5, 3.5, 10], 'reach grows half a foot per size point');
  T.eq(_naturalRow({ ...bite, damageMax: 8 }, 25, 'x').damageMax, 48, 'a size 25 bite of 8 does 48');
  T.eq(_naturalRow({ ...bite, damageMax: 8 }, 3, 'x').damageMax, 6, 'small bodies use the gentler square root');
  T.eq([wolf.maxPowerMod, dragon.maxPowerMod], [bite.maxPowerMod, bite.maxPowerMod], 'size leaves the power modifier alone');
  const sword = MELEE_WEAPONS.find(r => !r.naturalSlot && r.damageMax > 0);
  T.ok(_naturalRow(sword, 48, 'x') === sword, 'held weapons are untouched');
  T.ok(_canGrab(bite) && !_canGrab(sword) && !_canGrab({ ...bite, canGrab: false }), 'who can hang on');
  const ent = size => ({ attrs: { Power: 10, 'Physical Coordination': 10, _targetAdj: size } });
  T.eq([_grappleMax(ent(6)), _grappleMax(ent(24))], [20, 40], 'size counts in a grab contest');
});

test('Map', 'a token move this screen missed is picked up from the saved position', async T => {
  T.map();
  const saveMap = activeMapId, saveCamp = currentCampaignId, saveTokens = mapTokens;
  activeMapId = 'm1'; currentCampaignId = 'c1'; mapTokens = {};
  try {
    T.token('lag', 10, 10); T.token('gone', 30, 30); T.token('live', 50, 50);
    const rows = [{ ...mapTokens.lag, x_pct: 40, y_pct: 45 }, { ...mapTokens.live, x_pct: 5 }];
    const q = { select: () => q, eq: () => q, then: f => f({ data: rows }) };
    T.stubObj(sb, 'from', () => q);
    for (const f of ['upsertTokenElement', '_refreshTokenBadges', 'drawFog', 'refreshUI', 'scheduleLights']) T.stub(f, () => {});
    _tokenLiveAt.live = Date.now(); // still moving: its saved row is behind
    await _resyncTokens();
    T.eq([mapTokens.lag.x_pct, mapTokens.lag.y_pct], [40, 45], 'the missed move is applied');
    T.ok(!mapTokens.gone, 'a token removed elsewhere goes away');
    T.eq(mapTokens.live.x_pct, 50, 'a token moving live is not snapped back');
  } finally { delete _tokenLiveAt.live; activeMapId = saveMap; currentCampaignId = saveCamp; mapTokens = saveTokens; }
});

test('Lock on', "the GM's browser restores a player's lock that was not saved, and caps a stale round", async T => {
  T.map(); T.fakeWrites();
  const q = { update: () => q, eq: async () => ({ error: null }) };
  T.stubObj(sb, 'from', () => q); T.stub('drawSentinelRanges', () => {}); T.stub('isGM', () => true);
  T.token('caster', 10, 10); T.token('orc', 30, 10);
  await _lockOnConfirm({ c: 'caster', s: 'Witch Bolt', t: 'orc', r: 99 });
  const lock = _lockOnMarker('caster');
  T.eq([lock.s, lock.t, lock.r <= 98], ['Witch Bolt', 'orc', true]);
  T.eq([...getConditions('caster')].filter(c => c.startsWith('maintaining:')).length, 1);
});

test('Weapons', 'venom on a hit: saved by the editor, applied by a wound, ticks by its strength', async T => {
  const eff = HIT_EFFECTS.find(e => e.key === 'venom');
  const row = { weapon: 'Stinger', damageMax: 5, onHitCond: 'poisoned', onHitPct: 60, poisonDose: 3 };
  const ctx = (conds, finalDamage = 2) => ({ weaponRow: row, finalDamage, conds: new Set(conds) });
  T.ok(eff.gate(ctx([])) && !eff.gate(ctx([], 0)), 'needs a wound');
  T.ok(!eff.gate(ctx(['poisoned', 'poisondose:3'])) && eff.gate(ctx(['poisoned'])), 'only a stronger dose re-poisons');
  T.eq(eff.chance(ctx([])), 0.6);
  T.map(); T.fakeWrites(); T.token('orc', 30, 10); T.stub('logCombat', () => {});
  await eff.onHit({ weaponRow: row, targetTokenId: 'orc' });
  T.eq([getConditions('orc').has('poisoned'), _poisonDose(getConditions('orc'))], [true, 3]);
  await setCondition('orc', 'poisoned', false);
  T.ok(![...getConditions('orc')].some(c => c.startsWith('poisondose:')), 'curing clears the dose');
});
