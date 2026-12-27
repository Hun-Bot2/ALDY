// Recommendation feedback that learners chose to send (docs/product.md R24, R44). Stored in D1, one row per participant and
// month, so a month sent again replaces the earlier copy. The participant is a random id made on the learner's computer.
// An account is checked once, when the participant is made (worker.mjs), and kept as 'github:<number>' or
// 'solvedac:<number>' (no handle; the two services number accounts separately, hence the prefix). After that the
// participant's own secret is enough, so no sign-in token travels with a bundle. Today's count uses a keyed hash.
// Withdrawal deletes every row, the account with it. Tables: migrations/.
import {checkBundle,checkWithdrawal,CONTRIBUTION_LIMITS} from '../../hosted/core/contribution.mjs';

const ACCOUNT=/^(github|solvedac):\d{1,20}$/;
const dayOf=now=>Math.floor(now/864e5);
async function hash(text) {
  const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(text));
  return Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,'0')).join('');
}
/** Same secret, or a participant not seen before. A wrong secret cannot add to or delete someone else's rows. */
async function owner(db,body) {
  const row=await db.prepare('SELECT secret_hash,account FROM participant WHERE id=?').bind(body.participant).first();
  if (!row) return {is:'new'};
  return row.secret_hash===await hash(body.secret) ? {is:'same',account:row.account} : {is:'other'};
}

const NOT_YOURS={status:403,body:{error:{code:'NOT_YOURS',message:'participant id belongs to another secret'}}};

/** Makes a participant for an account the worker has just checked ('github:42'). Asking again changes nothing: the first
 *  account stays. */
export async function bind(db,body,{who,keyOf,now=Date.now()}={}) {
  if (!ACCOUNT.test(who ?? '')) throw new Error('account required');
  const owned=await owner(db,body);
  if (owned.is==='other') return NOT_YOURS;
  if (owned.is==='same') return {status:200,body:{ok:true,service:owned.account.split(':')[0]}};
  // Leaving deletes the participant but not this count, so switching off and on again is limited too.
  const today=dayOf(now),key=await keyOf('bind:'+who);
  const times=(await db.prepare('SELECT bundles FROM sender WHERE day=? AND account=?').bind(today,key).first())?.bundles ?? 0;
  if (times>=CONTRIBUTION_LIMITS.bindsPerDay) return {status:429,body:{error:{code:'ACCOUNT_FULL',message:'try again tomorrow'}}};
  // Counted and added in one statement, so requests at the same moment cannot pass the cap or collide.
  const [added]=await db.batch([db.prepare(`INSERT INTO participant(id,secret_hash,created_day,account) SELECT ?,?,?,?
    WHERE (SELECT COUNT(*) FROM participant WHERE account=?)<? ON CONFLICT(id) DO NOTHING`)
    .bind(body.participant,await hash(body.secret),today,who,who,CONTRIBUTION_LIMITS.participantsPerAccount),
    db.prepare('INSERT INTO sender(day,account,bundles) VALUES(?,?,1) ON CONFLICT(day,account) DO UPDATE SET bundles=bundles+1').bind(today,key)]);
  if (!added.meta?.changes) {
    const again=await owner(db,body);
    if (again.is==='other') return NOT_YOURS;
    if (again.is==='new') return {status:429,body:{error:{code:'ACCOUNT_FULL',message:'too many participants for one account'}}};
  }
  return {status:200,body:{ok:true,service:who.split(':')[0]}};
}

