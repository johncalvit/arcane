# Spell files

JSON files of spells that a GM can add to a campaign with **Game Config → Spells → 📥 Import Spells**.

Importing adds the file's spells to the campaign's spell list and saves. The rest of the configuration is not touched (unlike **Import Configuration**, which replaces everything). A spell whose name is already in the list (case ignored) is only replaced if the GM says so when asked; otherwise the GM's own version is kept.

## Format

A file can hold any of these:

- one spell object: `{ "name": "Fireball", ... }`
- a list of spells: `[ { ... }, { ... } ]`
- an object with a `"spells"` list: `{ "spells": [ ... ] }`. The sample files use this form, and an exported `arcane-config.json` has it too, so its spells can be merged into another campaign.

Each spell uses the same fields as the spell form and the built-in spells (`DEFAULT_SPELLS` in index.html). Only `name` is required. A missing field gets the same blank or zero the spell form would give it, and fields the game doesn't know are kept. An entry is skipped, with a message, if:

- it has no name
- a number field holds something that isn't a number
- `targetType`, `aoeShape`, `magicClass` or `spellType` isn't one of the values the spell form offers

Fields worth knowing for area spells:

| Field | Meaning |
|---|---|
| `aoeShape` / `aoeSize` | `Circle` + "20 ft radius", `Sector` + "45°, 15 ft radius", `Line` + "60 ft long, 5 ft wide" |
| `saveFormula` | the save everyone caught rolls (all area spells use `Power + Speed + Physical Coordination`) |
| `halfOnSave` | `true` makes it an explosion: a save halves the damage and damage fades to half at the edge |
| `blowback` | feet a 150 lb body is thrown at the centre (0 = no push) |
| `saveRepeats` | `true`: a target that failed the save retries the same save at the end of each of its turns, and a success ends the condition (and the caster's maintenance of it). Works with area spells and single-target save spells |
| `igniteRadius` | feet from the centre within which items on the ground make a heat save. Their material decides the odds and the result: paper burns to ash, cloth and wood catch fire, glass shatters, soft metal melts, steel warps (0 = none; see the Fire on the ground table in PLAY_MODE_QUICK_START.md) |

## Files

- `fireball.json`: the D&D classic adapted to Arcane. A 20 ft burst of Burn damage up to 14, a save halves it, damage fades toward the edge, and items within 5 ft of the centre make a heat save by material.
- `starter-spells.json`: nine classic D&D spells adapted to Arcane, importable in one go. Each spell's description says what is left out until new features exist.
  - Light: touch, 15 ft light for an hour.
  - Mage Hand and Minor Illusion: utility spells the GM adjudicates.
  - Sorcerous Burst, Chromatic Orb and Witch Bolt: ranged bolts.
  - Sleep: a 5 ft radius circle, save or Unconscious for a minute.
  - Hold Person: one target, save or Paralyzed while the caster maintains it. The target retries the save at the end of each of its turns.
  - Misty Step: teleport 30 ft to a spot the caster can see.
