'use strict';
importScripts('payload-cache.js?v=3','payload-transfer.js?v=boot1','payload-decoder.js?v=3');
self.onmessage=async function(event){
  const jobs=event.data;
  const controller=new AbortController();
  let failed=false;
  self.postMessage({started:true});
  void GamePayloadCache.prepare();
  try{
    await Promise.all(jobs.map(async job=>{
      let stamp=-100,decoded=-100;
      const bytes=await CWBootTransfer.read(job,controller.signal,(received,total,complete)=>{
        const now=performance.now();if(!complete&&now-stamp<100)return;stamp=now;
        self.postMessage({id:job.id,received,total,complete});
      },value=>{
        const now=performance.now();if(value<1&&now-decoded<120)return;decoded=now;
        self.postMessage({id:job.id,decoded:value});
      });
      if(failed)return;
      const stored=GamePayloadCache.put(job,bytes);
      self.postMessage({id:job.id,data:bytes},[bytes.buffer]);
      await stored;
    }));
    self.postMessage({done:true});
  }catch(error){
    failed=true;controller.abort();
    self.postMessage({error:String(error),kind:error.kind||'decode'});
  }finally{self.close();}
};