#!/usr/bin/env python3
"""Golden replay exporter (issue #13). Usage, from the repository root:

  python3 tools/golden-export/export.py committed            # regenerate golden/ (the committed subset)
  python3 tools/golden-export/export.py full --out DIR       # the full corpus (>= 1000 matches)
  python3 tools/golden-export/export.py verify DIR           # replay journals, compare states and reject codes
  python3 tools/golden-export/export.py diff DIR golden      # same journals in two folders (reproducibility)
  python3 tools/golden-export/export.py coverage DIR         # players, limits, tempos, roles, scenario keys
  python3 tools/golden-export/export.py select DIR           # propose a committed subset from a full corpus

Format: tools/README.md. Nothing here modifies tools/reference-engine/.
"""
import argparse
import collections
import gzip
import json
import os
import sys
from multiprocessing import Pool

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)

import corpus  # noqa: E402
import journal  # noqa: E402
from v9 import EngineV9, Reject, RoomV9  # noqa: E402

ROOT = os.path.normpath(os.path.join(HERE, '..', '..'))
GOLDEN = os.path.join(ROOT, 'golden')
SUFFIX = '.jsonl.gz'


def run_match(mid):
    p = corpus.parse(mid)
    kw = dict(corpus.MODES[p['mode']])
    tdec = 2 if p['tempo'] == 'firstGame' else p['tdec']
    room = RoomV9(p['n'], limit=p['limit'], seed=corpus.seed(mid), tempo=p['tempo'], tdec=tdec, verify=True, **kw)
    room.run()
    e = room.e
    stats = dict(e.stats)
    for k, v in room.rejects.items():
        stats['rej:' + k] = v
    header = {'format': journal.FORMAT, 'id': mid, 'spec': 'v9', 'configVersion': journal.CONFIG_VERSION,
              'reference': 'tools/reference-engine (R9-2) + tools/golden-export/v9.py', 'players': p['n'],
              'limitMin': p['limit'], 'tempo': p['tempo'], 'mode': p['mode'], 'botDecisionSec': tdec,
              'seed': corpus.seed(mid)}
    footer = {'end': True, 'actions': room.seq, 'entries': len(room.entries), 'endReason': e.s['endReason'],
              'ranking': e.s['ranking'], 'roles': [x['role'] for x in e.s['seats']],
              'stats': {k: stats[k] for k in sorted(stats)}}
    lines = [json.dumps(header, sort_keys=True)] + room.entries + [json.dumps(footer, sort_keys=True)]
    return mid, ('\n'.join(lines) + '\n').encode()


def write(out, mid, data):
    with open(os.path.join(out, mid + SUFFIX), 'wb') as f:
        f.write(gzip.compress(data, compresslevel=9, mtime=0))


def export(ids, out, jobs):
    os.makedirs(out, exist_ok=True)
    with Pool(jobs) as pool:
        for i, (mid, data) in enumerate(pool.imap(run_match, ids, chunksize=4)):
            write(out, mid, data)
            if (i + 1) % 100 == 0:
                print('%d/%d' % (i + 1, len(ids)), flush=True)
    print('wrote %d journals to %s' % (len(ids), out))


def read(path):
    with gzip.open(path, 'rt') as f:
        return [json.loads(x) for x in f]


def journals(d):
    return sorted(os.path.join(d, x) for x in os.listdir(d) if x.endswith(SUFFIX))


def verify_one(path):
    """Replay the journal alone (no seed) through the v9 engine; every state and reject code must match."""
    lines = read(path)
    e = EngineV9()
    seq = 0
    for ln in lines[1:-1]:
        s = e.s
        a = journal.to_ref(ln['action'], s)
        before = e.dump() if s is not None else None
        try:
            e.apply(a)
        except Reject as r:
            if ln['ok'] or ln['error'] != str(r):
                return '%s seq %d: expected %s, got reject %s' % (path, ln['seq'], ln.get('error', 'ok'), r)
            if before is not None and e.dump() != before:
                return '%s seq %d: state changed on reject' % (path, ln['seq'])
            continue
        if not ln['ok']:
            return '%s seq %d: expected reject %s, got ok' % (path, ln['seq'], ln['error'])
        seq += 1
        if ln['seq'] != seq or ln['action']['seq'] != seq:
            return '%s: seq %d out of order' % (path, ln['seq'])
        e.check()
        if journal.golden_state(e.s, seq) != ln['state']:
            return '%s seq %d: state differs' % (path, seq)
    if not e.s['finished'] or lines[-1]['actions'] != seq:
        return '%s: journal does not end the match' % path
    return None


