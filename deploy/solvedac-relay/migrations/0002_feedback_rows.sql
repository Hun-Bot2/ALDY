-- Feedback bundles, one line per recommended problem (docs/product.md R44, bundle version 2).
-- Views only. The rows stay inside bundle.payload, so withdrawal, forget-feedback and the two-year limit cover them without
-- another DELETE, and a bundle still writes 6-7 rows (a table of its own would write 600 more, past D1's free 100,000 a day).
CREATE VIEW IF NOT EXISTS feedback_row AS
  SELECT b.participant, b.period, b.schema_version, b.app_version, i.key AS line,
    json_extract(i.value,'$.date') AS date, json_extract(i.value,'$.problem') AS problem, json_extract(i.value,'$.platform') AS platform,
    json_extract(i.value,'$.slot') AS slot, json_extract(i.value,'$.step') AS step, json_extract(i.value,'$.rank') AS rank,
    json_extract(i.value,'$.difficulty') AS difficulty, json_extract(i.value,'$.p_mean') AS p_mean, json_extract(i.value,'$.engine') AS engine,
    json_extract(i.value,'$.level.mean') AS level, json_extract(i.value,'$.level.sd') AS level_sd,
    json_extract(i.value,'$.level.records') AS level_records, json_extract(i.value,'$.level.start') AS level_start,
    json_extract(i.value,'$.feedback.verdict') AS verdict, json_extract(i.value,'$.feedback.reason') AS reason,
    -- Passed over as too hard (R54). Not a result: a solve or a miss can still follow it.
    json_extract(i.value,'$.skipped.after_days') AS skipped_after_days, json_extract(i.value,'$.skipped.minutes') AS skipped_minutes,
    -- Version 1 knew only solves: a problem without one is "no result", never "not solved".
    CASE WHEN b.schema_version=1 THEN CASE WHEN json_extract(i.value,'$.outcome.solved_on') IS NULL THEN NULL ELSE 'solved' END
      ELSE json_extract(i.value,'$.outcome.result') END AS result,
    COALESCE(json_extract(i.value,'$.outcome.on'),json_extract(i.value,'$.outcome.solved_on')) AS result_on,
    json_extract(i.value,'$.outcome.after_days') AS after_days, json_extract(i.value,'$.outcome.help') AS help,
    json_extract(i.value,'$.outcome.minutes') AS minutes, json_extract(i.value,'$.outcome.time_source') AS time_source,
    json_extract(i.value,'$.outcome.solved_after_days') AS solved_after_days
  FROM bundle b, json_each(b.payload) i;
-- What the Baekjoon engine is checked on: a new problem, its solved.ac level, the level the engine gave the learner before
-- the result, and the result. alone: 1 solved alone, 0 helped or not solved, NULL when help was not marked (R36).
-- A problem that was only skipped has no result and stays out; skipped_after_days marks a result that followed a skip.
CREATE VIEW IF NOT EXISTS baekjoon_result AS
  SELECT participant, period, date, problem, engine, CAST(difficulty AS INTEGER) AS problem_level, level, level_sd, level_records, level_start, result, minutes,
    time_source, after_days, solved_after_days, skipped_after_days, CASE WHEN result='not_solved' OR help='helped' THEN 0 WHEN help='self' THEN 1 END AS alone
  FROM feedback_row WHERE schema_version>=2 AND platform='baekjoon' AND slot='new' AND level IS NOT NULL AND result IS NOT NULL;