/** `keyOf` turns the participant's account into the keyed hash used for today's count. */
export async function contribute(db,body,{keyOf,now=Date.now()}={}) {
  const problem=checkBundle(body);
  if (problem) return {status:400,body:{error:{code:'INVALID_BUNDLE',message:problem}}};
  // Only a finished month (Asia/Seoul), whatever the sending computer's clock says.
  if (body.period>=new Date(now+9*36e5).toISOString().slice(0,7)) return {status:400,body:{error:{code:'INVALID_BUNDLE',message:'month not over'}}};
  const today=dayOf(now),owned=await owner(db,body);
  if (owned.is==='other') return NOT_YOURS;
  if (owned.is==='new') return {status:401,body:{error:{code:'SIGN_IN_REQUIRED',message:'check an account first'}}};
  const account=await keyOf(owned.account);
  const received=(await db.prepare('SELECT bundles FROM received WHERE day=?').bind(today).first())?.bundles ?? 0;
  if (received>=CONTRIBUTION_LIMITS.bundlesPerDay) return {status:429,body:{error:{code:'CONTRIBUTIONS_FULL',message:'try again tomorrow'}}};
  const mine=(await db.prepare('SELECT bundles FROM sender WHERE day=? AND account=?').bind(today,account).first())?.bundles ?? 0;
  if (mine>=CONTRIBUTION_LIMITS.perAccountDay) return {status:429,body:{error:{code:'ACCOUNT_FULL',message:'try again tomorrow'}}};
  const payload=JSON.stringify(body.items);
  const statements=[
    // Only while the participant exists: one who withdrew a moment ago leaves nothing behind.
    db.prepare(`INSERT INTO bundle(participant,period,bundle_id,received_day,schema_version,app_version,items,payload)
      SELECT ?,?,?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM participant WHERE id=?)
      ON CONFLICT(participant,period) DO UPDATE SET bundle_id=excluded.bundle_id,received_day=excluded.received_day,
      schema_version=excluded.schema_version,app_version=excluded.app_version,items=excluded.items,payload=excluded.payload`)
      .bind(body.participant,body.period,body.bundle_id,today,body.schema_version,body.app_version,body.items.length,payload,body.participant),
    db.prepare('INSERT INTO received(day,bundles) VALUES(?,1) ON CONFLICT(day) DO UPDATE SET bundles=bundles+1').bind(today),
    db.prepare('INSERT INTO sender(day,account,bundles) VALUES(?,?,1) ON CONFLICT(day,account) DO UPDATE SET bundles=bundles+1').bind(today,account),
  ];
  const [kept]=await db.batch(statements);
  if (!kept.meta?.changes) return {status:401,body:{error:{code:'SIGN_IN_REQUIRED',message:'check an account first'}}};
  return {status:200,body:{ok:true,period:body.period,items:body.items.length}};
}

export async function withdraw(db,body) {
  if (checkWithdrawal(body)) return {status:400,body:{error:{code:'INVALID',message:'fields'}}};
  const owned=await owner(db,body);
  if (owned.is==='other') return NOT_YOURS;
  if (owned.is==='new') return {status:200,body:{ok:true,deleted:0}};
  const [gone]=await db.batch([db.prepare('DELETE FROM bundle WHERE participant=?').bind(body.participant),db.prepare('DELETE FROM participant WHERE id=?').bind(body.participant)]);
  return {status:200,body:{ok:true,deleted:gone.meta?.changes ?? 0}};
}

/** Deletes everything sent by one account ('github:42'), for a request to the contact address after the app folder is gone. */
export async function forgetAccount(db,account) {
  if (!ACCOUNT.test(account ?? '')) return {status:400,body:{error:{code:'INVALID',message:'github:<number> or solvedac:<number>'}}};
  const [gone]=await db.batch([db.prepare('DELETE FROM bundle WHERE participant IN (SELECT id FROM participant WHERE account=?)').bind(account),
    db.prepare('DELETE FROM participant WHERE account=?').bind(account)]);
  return {status:200,body:{ok:true,account,deleted:gone.meta?.changes ?? 0}};
}

/** Run every day by the cron trigger, so the periods in the privacy policy hold even when nobody sends. */
export async function prune(db,now=Date.now()) {
  const today=dayOf(now);
  await db.batch([
    db.prepare('DELETE FROM bundle WHERE received_day<? OR participant NOT IN (SELECT id FROM participant)').bind(today-CONTRIBUTION_LIMITS.keepDays),
    // Nothing of theirs is kept any more, so the account number goes too. Sending again asks for the account once more.
    db.prepare('DELETE FROM participant WHERE created_day<? AND id NOT IN (SELECT participant FROM bundle)').bind(today-31),
    db.prepare('DELETE FROM received WHERE day<?').bind(today-31),
    db.prepare('DELETE FROM sender WHERE day<?').bind(today),
  ]);
}

/** Counts only, for the owner: no payloads leave through the admin route. baekjoon: the results the Baekjoon engine can be
 *  checked on (view baekjoon_result), and how many of them were not solved. */
export async function summary(db) {
  const [participants,periods,baekjoon]=await db.batch([db.prepare('SELECT COUNT(*) AS n,COUNT(DISTINCT account) AS accounts FROM participant'),
    db.prepare('SELECT period,COUNT(*) AS bundles,SUM(items) AS items FROM bundle GROUP BY period ORDER BY period'),
    db.prepare(`SELECT COUNT(*) AS results,COUNT(DISTINCT participant) AS participants,COALESCE(SUM(result='not_solved'),0) AS not_solved,
      COUNT(minutes) AS timed FROM baekjoon_result`)]);
  return {baekjoon:baekjoon.results[0],participants:participants.results[0]?.n ?? 0,accounts:participants.results[0]?.accounts ?? 0,periods:periods.results};
}
