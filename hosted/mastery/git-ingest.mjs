import {canonicalJson} from '../contest-history.mjs';
// Node-only Git ingester (design.md section 3, R2.2-R2.5). Runs local `git` only; no network.
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {guardRepository} from './git-safety.mjs';
import {identifier,timestamp} from '../core/events.mjs';
import {CONVENTION_VERSION,classify,frontMatterKey,keyFromPath,parseTrailers} from './git-convention.mjs';
import {markdownAttemptSignature,markdownBlobHash,parseMarkdownAttempt} from './markdown-attempt.mjs';
import {appendLedger,listEntries} from './side-ledger.mjs';
import {readLedger} from './ledger.mjs';
import {studyDay} from './study-record.mjs';
import {getPreferences,putPreferences} from '../core/store.mjs';
import {dailyPath,parseDailyLog} from './daily-log.mjs';
import {attachCatalog,loadCatalog} from './catalog.mjs';
import {fileURLToPath} from 'node:url';
import {join} from 'node:path';

const git = (cwd,args,{allowFail=false}={}) => {
  try { return execFileSync('git',[...guardRepository(cwd),'-C',cwd,...args],
    {encoding:'utf8',maxBuffer:256*1024*1024,stdio:['ignore','pipe','pipe']}); }
  catch (error) {
    if (error.code==='GIT_CONFIG_REFUSED') throw error;
    if (allowFail) return null; throw new Error(`git ${args[0]} failed: ${String(error.stderr ?? error.message).trim().split('\n')[0]}`); }
};
// merge-base exit 1 means non-ancestor; other failures are unavailable checks,
// never evidence of rewritten history and never grounds for advancing a watermark.
export function isGitAncestor(cwd,from,head,{run=execFileSync}={}) {
  try { run('git',['-C',cwd,'merge-base','--is-ancestor',from,head],{encoding:'utf8',stdio:['ignore','pipe','pipe']});return true; }
  catch(error) { if(error.status===1)return false;throw new Error('Git ancestry check unavailable; existing progress preserved ('+(Number.isInteger(error.status)?'exit '+error.status:error.code??'execution error')+')'); }
}
const utc = iso => timestamp(new Date(iso).toISOString().replace(/\.\d{3}Z$/,'Z'));
const hash = (...parts) => createHash('sha256').update(parts.join('\0')).digest('hex');

export async function registerRepository(db,learnerId,{repoId,path,branch='main',now=new Date()}) {
  identifier(learnerId); identifier(repoId);
  const existing=await db.prepare('SELECT * FROM git_repositories WHERE learner_id=? AND repo_id=?').bind(learnerId,repoId).first();
  if (existing) { if (existing.path_hint!==path || existing.branch!==branch) throw new Error('repository already registered with different path or branch'); return existing; }
  git(path,['rev-parse','--verify',`${branch}^{commit}`]);
  await db.batch([db.prepare('INSERT OR IGNORE INTO learners(learner_id) VALUES (?)').bind(learnerId),
    db.prepare('INSERT INTO git_repositories(learner_id,repo_id,branch,path_hint,convention_version,registered_at) VALUES (?,?,?,?,?,?)')
      .bind(learnerId,repoId,branch,path,CONVENTION_VERSION,utc(now.toISOString()))]);
  return db.prepare('SELECT * FROM git_repositories WHERE learner_id=? AND repo_id=?').bind(learnerId,repoId).first();
}

// Git's answer to a question; exit 1 is its "no", every other failure is an unavailable check. Never asks a remote.
function ask(cwd,args,input='') {
  try { return execFileSync('git',[...guardRepository(cwd),'-C',cwd,...args],
    {encoding:'utf8',input,maxBuffer:64*1024*1024,env:{...process.env,GIT_NO_LAZY_FETCH:'1'},stdio:['pipe','pipe','pipe']}).trim(); }
  catch (error) { if (error.status===1) return null; throw new Error(`Git check unavailable; existing progress preserved (git ${args[0]}, exit ${error.status ?? error.code})`); }
}
// Those of the commits that are in the folder, in the order given.
const held=(cwd,shas)=>shas.length ? ask(cwd,['cat-file','--batch-check=%(objectname) %(objecttype)'],shas.join('\n')+'\n').split('\n')
  .map(line=>line.split(' ')).filter(([,type])=>type==='commit').map(([sha])=>sha) : [];
