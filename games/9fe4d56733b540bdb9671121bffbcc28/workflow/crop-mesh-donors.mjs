// 93047 v169 visual donors, not loaded by the game. Design: crop-model-board.webp.
// Pure CPU arrays for PlayCanvas Mesh. Upright Y, field pivot on soil, cargo centred in X/Z.
// Review against native crop dimensions/scene before binding; no physics, storage or gameplay.
const rust = [0xb35125,0xdf7934,0x913a24];
const greens = [0x6d9d2f,0x97bc41,0x486d24];
const gold = 0xe6ad55, cream = 0xffe7a9, wood = 0x80512c;
const add=(a,b)=>a.map((x,i)=>x+b[i]);
const sub=(a,b)=>a.map((x,i)=>x-b[i]);
const mul=(a,s)=>a.map(x=>x*s);
const cross=([a,b,c],[d,e,f])=>[b*f-c*e,c*d-a*f,a*e-b*d];
const norm=a=>mul(a,1/Math.hypot(...a));
const vec=(r,y,t)=>[r*Math.cos(t),y,r*Math.sin(t)];
const angles=(n, phase=0)=>Array.from({length:n},(_,i)=>phase+2*Math.PI*i/n);

function donor() {
    const positions=[],normals=[],colors=[],indices=[];
    function tri(a,b,c,color) {
        const n=cross(sub(b,a),sub(c,a));
        if (Math.hypot(...n)<1e-8) return;
        const base=positions.length/3;
        const rgb=[color>>16&255,color>>8&255,color&255].map(x=>x/255);
        for (const p of [a,b,c]) { positions.push(...p); normals.push(...norm(n)); colors.push(...rgb,1); }
        indices.push(base,base+1,base+2);
    }
    // Swept solid with a shared frame across profile, outward winding, independent cut-face color.
    function solid(centres,radii,side,n=5,cap=side) {
        const dir=norm(sub(centres.at(-1),centres[0]));
        const u=norm(cross(dir,Math.abs(dir[1])>.9?[1,0,0]:[0,1,0]));
        const v=cross(dir,u);
        const ang=angles(n);
        const rings=centres.map((p,i)=>ang.map(t=>add(p,add(mul(u,Math.cos(t)*radii[i]),mul(v,Math.sin(t)*radii[i])))));
        const shade=i=>Array.isArray(side)?side[i%side.length]:side;
        for(let i=1;i<rings.length;i++) for(let j=0;j<n;j++) {
            const k=(j+1)%n;
            const a=rings[i-1][j],b=rings[i-1][k],c=rings[i][j],d=rings[i][k];
            tri(a,b,c,shade(j));tri(b,d,c,shade(j));
        }
        const end=rings.length-1;
        for(let i=1;i<n-1;i++) {tri(rings[0][0],rings[0][i+1],rings[0][i],Array.isArray(cap)?cap[0]:cap);tri(rings[end][0],rings[end][i],rings[end][i+1],Array.isArray(cap)?cap[0]:cap);}
    }
    function leaf(p,t,length,width,lift,palette=greens,lobed=false) {
        const base=add(p,vec(length*.44,lift*.58,t));
        const tip=add(p,vec(length,lift,t));
        const l=add(base,vec(width,-.02,t+Math.PI/2));
        const r=add(base,vec(width,-.02,t-Math.PI/2));
        const ridge=add(base,[0,.035,0]);
        const poly=lobed?[p,l,add(p,vec(length*.62,lift*.68,t+.46)),tip,add(p,vec(length*.62,lift*.68,t-.46)),r]:[p,l,tip,r];
        poly.forEach((a,i)=>{const b=poly[(i+1)%poly.length]; const color=palette[i%palette.length];tri(a,b,ridge,color);tri(b,a,ridge,palette.at(-1));});
    }
    return {tri,solid,leaf,arrays:{positions,normals,colors,indices}};
}