def verify(d, jobs):
    paths = journals(d)
    with Pool(jobs) as pool:
        bad = [x for x in pool.imap(verify_one, paths, chunksize=4) if x]
    for b in bad:
        print('FAIL', b)
    print('verified %d journals, %d failures' % (len(paths), len(bad)))
    return not bad


def diff(a, b):
    na = {os.path.basename(x) for x in journals(a)}
    nb = {os.path.basename(x) for x in journals(b)}
    bad = sorted(na ^ nb)
    for n in sorted(na & nb):
        if read(os.path.join(a, n)) != read(os.path.join(b, n)):
            bad.append(n)
    for x in bad:
        print('DIFF', x)
    print('compared %d journals, %d differ' % (len(na | nb), len(bad)))
    return not bad


def summary(path):
    lines = read(path)
    h, f = lines[0], lines[-1]
    return h, f


def coverage(paths):
    seen = collections.defaultdict(set)
    hits = collections.Counter()
    for p in paths:
        h, f = summary(p)
        seen['players'].add(h['players'])
        seen['limitMin'].add(h['limitMin'])
        seen['tempo'].add(h['tempo'])
        seen['mode'].add(h['mode'])
        seen['roles'].update(f['roles'])
        for k, v in f['stats'].items():
            hits[k] += v
    missing = []
    want = {'players': set(corpus.PLAYERS), 'limitMin': set(corpus.LIMITS), 'tempo': set(corpus.TEMPOS),
            'mode': set(corpus.MODES), 'roles': {'builder', 'negotiator', 'auctioneer', 'logist', 'financier', 'traveler'}}
    for k, v in want.items():
        if v - seen[k]:
            missing.append('%s: %s' % (k, sorted(v - seen[k])))
    for name, keys in corpus.COVERAGE.items():
        if not any(hits[k] for k in keys):
            missing.append('scenario ' + name)
    return seen, hits, missing


def report_coverage(d):
    paths = journals(d)
    seen, hits, missing = coverage(paths)
    size = sum(os.path.getsize(p) for p in paths)
    print('%d journals, %.2f MB' % (len(paths), size / 1e6))
    for k in ('players', 'limitMin', 'tempo', 'mode', 'roles'):
        print('  %-9s %s' % (k, sorted(seen[k])))
    for name, keys in corpus.COVERAGE.items():
        print('  %-70s %s' % (name, sum(hits[k] for k in keys)))
    for m in missing:
        print('MISSING', m)
    return not missing


def select(d):
    """Greedy, smallest files first: every players x limit, every tempo, every mode x players; then the smallest
    journal that hits each uncovered scenario key."""
    rows = []
    for p in journals(d):
        h, f = summary(p)
        rows.append((os.path.getsize(p), h, f, p))
    rows.sort(key=lambda r: (r[0], r[1]['id']))
    chosen = []
    need = set()
    for r in rows:
        h = r[1]
        keys = {('pl', h['players'], h['limitMin']), ('tempo', h['tempo']), ('mode', h['mode'], h['players'])}
        if keys - need:
            need |= keys
            chosen.append(r)
    for name, keys in corpus.COVERAGE.items():
        if any(any(c[2]['stats'].get(k) for k in keys) for c in chosen):
            continue
        for r in rows:
            if any(r[2]['stats'].get(k) for k in keys):
                chosen.append(r)
                break
    ids = sorted({c[1]['id'] for c in chosen})
    print('# %d journals, %.2f MB' % (len(ids), sum(c[0] for c in chosen if c[1]['id'] in ids) / 1e6))
    for i in ids:
        print("    '%s'," % i)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('cmd', choices=['committed', 'full', 'verify', 'diff', 'coverage', 'select'])
    ap.add_argument('dirs', nargs='*')
    ap.add_argument('--out')
    ap.add_argument('--jobs', type=int, default=os.cpu_count() or 2)
    a = ap.parse_args()
    if a.cmd == 'committed':
        export(corpus.COMMITTED, a.out or GOLDEN, a.jobs)
    elif a.cmd == 'full':
        export(corpus.full(), a.out, a.jobs)
    elif a.cmd == 'verify':
        sys.exit(0 if verify(a.dirs[0], a.jobs) else 1)
    elif a.cmd == 'diff':
        sys.exit(0 if diff(a.dirs[0], a.dirs[1]) else 1)
    elif a.cmd == 'coverage':
        sys.exit(0 if report_coverage(a.dirs[0]) else 1)
    elif a.cmd == 'select':
        select(a.dirs[0])


if __name__ == '__main__':
    main()
