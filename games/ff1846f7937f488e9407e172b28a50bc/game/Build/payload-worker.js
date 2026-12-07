'use strict';
importScripts('payload-cache.js?v=3');
self.onmessage = async function (event) {
  const jobs = event.data;
  const writes = [];
  try {
    // The main page already checked the cache. Fetch misses together without a second disk read.
    void GamePayloadCache.prepare();
    const sources=jobs.map(async job=>{
      try{return {response:await fetch(job.requestUrl)};}
      catch(error){return {error};}
    });
    self.postMessage({started:true});
    for (let i=0;i<jobs.length;i++) {
      const job=jobs[i], source=await sources[i];
      if (source.error) throw source.error;
      let last=0;
      if (!self.GamePayloadCodec) importScripts('payload-decoder.js?v=3');
      const data=await GamePayloadCodec.decode(job.url,job.size,value=>{
        const now=performance.now();
        if(now-last>80){self.postMessage({id:job.id,progress:value});last=now;}
      },source.response);
      if (!GamePayloadCache.valid(job,data)) throw new Error('Invalid game resource');
      // Blob snapshots remain valid after transferring the result buffer to the game.
      writes.push(GamePayloadCache.put(job,data));
      self.postMessage({id:job.id,data},[data.buffer]);
    }
    await Promise.allSettled(writes);
    self.postMessage({done:true});
  } catch(error) { self.postMessage({error:String(error)}); }
  finally { self.close(); }
};
