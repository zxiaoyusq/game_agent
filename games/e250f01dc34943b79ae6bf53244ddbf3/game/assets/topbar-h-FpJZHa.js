import{t as e}from"./CampaignProgress-BG22rdut.js";import{r as t}from"./screen-Dx6Ig11H.js";import{a as n,b as r}from"./widgets-DmQTeqKn.js";function i(e){return e()-2*t()}function a(e){return r(n,{hazard:!0,direction:`column`,align:`stretch`,width:e.width,padding:()=>({top:t(),left:t(),right:t(),bottom:.625*t()}),children:e.children})}import {progress} from "./mobile.js";
 import {Ht as Box,Pt as Label,gt as font,x as groupBox} from "./widgets-DmQTeqKn.js";
 function o(props){
   const fraction=()=>props.state.destroyedFraction.value;
   return groupBox(a,{width:props.width,children:[
     r(e,{fraction,width:()=>i(props.width)}),
     r(Box,{direction:"row",justify:"center",children:r(Label,{font,text:()=>progress(fraction()),size:()=>1.27*t(),align:"center",tint:16765040})})
   ]})
 }export{o as t};