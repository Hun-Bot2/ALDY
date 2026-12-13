"""Derive a distributable catalog from a built one.

The source's LeetCode rows came from a GraphQL collection that ALDY does not redistribute. They are dropped
together with everything derived from them (tags, concepts, title neighbours) and, with --leetcode, rebuilt
from the public MIT-licensed metadata of github.com/noworneverev/leetcode-api, reduced beforehand to
id, title, slug, difficulty, paid flag, category and tag names (no statements). Problem keys stay
leetcode:<slug>, so learner history keeps resolving. Concepts come only from the catalog's existing
LeetCode tag -> concept map; unmapped tags add no concept.

The tool refuses statement-like columns, strips local paths from the receipt and records the owner's
distribution decision, so desktop/package-stage.mjs bundles the result.

    python3 -m pipeline.catalog.distribute --source <catalog-v4 dir> --version aldy-cfatbjlc-v1 --output <new dir> \
        --leetcode <lc-metadata.json> --approved-by owner --approved-on 2026-12-12 --basis docs/legal/distribution.md
"""
import argparse
import hashlib
import json
import shutil
import sqlite3
from datetime import datetime, timezone
from pathlib import Path

# Tables keyed by a problem key ("platform:id") and the columns holding it.
KEYED = {
    'problems': ['problem_key'],
    'problem_concepts': ['problem_key'],
    'problem_tags': ['problem_key'],
    'reliability': ['problem_key'],
    'contest_problems': ['problem_key'],
    'aliases': ['alias_key', 'canonical_key'],
    'neighbors': ['src', 'dst'],
    'archive_links': ['problem_key'],
}
PLATFORM_COLUMN = {'contests': 'platform', 'concept_map': 'platform'}
LEVEL = {'Easy': 1.0, 'Medium': 2.0, 'Hard': 3.0}
STATEMENT_LIKE = ('statement', 'body', 'content', 'description', 'editorial', 'input_spec', 'output_spec')


def sha256(path):
    digest = hashlib.sha256()
    with open(path, 'rb') as handle:
        for block in iter(lambda: handle.read(1 << 20), b''):
            digest.update(block)
    return digest.hexdigest()


def tables(db):
    return [row[0] for row in db.execute("SELECT name FROM sqlite_master WHERE type='table'")]


def columns(db, table):
    return [row[1] for row in db.execute(f'PRAGMA table_info("{table}")')]


def statement_columns(db):
    return [f'{t}.{c}' for t in tables(db) for c in columns(db, t) if any(word in c.lower() for word in STATEMENT_LIKE)]


def counts(db):
    by_platform = dict(db.execute('SELECT platform, COUNT(*) FROM problems GROUP BY platform ORDER BY platform'))
    return {
        'problems': db.execute('SELECT COUNT(*) FROM problems').fetchone()[0],
        'by_platform': by_platform,
        'contests': db.execute('SELECT COUNT(*) FROM contests').fetchone()[0],
        'neighbors': db.execute('SELECT COUNT(*) FROM neighbors').fetchone()[0],
        'problem_concepts': db.execute('SELECT COUNT(*) FROM problem_concepts').fetchone()[0],
        'eligible': db.execute('SELECT COUNT(*) FROM problems WHERE eligible=1').fetchone()[0],
    }


def strip_local_paths(value):
    """Receipt values that are absolute local paths keep only the file name."""
    if isinstance(value, str) and (value.startswith('/') or (len(value) > 2 and value[1:3] == ':\\')):
        return Path(value).name
    if isinstance(value, dict):
        return {k: strip_local_paths(v) for k, v in value.items()}
    if isinstance(value, list):
        return [strip_local_paths(v) for v in value]
    return value


def load_leetcode(path):
    data = json.loads(Path(path).read_text(encoding='utf-8'))
    rows = data['problems']
    for row in rows:
        extra = set(row) - {'id', 'title', 'slug', 'difficulty', 'paid', 'category', 'tags'}
        if extra:
            raise ValueError(f'LeetCode metadata carries more than identity fields: {sorted(extra)}')
        if not row.get('slug') or row.get('difficulty') not in LEVEL:
            raise ValueError(f'incomplete LeetCode row: {row.get("id")}')
    return data


def insert_leetcode(db, data, version):
    """Rows rebuilt from public metadata; returns per-row concept coverage."""
    concept_map = {}
    for tag, concept, status in db.execute("SELECT native_tag, concept_id, evidence_status FROM concept_map WHERE platform='leetcode'"):
        concept_map.setdefault(tag, []).append((concept, status))
    provenance = 'github:noworneverev/leetcode-api@' + data['source_sha256'][:12]
    covered = 0
    for row in data['problems']:
        key = 'leetcode:' + row['slug']
        algorithmic = row.get('category') == 'Algorithms'
        reason = 'lc_premium' if row['paid'] else (None if algorithmic else 'lc_non_algorithmic_tag')
        record = (key, 'leetcode', row['title'], f"https://leetcode.com/problems/{row['slug']}/", None, None, 'lc_level', LEVEL[row['difficulty']],
                  None, None, 'premium' if row['paid'] else 'free', 0 if reason else 1, reason, 'active', version)
        row_hash = hashlib.sha256(json.dumps(record, ensure_ascii=False).encode()).hexdigest()
        db.execute('INSERT INTO problems VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)', record + (row_hash, provenance))
        db.execute("INSERT INTO reliability VALUES (?, 'reliable', 'en')", (key,))
        db.executemany('INSERT INTO problem_tags VALUES (?, ?)', [(key, tag) for tag in dict.fromkeys(row['tags'])])
        concepts = {(concept, status, 'tag:' + tag) for tag in row['tags'] for concept, status in concept_map.get(tag, [])}
        db.executemany('INSERT OR IGNORE INTO problem_concepts VALUES (?, ?, ?, ?)', [(key, c, s, v) for c, s, v in concepts])
        covered += bool(concepts) and not reason
    return covered


