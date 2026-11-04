r"""B3 — merge one batch of skin FX units into fx/index.json (add-only), from the client's own skin prefabs.

Skin unit = deep copy of the operator's DEFAULT index unit + the client's official
`CharacterSkinHooker._replaceEffectPairs` table applied key by key (never a suffix guess: the table carries swaps
like `start_A ↔ start_B`). The mount points (`skins[<skinId>].points`) are read from the same skin battle prefab
(`skinpack/<charId>.ab`, `<charId>_<series>#<n>`), and `_fakeProjectileConfigs` registers the graphic projectile the
official mode renders instead (its own `main` is re-keyed through the same table).

Usage: python handoff/fx-b3-skins16/merge-skins.py [--batch N] [--write]
  without --write: a dry run (nothing is written), prints the report the run would produce
  with    --write: writes fx/index.json (add-only: an existing key with different content refuses the whole run)
  ; the gap list comes from E:\Workbox\_unpack\fx-gap\gap.json (gap.json's batches.skins[N]); the client is read
  read-only through tools/local-extract/fx.py (AssetEnv / container_index / skin_points), nothing is written there.
  B4…B16 can reuse it as is (--batch 1…13).
"""
import copy
import json
import sys
from pathlib import Path

REPO = Path(__file__).resolve().parents[2]
WORK = Path(r'E:\Workbox\_unpack\b3')
AB = Path(r'E:\Hypergryph Launcher\games\Arknights\Arknights_Data\StreamingAssets\AB\Windows')
IDX = REPO / 'public/assets/local/fx/index.json'
sys.path.insert(0, str(REPO / 'tools' / 'local-extract'))
import aklz4  # noqa: F401,E402  (registers the LZ4AK decoder)
import fx  # noqa: E402

FX_SUB = 'fx'


def read_hooker(env, rel, prefab, series, char_id):
    """(pairs, fakeConfigs, prefabPath) of a skin battle prefab; pairs are [{'from','to'}] as the client wrote them."""
    prefs = env.prefabs(rel, full=True)
    want = next((p for p in prefs if p.endswith(f'/battle/prefabs/skins/character/{char_id}/{char_id}_{series}.prefab')), None)
    if want is None:
        return None, [], None
    go = prefs[want]
    hooker = None
    stack = [go]
    while stack:
        g = stack.pop()
        gd = env.tt(g)
        for c in gd.get('m_Component', []):
            f, o = env.resolve(g.assets_file, c.get('component'))
            if o is None or f == 'builtin' or o.type.name != 'MonoBehaviour':
                continue
            if env.script(o)[1] == 'CharacterSkinHooker':
                hooker = env.tt(o)
        stack.extend(fx.go_children(env, g))
    if hooker is None:
        return [], [], want
    pairs = [{'from': p.get('fromEffect'), 'to': p.get('toEffect')} for p in hooker.get('_replaceEffectPairs') or []
             if p.get('fromEffect') and p.get('toEffect')]
    return pairs, hooker.get('_fakeProjectileConfigs') or [], want


def apply_map(node, table):
    """Deep copy of `node` with every string value that is a table `from` replaced by its `to` (case-insensitive)."""
    if isinstance(node, str):
        return table.get(node.lower(), node)
    if isinstance(node, list):
        return [apply_map(x, table) for x in node]
    if isinstance(node, dict):
        return {k: apply_map(v, table) for k, v in node.items()}
    return node


