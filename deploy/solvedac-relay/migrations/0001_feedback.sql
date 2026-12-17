-- Recommendation feedback (docs/product.md R44). IF NOT EXISTS: the first deploy made these tables at run time.
CREATE TABLE IF NOT EXISTS participant(
  id TEXT PRIMARY KEY, secret_hash TEXT NOT NULL, created_day INTEGER NOT NULL, account TEXT NOT NULL) WITHOUT ROWID;
CREATE INDEX IF NOT EXISTS participant_account ON participant(account);
CREATE TABLE IF NOT EXISTS bundle(
  participant TEXT NOT NULL, period TEXT NOT NULL, bundle_id TEXT NOT NULL, received_day INTEGER NOT NULL,
  schema_version INTEGER NOT NULL, app_version TEXT NOT NULL, items INTEGER NOT NULL, payload TEXT NOT NULL,
  PRIMARY KEY(participant,period)) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS received(day INTEGER PRIMARY KEY, bundles INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS sender(
  day INTEGER NOT NULL, account TEXT NOT NULL, bundles INTEGER NOT NULL, PRIMARY KEY(day,account)) WITHOUT ROWID;