/** Whether a commit is in a folder that can be read, on its branch or anywhere in it. */
export const holdsCommit=(cwd,sha,branch=null)=>held(cwd,[sha]).length>0 && (!branch || isGitAncestor(cwd,sha,branch));
/** A commit that was read can leave the branch: an amend, a rebase, a reset, a forced push fetched here. Reading then goes on from
 * the newest commit read before that is still in the folder, if it shares history with the branch; null when there is none. */
function readOn(cwd,read,head) {
  const from=held(cwd,read)[0],shared=from && ask(cwd,['merge-base',from,head]);
  return shared ? {from,shared} : null;
}
// Watermark rows of a repo, newest first. The log is append-only, so the order of writing decides, also within one second.
async function watermarks(db,learnerId,repoId) {
  return (await listEntries(db,'git_watermarks',learnerId)).filter(w=>w.payload.repo_id===repoId).reverse();
}
/** The last commit read from a repository, or null. */
export const lastRead=async(db,learnerId,repoId)=>(await watermarks(db,learnerId,repoId))[0]?.payload.last_processed_sha ?? null;

const sameStudy=(a,b)=>a.outcome===b.outcome && canonicalJson(a.study)===canonicalJson(b.study) && a.self_minutes===b.self_minutes
  && (a.self_seconds ?? null)===(b.self_seconds ?? null);
/** Reading a changed history again takes a day's row through every version it had. Only the net change is written: nothing when the
 * last version is the one on record, otherwise one correction of that record. */
function settle(observations,cameFrom,byId,replaced) {
  const passed=new Set(cameFrom.values());
  return observations.flatMap(entry=>{
    if (!entry.payload.study) return [entry];
    if (passed.has(entry.entry_id)) return [];
    let first=cameFrom.get(entry.entry_id);
    while (first!==undefined && !byId.has(first)) first=cameFrom.get(first);
    if (first===undefined) return [{...entry,supersedes:null}];
    return sameStudy(byId.get(first).payload,entry.payload) ? [] : [{...entry,supersedes:replaced.has(first)?null:first}];
  });
}

