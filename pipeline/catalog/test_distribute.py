import hashlib
import json
import sqlite3
from contextlib import closing
import tempfile
import unittest
from datetime import datetime, timezone
from pathlib import Path

from pipeline.catalog.distribute import derive

SCHEMA = """
CREATE TABLE catalog_meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE problems (problem_key TEXT PRIMARY KEY, platform TEXT, title TEXT, url TEXT, contest_id TEXT, contest_start TEXT,
  difficulty_kind TEXT, difficulty_value REAL, atc_discrimination REAL, atc_experimental INTEGER, access TEXT, eligible INTEGER,
  exclusion_reason TEXT, status TEXT, first_seen_version TEXT, row_hash TEXT, provenance TEXT);
CREATE TABLE reliability (problem_key TEXT PRIMARY KEY, tier TEXT, language_class TEXT);
CREATE TABLE problem_concepts (problem_key TEXT, concept_id TEXT, evidence_status TEXT, via TEXT, PRIMARY KEY (problem_key, concept_id, via));
CREATE TABLE problem_tags (problem_key TEXT, native_tag TEXT);
CREATE TABLE neighbors (src TEXT, dst TEXT, channel TEXT, rank INTEGER, score REAL);
CREATE TABLE contests (contest_id TEXT, platform TEXT, title TEXT);
CREATE TABLE concept_map (platform TEXT, native_tag TEXT, concept_id TEXT, evidence_status TEXT);
"""


def build(directory, extra_sql=''):
    directory.mkdir()
    db_path = directory / 'catalog-v4.sqlite3'
    db = sqlite3.connect(db_path)
    db.executescript(SCHEMA + extra_sql)
    db.executemany("INSERT INTO problems (problem_key, platform, title, url, eligible) VALUES (?,?,?,?,1)", [
        ('codeforces:1A', 'codeforces', 'Theatre Square', 'https://codeforces.com/problemset/problem/1/A'),
        ('atcoder:abc001_a', 'atcoder', 'A', 'https://atcoder.jp/contests/abc001/tasks/abc001_a'),
        ('leetcode:two-sum', 'leetcode', 'Two Sum', 'https://leetcode.com/problems/two-sum/'),
    ])
    db.executemany("INSERT INTO problem_concepts VALUES (?,?,'ai_reviewed','tag')", [('codeforces:1A', 'math'), ('leetcode:two-sum', 'arrays-hashing')])
    db.executemany('INSERT INTO problem_tags VALUES (?,?)', [('leetcode:two-sum', 'hash-table')])
    db.executemany('INSERT INTO neighbors VALUES (?,?,?,?,?)', [
        ('codeforces:1A', 'atcoder:abc001_a', 'title_v2', 1, .5), ('codeforces:1A', 'leetcode:two-sum', 'title_v2', 2, .4), ('leetcode:two-sum', 'codeforces:1A', 'title_v2', 1, .4)])
    db.executemany('INSERT INTO contests VALUES (?,?,?)', [('1', 'codeforces', 'Round 1'), ('lc-weekly-1', 'leetcode', 'Weekly 1')])
    db.executemany("INSERT INTO concept_map VALUES (?,?,?,'ai_reviewed')", [('leetcode', 'Hash Table', 'arrays-hashing'), ('codeforces', 'math', 'math')])
    db.execute("INSERT INTO catalog_meta VALUES ('version', 'catalog-v4')")
    db.commit()
    db.close()
    receipt = {'version': 'catalog-v4', 'output': db_path.name, 'output_sha256': hashlib.sha256(db_path.read_bytes()).hexdigest(),
               'concept_map': '/Users/someone/private/concept-map.v1.json', 'statement_fields_read': False, 'distribution': None}
    (directory / 'receipt.json').write_text(json.dumps(receipt))
    return directory


class DistributeTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.root = Path(self.tmp.name)

    def tearDown(self):
        self.tmp.cleanup()

    def derive(self, source, **kw):
        return derive(source, 'aldy-cfatbjlc-v1', self.root / 'out', kw.get('exclude', ['leetcode']), 'owner', '2026-12-12', ['docs/legal/distribution.md'],
                      now=datetime(2026, 12, 12, tzinfo=timezone.utc), leetcode=kw.get('leetcode'))

    def metadata(self, problems):
        path = self.root / 'lc.json'
        path.write_text(json.dumps({'source_sha256': 'a' * 64, 'fetched_on': '2026-12-12', 'fields': ['id', 'title', 'slug', 'difficulty', 'paid', 'category', 'tags'],
                                    'problems': problems}))
        return path

    def test_drops_every_excluded_platform_row_and_approves_the_result(self):
        receipt = self.derive(build(self.root / 'v4'))
        with closing(sqlite3.connect(self.root / 'out' / 'aldy-cfatbjlc-v1.sqlite3')) as db:
            everything = ' '.join(str(row) for table in ('problems', 'problem_concepts', 'problem_tags', 'neighbors', 'contests', 'concept_map')
                                  for row in db.execute(f'SELECT * FROM {table}'))
            self.assertNotIn('leetcode', everything)
            self.assertEqual(db.execute('SELECT COUNT(*) FROM neighbors').fetchone()[0], 1)
            self.assertEqual(dict(db.execute('SELECT key, value FROM catalog_meta'))['version'], 'aldy-cfatbjlc-v1')
            self.assertEqual(receipt['counts']['by_platform'], {'atcoder': 1, 'codeforces': 1})
            self.assertEqual(receipt['distribution']['desktop'], 'approved')
            self.assertEqual(receipt['output_sha256'], hashlib.sha256((self.root / 'out' / 'aldy-cfatbjlc-v1.sqlite3').read_bytes()).hexdigest())
            self.assertEqual(receipt['derived_from']['excluded_platforms'], ['leetcode'])

    def test_rebuilds_leetcode_rows_from_public_metadata(self):
        rows = [{'id': '1', 'title': 'Two Sum', 'slug': 'two-sum', 'difficulty': 'Easy', 'paid': False, 'category': 'Algorithms', 'tags': ['Array', 'Hash Table']},
                {'id': '2', 'title': 'Locked', 'slug': 'locked', 'difficulty': 'Hard', 'paid': True, 'category': 'Algorithms', 'tags': ['Hash Table']},
                {'id': '3', 'title': 'Big Countries', 'slug': 'big-countries', 'difficulty': 'Easy', 'paid': False, 'category': 'Database', 'tags': ['Database']}]
        receipt = self.derive(build(self.root / 'v4'), leetcode=self.metadata(rows))
        with closing(sqlite3.connect(self.root / 'out' / 'aldy-cfatbjlc-v1.sqlite3')) as db:
            lc = {k: (e, r, a) for k, e, r, a in db.execute("SELECT problem_key, eligible, exclusion_reason, access FROM problems WHERE platform='leetcode'")}
            self.assertEqual(lc, {'leetcode:two-sum': (1, None, 'free'), 'leetcode:locked': (0, 'lc_premium', 'premium'),
                                  'leetcode:big-countries': (0, 'lc_non_algorithmic_tag', 'free')})
            self.assertEqual(db.execute("SELECT concept_id, via FROM problem_concepts WHERE problem_key='leetcode:two-sum'").fetchall(), [('arrays-hashing', 'tag:Hash Table')])
            self.assertEqual(db.execute("SELECT COUNT(*) FROM neighbors WHERE src LIKE 'leetcode:%' OR dst LIKE 'leetcode:%'").fetchone()[0], 0, 'old title neighbours go')
            self.assertEqual(db.execute("SELECT COUNT(*) FROM concept_map WHERE platform='leetcode'").fetchone()[0], 1, 'the reviewed crosswalk stays')
            self.assertEqual(receipt['counts']['leetcode_eligible_with_concept'], 1)
            self.assertEqual(receipt['sources']['leetcode']['license'], 'MIT')

    def test_refuses_leetcode_metadata_with_statement_fields(self):
        rows = [{'id': '1', 'title': 'Two Sum', 'slug': 'two-sum', 'difficulty': 'Easy', 'paid': False, 'category': 'Algorithms', 'tags': [], 'content': '<p>...'}]
        with self.assertRaisesRegex(ValueError, 'more than identity fields'):
            self.derive(build(self.root / 'v4'), leetcode=self.metadata(rows))
        self.assertFalse((self.root / 'out').exists())

    def test_receipt_carries_no_local_paths(self):
        receipt = self.derive(build(self.root / 'v4'))
        self.assertEqual(receipt['concept_map'], 'concept-map.v1.json')
        self.assertNotIn('/Users/', json.dumps(receipt))

    def test_refuses_a_catalog_with_statement_columns_and_leaves_no_output(self):
        source = build(self.root / 'v4', 'CREATE TABLE problem_text (problem_key TEXT, statement TEXT);')
        with self.assertRaisesRegex(ValueError, 'statement-like'):
            self.derive(source)
        self.assertFalse((self.root / 'out').exists())

    def test_refuses_a_source_that_does_not_match_its_receipt(self):
        source = build(self.root / 'v4')
        with closing(sqlite3.connect(source / 'catalog-v4.sqlite3')) as db, db:
            db.execute("INSERT INTO problems (problem_key, platform, title, url, eligible) VALUES ('codeforces:2A','codeforces','x','u',1)")
        with self.assertRaisesRegex(ValueError, 'does not match'):
            self.derive(source)


if __name__ == '__main__':
    unittest.main()
