// "한 달치 백준 문제 받기": asks the engine for a few solved.ac searches at a time until the plan is done. Used by the
// explorer button and by the offer after the key is saved; each runs only when the learner presses it.
import {uiFormat,uiText} from './locale.mjs';
/** Why solved.ac cannot be asked yet: sign in, or save a key when this build has no ALDY sign-in. */
export const notConnected=needs=>uiText(needs==='signin'?'solved.ac 로그인 후 사용할 수 있는 기능입니다.'
  :'백준 문제를 더 받으려면 설정 → solved.ac 키에 내 solved.ac 앱의 Client ID와 Client Secret을 저장해 주세요.');
/** "solved.ac로 로그인" next to that sentence: the desktop shell opens the settings there and starts the sign-in. */
export function signInButton(){
  const button=document.createElement('button');button.type='button';button.className='button secondary solvedac-signin';button.textContent=uiText('solved.ac로 로그인');
  button.addEventListener('click',()=>window.parent.postMessage({type:'algorithm-solvedac-signin'},window.location.origin));
  return button;
}
export async function fetchMonth(post,{onProgress=()=>{},errorText=e=>String(e)}={}){
  const added=[];
  for(let offset=0;;){
    const r=await post({offset}).catch(e=>({error:e?.message??true}));
    if(r.configured===false)return {ok:false,added,needs:r.needs??'key',note:notConnected(r.needs)};
    if(r.error||!Number.isInteger(r.done))return {ok:false,added,note:errorText(r.error)};
    added.push(...(r.added??[]).map(id=>'baekjoon:'+id));
    onProgress({done:r.done,total:r.total,kept:r.kept,text:uiFormat('개념 {value1}/{value2} · 문제 {value3}개',{value1:r.done,value2:r.total,value3:r.kept})});
    if(r.done>=r.total){
      if(r.reused)return {ok:true,added,note:uiFormat('오늘 이미 받은 한 달치예요 · 백준 {value1}문제',{value1:r.kept})};
      const note=uiFormat('한 달치 백준 {value1}문제가 준비됐어요 · {value2} 기준 · 개념 {value3}개',{value1:r.kept,value2:r.level?.name??r.tier,value3:r.concepts});
      return {ok:true,added,note};
    }
    offset=r.done;
  }
}