export function makeCropDonor(slot,state) {
    if(![1,4,5,8,10].includes(slot)||!['mature','young','cargo','stubble'].includes(state)) throw new RangeError('unsupported crop donor');
    const {solid,leaf,arrays}=donor(), o=[0,0,0];
    const stem=(h,r=.035,color=greens[2])=>solid([o,[.018,h,0]],[r,r*.72],color,5,cream);
    const palm=(p,r,n,rotation)=>angles(n,rotation).forEach(a=>leaf(p,a,r,.19*r,.035));
    if(state==='mature') {
        if(slot===1){
            stem(1.42); angles(5).forEach((t,i)=>leaf([0,.20+i*.19,0],t,.54-i*.055,.07,.27));
            solid([[0,1.07,0],[0,1.33,0],[0,1.64,0]],[.05,.135,.012],rust,6);
            angles(6).forEach((a,i)=>solid([vec(.075,1.15+i%2*.1,a),vec(.145,1.35+i%2*.1,a),vec(.062,1.51+i%2*.06,a)],[.044,.051,.004],rust,4));
        } else if(slot===4){
            stem(.58);angles(3).forEach((t,i)=>{
                const p=vec(.29,.46+i*.09,t);solid([[0,.22+i*.08,0],p],[.023,.012],greens[2],4);
                [-.56,0,.56].forEach(d=>leaf(p,t+d,.255,.076,.055));
                solid([p,add(p,vec(.067,-.16,t)),add(p,vec(.14,-.31,t-.32))],[.023,.045,.009],greens,5);
            });
        } else if(slot===5){
            angles(5,.3).forEach((t,i)=>{
                const p=vec(.087,.15,t),h=vec(.17,.74+.06*(i%3),t);
                solid([o,p,h],[.031,.024,.012],greens[2],4);
                for(let j=0;j<3;j++) leaf(add(p,mul(sub(h,p),.31+j*.26)),t+(.59-j*.61),.30-j*.04,.047,.25-j*.018);
            });
        } else if(slot===8){
            stem(1.1,.044);angles(4,.24).forEach((t,i)=>{
                const p=vec(.17,.32+i*.15,t),q=vec(.15,.39+i*.15,t);
                solid([[0,p[1]-.09,0],p],[.02,.014],greens[2],4);
                leaf(p,t,.32,.123,.065,greens,true);
                solid([q,add(q,vec(.05,.13,t)),add(q,vec(.085,.37,t))],[.043,.067,.005],greens,5);
            });
        } else {
            stem(1.23,.067,wood);angles(4,.4).forEach((t,i)=>{
                const p=vec(.32,.75+i*.14,t);solid([[0,p[1]-.15,0],p],[.025,.016],greens[2],4);
                palm(p,.36-i*.018,7,t);
            });
        }
    } else if(state==='young') {
        stem(slot===10?.29:.17,.023,slot===10?wood:greens[2]);
        if(slot===10) palm([.015,.29,0],.148,5,.3);
        else angles(slot===5?3:2,.24).forEach(t=>leaf([0,.12,0],t,slot===1||slot===5?.21:.145,slot===1||slot===5?.03:.063,slot===1||slot===5?.22:.09,greens,slot===8));
    } else if(state==='cargo') {
        if(slot===1){
            solid([[-.21,0,0],[-.07,.014,0],[.14,.037,0],[.20,.04,0]],[.016,.078,.068,.008],rust,6,cream);
            angles(4).forEach((t,i)=>solid([[0,.035+.06*Math.cos(t),.055*Math.sin(t)],[.1,.048+.064*Math.cos(t),.06*Math.sin(t)]],[.026,.021],rust,3));
        } else if(slot===4){
            solid([[-.23,0,.039],[-.07,.035,-.02],[.10,.033,-.021],[.23,.01,.046]],[.013,.047,.041,.008],greens,5);
            solid([[-.045,0,.10],[.017,.023,.10],[.061,0,.10]],[.029,.043,.027],cream,4,0x563720);
        } else if(slot===5){
            solid([[-.18,.012,-.025],[-.035,.038,0],[.16,.018,.035]],[.056,.092,.057],gold,6,cream);
            solid([[0,.022,0],[.09,.027,-.14]],[.056,.042],gold,5,cream);
            solid([[-.045,.03,.021],[-.04,.045,.147]],[.049,.039],gold,5,cream);
        } else if(slot===8){
            solid([[-.20,.018,0],[-.12,.025,0],[.22,.045,.023]],[.045,.075,.006],greens,5,0xdceda0);
            solid([[-.12,.01,.13],[-.047,.01,.13]],[.061,.063],greens,5,0xdceda0);
        } else {
            solid([[-.17,.01,-.028],[-.065,.047,0],[.19,.013,0]],[.066,.085,.007],[wood,0xa7713f,0x955c33],6,0xffecd5);
            solid([[-.15,.005,.11],[.02,.016,.12],[.12,.013,.156]],[.057,.074,.012],wood,5,0xffecd5);
        }
    } else {
        if(slot===5) angles(3).forEach(a=>solid([vec(.037,0,a),vec(.061,.13,a)],[.022,.019],greens[2],4,cream));
        else stem(slot===10?.25:slot===1?.19:.145, slot===10?.05:.037,slot===10?wood:slot===1?0x9e7c3c:greens[2]);
        leaf(vec(.07,.02,.9),.9,.13,slot===1?.037:.056,.052,slot===1?rust:greens,slot===8);
    }
    return arrays;
}
