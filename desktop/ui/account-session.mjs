// Public account metadata only. Credentials never enter this controller.
export function accountErrorMessage(error,{signedIn=null}={}) {
 const message=String(error?.message??error);
 if(/access_denied/.test(message))return '로그인 버튼을 눌러 GitHub 로그인을 다시 시도하세요.';
 if(/expired_token|로그인이 만료/.test(message))return 'GitHub 로그인 인증이 만료되었습니다. 다시 로그인하세요.';
 if(/credential|Keychain/i.test(message))return '‘다시 확인’을 눌러 저장된 GitHub 로그인 정보에 대한 시스템 접근을 승인하세요.';
 if(signedIn===true)return 'GitHub 계정 정보 불러오기가 실패했습니다. 연결을 확인하고 ‘다시 확인’을 누르세요.';
 return '연결을 확인하고 ‘다시 확인’을 눌러 GitHub 로그인 상태를 확인하세요.';
}
export function createAccountRestorer({nativeAuth,onChange=()=>{}}={}) {
 let generation=0,pending=null;
 let state={status:'loading',signedIn:null,profile:null,error:''};
 const publish=next=>{state=next;onChange({...next});return state;};
 return {
  invalidate(){generation++;pending=null;},
  restore({interactive=false}={}) {
   if(pending)return pending;
   const ticket=++generation;
   publish({status:'loading',signedIn:null,profile:null,error:''});
   // Defer work so pending is assigned even when no native bridge exists.
   const work=Promise.resolve().then(async()=>{
    let signedIn=null;
    try {
     signedIn=nativeAuth?Boolean((await nativeAuth.status({interactive})).signedIn):false;
     const profile=signedIn?await nativeAuth.githubRepositories():null;
     if(signedIn&&(!profile||typeof profile.login!=='string'||!profile.login||!Array.isArray(profile.repositories)))throw Error('invalid account response');
     if(ticket===generation)publish({status:signedIn?'authenticated':'signed_out',signedIn,profile,error:''});
    } catch(error) {
     if(ticket===generation)publish({status:'unavailable',signedIn,profile:null,error:accountErrorMessage(error,{signedIn})});
    }
    return {...state};
   });
   pending=work;
   void work.finally(()=>{if(pending===work)pending=null;});
   return work;
  },
 };
}
