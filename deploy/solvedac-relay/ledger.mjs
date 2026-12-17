// Who used how much: one Durable Object with SQLite, so counting and refusing happen in one step (docs/product.md R43).
// Kept: solved.ac account number and handle, request counts and units per day, refusals, blocks, and a hash of the sign-in
// token for at most its one hour. Never kept: tokens, search text, problem numbers, network addresses.
import {USER_LIMIT,APP_LIMIT,BLOCK,KEEP_DAYS,koreaDay,nextRefill} from '../../hosted/core/relay-limits.mjs';

const DAY=864e5;
const SCHEMA=[
  `CREATE TABLE IF NOT EXISTS account(id INTEGER PRIMARY KEY,handle TEXT NOT NULL,units INTEGER NOT NULL,day INTEGER NOT NULL,
    refused INTEGER NOT NULL DEFAULT 0,strikes INTEGER NOT NULL DEFAULT 0,blocked_until INTEGER,reason TEXT,last_at INTEGER NOT NULL)`,
  'CREATE TABLE IF NOT EXISTS session(hash TEXT PRIMARY KEY,account INTEGER NOT NULL,expires INTEGER NOT NULL) WITHOUT ROWID',
  `CREATE TABLE IF NOT EXISTS usage(account INTEGER NOT NULL,day INTEGER NOT NULL,requests INTEGER NOT NULL DEFAULT 0,
    units INTEGER NOT NULL DEFAULT 0,refused INTEGER NOT NULL DEFAULT 0,PRIMARY KEY(account,day)) WITHOUT ROWID`,
  'CREATE TABLE IF NOT EXISTS total(day INTEGER PRIMARY KEY,requests INTEGER NOT NULL,units INTEGER NOT NULL)',
  'CREATE TABLE IF NOT EXISTS setting(key TEXT PRIMARY KEY,value TEXT NOT NULL) WITHOUT ROWID',
];
// blocked_until: null = not blocked, 0 = until the owner lifts it, else a time.
const isBlocked=(a,now)=>a.blocked_until===0 || (a.blocked_until!==null && a.blocked_until>now);

