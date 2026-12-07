import {collect,won} from './rules.mjs';
let score=0;
const button=document.querySelector('#coin');
function render(){document.querySelector('#score').textContent=score;document.querySelector('#status').textContent=won(score)?'You win!':'Keep collecting!';button.disabled=won(score);}
button.addEventListener('click',()=>{score=collect(score);render();});
document.querySelector('#reset').addEventListener('click',()=>{score=0;render();});
render();
