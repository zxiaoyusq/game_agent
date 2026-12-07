/* Art-only mesh recipes. Y up; all shapes baked into one vertex-colour mesh per state. */
(function (root) {
    'use strict';
    const slots = [1, 4, 5, 8, 10];
    const TAU = 2 * Math.PI;
    const palettes = {
        1: {leaf:['#318c20','#9fe348'], fruit:['#9e2b17','#ff7434'], stem:'#6fa72c', cut:'#f6de85'},
        4: {leaf:['#2b842d','#82d847'], fruit:['#2f8f18','#b7e958'], stem:'#53973a', cut:'#fff0b5'},
        5: {leaf:['#1a7335','#59c250'], fruit:['#81102f','#ff5477'], stem:'#497c38', cut:'#ffd977'},
        8: {leaf:['#146e4e','#54c588'], fruit:['#157956','#62daa0'], stem:'#3d995e', cut:'#e7f49c'},
        10:{leaf:['#286823','#81be43'], fruit:['#d56c04','#ffd629'], stem:'#618232', cut:'#ffe985'}
    };
    function bake(slot, state) {
        const p=palettes[slot], positions=[], normals=[], indices=[], colors=[];
        const rgb=s => [1,3,5].map(i=>parseInt(s.slice(i,i+2),16)/255);
        const mix=(a,b,t)=>rgb(a).map((n,i)=>n+(rgb(b)[i]-n)*t);
        const pos=(x,y,z,r,a)=>[x+r*Math.cos(a),y,z+r*Math.sin(a)];
        function tri(a,b,c,col,back=false) {
            const u=b.map((v,i)=>v-a[i]),v=c.map((n,i)=>n-a[i]);
            const n=[u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]];
            const len=Math.hypot(...n); if(len<1e-8)return;
            const i=positions.length/3;
            for(let j=0;j<3;j++) { normals.push(...n.map(v=>v/len)); colors.push(...col,1); }
            positions.push(...a,...b,...c); indices.push(i,i+1,i+2);
            if(back)tri(c,b,a,col.map(v=>v*.75));
        }
        function blade(x,y,z,ang,len,w,rise) {
            const q=(t,s,h)=>[x+t*len*Math.cos(ang)-s*Math.sin(ang),y+h,z+t*len*Math.sin(ang)+s*Math.cos(ang)];
            const base=q(0,0,0), l=q(.48,-w,rise*.51), r=q(.48,w,rise*.51), m=q(.51,0,rise*.76+w*.22), tip=q(1,0,rise);
            tri(base,m,l,rgb(p.leaf[0]),true); tri(base,r,m,rgb(p.leaf[1]),true);
            tri(l,m,tip,mix(...p.leaf,.35),true); tri(m,r,tip,mix(...p.leaf,.82),true);
        }
        function tube(rings, sides, color, endColor=color) {
            const points=rings.map(([x,y,z,r],j)=>Array.from({length:sides},(_,i)=>pos(x,y,z,r,i*TAU/sides)));
            for(let k=0;k<points.length-1;k++) for(let i=0;i<sides;i++) {
                const j=(i+1)%sides, a=points[k], b=points[k+1], col=mix(color,endColor,.12+.76*((i%3)/3+k/Math.max(1,points.length-1)*.33));
                tri(a[i],b[i],a[j],col); tri(a[j],b[i],b[j],col);
            }
            const end=rings.at(-1).slice(0,3), edge=points.at(-1);
            for(let i=0;i<sides;i++)tri(edge[i],end,edge[(i+1)%sides],rgb(endColor));
        }
        function gem(x,y,z,r,h,colorset,n=5) {
            const top=[x,y+h,z],bot=[x,y-h,z];
            for(let i=0;i<n;i++) {
                const a=pos(x,y,z,r,i*TAU/n), b=pos(x,y,z,r,(i+1)*TAU/n);
                tri(a,top,b,mix(...colorset,.48+(i%3)*.23)); tri(a,b,bot,mix(...colorset,.08+(i%3)*.18));
            }
        }
        function hibiscus(x,y,z,r) {
            const throat=[x,y,z], pts=(di,h,a)=>pos(x,y+r*h,z,r*di,a), twoSided=state!=='cargo';
            for(let i=0;i<5;i++) {
                const a=i*TAU/5;
                const fold=pts(.56,.21,a), l=pts(.83,.38,a-.43), t=pts(1,.43,a), rr=pts(.85,.39,a+.43);
                const innerL=pts(.32,.11,a-.48),innerR=pts(.32,.12,a+.48);
                tri(throat,fold,innerL,rgb(p.fruit[0]),twoSided); tri(throat,innerR,fold,mix(...p.fruit,.24),twoSided);
                tri(innerL,fold,l,mix(...p.fruit,.58),twoSided); tri(innerR,rr,fold,mix(...p.fruit,.64),twoSided);
                tri(l,fold,t,rgb(p.fruit[1]),twoSided); tri(fold,rr,t,mix('#ff466f','#ff907d',.59),twoSided);
            }
            tube([[x,y+.04*r,z,.07*r],[x+.15*r,y+.78*r,z,.045*r]],4,'#f45c65','#ffd17c');
            gem(x+.15*r,y+.79*r,z,r*.14,r*.1,['#ee9b26','#fff2ad'],4);
        }
        function marigold(x,y,z,r) {
            // A rounded double bloom with staggered, cupped ruffles, not a ray-flower disc.
            gem(x,y,z,r*.86,r*.74,['#b95708','#f39306'],8);
            const cargo=state==='cargo';
            for(const [count,rad,h,len,w,off] of [[cargo?8:10,.72,.20,.30,.27,0],[cargo?6:8,.54,.48,.36,.29,.32],[cargo?5:6,.29,.68,.30,.23,.63]]) {
                for(let i=0;i<count;i++) {
                    const a=i*TAU/count+off;
                    const q=(d,yOff,ang)=>pos(x,y+r*yOff,z,r*d,a+ang);
                    const base=q(rad*.57,h-.17,0), left=q(rad+len*.45,h+.04,-w), right=q(rad+len*.45,h+.04,w), tip=q(rad+len,h+.14,0);
                    const fold=q(rad+len*.32,h+.11,0);
                    if(cargo) {
                        tri(base,tip,left,mix(...p.fruit,.53+(i%3)*.13)); tri(base,right,tip,mix(...p.fruit,.44+(i%3)*.14));
                    } else {
                        tri(base,fold,left,mix(...p.fruit,.37+(i%3)*.1)); tri(base,right,fold,mix(...p.fruit,.26+(i%3)*.09));
                        tri(left,fold,tip,mix(...p.fruit,.68+(i%3)*.13)); tri(fold,right,tip,mix(...p.fruit,.61+(i%3)*.15));
                    }
                }
            }
            gem(x,y+r*.78,z,r*.26,r*.16,['#e88a05','#ffe566']);
        }
        function sorghum(x,y,z,r,h) {
            const layers=state==='cargo'?[3,3,2]:[4,4,4,4,2];
            for(let j=0;j<layers.length;j++) {
                const n=layers[j], w=(state==='cargo'?[.68,1,.48]:[.68,1,.90,.63,.26])[j]*r;
                for(let i=0;i<n;i++) {
                    const a=i*TAU/n+j*1.05;
                    gem(x+w*Math.cos(a),y+j*h*.84/(layers.length-1),z+w*Math.sin(a),r*(state==='cargo'?.78:.59),h*(state==='cargo'?.24:.145),p.fruit,4);
                }
            }
        }
        function cowpea(x,y,z,l,r) {
            const rings=[[0,0,0,.52*r],[l*.18,l*.28,0,r],[l*.28,l*.64,0,r*.94],
                [l*.21,l*.91,0,r*.62],[l*.10,l,0,r*.12]];
            if(state==='cargo')rings.splice(3,1);
            const start=positions.length;
            tube(rings,5,p.fruit[0],p.fruit[1]);
            for(let i=start;i<positions.length;i+=3) {
                const a=positions[i],b=positions[i+1];
                positions[i]=x+b; positions[i+1]=y-a; positions[i+2]+=z;
                const n=normals[i]; normals[i]=normals[i+1]; normals[i+1]=-n;
            }
        }
        function okra(x,y,z,h,r,slice=false) {
            const rings=[[x,y,z,r],[x,y+h*.22,z,r*.93],[x,y+h*.72,z,r*.51],[x,y+h,z,r*.08]];
            const point=([a,b,c,d],i)=>pos(a,b,c,d*(i%2?.68:1),i*TAU/10);
            for(let k=0;k<3;k++)for(let i=0;i<10;i++) {
                const a=point(rings[k],i),b=point(rings[k],i+1),c=point(rings[k+1],i),d=point(rings[k+1],i+1);
                const col=mix(...p.fruit,i%2?.86:.27); tri(a,c,b,col);tri(b,c,d,col);
            }
            if(slice)for(let i=0;i<10;i++) {
                const a=point(rings[0],i),b=point(rings[0],i+1);
                tri(a,b,[x,y,z],mix('#a4d663',p.cut,i%2?.88:.64));
            }
        }
        if(state==='stubble') {
            const r=slot===1?.034:slot===4?.045:.055;
            tube([[0,0,0,r*1.19],[.025,slot===1?.43:.31,0,r]],5,p.stem,p.cut);
        } else if(state==='cargo') {
            if(slot===1)sorghum(0,-.095,0,.083,.24);
            if(slot===4) {
                cowpea(-.23,.015,-.035,.45,.065);
                for(const [x,z] of [[-.08,.10],[.075,.135]]) {
                    gem(x,.008,z,.068,.045,['#cfa56d','#fff0b3'],4);
                    gem(x+.012,.050,z,.023,.010,['#241b16','#54422b'],3);
                }
            }
            if(slot===5)hibiscus(0,-.07,0,.215);
            if(slot===8) {
                const start=positions.length;
                okra(0,0,0,.46,.076,true);
                // Display lengthways, with the star cut end tilted up, toward the chase view.
                const a=1.83, c=Math.cos(a),s=Math.sin(a);
                for(let i=start;i<positions.length;i+=3) {
                    const y=positions[i+1],z=positions[i+2];
                    positions[i+1]=y*c-z*s+.065; positions[i+2]=y*s+z*c-.22;
                    const ny=normals[i+1],nz=normals[i+2]; normals[i+1]=ny*c-nz*s; normals[i+2]=ny*s+nz*c;
                }
            }
            if(slot===10)marigold(0,.01,0,.196);
        } else if(state==='young') {
            tube([[0,0,0,.052],[.02,.70,0,.033]],4,p.stem,p.leaf[1]);
            for(let i=0;i<3;i++) {
                const y=.29+i*.14,a=i*2.4;
                if(slot===4||slot===8) {
                    // Trifoliate cowpea, vs a shorter fan for the lobed okra seedling.
                    blade(0,y,0,a,slot===4?.53:.47,.13,.27);
                    for(const d of [-1,1])blade(0,y,0,a+d*.62,slot===4?.38:.35,.084,.18);
                } else if(slot===10) {
                    blade(0,y,0,a,.49,.035,.24);
                    for(let j=1;j<=2;j++)for(const d of [-1,1]) {
                        const t=j*.13;
                        blade(t*Math.cos(a),y+t*.23,t*Math.sin(a),a+d*.88,.20,.039,.10);
                    }
                } else blade(0,y,0,a,slot===1?.68:.52,slot===1?.07:.19,.30);
            }
        } else {
            const height={1:1.82,4:1.04,5:1.28,8:1.44,10:1.34}[slot];
            tube([[0,0,0,.08],[.035,height,0,.037]],5,p.stem,p.leaf[0]);
            const n=slot===10?4:5;
            for(let i=0;i<n;i++) {
                const a=i*2.4, y=.24+i*height*.13;
                if(slot===10) {
                    blade(0,y,0,a,.53,.055,.12);
                    for(let j=1;j<=3;j++)for(const dir of [-1,1]) {
                        const t=j*.125;
                        blade(t*Math.cos(a),y+t*.24,t*Math.sin(a),a+dir*.87,.24-j*.035,.052,.11);
                    }
                } else blade(0,y,0,a,slot===1?.79:.67,slot===1?.10:.235,slot===1?.57:.20);
            }
            if(slot===1)sorghum(.035,height,0,.18,.59);
            if(slot===4) {cowpea(-.53,.91,.16,.62,.084);cowpea(-.11,.81,-.22,.55,.073);}
            if(slot===5)hibiscus(.035,height-.02,0,.68);
            if(slot===8) {okra(-.28,.62,.04,.75,.113);okra(.24,.81,-.22,.59,.085);}
            if(slot===10)marigold(.035,height,0,.49);
        }
        return {positions,normals,colors,indices};
    }
    root.HarvestFiveCropGeometry=Object.freeze({slots:Object.freeze(slots),bake});
})(typeof window==='undefined'?globalThis:window);
