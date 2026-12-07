import http from 'node:http';
import {readFile} from 'node:fs/promises';
import {resolve,sep,extname} from 'node:path';
import {pathToFileURL} from 'node:url';
export const prefix='/preview/chroma/';
export async function serve(port=0,root='dist'){
  const base=resolve(root), mime={'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json','.svg':'image/svg+xml'};
  const server=http.createServer(async(req,res)=>{
    try{
      const url=new URL(req.url,'http://localhost');if(!url.pathname.startsWith(prefix))throw Error();
      const p=resolve(base,decodeURIComponent(url.pathname.slice(prefix.length))||'index.html');if(!p.startsWith(base+sep))throw Error();
      const data=await readFile(p);res.writeHead(200,{'Content-Type':mime[extname(p)]??'application/octet-stream','Content-Length':data.length,'Cache-Control':'no-store'});res.end(data);
    }catch{res.writeHead(404);res.end('Not found');}
  });
  await new Promise((ok,fail)=>{server.once('error',fail);server.listen(port,'127.0.0.1',ok);});
  return {server,url:`http://127.0.0.1:${server.address().port}${prefix}`};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){const {url}=await serve(Number(process.env.PORT)||8080);console.log(url);}