def derive(source, version, output, exclude, approved_by, approved_on, basis, now=None, leetcode=None):
    source, output = Path(source), Path(output)
    receipt = json.loads((source / 'receipt.json').read_text(encoding='utf-8'))
    source_db = source / f"{receipt['version']}.sqlite3"
    if sha256(source_db) != receipt['output_sha256']:
        raise ValueError('source catalog does not match its receipt')
    if output.exists():
        raise ValueError('output already exists')
    if not exclude:
        raise ValueError('name at least one excluded platform, or derive nothing')
    output.mkdir(parents=True)
    target = output / f'{version}.sqlite3'
    db = None
    try:
        shutil.copyfile(source_db, target)
        db = sqlite3.connect(target)
        found = statement_columns(db)
        if found:
            raise ValueError(f'statement-like columns present: {found}')
        present = set(tables(db))
        replacing = load_leetcode(leetcode) if leetcode else None
        if replacing and 'leetcode' not in exclude:
            raise ValueError('rebuilding LeetCode rows requires excluding the source ones')
        with db:
            for platform in exclude:
                prefix = f'{platform}:%'
                for table, keys in KEYED.items():
                    if table in present:
                        db.execute(f'DELETE FROM "{table}" WHERE ' + ' OR '.join(f'"{k}" LIKE ?' for k in keys), [prefix] * len(keys))
                for table, column in PLATFORM_COLUMN.items():
                    # The LeetCode tag -> concept map is ALDY's own reviewed crosswalk; keep it when rebuilding.
                    if table in present and not (replacing and platform == 'leetcode' and table == 'concept_map'):
                        db.execute(f'DELETE FROM "{table}" WHERE "{column}" = ?', [platform])
            left = db.execute('SELECT COUNT(*) FROM problems WHERE platform IN (%s)' % ','.join('?' * len(exclude)), list(exclude)).fetchone()[0]
            if left:
                raise ValueError('excluded platform rows remain')
            covered = insert_leetcode(db, replacing, version) if replacing else None
            summary = counts(db)
            if replacing:
                summary['leetcode_eligible_with_concept'] = covered
            built_at = (now or datetime.now(timezone.utc)).isoformat(timespec='seconds')
            if 'catalog_meta' in present:
                for key, value in {'version': version, 'parent_version': receipt['version'], 'built_at': built_at, 'counts': json.dumps(summary, sort_keys=True)}.items():
                    db.execute('INSERT OR REPLACE INTO catalog_meta(key, value) VALUES (?, ?)', (key, value))
        db.execute('VACUUM')
        db.close()
        derived = strip_local_paths({k: v for k, v in receipt.items() if k not in ('version', 'output', 'output_sha256', 'counts', 'distribution', 'built_at', 'parent_version')})
        derived.update({
            'version': version,
            'parent_version': receipt['version'],
            'built_at': built_at,
            'derived_from': {'version': receipt['version'], 'output_sha256': receipt['output_sha256'], 'excluded_platforms': sorted(exclude)},
            'sources': {'leetcode': {'url': 'https://github.com/noworneverev/leetcode-api', 'license': 'MIT', 'file': 'data/leetcode_questions.json',
                                     'sha256': replacing['source_sha256'], 'fetched_on': replacing['fetched_on'], 'fields': replacing['fields']}} if replacing else {},
            'counts': summary,
            'statement_fields_read': False,
            'output': target.name,
            'output_sha256': sha256(target),
            'distribution': {'desktop': 'approved', 'approved_by': approved_by, 'approved_on': approved_on, 'basis': basis,
                             'contains': 'problem identifiers, titles, official links, platform difficulty, contest metadata, ALDY concept labels; no statements'},
        })
        (output / 'receipt.json').write_text(json.dumps(derived, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
        return derived
    except Exception:
        # An open database keeps the directory from being deleted on Windows; close it first.
        if db is not None:
            db.close()
        shutil.rmtree(output, ignore_errors=True)
        raise


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument('--source', required=True, type=Path)
    parser.add_argument('--version', required=True)
    parser.add_argument('--output', required=True, type=Path)
    parser.add_argument('--exclude-platform', action='append', default=None, help='repeatable; default leetcode')
    parser.add_argument('--leetcode', type=Path, help='reduced noworneverev/leetcode-api metadata (identity fields only)')
    parser.add_argument('--approved-by', required=True)
    parser.add_argument('--approved-on', required=True)
    parser.add_argument('--basis', action='append', required=True, help='repeatable: the documents the decision rests on')
    args = parser.parse_args(argv)
    receipt = derive(args.source, args.version, args.output, args.exclude_platform or ['leetcode'], args.approved_by, args.approved_on, args.basis, leetcode=args.leetcode)
    print(json.dumps({'version': receipt['version'], 'counts': receipt['counts'], 'output_sha256': receipt['output_sha256']}, ensure_ascii=False))


if __name__ == '__main__':
    main()
