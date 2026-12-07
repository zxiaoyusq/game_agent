import fs from 'node:fs';
let text=fs.readFileSync('evidence/index.static-decoded.txt','utf8');
const literal=/("(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*')\s*\+\s*("(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*')/g;
function val(s){return s.slice(1,-1).replace(/\\x([a-f0-9]{2})|\\([\\'"nrt])/gi,(_,a,c)=>a?String.fromCharCode(parseInt(a,16)):({n:'\n',r:'\r',t:'\t'}[c]??c));}
for(let k=0;k<12;k++)text=text.replace(literal,(_,a,b)=>JSON.stringify(val(a)+val(b)));
fs.writeFileSync('evidence/index.folded.txt',text);
const sources=[['index.folded.txt',text,['loadMode','useWebWorkers','loadExtraAttempts','loadGroups','loadCharacter','runWithIntro','onPlay','startGame','cacheBust','webpackJsonp','loadAttempts']],['dependencies.bundle.js',fs.readFileSync('reference-inputs/js/dependencies.bundle.js','utf8'),['class GB','useWorkers','inflate(','inflateRaw','decodeAudioData','texImage2D','compileShader','createImageBitmap','fetch(','quantization','Uint16Array','class Resource','loadManifest','loadGroup','retry','loadExtraAttempts','VERSION','Geometry','worker.']]];
const out=[];for(const [file,s,terms] of sources)for(const term of terms){let p=-1,c=0;while((p=s.indexOf(term,p+1))>=0){if(file==='index.folded.txt'&&p<95000)continue;if(c++>=8)break;out.push({file,term,char_offset:p,snippet:s.slice(Math.max(0,p-300),p+1700)});}}
fs.writeFileSync('evidence/chain-snippets.json',JSON.stringify(out,null,2));console.log('链路证据',out.length);
