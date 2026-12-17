// New-version check against the public GitHub release (docs/product.md R41). It reads one public address, sends no
// account, key or record, and never downloads or installs anything: the learner opens the download page.
import {compareVersions} from './updates.mjs';

export const LATEST_RELEASE='https://api.github.com/repos/Hun-Bot2/ALDY/releases/latest';
const DAY=24*60*60*1000;

async function readLatest(fetcher,signal){
 const response=await fetcher(LATEST_RELEASE,{headers:{Accept:'application/vnd.github+json'},signal});
 if(!response.ok)throw Error('새 버전을 확인하지 못했습니다. 잠시 후 다시 시도하세요.');
 const tag=(await response.json())?.tag_name;
 if(typeof tag!=='string'||!/^v\d+\.\d+\.\d+$/.test(tag))throw Error('새 버전을 확인하지 못했습니다. 잠시 후 다시 시도하세요.');
 return tag.slice(1);
}

/**
 * saved: {checked_at, latest, announced} kept in the app state. automatic: the check at start, which asks GitHub at most
 * once a day and otherwise answers from the saved version. announce is true once per new version.
 */
export async function checkLatestRelease({saved={},currentVersion,automatic=false,fetcher=fetch,now=Date.now(),signal}){
 const age=now-saved.checked_at,fresh=automatic&&typeof saved.latest==='string'&&age>=0&&age<DAY;
 const latest=fresh?saved.latest:await readLatest(fetcher,signal);
 const available=compareVersions(latest,currentVersion)>0,announce=available&&saved.announced!==latest;
 return {
  result:{status:available?'update_available':'current',version:latest,current:currentVersion,announce},
  saved:{checked_at:fresh?saved.checked_at:now,latest,announced:available?latest:saved.announced??null},
 };
}
