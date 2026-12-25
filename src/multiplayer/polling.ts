// Polling lifecycle is independent from React, Chess, storage and the HTTP client.
// The caller owns connection state and the transport is injected.
type PollState = {status:"waiting"|"active"|"finished"};
export function pollDelay(status: PollState["status"], hidden: boolean, hasPremoves: boolean) {
  return hidden ? 4000 : status === "waiting" ? 1500 : hasPremoves ? 400 : 900;
}
export function retryDelay(previous: number) { return Math.min(8000,previous*2); }
export function createPoller<State extends PollState>(opts:{
  isCurrent:()=>boolean; stopped:()=>boolean; writing:()=>boolean;
  hidden:()=>boolean; hasPremoves:()=>boolean;
  request:()=>Promise<State>; accept:(state:State)=>void; reject:(error:unknown)=>void;
  schedule:(task:()=>void,delay:number)=>number; cancel:(id:number)=>void;
}) {
  let disposed=false, polling=false, delay=1000, timer=0;
  const clear=()=>{opts.cancel(timer);};
  const schedule=(ms:number)=>{clear();timer=opts.schedule(()=>void poll(),ms);};
  async function poll() {
    if(disposed||!opts.isCurrent()||opts.stopped()||polling)return;
    if(opts.writing()){schedule(300);return;}
    polling=true;
    try {
      const data=await opts.request();
      if(disposed||!opts.isCurrent())return;
      opts.accept(data);
      delay=pollDelay(data.status,opts.hidden(),opts.hasPremoves());
    } catch(error) {
      if(disposed||!opts.isCurrent())return;
      opts.reject(error);
      delay=retryDelay(delay);
    } finally {
      polling=false;
      if(!disposed&&!opts.stopped()&&opts.isCurrent())schedule(delay);
    }
  }
  return {
    start:()=>void poll(),
    wake:()=>{if(!opts.hidden()){clear();void poll();}},
    dispose:()=>{disposed=true;clear();},
  };
}
