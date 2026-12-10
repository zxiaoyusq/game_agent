/* XZ payload progress is measured on received bytes, not fake frame counts. */
(function(){
  'use strict';
  class PayloadError extends Error {
    constructor(kind, detail) { super(detail); this.kind=kind; }
  }
  async function read(job, signal, onBytes, onDecoded) {
    let response;
    try { response=await fetch(job.requestUrl,{signal}); }
    catch(error) { throw new PayloadError('network',String(error)); }
    if(!response.ok) throw new PayloadError('http','HTTP '+response.status);
    const header=Number(response.headers.get('content-length'));
    const encoded=response.headers.get('content-encoding');
    const total=header>0&&!encoded?header:job.packedSize;
    let received=0;
    function report(delta) {
      received+=delta;onBytes(received,total,false);
    }
    const body=response.body;
    let measured;
    if(body?.getReader&&typeof ReadableStream==='function'&&typeof Response==='function'){
      const reader=body.getReader();
      const stream=new ReadableStream({
        async pull(out) {
          const next=await reader.read();
          if(next.done){onBytes(received,total,true);out.close();}
          else{report(next.value.byteLength);out.enqueue(next.value);}
        },
        cancel(reason){return reader.cancel(reason);}
      });
      measured=new Response(stream);
    } else {
      const raw=await response.arrayBuffer();
      report(raw.byteLength);
      onBytes(received,total,true);
      measured=new Response(raw);
    }
    let data;
    try { data=await GamePayloadCodec.decode(job.url,job.size,onDecoded,measured); }
    catch(error){ throw new PayloadError('decode',String(error)); }
    if(!GamePayloadCache.valid(job,data))throw new PayloadError('decode','Invalid game file.');
    return data;
  }
  globalThis.CWBootTransfer={read,PayloadError};
})();