// Reads commits after the watermark, maps them to observations, and appends observations
// plus the new watermark in one transaction. Returns a report; never rescans silently.
export async function ingestRepository(db,learnerId,repoId,{now=new Date(),anchorSha=null,catalog=null,catalogRoot=fileURLToPath(new URL('../../private-learning/mastery/',import.meta.url)),solvedOnly=false}={}) {
  const repo=await db.prepare('SELECT * FROM git_repositories WHERE learner_id=? AND repo_id=?').bind(learnerId,repoId).first();
  if (!repo) throw new Error('unknown repository');
  const recordedAt=utc(now.toISOString());
  const ledger=await readLedger(db,learnerId);
  const marks=await watermarks(db,learnerId,repoId),mark=marks[0] ?? null;
  const getDailyCatalog=()=>{
    if(catalog)return catalog;
    const current=ledger.catalog_switches.at(-1);
    if(!current&&solvedOnly)return {version:'user-records-v1',problems:new Map(),aliases:new Map(),concepts:[]};
    if(!current)throw new Error('daily logs require an active catalog; run catalog use, then retry repo ingest');
    const version=current.payload.to_version;
    const info=attachCatalog(db.sqlite,join(catalogRoot,version,`${version}.sqlite3`));
    if(info.sha256!==current.payload.catalog_sha256)throw new Error('active catalog file differs from the logged switch');
    catalog=loadCatalog(db.sqlite);return catalog;
  };
  const watermarkEntry=(sha,status,observed,detail)=>({schema_version:1,entry_id:'wm-'+hash(repoId,recordedAt,sha ?? '',status,mark?.entry_id ?? '').slice(0,32),learner_id:learnerId,
    occurred_at:recordedAt,recorded_at:recordedAt,source:'git',supersedes:null,payload:{repo_id:repoId,branch:repo.branch,last_processed_sha:sha,status,observed,detail}});
  const head=git(repo.path_hint,['rev-parse',`${repo.branch}^{commit}`]).trim();
  let from=anchorSha ?? mark?.payload.last_processed_sha ?? null,note=anchorSha?'explicit anchor':null;
  if (from && (from!==head || anchorSha)) {
    if (!/^[0-9a-f]{40}$/.test(from)) from=git(repo.path_hint,['rev-parse',`${from}^{commit}`]).trim();
    if (!holdsCommit(repo.path_hint,from) || !isGitAncestor(repo.path_hint,from,head)) {
      // Every record names its commit, so those were read too.
      const records=(await listEntries(db,'git_observations',learnerId)).filter(g=>g.payload.repo_id===repoId).reverse();
      const read=[...marks.map(w=>w.payload.last_processed_sha).filter(Boolean),...records.map(g=>g.payload.sha)];
      const found=anchorSha?null:readOn(repo.path_hint,[...new Set(read)],head);
      if (!found) {
        // Another history altogether: stop, once in the log, and keep every record.
        if (mark?.payload.status!=='history_rewritten') await appendLedger(db,learnerId,{git_watermarks:[
          watermarkEntry(mark?.payload.last_processed_sha ?? null,'history_rewritten',0,`${repo.branch} shares no commit with ${from}`)]});
        return {repo_id:repoId,status:'history_rewritten',observed:0,head,message:'re-anchor explicitly with --anchor <sha>'};
      }
      note=`history changed after ${from}: read on from ${found.shared}`;from=found.from;
    }
    if (note && (from===head || isGitAncestor(repo.path_hint,head,from))) {
      await appendLedger(db,learnerId,{git_watermarks:[watermarkEntry(head,'anchored',0,note)]});
      return {repo_id:repoId,status:'anchored',observed:0};
    }
  }
  if (from===head) return {repo_id:repoId,status:'up_to_date',observed:0};
  const range=from ? `${from}..${head}` : head;
  const commits=git(repo.path_hint,['log','--reverse','--topo-order',`--format=%H%x1f%P%x1f%aI%x1f%(trailers:unfold,only)%x1e`,range])
    .split('\x1e').map(s=>s.replace(/^\n/,'')).filter(s=>s.trim()).map(s=>{ const [sha,parents,authored,trailerBlock]=s.split('\x1f'); return {sha,parents:parents.trim().split(' ').filter(Boolean),authored,trailerBlock}; });
  // Problems already on record, from any folder: later edits without trailers are not new attempts.
  const seenUntrailered=new Set(ledger.git_observations.map(o=>o.payload.problem_key));
  const priorMarkdown=new Map();
  const allGitRows=await listEntries(db,'git_observations',learnerId),replaced=new Set(allGitRows.map(g=>g.supersedes).filter(Boolean));
  // Study records in use, one per problem and day. A row for the same day corrects the record; another day is another try.
  const studyRows=ledger.git_observations.filter(g=>g.payload.study||g.payload.trailers?.daily_date);
  const priorRecord=(key,study,date)=>{
    const of=studyRows.filter(g=>g.payload.problem_key===key),s=g=>g.payload.study;
    return of.find(g=>s(g)&&s(g).record_date===study.record_date)??of.find(g=>s(g)&&studyDay(s(g))===studyDay(study))
      ??of.find(g=>!s(g)&&g.payload.trailers.daily_date===date)??null;
  };
  const byId=new Map(allGitRows.map(g=>[g.entry_id,g])),cameFrom=new Map(),fileFlags=new Map();
  // Reading again: history changed, or commits that had left the branch are back. What was read before stays one record (settle, gone).
  const recorded=new Set(allGitRows.filter(g=>g.payload.repo_id===repoId).map(g=>g.payload.sha)),again=Boolean(note) || commits.some(c=>recorded.has(c.sha));
  // A commit can be read again after other words were read for it: the mark this reading starts from makes the id its own.
  const freshId=(...parts)=>{ const id='git-'+hash(...parts).slice(0,40);return byId.has(id) ? 'git-'+hash(...parts,mark?.entry_id ?? '').slice(0,40) : id; };
  // Records made from a commit itself, not from a row or a file's own details. Git keeps a commit's own date through an amend, a
  // rebase and a clone, so the same problem, date and words are the same solve; a second try has a date of its own. A solve
  // committed again with a new date keeps the day it was recorded for and notes the new date (commit_date).
  const ofCommit=g=>!g.payload.study && !g.payload.trailers?.markdown_attempt,active=ledger.git_observations.filter(ofCommit);
  const words=p=>[p.outcome,p.hints,p.self_minutes,p.activity_type,p.transfer_from].join(),solve=(p,date)=>[p.problem_key,date,words(p)].join('\0');
  const dates=g=>[g.occurred_at,g.payload.trailers?.commit_date].filter(Boolean);
  const readCommits=new Set(active.map(g=>`${g.payload.sha}\0${g.payload.problem_key}`)),readSolves=new Set(active.flatMap(g=>dates(g).map(d=>solve(g.payload,d))));
  // gone: records whose commit is not on the branch, now or since an earlier reading, each waiting for the commit it became. The
  // first reading of a folder looks at the records of the others too: it may be the same repository in a new place.
  const candidates=active.filter(g=>g.payload.repo_id===repoId || !mark),branch=new Set(candidates.length?git(repo.path_hint,['rev-list',head]).split('\n'):[]);
  const gone=candidates.filter(g=>!branch.has(g.payload.sha));
  const content=(sha,path)=>path && git(repo.path_hint,['rev-parse','--verify','-q',`${sha}:${path}`],{allowFail:true});
  const day=iso=>new Date(Date.parse(iso)+9*3600000).toISOString().slice(0,10);
  const elsewhere=new Set(); // attempts read from another folder: the same words there are the same attempt (a new clone)
  for (const row of allGitRows) {
    const token=row.payload.trailers?.markdown_attempt, signature=row.payload.trailers?.markdown_semantic;
    if (!token || !signature) continue;
    if (row.payload.repo_id===repoId) priorMarkdown.set(`${row.payload.problem_key}\0${token}`,signature);
    else elsewhere.add(`${row.payload.problem_key}\0${token}\0${signature}`);
  }
  const reviewTargets=new Map();
  const observations=[], unclassified=[], flagsByCommit={};
  for (const c of commits) {
    const {trailers,problems,unknown}=parseTrailers(c.trailerBlock);
    let keys=[], paths={}, markdownByKey=new Map(), invalidMarkdown=new Set();
    if (c.parents.length<=1) {
      const changed=git(repo.path_hint,['diff-tree','-r','--root','--no-commit-id','--name-status','--no-renames',c.sha]).split('\n').filter(Boolean)
        .map(line=>line.split('\t')).filter(([status,path])=>{ if (status==='D') fileFlags.delete(path); return status!=='D'; }).map(([,path])=>path);
      for (const path of changed) {
        const isMarkdown=/\.(md|mdx)$/i.test(path);
        if (!isMarkdown) { const key=keyFromPath(path); if (key && !paths[key]) paths[key]=path; continue; }
        const parts=path.toLowerCase().split('/');
        const pathKey=keyFromPath(path);
        if (parts.some(x=>['template','templates','example','examples'].includes(x)) || /(?:^|[-_.])template(?:[-_.]|$)/i.test(parts.at(-1)) || (!pathKey && /^(?:readme|index|notes?)(?:\.|$)/i.test(parts.at(-1)))) continue;
        const blob=git(repo.path_hint,['show','--no-textconv',`${c.sha}:${path}`],{allowFail:true});
        if (blob===null) continue;
        if(dailyPath(path)) {
          const parsed=parseDailyLog(path,blob,getDailyCatalog(),{solvedOnly});
          fileFlags.set(path,{sha:c.sha,flags:parsed.flags.map(flag=>`${path}:${flag}`)}); // the last version of the file speaks
          for(const target of parsed.review_targets)reviewTargets.set(`${target.problem_key}\0${target.date}`,target);
          for(const row of parsed.rows) {
            const md=row.metadata,key=md.problem_key,semantic=markdownAttemptSignature(md),token=`${key}\0${md.attempt}`;
            let supersedes=null,replacing=null;
            if(md.study){
              const last=replacing=priorRecord(key,md.study,row.date),p=last?.payload;
              if(p&&sameStudy(p,md))continue;
              if(last)studyRows.splice(studyRows.indexOf(last),1);
              supersedes=last&&!replaced.has(last.entry_id)?last.entry_id:null;
            }
            const prior=priorMarkdown.get(token);
            if(!md.study&&prior!==undefined){
              // Binary success carries less evidence than legacy O. Preserve the original
              // independent attempt when only its presentation was migrated to 1.
              const legacySuccess=md.outcome==='reported_completion'?markdownAttemptSignature({...md,outcome:'independent',hints:false}):null;
              const normalizedMinutes=md.self_seconds!=null&&md.self_seconds%60===0?markdownAttemptSignature({...md,self_seconds:null,self_minutes:md.self_seconds/60}):null;
              const normalizedSeconds=md.self_minutes!=null?markdownAttemptSignature({...md,self_minutes:null,self_seconds:md.self_minutes*60}):null;
              if(prior!==semantic && prior!==legacySuccess && prior!==normalizedMinutes && prior!==normalizedSeconds)(flagsByCommit[c.sha]??=[]).push('markdown_attempt_conflict:'+key);
              continue;
            }
            priorMarkdown.set(token,semantic);
            if(!md.study&&elsewhere.has(`${token}\0${semantic}`))continue;
            const observedAt=utc(new Date(Math.min(Date.parse(`${row.date}T00:00:00+09:00`),now.getTime())).toISOString());
            const provenance={markdown_source:path.length<=500?path:`path_sha256:${hash(path)}`,markdown_sha256:markdownBlobHash(blob),markdown_attempt:md.attempt,markdown_semantic:semantic,
              daily_date:row.date,daily_line:String(row.line),daily_row:row.raw.length<=500?row.raw:`row_sha256:${hash(row.raw)}`,daily_catalog_version:catalog?.version??'user-records-v1'};
            const studyId=md.study?freshId(repoId,key,md.attempt,c.sha,path):'git-'+hash(repoId,key,md.attempt).slice(0,40);
            const entry={schema_version:1,entry_id:studyId,learner_id:learnerId,occurred_at:observedAt,recorded_at:recordedAt,source:'git',supersedes,
              payload:{...(md.study?{study:md.study}:{}),repo_id:repoId,sha:c.sha,path,problem_key:key,outcome:md.outcome,hints:md.hints,self_minutes:md.self_minutes,...(md.self_seconds!=null?{self_seconds:md.self_seconds}:{}),activity_type:'practice',transfer_from:null,trailers:provenance}};
            observations.push(entry);if(md.study){if(replacing)cameFrom.set(studyId,replacing.entry_id);studyRows.push(entry);}
          }
          continue;
        }
        const parsed=parseMarkdownAttempt(blob,{inferredProblem:pathKey});
        if (parsed.marked) {
          const inferred=pathKey ?? frontMatterKey(path,blob);
          if (parsed.error) { const invalidKey=parsed.problem_key ?? inferred; if (invalidKey) invalidMarkdown.add(invalidKey); continue; }
          if (pathKey && parsed.metadata.problem_key!==pathKey) { invalidMarkdown.add(pathKey); invalidMarkdown.add(parsed.metadata.problem_key); continue; }
          const list=markdownByKey.get(parsed.metadata.problem_key) ?? [];
          list.push({path,blob,metadata:parsed.metadata}); markdownByKey.set(parsed.metadata.problem_key,list);
          continue;
        }
        const key=pathKey ?? frontMatterKey(path,blob);
        if (key && !paths[key]) paths[key]=path;
      }
    }
    if (problems.length) keys=problems.filter(k=>/^(leetcode|atcoder|codeforces|baekjoon):[A-Za-z0-9][A-Za-z0-9_.-]*$/.test(k));
    else keys=[...new Set([...Object.keys(paths),...markdownByKey.keys(),...invalidMarkdown])];
    for (const key of keys) if (!paths[key]) paths[key]=markdownByKey.get(key)?.[0]?.path ?? null;
    if (!keys.length) { if (problems.length || Object.keys(trailers).length) unclassified.push(c.sha); continue; }
    const result=classify(trailers);
    const flags=[...result.flags.filter(f=>f!=='no_outcome_trailer'),...unknown.map(u=>'unknown_trailer:'+u)];
    if (problems.length && keys.length!==problems.length) flags.push('invalid_problem_trailer');
    const hasAttemptTrailer=trailers.outcome!==undefined || trailers.hints!==undefined;
    const hasOtherTrailer=trailers.minutes!==undefined || trailers.activity!==undefined || trailers['transfer-from']!==undefined;
    const hasMetadata=hasAttemptTrailer || hasOtherTrailer || problems.length>0;
    const occurredAt=utc(new Date(Math.min(Date.parse(c.authored),now.getTime())).toISOString());
    for (const key of keys) {
      if (invalidMarkdown.has(key)) { (flagsByCommit[c.sha]??=[]).push('invalid_markdown_metadata:'+key); continue; }
      const files=markdownByKey.get(key) ?? [];
      if (problems.length && !problems.includes(key)) continue;
      const byToken=new Map();
      for (const file of files) {
        const list=byToken.get(file.metadata.attempt) ?? [];
        list.push(file); byToken.set(file.metadata.attempt,list);
      }
      const candidates=[];
      for (const [token,group] of byToken) {
        const signatures=new Set(group.map(f=>markdownAttemptSignature(f.metadata)));
        if (signatures.size>1) { (flagsByCommit[c.sha]??=[]).push('conflicting_markdown_metadata:'+key); candidates.length=0; break; }
        candidates.push(group[0]);
      }
      if (files.length && !candidates.length) continue;
      if (!files.length) candidates.push({metadata:null,blob:null});
      if (!files.length && !hasMetadata) { if (seenUntrailered.has(key)) continue; seenUntrailered.add(key); }
      for (const file of candidates) {
        const md=file.metadata;
        let outcome=result.outcome, hints=result.hints;
        if (md && !hasAttemptTrailer) { outcome=md.outcome; hints=md.hints; }
        const minutes=trailers.minutes!==undefined ? result.self_minutes : md?.self_minutes ?? result.self_minutes;
        let activity=trailers.activity!==undefined ? result.activity_type : md?.activity_type ?? result.activity_type;
        let transfer=trailers.activity!==undefined || trailers['transfer-from']!==undefined ? result.transfer_from : md?.transfer_from ?? result.transfer_from;
        if (transfer===key) { activity=null; transfer=null; }
        const semantic=md?JSON.stringify([key,outcome,hints,minutes,activity,transfer]):null;
        const source=file.path ?? paths[key] ?? '';
        const provenance=md?{markdown_source:source.length<=500?source:`path_sha256:${hash(source)}`,markdown_sha256:markdownBlobHash(file.blob),markdown_attempt:md.attempt,
          markdown_semantic:semantic}:{};
        const entryId=md ? 'git-'+hash(repoId,key,md.attempt).slice(0,40) : freshId(repoId,c.sha,key);
        let supersedes=null,solvedAt=occurredAt;
        if (!md) {
          if (readCommits.has(`${c.sha}\0${key}`)) continue;
          const now={problem_key:key,outcome,hints,self_minutes:minutes,activity_type:activity,transfer_from:transfer},mine=gone.filter(g=>g.payload.problem_key===key);
          const sameDate=g=>dates(g).includes(occurredAt),sameWords=g=>words(g.payload)===words(now);
          // Written again with a new date (a reset and a new commit): about the same file content, or the same words on the same day.
          const file=mine.length?content(c.sha,paths[key]):null,sameFile=g=>file && content(g.payload.sha,g.payload.path)===file;
          const old=mine.find(g=>sameDate(g) && sameWords(g)) ?? mine.find(sameDate) ?? mine.find(g=>sameWords(g) && sameFile(g))
            ?? mine.find(sameFile) ?? mine.find(g=>sameWords(g) && dates(g).some(d=>day(d)===day(occurredAt)));
          const known=readSolves.has(solve(now,occurredAt));readSolves.add(solve(now,occurredAt));
          if (old) gone.splice(gone.indexOf(old),1);
          if (old ? sameDate(old) && sameWords(old) : known) continue;
          if (old) { supersedes=old.entry_id;solvedAt=old.occurred_at;if (solvedAt!==occurredAt) provenance.commit_date=occurredAt; }
        }
        if (md) {
          const attemptKey=`${key}\0${md.attempt}`, prior=priorMarkdown.get(attemptKey);
          if (prior!==undefined) {
            if (prior!==semantic) (flagsByCommit[c.sha]??=[]).push('markdown_attempt_conflict:'+key);
            continue;
          }
          priorMarkdown.set(attemptKey,semantic);
          if (elsewhere.has(`${attemptKey}\0${semantic}`)) continue;
        }
        observations.push({schema_version:1,entry_id:entryId,learner_id:learnerId,occurred_at:solvedAt,recorded_at:recordedAt,source:'git',supersedes,
          payload:{repo_id:repoId,sha:c.sha,path:file.path ?? paths[key] ?? null,problem_key:key,outcome,hints,self_minutes:minutes,
            activity_type:activity,transfer_from:transfer,
            trailers:Object.fromEntries(Object.entries({...trailers,...(problems.length?{problem:problems.join(', ')}:{}),...provenance}).map(([k,v])=>[k,String(v)]))}});
      }
    }
    if (flags.length) flagsByCommit[c.sha]=[...(flagsByCommit[c.sha]??[]),...flags];
  }
  // Save selections before the watermark: retries are idempotent if ledger append fails.
  if(reviewTargets.size){
    const preferences=await getPreferences(db,learnerId);
    const targets=new Map((preferences.review_targets ?? []).map(t=>[`${t.problem_key}\0${t.date}`,t]));
    for(const [key,target] of reviewTargets)targets.set(key,target);
    await putPreferences(db,learnerId,{review_targets:[...targets.values()]});
  }
  for (const {sha,flags} of fileFlags.values()) if (flags.length) flagsByCommit[sha]=[...flags,...(flagsByCommit[sha] ?? [])];
  const written=again?settle(observations,cameFrom,byId,replaced):observations;
  const detail=[note,unclassified.length?`unclassified commits: ${unclassified.length}`:null].filter(Boolean).join('; ') || null;
  const added=await appendLedger(db,learnerId,{git_observations:written,git_watermarks:[watermarkEntry(head,'ok',written.length,detail)]});
  return {repo_id:repoId,status:'ok',...(note?{note}:{}),from,to:head,commits:commits.length,observed:added.git_observations,unclassified,flags:flagsByCommit};
}