def crawl_projectile(shared, proj_roots, eff, key, out, depth=0):
    """One `index.projectiles` entry, the same shape crawl_units builds (fx.projectile): the behaviours of the prefab's
    GameObjects, `main` / `lifeTime` from the projectile class, `movement`, its emit lists, the effects and chained
    projectiles it names."""
    key = key.lower()
    if key in out or key not in proj_roots or depth > 3:
        return
    ek = lambda x: x.lower() if isinstance(x, str) and x.lower() in eff else None  # noqa: E731
    pk = lambda x: x.lower() if isinstance(x, str) and x.lower() in proj_roots else None  # noqa: E731
    entry = {'rolesVersion': 1, 'main': None, 'lifeTime': None, 'movement': None, 'behaviours': []}
    out[key] = entry
    strings, stack = set(), [proj_roots[key]]
    while stack:
        go = stack.pop()
        gdd = shared.tt(go)
        for c in gdd.get('m_Component', []):
            f, o = shared.resolve(go.assets_file, c.get('component'))
            if o is None or f == 'builtin' or o.type.name != 'MonoBehaviour':
                continue
            d = shared.tt(o)
            cls = shared.script(o)[1]
            fields = {k: fx.enc_value(v, lambda p: None) for k, v in d.items() if k not in fx.SKIP_FIELDS and not fx.is_pptr(v)}
            entry['behaviours'].append({'class': cls, 'node': gdd.get('m_Name'), 'fields': fields})
            fx.all_strings({k: v for k, v in d.items() if k != 'm_Name'}, strings)
            if '_mainEffect' in d and cls.endswith('Projectile'):
                entry['main'] = ek(d.get('_mainEffect')) or entry['main']
                entry['lifeTime'] = fx.f6(d.get('_lifeTime'))
            elif '_mainEffect' in d and cls in fx.LINK_BEHAVIOURS and ek(d.get('_mainEffect')):
                entry.setdefault('link', ek(d.get('_mainEffect')))
            if cls.endswith('Movement') and entry['movement'] is None:
                entry['movement'] = {'class': cls, **{k.lstrip('_'): v for k, v in fields.items()}}
            for src, dst in (('_effectsWhenStart', 'onStart'), ('_effectsWhenReached', 'onReached'),
                             ('_effectsWhenHit', 'onHit'), ('_effectsWhenStop', 'onStop'),
                             ('_effectsToTargetWhenStart', 'toTargetOnStart'), ('_effectsToTileWhenStart', 'toTileOnStart'),
                             ('_effectOnTrigger', 'onTrigger'), ('_effectsWhenSelect', 'onSelect')):
                vals = [ek(x) for x in (d.get(src) or []) if isinstance(x, str) and x]
                if vals:
                    entry.setdefault(dst, []).extend(vals)
        stack.extend(fx.go_children(shared, go))
    entry['effects'] = sorted({x.lower() for x in strings if x.lower() in eff})
    entry['projectiles'] = sorted({pk(x) for x in strings if pk(x) and pk(x) != key})
    for p in entry['projectiles']:
        crawl_projectile(shared, proj_roots, eff, p, out, depth + 1)