export function createLedger(sql) {
  for (const statement of SCHEMA) sql.exec(statement);
  const rows=(q,...b)=>sql.exec(q,...b).toArray(),one=(q,...b)=>rows(q,...b)[0] ?? null;
  const paused=()=>one("SELECT value FROM setting WHERE key='paused'")?.value==='1';

  // Units as of now: the stored number plus what each midnight since then added.
  function current(account,now) {
    const today=koreaDay(now),days=Math.max(0,today-account.day);
    return days===0 ? account : {...account,day:today,units:Math.min(USER_LIMIT.max,account.units+days*USER_LIMIT.daily),refused:0};
  }
  const session=(hash,now)=>one('SELECT account FROM session WHERE hash=? AND expires>?',hash,now);
  const account=(id,now)=>{const a=one('SELECT * FROM account WHERE id=?',id);return a && current(a,now);};
  function view(a,now) {
    return {handle:a.handle,remaining:a.units,max:USER_LIMIT.max,daily:USER_LIMIT.daily,refills_at:nextRefill(now),
      refused_today:a.refused,refusals_before_block:BLOCK.refusals,blocked:isBlocked(a,now),blocked_until:isBlocked(a,now) ? a.blocked_until || null : null};
  }
  function prune(now) {
    const oldest=koreaDay(now)-KEEP_DAYS;
    sql.exec('DELETE FROM session WHERE expires<=?',now);
    sql.exec('DELETE FROM usage WHERE day<?',oldest);
    sql.exec('DELETE FROM total WHERE day<?',oldest);
    // An account away this long would be full again anyway. One that is blocked now stays, or leaving would lift the block.
    sql.exec('DELETE FROM account WHERE last_at<? AND (blocked_until IS NULL OR (blocked_until>0 AND blocked_until<=?))',now-KEEP_DAYS*DAY,now);
  }
  const find=who=>/^\d+$/.test(String(who)) ? one('SELECT * FROM account WHERE id=?',Number(who)) : one('SELECT * FROM account WHERE handle=? COLLATE NOCASE',String(who));

  return {
    /** Remembers which account a sign-in token belongs to, after solved.ac itself said so. */
    bind({hash,id,handle,now}) {
      sql.exec('INSERT OR REPLACE INTO session(hash,account,expires) VALUES(?,?,?)',hash,id,now+3600e3);
      const known=one('SELECT handle FROM account WHERE id=?',id);
      if (!known) sql.exec('INSERT INTO account(id,handle,units,day,last_at) VALUES(?,?,?,?,?)',id,handle,USER_LIMIT.max,koreaDay(now),now);
      else if (known.handle!==handle) sql.exec('UPDATE account SET handle=? WHERE id=?',handle,id);
      return {status:'ok'};
    },
    usage({hash,now}) {
      const s=session(hash,now),a=s && account(s.account,now);
      return a ? {status:'ok',usage:view(a,now)} : {status:'unknown'};
    },
    /** Takes the units before the request goes out, or says why it may not. */
    spend({hash,units,now}) {
      const s=session(hash,now),a=s && account(s.account,now);
      if (!a) return {status:'unknown'};
      // Nothing is written for these two, so a blocked script cannot use up the free writes.
      if (isBlocked(a,now)) return {status:'blocked',usage:view(a,now)};
      if (paused()) return {status:'paused',usage:view(a,now)};
      const today=koreaDay(now);
      if (a.units<units) {
        a.refused++;
        if (a.refused>=BLOCK.refusals) {
          const days=BLOCK.days[Math.min(a.strikes,BLOCK.days.length-1)];
          Object.assign(a,{strikes:a.strikes+1,refused:0,blocked_until:days===null ? 0 : now+days*DAY,reason:'requests after the limit'});
        }
        sql.exec('UPDATE account SET units=?,day=?,refused=?,strikes=?,blocked_until=?,reason=?,last_at=? WHERE id=?',
          a.units,a.day,a.refused,a.strikes,a.blocked_until,a.reason,now,a.id);
        sql.exec('INSERT INTO usage(account,day,refused) VALUES(?,?,1) ON CONFLICT DO UPDATE SET refused=refused+1',a.id,today);
        return {status:isBlocked(a,now) ? 'blocked' : 'limit',usage:view(a,now)};
      }
      const total=one('SELECT requests,units FROM total WHERE day=?',today);
      if (total && (total.units+units>APP_LIMIT.units || total.requests>=APP_LIMIT.requests)) return {status:'app_limit',usage:view(a,now)};
      a.units-=units;
      sql.exec('UPDATE account SET units=?,day=?,refused=?,last_at=? WHERE id=?',a.units,a.day,a.refused,now,a.id);
      sql.exec('INSERT INTO usage(account,day,requests,units) VALUES(?,?,1,?) ON CONFLICT DO UPDATE SET requests=requests+1,units=units+excluded.units',a.id,today,units);
      sql.exec('INSERT INTO total(day,requests,units) VALUES(?,1,?) ON CONFLICT DO UPDATE SET requests=requests+1,units=units+excluded.units',today,units);
      if (!total) prune(now); // the first request of a day
      return {status:'ok',usage:view(a,now)};
    },
    // Owner only (worker.mjs checks the admin token).
    list({now}) {
      const today=koreaDay(now),counts=rows(`SELECT account,SUM(CASE WHEN day=?1 THEN requests ELSE 0 END) AS requests_today,
        SUM(CASE WHEN day=?1 THEN units ELSE 0 END) AS units_today,SUM(CASE WHEN day=?1 THEN refused ELSE 0 END) AS refused_today,
        SUM(requests) AS requests_30,SUM(units) AS units_30,SUM(refused) AS refused_30 FROM usage GROUP BY account`,today);
      const by=new Map(counts.map(c=>[c.account,c])),total=one('SELECT requests,units FROM total WHERE day=?',today);
      const accounts=rows('SELECT * FROM account').map(raw=>{
        const a=current(raw,now),c=by.get(a.id) ?? {};
        return {id:a.id,handle:a.handle,remaining:a.units,requests_today:c.requests_today ?? 0,units_today:c.units_today ?? 0,refused_today:c.refused_today ?? 0,
          requests_30:c.requests_30 ?? 0,units_30:c.units_30 ?? 0,refused_30:c.refused_30 ?? 0,
          strikes:a.strikes,blocked:isBlocked(a,now),blocked_until:isBlocked(a,now) ? a.blocked_until || null : null,reason:isBlocked(a,now) ? a.reason : null,last_at:a.last_at};
      }).sort((x,y)=>y.units_today-x.units_today || y.last_at-x.last_at);
      return {status:'ok',paused:paused(),app:{requests:total?.requests ?? 0,units:total?.units ?? 0,limit:APP_LIMIT},user_limit:USER_LIMIT,accounts};
    },
    /** days: a number, or null for "until lifted". */
    block({who,days=null,now}) {
      const a=find(who);if (!a) return {status:'not_found'};
      sql.exec('UPDATE account SET blocked_until=?,reason=? WHERE id=?',days===null ? 0 : now+days*DAY,'blocked by the owner',a.id);
      return {status:'ok',id:a.id,handle:a.handle};
    },
    unblock({who}) {
      const a=find(who);if (!a) return {status:'not_found'};
      sql.exec('UPDATE account SET blocked_until=NULL,reason=NULL,strikes=0,refused=0 WHERE id=?',a.id);
      return {status:'ok',id:a.id,handle:a.handle};
    },
    /** A user asked for their records to be deleted (privacy policy section 7). A block has to end first. */
    forget({who,now}) {
      const a=find(who);if (!a) return {status:'not_found'};
      if (isBlocked(a,now)) return {status:'still_blocked'};
      for (const q of ['DELETE FROM session WHERE account=?','DELETE FROM usage WHERE account=?','DELETE FROM account WHERE id=?']) sql.exec(q,a.id);
      return {status:'ok',id:a.id,handle:a.handle};
    },
    prune({now}) {prune(now);return {status:'ok'};},
    pause({paused:on}) {sql.exec("INSERT OR REPLACE INTO setting(key,value) VALUES('paused',?)",on ? '1' : '0');return {status:'ok',paused:Boolean(on)};},
  };
}

const ACTIONS=['bind','usage','spend','list','block','unblock','forget','pause','prune'];
export class UsageLedger {
  constructor(ctx) {this.ledger=createLedger(ctx.storage.sql);}
  async fetch(request) {
    const {action,...input}=await request.json();
    if (!ACTIONS.includes(action)) return Response.json({status:'bad_action'},{status:400});
    return Response.json(this.ledger[action]({...input,now:Date.now()}));
  }
}
