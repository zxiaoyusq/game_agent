import {collect,won} from './rules.mjs';
let score=0;
let paused=false;
const button=document.querySelector('#coin');
const pause=document.querySelector('#pause');
function render(){document.querySelector('#score').textContent=score;document.querySelector('#status').textContent=won(score)?'You win!':paused?'Paused':'Keep collecting!';button.disabled=paused||won(score);pause.textContent=paused?'Resume':'Pause';pause.disabled=won(score);}
button.addEventListener('click',()=>{if(paused||won(score))return;score=collect(score);render();});
pause.addEventListener('click',()=>{if(won(score))return;paused=!paused;render();});
document.querySelector('#reset').addEventListener('click',()=>{score=0;paused=false;render();});
render();