def main(argv):
    batch = 0
    write = False
    for i, a in enumerate(argv):
        if a == '--batch':
            batch = int(argv[i + 1])
        elif a == '--write':
            write = True
    gap = json.loads(Path(r'E:\Workbox\_unpack\fx-gap\gap.json').read_text(encoding='utf-8'))
    gap_skins = {s['skinId']: s for s in gap['skins']}
    ids = gap['batches']['skins'][batch]['ids']
    index = json.loads(IDX.read_text(encoding='utf-8'))
    before = copy.deepcopy(index)
    cabs = fx.scan_cabs(AB)
    log = lambda m: print(m, flush=True)
    eff = fx.container_index(AB, fx.EFFECT_GLOBS, REPO / '.cache/fx/effects.json', 8, log)
    log(f'fx: {len(eff)} effect prefabs in the client')
    env = fx.AssetEnv(AB, cabs)
    shared = fx.AssetEnv(AB, cabs)
    proj_roots = shared.prefabs(fx.PROJECTILES)

    new_units, new_skins, new_proj, report = {}, {}, {}, {'batch': batch, 'skins': [], 'projectiles': [], 'notes': []}
    export_keys = set()
    for skin_id in ids:
        char_id, _, series = skin_id.partition('@')
        rec = {'skinId': skin_id, 'charId': char_id, 'gapKeys': gap_skins[skin_id]['skinEffectKeys']}
        rec['name'] = gap_skins[skin_id]['name']
        rec['group'] = gap_skins[skin_id]['group']
        rel = f'skinpack/{char_id}.ab'
        base = index['units'].get(char_id)
        if base is None:
            rec['skipped'] = 'no default unit in the index'
            report['skins'].append(rec)
            continue
        pairs, fake, prefab_path = read_hooker(env, rel, None, series, char_id)
        if prefab_path is None:
            rec['skipped'] = 'no skin battle prefab in the client bundle'
            report['skins'].append(rec)
            continue
        pts = fx.skin_points(env, rel, f'{char_id}_{series}', None)
        if not pts:
            rec['skipped'] = 'skin prefab has no mount points'
            report['skins'].append(rec)
            continue
        if not pairs:
            rec['skipped'] = 'skin prefab has no CharacterSkinHooker._replaceEffectPairs table and the client names no ' \
                             'skin effect keys for it'
            rec['prefab'] = prefab_path
            rec['points'] = sorted(pts)
            report['skins'].append(rec)
            continue
        table, not_in_client = {}, []
        for p in pairs:
            fr, to = p['from'], p['to']
            if to.lower() not in eff:
                not_in_client.append(to)
                continue
            table[fr.lower()] = to.lower()
        rec['pairs'] = len(pairs)
        rec['distinctPairs'] = len(table)
        rec['toNotInClient'] = not_in_client
        unit = apply_map(copy.deepcopy(base), table)
        # the skin's own bookkeeping (crawl_units writes `skin` for a default skin; a skin unit adds skinOf + source)
        unit['prefab'] = rel
        unit['skin'] = skin_id
        unit['skinOf'] = char_id
        unit['source'] = f'{rel} {prefab_path.split("/")[-1][:-len(".prefab")]}'
        # `_fakeProjectileConfigs`: the official mode draws the graphic projectile; register it and point the unit's
        # projectile list at it (the attack's own projectileKey stays the shared origin entry, as in B0)
        fake_map = {}
        for c in fake:
            o, g = (c.get('originProjectileKey') or '').lower(), (c.get('graphicProjectileKey') or '').lower()
            if not o or not g:
                continue
            if g not in proj_roots:
                rec.setdefault('fakeNotInClient', []).append(g)
                continue
            fake_map[o] = g
            crawl_projectile(shared, proj_roots, eff, g, new_proj)
            if new_proj.get(g):
                new_proj[g] = apply_map(new_proj[g], table)
        if fake_map:
            unit['projectiles'] = sorted({fake_map.get(p.lower(), p) for p in unit.get('projectiles') or []})
            for g in fake_map.values():
                if g not in unit['projectiles']:
                    unit['projectiles'].append(g)
                    unit['projectiles'].sort()
        rec['fakeProjectiles'] = sorted(fake_map.values())
        # refs: the table already re-keyed them; keep only keys the client really has (a skin that drops a default key
        # would else leave a dangling reference)
        refs = [r for r in unit.get('refs') or [] if r.lower() in eff]
        dropped = [r for r in unit.get('refs') or [] if r.lower() not in eff]
        unit['refs'] = refs
        if dropped:
            rec['refsDropped'] = dropped
        rec['prefab'] = prefab_path
        rec['points'] = sorted(pts)
        rec['effectKeys'] = len(refs)
        rec['refs'] = len(refs)
        rec['modes'] = len(unit.get('modes') or [])
        rec['skills'] = len(unit.get('skills') or {})
        rec['replaced'] = sum(1 for r in refs if any(r != s for s in [])) if False else None
        rec.pop('replaced', None)
        new_units[skin_id] = unit
        new_skins[skin_id] = {'source': f'{rel} {prefab_path.split("/")[-1][:-len(".prefab")]}',
                              'graphic': copy.deepcopy(base.get('graphic')), 'points': pts}
        export_keys |= set(refs)
        export_keys |= {p['to'].lower() for p in pairs if p['to'].lower() in eff}
        report['skins'].append(rec)

    # every skin-suffixed key the client really has for these skins (gap.json's own count): registered so that any
    # by-name path resolves, even where the official table has no source key in the default unit
    gap_keys = set()
    for skin_id in [s['skinId'] for s in report['skins'] if s.get('pairs')]:
        char_id, _, series = skin_id.partition('@')
        code = char_id.split('_', 2)[2]
        suffix = '_' + series.lower()
        mine = {k for k in eff if k.endswith(suffix) and code in k.split('_')}
        next(s for s in report['skins'] if s['skinId'] == skin_id)['clientKeys'] = len(mine)
        gap_keys |= mine
    report['gapKeysFound'] = len(gap_keys)
    report['gapKeysMissingFromClient'] = sorted({s for s in [gap_skins[i]['skinId'] for i in ids] if False})
    report.pop('gapKeysMissingFromClient')
    export_keys |= gap_keys

    added_proj = {k: v for k, v in new_proj.items() if k not in index['projectiles']}
    same_proj = [k for k in new_proj if k in index['projectiles']]
    report['projectiles'] = [{'key': k, 'new': k in added_proj} for k in sorted(new_proj)]
    report['projectileSameAsBefore'] = sorted(same_proj)

    # add-only merge
    conflicts = []
    for tbl, new in (('units', new_units), ('skins', new_skins), ('projectiles', added_proj)):
        for k, v in new.items():
            cur = index[tbl].get(k)
            if cur is not None:
                if json.dumps(cur, sort_keys=True) != json.dumps(v, sort_keys=True):
                    conflicts.append(f'{tbl}[{k}]')
                continue
            index[tbl][k] = v
    report['conflicts'] = conflicts
    report['counts'] = {'units': len(new_units), 'skins': len(new_skins), 'projectiles': len(added_proj)}
    report['exportKeys'] = sorted(export_keys)
    report['indexBefore'] = {t: len(before[t]) for t in ('units', 'skins', 'projectiles', 'skills', 'prefabs')}
    report['indexAfter'] = {t: len(index[t]) for t in ('units', 'skins', 'projectiles', 'skills', 'prefabs')}

    # 0 removed / 0 changed over the whole index, table by table
    diffs = {}
    for t in ('units', 'skins', 'skills', 'projectiles', 'prefabs'):
        old, now = before[t], index[t]
        diffs[t] = {'added': sorted(set(now) - set(old)), 'removed': sorted(set(old) - set(now)),
                    'changed': sorted(k for k in set(old) & set(now)
                                      if json.dumps(old[k], sort_keys=True) != json.dumps(now[k], sort_keys=True))}
    report['diffs'] = {t: {'added': len(v['added']), 'removed': v['removed'], 'changed': v['changed']} for t, v in diffs.items()}
    (WORK / f'merge-report-b{batch}.json').write_text(json.dumps(report, ensure_ascii=False, indent=1), encoding='utf-8')
    (WORK / f'fx-keys-b{batch}.txt').write_text(','.join(sorted(export_keys)), encoding='utf-8')

    print(f"skins: {len(new_units)} units, {len(new_skins)} skins entries, {len(added_proj)} new projectiles")
    print(f"export keys: {len(export_keys)}  (gap batch says {gap['batches']['skins'][batch]['clientEffectKeys']})")
    for t, v in report['diffs'].items():
        print(f"  {t}: +{v['added']}  removed {len(v['removed'])}  changed {len(v['changed'])}")
    if conflicts:
        print('CONFLICTS (refused):', conflicts)
        return 1
    if write:
        assert not diffs['units']['removed'] and not diffs['units']['changed'], 'units changed'
        IDX.write_text(json.dumps(index, ensure_ascii=False, separators=(',', ':')), encoding='utf-8')
        print(f'wrote {IDX}')
    else:
        print('(dry run: index.json not written)')
    return 0


if __name__ == '__main__':
    sys.exit(main(sys.argv[1:]))
