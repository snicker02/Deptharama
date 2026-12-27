/* photo.js — a photograph of the relief, followed ray by ray. Grown from engine/photo.js of Delirium.
   What the camera sees is drawn anew for every sample from another point of the lens, so the picture on the relief stays as
   sharp as it is and whatever is out of focus blurs as it does through glass. From there light is followed for real: to the
   two lights, off one slope onto the next, out into the room. For that every triangle sits in a tree of boxes (bvh.js).
   While something is being moved, quick() shows the same thing with plain light. MIT, Brad Stefanov */
import { HEAD, bench } from './gl.js?v=1.2.0';
import { cast } from './bvh.js?v=1.2.0';
import { MODE } from './relief.js?v=1.2.0';

const WIDE = 4096, VQ = HEAD + 'layout(location=0) in vec2 a; void main(){ gl_Position=vec4(a,0.,1.); }';
export const add = (a, b, k = 1) => a.map((v, i) => v + b[i] * k), sub = (a, b) => a.map((v, i) => v - b[i]), dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], len = a => Math.hypot(...a), clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const norm = v => { const l = len(v) || 1; return v.map(x => x / l); }, cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const lin = hex => [1, 3, 5].map(i => (parseInt(hex.slice(i, i + 2), 16) / 255) ** 2.2);
const halton = (i, b) => { let f = 1, r = 0; while (i > 0) { f /= b; r += f * (i % b); i = Math.floor(i / b); } return r; };

const HASH = `uint hsh(uint x){ x=x*747796405u+2891336453u; x=((x>>((x>>28u)+4u))^x)*277803737u; return (x>>22u)^x; }
float h1(uint s,uint k){ return float(hsh(s*31u+k*7919u)&0xffffffu)/16777216.; }
`;
/* what everything is made of. k: how much of the picture's color the material takes on */
const STUFF = `uniform vec3 uBase, uGround, uFrameCol; uniform float uTint, uMet, uRough, uGlow, uFrameMet, uFrameRough, uWood, uGroundRough;
float grain(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f); uvec2 q=uvec2(ivec2(i)+20000); float a=h1(q.x+q.y*9973u,1u), b=h1(q.x+1u+q.y*9973u,1u), c=h1(q.x+(q.y+1u)*9973u,1u), d=h1(q.x+1u+(q.y+1u)*9973u,1u); return mix(mix(a,b,f.x),mix(c,d,f.x),f.y); }
void stuff(int mode,vec3 pic,vec2 uv,vec3 at,out vec3 alb,out float met,out float rough,out vec3 em){
  em=vec3(0.); met=0.;
  if(mode==0||mode==1){ float l=dot(pic,vec3(.2126,.7152,.0722)); alb=mix(uBase,uMet>.5?mix(pic,pic/max(l,.02)*.6,.35):pic*.92,uTint); alb=clamp(alb,vec3(.004),vec3(.96)); met=uMet; rough=uRough; em=pic*uGlow*smoothstep(.18,.75,max(l,max(pic.r,max(pic.g,pic.b))*.62))*(mode==0?1.:0.); return; }
  if(mode==3){ alb=uFrameCol; met=uFrameMet; rough=uFrameRough; if(uWood>.5){ float g=grain(vec2(uv.x*3.,uv.y*140.+grain(uv*vec2(4.,9.))*7.)), k=grain(vec2(uv.x*30.,uv.y*420.)); alb*=.55+.6*g+.25*k; } return; }
  alb=uGround*(.95+.07*grain(at.xy*vec2(26.,26.)+at.z*17.)); rough=uGroundRough; }
`;
/* the relief drawn from its heights alone, so that a brush stroke shows at once; everything around it comes with its own corners */
const VG = HEAD + `layout(location=0) in vec3 aP; layout(location=1) in vec3 aN; layout(location=2) in vec3 aU; uniform sampler2D uH, uUV; uniform float uClean; uniform vec2 uHalf, uShift, uSize, uMove; uniform float uAmount, uTan, uAsp, uFront, uNear, uFar; uniform vec3 uEye, uX, uY, uFwd; out vec3 vP, vN; out vec2 vU; flat out int vM;
float hh(ivec2 q){ ivec2 s=textureSize(uH,0); return texelFetch(uH,clamp(q,ivec2(0),s-1),0).r*uAmount; }
void main(){ vec3 p=aP, n=aN; vU=aU.xy; vM=int(aU.z);
  if(uFront>.5){ ivec2 s=textureSize(uH,0), q=ivec2(gl_VertexID%s.x,gl_VertexID/s.x), a=max(q-1,ivec2(0)), b=min(q+1,s-1); vec2 u=vec2(q)/vec2(s-1), d=2.*uHalf/vec2(s-1); p=vec3((u.x*2.-1.)*uHalf.x,(1.-u.y*2.)*uHalf.y,hh(q)); n=normalize(vec3(-(hh(ivec2(b.x,q.y))-hh(ivec2(a.x,q.y)))/(float(b.x-a.x)*d.x),(hh(ivec2(q.x,b.y))-hh(ivec2(q.x,a.y)))/(float(b.y-a.y)*d.y),1.)); vU=uClean>.5?texelFetch(uUV,q,0).xy:u; vM=0; }
  vP=p; vN=n; vec3 e=p-uEye; float z=dot(e,uFwd); vec2 c=vec2(dot(e,uX)/(uTan*uAsp),dot(e,uY)/uTan)+uShift*z; gl_Position=vec4(c*uSize+uMove*z,(uFar+uNear)/(uFar-uNear)*z-2.*uFar*uNear/(uFar-uNear),z); }`;
/* the surface under every pixel, without any light */
const FG = HEAD + HASH + STUFF + `in vec3 vP, vN; in vec2 vU; flat in int vM; uniform sampler2D uPic; uniform float uBump, uPicLod, uClean; uniform vec3 uCam; uniform vec2 uHalf; layout(location=0) out vec4 oC; layout(location=1) out vec4 oN; layout(location=2) out vec4 oP;
vec2 oct(vec3 n){ n/=abs(n.x)+abs(n.y)+abs(n.z); return n.z>=0.?n.xy:(1.-abs(n.yx))*vec2(n.x<0.?-1.:1.,n.y<0.?-1.:1.); }
float lum(vec2 u){ vec3 c=textureLod(uPic,u,uPicLod).rgb; return sqrt(dot(c,vec3(.2126,.7152,.0722))); }
void main(){ vec3 n=normalize(vN), g=cross(dFdx(vP),dFdy(vP)); g=dot(g,g)>0.?normalize(g):n; if(dot(g,uCam-vP)<0.) g=-g; if(dot(n,g)<0.) n=-n; float steep=vM==0&&uClean>.5?1.-smoothstep(.25,.6,g.z):0.; vec3 pic=mix(texture(uPic,vU,-.4).rgb,textureLod(uPic,vU,uPicLod+3.).rgb,steep), alb, em; float met, rough; stuff(vM,pic,vU,vP,alb,met,rough,em); if(met<.5) rough=mix(rough,max(rough,.9),steep);
  if(vM==0&&uBump*(1.-steep)>.001){ vec2 e=.5/1024./uHalf; vec2 d=vec2(lum(vU+vec2(e.x,0.))-lum(vU-vec2(e.x,0.)),lum(vU+vec2(0.,e.y))-lum(vU-vec2(0.,e.y))); d-=clamp(d,-.009,.009); d=clamp(d,-.2,.2); n=normalize(n+vec3(-d.x,d.y,0.)*uBump*(1.-steep)*5.); if(dot(n,g)<.05) n=normalize(n+g*(.05-dot(n,g)+.01)); }
  float glow=max(em.r,max(em.g,em.b)); vec2 e=floor((oct(g)*.5+.5)*4095.+.5); oC=vec4(pow(clamp(alb,0.,1.),vec3(1./2.2)),met); if(glow>.01) oC=vec4(pow(clamp(em/glow,0.,1.),vec3(1./2.2)),met); oN=vec4(n,glow>.01?1.+glow:rough); oP=vec4(vP,1.+e.x*4096.+e.y); }`;

const TRACE = HEAD + HASH + STUFF + `precision highp usampler2D;
uniform sampler2D uC, uN, uP, uNode, uTri, uBack, uPrev, uPic; uniform usampler2D uShade; uniform float uWas;
uniform vec3 uEye, uMid, uKeyAt, uKeyCol, uRimAt, uRimCol, uTop, uBot, uBox1, uBox2, uBox2At, uFill; uniform int uBounce; uniform float uKeyR, uRimR, uEps, uGloss, uCap, uExp, uSoftBack, uSideLod; uniform vec2 uFull, uOff, uLens; uniform uint uTurn; out vec4 o;
uint rs; float rnd(){ rs=rs*747796405u+2891336453u; uint w=((rs>>((rs>>28u)+4u))^rs)*277803737u; return float((w>>22u)^w)*2.3283064e-10; }
vec2 pair(int k){ /* evenly spread from frame to frame, and different from pixel to pixel */ vec2 r=vec2(rnd(),rnd()); if(k>4) return r; uint s=hsh(uint(gl_FragCoord.x)+hsh(uint(gl_FragCoord.y)+uint(k)*7919u)); vec2 a=k==0?vec2(.7548777,.5698403):k==1?vec2(.4142136,.7320508):k==2?vec2(.2360680,.6457513):k==3?vec2(.3166248,.6055513):vec2(.1231056,.3588989); return fract(vec2(h1(s,1u),h1(s,2u))+float(uTurn)*a); }
vec3 vn3o(vec2 e){ vec3 n=vec3(e,1.-abs(e.x)-abs(e.y)); float t=max(-n.z,0.); n.x+=n.x>=0.?-t:t; n.y+=n.y>=0.?-t:t; return normalize(n); }
ivec2 at(int i){ return ivec2(i%${WIDE},i/${WIDE}); }
/* the nearest triangle along a ray, or whether there is any before m */
bool trace(vec3 p,vec3 d,float m,bool any1,out int tri,out vec3 b){
  vec3 q=vec3(abs(d.x)<1e-8?1e-8:d.x,abs(d.y)<1e-8?1e-8:d.y,abs(d.z)<1e-8?1e-8:d.z), iv=1./q, oi=p*iv; int st[40]; int sp=0, k=0; tri=-1; b=vec3(0.,0.,m);
  for(int g=0;g<700;g++){
    if(k>=0){ int e=k*4; vec4 a0=texelFetch(uNode,at(e),0), a1=texelFetch(uNode,at(e+1),0), b0=texelFetch(uNode,at(e+2),0), b1=texelFetch(uNode,at(e+3),0);
      vec3 l=a0.xyz*iv-oi, h=a1.xyz*iv-oi, s=min(l,h), t=max(l,h); float n0=max(max(s.x,s.y),max(s.z,0.)), f0=min(min(t.x,t.y),min(t.z,b.z)); l=b0.xyz*iv-oi; h=b1.xyz*iv-oi; s=min(l,h); t=max(l,h); float n1=max(max(s.x,s.y),max(s.z,0.)), f1=min(min(t.x,t.y),min(t.z,b.z));
      bool x=n0<=f0*1.0000004, y=n1<=f1*1.0000004; int i0=int(a0.w), i1=int(b0.w); if(x&&y){ if(n1<n0){ int z=i0; i0=i1; i1=z; } if(sp<40) st[sp++]=i1; k=i0; continue; } if(x){ k=i0; continue; } if(y){ k=i1; continue; } }
    else { int c=-k, n=c&7, f=c>>3; for(int i=f;i<f+n;i++){ vec4 u=texelFetch(uTri,at(i*3),0), v=texelFetch(uTri,at(i*3+1),0), w=texelFetch(uTri,at(i*3+2),0); vec3 e1=vec3(u.w,v.xy), e2=vec3(v.zw,w.x), h=cross(q,e2); float D=dot(e1,h); if(abs(D)<1e-14) continue; D=1./D; vec3 s=p-u.xyz; float x=dot(s,h)*D; if(x<0.||x>1.) continue; vec3 r=cross(s,e1); float y=dot(q,r)*D; if(y<0.||x+y>1.) continue; float t=dot(e2,r)*D; if(t>0.&&t<b.z){ b=vec3(x,y,t); tri=i; if(any1) return true; } } }
    if(sp==0) break; k=st[--sp]; }
  return tri>=0; }
/* what a ray finds that leaves the scene: a soft room of light, with two big screens in it that shine on metal and glaze */
vec3 room(vec3 d){ vec3 c=mix(uBot,uTop,smoothstep(0.,1.,d.y*.5+.5)); float a=max(0.,dot(d,normalize(uKeyAt-uMid))), b=max(0.,dot(d,uBox2At)); return c+uBox1*smoothstep(.80,.93,a)+uBox2*smoothstep(.84,.95,b); }
/* the surface of a triangle met on the way */
void skin(int i,vec3 b,vec3 d,vec3 hit,out vec3 alb,out float met,out float rough,out vec3 em,out vec3 n,out vec3 gn){
  uvec4 a=texelFetch(uShade,at(i*2),0), c=texelFetch(uShade,at(i*2+1),0); vec4 u=texelFetch(uTri,at(i*3),0), v=texelFetch(uTri,at(i*3+1),0), w=texelFetch(uTri,at(i*3+2),0); gn=normalize(cross(vec3(u.w,v.xy),vec3(v.zw,w.x)));
  float z=1.-b.x-b.y; n=vn3o(unpackSnorm2x16(a.x))*z+vn3o(unpackSnorm2x16(a.y))*b.x+vn3o(unpackSnorm2x16(a.z))*b.y; n=dot(n,n)>1e-6?normalize(n):gn; if(dot(gn,d)>0.) gn=-gn; if(dot(n,gn)<0.) n=-n; if(dot(n,d)>-.02) n=normalize(n-d*(dot(n,d)+.02));
  vec2 uv=unpackHalf2x16(c.x)*z+unpackHalf2x16(c.y)*b.x+unpackHalf2x16(c.z)*b.y; int mode=int(c.w); vec3 pic=mode<2?textureLod(uPic,uv,uSideLod).rgb:vec3(0.); stuff(mode,pic,uv,hit,alb,met,rough,em); }
float D1(float nh,float a){ float d=nh*nh*(a*a-1.)+1.; return a*a/(3.14159*d*d); }
float V1(float nl,float nv,float a){ float k=a*.5; return .25/((nl*(1.-k)+k)*(nv*(1.-k)+k)); }
vec3 body(vec3 l,vec3 v,vec3 n,vec3 alb,float met,float rough){ float nl=max(dot(n,l),0.), nv=max(dot(n,v),.02); vec3 h=normalize(l+v); float f=pow(1.-max(dot(h,v),0.),5.); vec3 F=mix(vec3(.045*uGloss),alb,met); F+=(1.-F)*f*(1.-rough)*min(1.,uGloss); return (alb*(1.-met)*(1.-F)/3.14159+F*D1(max(dot(n,h),0.),rough*rough)*V1(nl,nv,rough*rough))*nl; }
/* a point on a ball of light, seen from p */
vec3 ball(vec3 c,float R,vec2 r,vec3 p){ vec3 k=normalize(c-p), t=normalize(abs(k.y)<.9?cross(k,vec3(0,1,0)):cross(k,vec3(1,0,0))), w=cross(k,t); float q=sqrt(r.x)*R, a=6.2831853*r.y; return c+(t*cos(a)+w*sin(a))*q-p; }
void main(){
  vec2 px=gl_FragCoord.xy; ivec2 q=ivec2(px-uOff); vec4 P=texelFetch(uP,q,0); rs=hsh(uint(px.x)+hsh(uint(px.y)+hsh(uTurn+77u))); vec3 rad=vec3(0.); vec4 was=uWas>0.?texelFetch(uPrev,ivec2(px),0):vec4(0.);
  if(P.w<.5){ o=vec4(textureLod(uBack,px/uFull+uLens,uSoftBack).rgb/uExp,0.)+was; return; }
  vec4 A=texelFetch(uC,q,0), N=texelFetch(uN,q,0); vec3 p=P.xyz, d=normalize(p-uEye), n=normalize(N.xyz), alb=pow(A.rgb,vec3(2.2)); float e=P.w-1.; vec3 gn=vn3o(vec2(floor(e/4096.),mod(e,4096.))/4095.*2.-1.); if(dot(gn,d)>0.) gn=-gn; if(dot(n,gn)<0.) n=-n; if(dot(n,d)>-.02) n=normalize(n-d*(dot(n,d)+.02)); float met=A.a, rough=N.w;
  vec3 thr=vec3(1.), em=vec3(0.); if(rough>1.){ em=alb*(rough-1.); alb*=.5; rough=uRough; }
  /* one loop with a single search in it: the shadow rays to both lights and the way on take turns. Written out one after the
     other, the search would be pasted in at every place, and Windows would take a minute over it */
  int stage=0, b=0; float pick1=0.; vec2 r=vec2(0.); vec3 v=-d, s=p;
  for(int it=0;it<24;it++){
    vec3 l=vec3(0.), pend=vec3(0.); float far=1e6; bool go=false;
    if(stage==0){ rad+=min(thr*em,vec3(b==0?40.:uCap)); if(b>=uBounce){ rad+=thr*(alb*uFill); break; } v=-d; s=p+gn*uEps; r=pair(b*2); pick1=rnd(); stage=1; }
    if(stage==1){ vec3 to=ball(uKeyAt,uKeyR,r,p), k=uKeyAt-uMid; float L=length(to); l=to/L; far=L-uEps*2.; pend=thr*uKeyCol*min(2.2,dot(k,k)/(L*L)); go=true; }
    else if(stage==2){ if(uRimCol.r+uRimCol.g+uRimCol.b>.001){ vec3 to=ball(uRimAt,uRimR,vec2(rnd(),rnd()),p), k=uRimAt-uMid; float L=length(to); l=to/L; far=L-uEps*2.; pend=thr*uRimCol*min(2.2,dot(k,k)/(L*L)); go=true; } }
    else { /* and on to wherever the light may have come from */
      r=pair(b*2+1); float nv=max(dot(n,v),.02), f0=pow(1.-nv,5.); vec3 F=mix(vec3(.045*uGloss),alb,met); F+=(1.-F)*f0*(1.-rough)*min(1.,uGloss); float pS=mix(clamp(dot(F,vec3(.333))*2.,.06,.6),1.,met); vec3 t=normalize(abs(n.y)<.9?cross(n,vec3(0,1,0)):cross(n,vec3(1,0,0))), w=cross(n,t); float an=6.2831853*r.y;
      if(pick1<pS){ float a=rough*rough, c2=sqrt((1.-r.x)/(1.+(a*a-1.)*r.x)), s2=sqrt(max(0.,1.-c2*c2)); vec3 h=t*cos(an)*s2+w*sin(an)*s2+n*c2; l=reflect(d,h); float nl=dot(n,l); if(nl<=0.) break; thr*=F*V1(nl,nv,a)*4.*nl*max(dot(v,h),0.)/max(c2,.01)/pS; }
      else { float q1=sqrt(r.x); l=t*cos(an)*q1+w*sin(an)*q1+n*sqrt(max(0.,1.-r.x)); thr*=alb*(1.-met)*(1.-F)/(1.-pS); }
      if(dot(gn,l)<=0.) break; thr=min(thr,vec3(4.)); if(max(thr.x,max(thr.y,thr.z))<.004) break; go=true; }
    if(stage<3&&go){ go=dot(l,n)>0.&&dot(l,gn)>0.; if(go){ pend=min(pend*body(l,v,n,alb,met,rough),vec3(uCap)); go=max(pend.x,max(pend.y,pend.z))>.0008; } }
    if(go){ int tri; vec3 hit; bool any1=trace(s,l,far,stage<3,tri,hit);
      if(stage<3){ if(!any1) rad+=pend; }
      else { if(!any1){ rad+=min(thr*room(l),vec3(uCap)); break; } p=s+l*hit.z; d=l; skin(tri,hit,d,p,alb,met,rough,em,n,gn); b++; stage=0; continue; } }
    stage++;
  }
  if(any(isnan(rad))||any(isinf(rad))) rad=vec3(0.); o=vec4(rad,1.)+was; }`;
const TONE = `vec3 film(vec3 x){ return clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.,1.); }
/* the light that film turns into this color */
vec3 unfilm(vec3 y){ y=min(y,vec3(.97)); vec3 a=2.51-2.43*y, b=.03-.59*y, c=-.14*y; return (-b+sqrt(max(b*b-4.*a*c,0.)))/(2.*a); }`;
/* what stands behind it all: a studio wall far out of focus, with lights in the picture's own colors */
const BACK = HEAD + HASH + TONE + `uniform vec2 uRes; uniform float uBokeh; uniform vec3 uTop, uBot, uCols[5]; out vec4 o;
void main(){ vec2 u=gl_FragCoord.xy/uRes; float A=uRes.x/uRes.y; vec2 v=(u-.5)*vec2(A,1.); vec3 c=mix(uBot,uTop,smoothstep(-.6,.65,v.y)); c=mix(c,uTop*1.25,.6*exp(-dot(v,v)*3.5));
  for(int k=0;k<2;k++){ float n=k==0?3.2:6.; vec2 g=v*n+vec2(7.3*float(k),2.7), i=floor(g); for(int y=-1;y<2;y++)for(int x=-1;x<2;x++){ vec2 e=i+vec2(x,y); uint s=hsh(uint(int(e.x)+300)+hsh(uint(int(e.y)+300)+uint(k)*91u)); if(h1(s,1u)>.5) continue; float r=mix(.18,.42,h1(s,2u)), l=length(g-e-.5-(vec2(h1(s,3u),h1(s,4u))-.5)*.6)/r; vec3 t=uCols[int(h1(s,5u)*5.)]; c+=(1.-smoothstep(.90,1.,l))*(.7+.3*smoothstep(.6,.95,l))*mix(t,uTop,.4)*uBokeh*(.10+.5*h1(s,6u)); } }
  o=vec4(unfilm(min(c,vec3(.97))),1.); }`;
/* plain light for while something moves: the key light with a shadow felt out along the heights */
const QUICK = HEAD + TONE + `uniform sampler2D uC, uN, uP, uBack, uH; uniform vec3 uKeyAt, uKeyCol, uRimAt, uRimCol, uTop, uBot, uEye; uniform vec2 uRes, uHalf; uniform float uExp, uAmount, uKeyR; out vec4 o;
void main(){ vec2 u=gl_FragCoord.xy/uRes; ivec2 q=ivec2(u*vec2(textureSize(uP,0))); q=min(q,textureSize(uP,0)-1); vec4 P=texelFetch(uP,q,0); if(P.w<.5){ o=vec4(pow(film(texture(uBack,u).rgb),vec3(1./2.2)),1.); return; }
  vec4 A=texelFetch(uC,q,0), N=texelFetch(uN,q,0); vec3 alb=pow(A.rgb,vec3(2.2)), n=normalize(N.xyz), l=normalize(uKeyAt-P.xyz), m=normalize(uRimAt-P.xyz), v=normalize(uEye-P.xyz); float lit=1.;
  for(int i=1;i<=28;i++){ float t=.014*float(i)*(1.+float(i)*.05); vec3 p=P.xyz+n*.006+l*t; vec2 w=vec2(p.x/uHalf.x*.5+.5,.5-p.y/uHalf.y*.5); if(p.z>uAmount*1.25) break; if(any(lessThan(w,vec2(0.)))||any(greaterThan(w,vec2(1.)))) continue; ivec2 s=textureSize(uH,0); float h=texelFetch(uH,ivec2(w*vec2(s-1)+.5),0).r*uAmount; lit=min(lit,1.-smoothstep(0.,.01+t*uKeyR*.25,h-p.z)); }
  vec3 h=normalize(l+v); float r=N.w>1.?.5:N.w, sp=pow(max(dot(n,h),0.),2./max(r*r*r*r,.002))*(.06+A.a)*.5/max(r*r,.05); vec3 amb=mix(uBot,uTop,n.y*.5+.5);
  vec3 c=alb*(uKeyCol*max(dot(n,l),0.)*lit/3.1416+uRimCol*max(dot(n,m),0.)/3.1416+amb)+mix(vec3(1.),alb,A.a)*uKeyCol*sp*lit*max(dot(n,l),0.)*.3; if(N.w>1.) c+=alb*(N.w-1.);
  o=vec4(pow(film(c*uExp),vec3(1./2.2)),1.); }`;
const SMALL = HEAD + `uniform sampler2D uC; uniform vec2 uRes; out vec4 o; void main(){ ivec2 s=textureSize(uC,0), q=ivec2(gl_FragCoord.xy/uRes*vec2(s)); vec4 c=vec4(0.); int k=max(1,int(float(s.y)/uRes.y)); for(int y=0;y<4;y++)for(int x=0;x<4;x++){ vec4 t=texelFetch(uC,min(q+ivec2(x,y)*k/4,s-1),0); c+=t; } o=c/16.; }`;
const DEVELOP = HEAD + TONE + `uniform sampler2D uC, uB; uniform float uCount, uExp, uGrain, uVig, uSat, uCon, uBloom; uniform vec2 uRes; out vec4 o;
float h(vec2 p){ return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453); }
void main(){ vec2 s=vec2(textureSize(uC,0)), u=gl_FragCoord.xy/uRes; vec3 c=texelFetch(uC,ivec2(u*s),0).rgb/uCount, g=vec3(0.); for(int i=0;i<4;i++) g+=textureLod(uB,u,float(i)*1.2+.8).rgb/uCount*.25; c=mix(c,g,uBloom*.16); c+=max(g-1.2/uExp,0.)*uBloom*.5;
  c=pow(film(c*uExp),vec3(1./2.2)); float l=dot(c,vec3(.299,.587,.114)); c=mix(vec3(l),c,uSat); c=mix(c,c*c*(3.-2.*c),uCon); vec2 v=(u-.5)*2.; c*=1.-uVig*.40*smoothstep(.35,1.9,dot(v,v)); float k=1000./uRes.y; vec2 f=floor(gl_FragCoord.xy*min(1.,k*1.4)); c+=(h(f)+h(f+17.)-1.)*uGrain*.075*(1.-abs(l-.45)); o=vec4(clamp(c+(h(f+5.)-.5)/255.,0.,1.),1.); }`;

export const FINISHES = {   // tint: how much of the picture's color each one takes on when chosen; shine: how smooth it is
  picture: { name: 'As pictured', base: '#d8d2c8', met: 0, tint: 1, shine: .45 },
  glazed: { name: 'Glazed tile', base: '#e8e4da', met: 0, tint: 1, shine: .88 },
  plaster: { name: 'White plaster', base: '#efeae0', met: 0, tint: 0, shine: .15 },
  clay: { name: 'Terracotta', base: '#c9744f', met: 0, tint: .12, shine: .2 },
  stone: { name: 'Dark slate', base: '#5a6068', met: 0, tint: .15, shine: .5 },
  bronze: { name: 'Bronze', base: '#c89a66', met: 1, tint: .12, shine: .66 },
  gold: { name: 'Gold', base: '#ffd37a', met: 1, tint: 0, shine: .74 },
  silver: { name: 'Silver', base: '#f0f0ee', met: 1, tint: 0, shine: .72 },
  foil: { name: 'Colored metal', base: '#e8e8e8', met: 1, tint: .9, shine: .72 }
};
export const FRAMES = { none: { name: 'None' }, black: { name: 'Black', c: '#1b1a1a', rough: .35 }, white: { name: 'White', c: '#ece8df', rough: .45 }, wood: { name: 'Wood', c: '#8a5a35', rough: .45, wood: 1 }, gold: { name: 'Gold', c: '#e9bd6a', rough: .32, met: 1 } };
const FINAL = new Set(['exposure', 'grain', 'vig', 'sat', 'con', 'bloom']), CAMERA = new Set(['yaw', 'pitch', 'zoom', 'panX', 'panY', 'fov', 'blur', 'focus']);

export class Photo {
  constructor(gl, lean) {
    this.gl = gl; this.lean = lean; this.n = 0; this.exp = .5; this.look = null; this.metered = false; this.blend = false; this.mesh = 0; this.garbage = [];
    if (!gl.getExtension('EXT_color_buffer_float')) throw new Error('This device cannot follow light: its graphics lack floating-point pictures.');
    this.blend = !!gl.getExtension('EXT_float_blend'); this.af = gl.getExtension('EXT_texture_filter_anisotropic');
    const K = this.K = bench(gl); this.pG = K.prog(VG, FG); this.pR = K.prog(VQ, TRACE); this.pQ = K.prog(VQ, QUICK); this.pB = K.prog(VQ, BACK); this.pS = K.prog(VQ, SMALL); this.pD = K.prog(VQ, DEVELOP); this.strip = lean ? .02 : .04;
    this.vF = gl.createVertexArray(); this.iF = gl.createBuffer(); this.vA = gl.createVertexArray(); this.bA = gl.createBuffer(); gl.bindVertexArray(this.vA); gl.bindBuffer(gl.ARRAY_BUFFER, this.bA); for (let i = 0; i < 3; i++) { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, 3, gl.FLOAT, false, 36, i * 12); } gl.bindVertexArray(null);
  }
  /* ── the scene ── */
  picture(src, w, h) {
    const { gl } = this; if (this.tPic) gl.deleteTexture(this.tPic); const t = this.tPic = gl.createTexture(); this.picW = w; this.picH = h; gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, t); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.texImage2D(gl.TEXTURE_2D, 0, gl.SRGB8_ALPHA8, gl.RGBA, gl.UNSIGNED_BYTE, src); gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE); if (this.af) gl.texParameterf(gl.TEXTURE_2D, this.af.TEXTURE_MAX_ANISOTROPY_EXT, 8);
  }
  /* new heights: the quick view has them at once; the photo waits for sorted() */
  heights(G, H, amount, A, U = null) {
    const { gl } = this, same = this.G && this.G.gw === G.gw && this.G.gh === G.gh; this.G = G; this.H = H; this.amount = amount; gl.activeTexture(gl.TEXTURE0);
    if (!same) { if (this.tH) gl.deleteTexture(this.tH); this.tH = this.K.tex(G.gw, G.gh, gl.R32F, gl.RED, gl.FLOAT);
      const I = new Uint32Array((G.gw - 1) * (G.gh - 1) * 6); let k = 0; for (let j = 0; j < G.gh - 1; j++) for (let i = 0; i < G.gw - 1; i++) { const a = j * G.gw + i; I[k++] = a; I[k++] = a + G.gw; I[k++] = a + 1; I[k++] = a + 1; I[k++] = a + G.gw; I[k++] = a + G.gw + 1; } gl.bindVertexArray(this.vF); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.iF); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, I, gl.STATIC_DRAW); gl.bindVertexArray(null); this.nF = I.length; }
    gl.bindTexture(gl.TEXTURE_2D, this.tH); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, G.gw, G.gh, gl.RED, gl.FLOAT, H);
    this.clean = U ? 1 : 0; if (this.tU && !(same && U)) { gl.deleteTexture(this.tU); this.tU = null; } if (U) { this.tU ||= this.K.tex(G.gw, G.gh, gl.RG32F, gl.RG, gl.FLOAT); gl.bindTexture(gl.TEXTURE_2D, this.tU); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, G.gw, G.gh, gl.RG, gl.FLOAT, U); }
    gl.bindBuffer(gl.ARRAY_BUFFER, this.bA); gl.bufferData(gl.ARRAY_BUFFER, A, gl.DYNAMIC_DRAW); gl.bindBuffer(gl.ARRAY_BUFFER, null); this.nA = A.length / 9; this.fresh = false; this.job = null; this.n = 0;
  }
  sorted(V) {
    const { gl } = this; for (const k of ['tN', 'tT', 'tS']) if (this[k]) gl.deleteTexture(this[k]);
    const put = (A, i, f, t) => { const n = A.length / 4, hh = Math.ceil(n / WIDE), x = gl.createTexture(); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, x); gl.texStorage2D(gl.TEXTURE_2D, 1, i, WIDE, hh); const full = Math.floor(n / WIDE); if (full) gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, WIDE, full, f, t, A.subarray(0, full * WIDE * 4)); if (n > full * WIDE) gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, full, n - full * WIDE, 1, f, t, A.subarray(full * WIDE * 4)); [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER].forEach(k => gl.texParameteri(gl.TEXTURE_2D, k, gl.NEAREST)); return x; };
    this.tN = put(V.nodes, gl.RGBA32F, gl.RGBA, gl.FLOAT); this.tT = put(V.tris, gl.RGBA32F, gl.RGBA, gl.FLOAT); this.tS = put(V.shade, gl.RGBA32UI, gl.RGBA_INTEGER, gl.UNSIGNED_INT); this.V = { nodes: V.nodes, tris: V.tris }; this.count = V.n; this.fresh = true; this.metered = false; this.restart(); this.aim();
  }
  get ready() { return !!(this.fresh && this.look && this.a); }
  size(w, h) {
    const { gl, K } = this; this.W = w; this.H2 = h; (this.bufs || []).forEach(f => f()); this.bufs = [];
    const tex = (...a) => { const x = K.tex(...a); this.bufs.push(() => gl.deleteTexture(x)); return x; }, fb = (c, d) => { const x = K.fbo(c, d); this.bufs.push(() => gl.deleteFramebuffer(x)); return x; };
    const most = this.lean ? 1024 : 2048; this.tw = Math.min(w, most); this.th = Math.min(h, this.lean ? 1024 : 1536); const { tw, th } = this; this.g = [tex(tw, th, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE), tex(tw, th, gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT), tex(tw, th, gl.RGBA32F, gl.RGBA, gl.FLOAT)]; this.fG = fb(this.g, tex(tw, th, gl.DEPTH_COMPONENT24, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT));
    this.a = Array.from({ length: this.blend ? 1 : 2 }, () => { const t = tex(w, h, gl.RGBA32F, gl.RGBA, gl.FLOAT); return { t, f: fb([t]) }; }); this.sw = Math.max(16, Math.round(w / 4)); this.sh = Math.max(16, Math.round(h / 4)); this.b = tex(this.sw, this.sh, gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT, true); this.fB = fb([this.b]);
    const k = Math.min(1, 1400 / Math.max(w, h)); this.kw = Math.round(w * k); this.kh = Math.round(h * k); this.k = tex(this.kw, this.kh, gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT, true); this.fK = fb([this.k]); this.top = null; this.restart(); if (this.look) { this.aim(); this.backdrop(); }
  }
  restart() { this.n = 0; this.job = null; }

  /* ── the camera ── */
  lens() {
    const L = this.look, { hx, hy } = this.G, asp = this.W / this.H2, tn = Math.tan(L.fov * Math.PI / 360), w = this.wide || 0, D = Math.max((hy + w) / tn, (hx + w) / (tn * asp)) * 1.13 + this.amount * .4, dist = D / L.zoom;
    const y = L.yaw * Math.PI / 180, p = L.pitch * Math.PI / 180, at = [L.panX, L.panY, this.amount * .35], eye = add(at, [Math.sin(y) * Math.cos(p), Math.sin(p), Math.cos(y) * Math.cos(p)], dist); if (L.place === 'table') eye[1] = Math.max(eye[1], -hy - w + .06); if (L.place === 'wall') eye[2] = Math.max(eye[2], .05);
    const f = norm(sub(at, eye)), X = norm(cross(f, [0, 1, 0])), Y = cross(X, f); return { eye, f, X, Y, tn, asp, dist, at };
  }
  /* sample i: somewhere on the lens */
  cam(i) { const C = this.C, r = Math.sqrt(halton(i + 1, 11)) * this.A, a = halton(i + 1, 13) * Math.PI * 2, x = r * Math.cos(a), y = r * Math.sin(a); return { ...C, eye: C.eye.map((e, j) => e + C.X[j] * x + C.Y[j] * y), sh: [x / this.F, y / this.F], jit: [halton(i + 1, 2) - .5, halton(i + 1, 3) - .5] }; }
  /* the place in the scene under a spot of the picture (0..1 from the lower left), or null */
  spot(p) { if (!this.V || !this.C) return null; const { eye, f, X, Y, tn, asp } = this.C, d = norm([0, 1, 2].map(i => f[i] + X[i] * (p[0] * 2 - 1) * tn * asp + Y[i] * (p[1] * 2 - 1) * tn)), t = cast(this.V, eye, d); return t < 0 ? null : add(eye, d, t); }
  /* where a place in the scene lies in the picture */
  seen(q) { const { eye, f, X, Y, tn, asp } = this.C, e = sub(q, eye), z = dot(e, f); return [dot(e, X) / z / tn / asp * .5 + .5, dot(e, Y) / z / tn * .5 + .5]; }
  aim() {
    if (!this.look || !this.G || !this.W) return; const L = this.look, C = this.C = this.lens(); let q = L.focus; if (q && q.uv) q = this.onRelief(q.uv);
    if (q) this.F = dot(sub(q, C.eye), C.f);
    else if (this.V) { const D = []; for (let j = -3; j <= 3; j++) for (let i = -3; i <= 3; i++) if (Math.hypot(i, j) < 3.7) { const s = this.spot([.5 + i * .085, .52 + j * .075]); if (s) D.push(dot(sub(s, C.eye), C.f)); } D.sort((a, b) => a - b); this.F = D.length ? D[Math.floor(D.length * .28)] : C.dist; } else this.F = C.dist;
    this.F = Math.max(.03, this.F); this.A = this.F * C.tn * .5 * L.blur ** 1.6; this.restart();
  }
  onRelief([u, v]) { const { hx, hy, gw, gh } = this.G; return [(u * 2 - 1) * hx, (1 - v * 2) * hy, this.H[Math.round(clamp(v, 0, 1) * (gh - 1)) * gw + Math.round(clamp(u, 0, 1) * (gw - 1))] * this.amount]; }
  uvAt(q) { const { hx, hy } = this.G; return [q[0] / hx * .5 + .5, .5 - q[1] / hy * .5]; }

  /* ── how it is to look ── */
  set(L) {
    const old = this.look; this.look = L; if (!this.G || !this.W) return; const changed = old ? Object.keys(L).filter(k => JSON.stringify(L[k]) !== JSON.stringify(old[k])) : null; if (changed && !changed.length) return;
    if (changed && changed.every(k => FINAL.has(k))) return;      // only developed differently: no new light needed
    if (!changed || changed.some(k => !FINAL.has(k) && !CAMERA.has(k))) { this.metered = false; this.light(); this.backdrop(); }
    this.aim();
  }
  light() {
    const L = this.look, F = FINISHES[L.finish], R = FRAMES[L.frame], mid = this.mid = [0, 0, this.amount * .4], from = (a, e, D) => { a *= Math.PI / 180; e *= Math.PI / 180; return add(mid, [Math.cos(a) * Math.cos(e), Math.sin(a) * Math.cos(e), Math.sin(e)], D); }, D = 4.2, warm = [1 + .16 * (L.warm * 2 - 1) + .06, 1, 1 - .34 * (L.warm * 2 - 1) - .08], key = from(L.angle, L.height, D), rim = from(L.angle2, 24, D);
    this.U = { uKeyAt: key, uKeyR: D * (.012 + .05 * L.soft + .26 * L.soft * L.soft), uKeyCol: warm.map(q => q * 9.5 * L.key), uRimAt: rim, uRimR: D * .14, uRimCol: lin(L.color2).map(q => q * 9 * L.key2), uTop: [.92, .98, 1.1].map(q => q * .42 * L.fill), uBot: [.15, .14, .135].map(q => q * L.fill), uBox1: warm.map(q => q * 2.8 * L.key), uBox2: [1.3, 1.6, 2.1].map(q => q * L.fill), uBox2At: norm([-(key[0] - mid[0]), 1.2, 2.2]), uFill: [.22, .23, .25].map(q => q * L.fill), uGloss: F.met ? 1 : .35 + 1.3 * L.shine, uCap: this.lean ? 5 : 9,
      uBase: lin(F.base), uMet: F.met, uTint: L.tint, uRough: .92 - .82 * L.shine, uGlow: L.glow * L.glow * 9, uBump: L.bump, uGround: lin(L.wall), uGroundRough: L.place === 'table' ? .55 : .8, uFrameCol: lin(R.c || '#808080'), uFrameMet: R.met || 0, uFrameRough: R.rough || .5, uWood: R.wood || 0 };
  }
  backdrop() {
    const { gl, K, pB: p, look: L } = this, c = lin(L.wall); gl.bindFramebuffer(gl.FRAMEBUFFER, this.fK); gl.viewport(0, 0, this.kw, this.kh); gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.useProgram(p.p); K.uni(p, { uRes: [this.kw, this.kh], uBokeh: L.bokeh * 2, uTop: c.map(q => q * .62 + .006), uBot: c.map(q => q * .10 + .002) }); gl.uniform3fv(p.u.uCols, new Float32Array((this.colors || Array(5).fill('#c0a080')).flatMap(lin))); K.tri();
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.k); gl.generateMipmap(gl.TEXTURE_2D); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T].forEach(k => gl.texParameteri(gl.TEXTURE_2D, k, gl.MIRRORED_REPEAT));
  }

  /* ── what the camera sees, into the part of a W × H picture that starts at x, y ── */
  surface(q, W, H, x, y, tw = this.tw, th = this.th) {
    const { gl, K, pG: p, G } = this; gl.bindFramebuffer(gl.FRAMEBUFFER, this.fG); gl.viewport(0, 0, tw, th); gl.disable(gl.SCISSOR_TEST); gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LESS); gl.depthMask(true); gl.disable(gl.BLEND); gl.disable(gl.CULL_FACE); for (let k = 0; k < 3; k++) gl.clearBufferfv(gl.COLOR, k, [0, 0, 0, 0]); gl.clearBufferfv(gl.DEPTH, 0, [1]);
    gl.useProgram(p.p); K.bind(p, 'uPic', 0, this.tPic); K.bind(p, 'uH', 1, this.tH); K.bind(p, 'uUV', 2, this.tU || this.tH); const s = [W / tw, H / th];
    K.uni(p, { ...this.U, uClean: this.clean, uHalf: [G.hx, G.hy], uAmount: this.amount, uTan: q.tn, uAsp: q.asp, uNear: Math.max(.004, q.dist * .015), uFar: 90, uEye: q.eye, uCam: q.eye, uX: q.X, uY: q.Y, uFwd: q.f, uShift: [q.sh[0] / (q.tn * q.asp), q.sh[1] / q.tn], uSize: s, uMove: [s[0] - 1 - 2 * x / tw + 2 * q.jit[0] / tw, s[1] - 1 - 2 * y / th + 2 * q.jit[1] / th], uPicLod: Math.max(0, Math.log2(Math.max(this.picW, this.picH) / 1024)), uFront: 1 });
    gl.bindVertexArray(this.vF); gl.drawElements(gl.TRIANGLES, this.nF, gl.UNSIGNED_INT, 0); gl.uniform1f(p.u.uFront, 0); gl.bindVertexArray(this.vA); gl.drawArrays(gl.TRIANGLES, 0, this.nA); gl.bindVertexArray(null);
  }
  quick() {
    if (!this.look || !this.G || !this.a) return; const { gl, K, pQ: p } = this, C = this.C = this.lens(); this.restart();
    this.surface({ ...C, sh: [0, 0], jit: [0, 0] }, this.tw, this.th, 0, 0); gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, this.W, this.H2); gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.useProgram(p.p);
    K.bind(p, 'uC', 0, this.g[0]); K.bind(p, 'uN', 1, this.g[1]); K.bind(p, 'uP', 2, this.g[2]); K.bind(p, 'uBack', 3, this.k); K.bind(p, 'uH', 4, this.tH); K.uni(p, { ...this.U, uEye: C.eye, uRes: [this.W, this.H2], uHalf: [this.G.hx, this.G.hy], uAmount: this.amount, uExp: this.exp * 2 ** this.look.exposure }); K.tri();
  }

  /* ── one more sample, or as much of one as fits into ms ── */
  *sample() {
    const { gl, K, pR, W, H2: H, U, g } = this, i = this.n, q = this.cam(i); let to = this.a[0], from = this.a[1] || null; if (from && i % 2) [to, from] = [from, to];
    for (let y = 0; y < H; y += this.th) for (let x = 0; x < W; x += this.tw) { this.surface(q, W, H, x, y); const w = Math.min(this.tw, W - x), h = Math.min(this.th, H - y);
      for (let s = 0; s < h;) { const k = Math.min(h - s, Math.max(4, Math.ceil(this.strip * h)));
        gl.bindFramebuffer(gl.FRAMEBUFFER, to.f); gl.enable(gl.SCISSOR_TEST); gl.scissor(x, y + s, w, k); gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND); if (!i) gl.clearBufferfv(gl.COLOR, 0, [0, 0, 0, 0]); if (this.blend) { gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); } gl.viewport(0, 0, W, H); gl.useProgram(pR.p);
        [['uC', g[0]], ['uN', g[1]], ['uP', g[2]], ['uNode', this.tN], ['uTri', this.tT], ['uShade', this.tS], ['uBack', this.k], ['uPrev', from ? from.t : this.k], ['uPic', this.tPic]].forEach(([n, t], u) => K.bind(pR, n, u, t));
        K.uni(pR, { ...U, uMid: this.mid, uEye: q.eye, uEps: Math.max(3e-4, this.F * 1.6e-4), uExp: this.exp, uWas: from && i ? 1 : 0, uBounce: this.lean ? 3 : 4, uTurn: i, uOff: [x, y], uFull: [W, H], uLens: [-q.sh[0] / (2 * q.tn * q.asp), -q.sh[1] / (2 * q.tn)], uSoftBack: Math.max(0, Math.log2(1 + this.A / this.F / q.tn * this.kh * .16)), uSideLod: Math.max(0, Math.log2(Math.max(this.picW, this.picH) / 700)) }); K.tri(); gl.disable(gl.SCISSOR_TEST); gl.disable(gl.BLEND); s += k; yield k / H; } }
    this.n++; this.top = to;
  }
  /* works for about ms, and says how many samples there are */
  async work(ms = 30) {
    const { gl } = this, t0 = performance.now();
    do { this.job ||= this.sample(); const j = this.job, t = performance.now(), r = j.next();
      if (r.done) { this.job = null; if (this.n === 5 && !this.metered) this.meter(); }
      else { await this.K.caughtUp(); if (gl.isContextLost()) throw new Error('The graphics card ran out of room. Try a smaller size.'); const d = performance.now() - t; if (d > 90) this.strip = Math.max(.01, this.strip * .6); else if (d < 25) this.strip = Math.min(1, this.strip * 1.5); if (!this.ready) break; }
    } while (performance.now() - t0 < ms); return this.n;
  }
  small() { const { gl, K, pS: p } = this; gl.bindFramebuffer(gl.FRAMEBUFFER, this.fB); gl.viewport(0, 0, this.sw, this.sh); gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.useProgram(p.p); K.bind(p, 'uC', 0, this.top.t); K.uni(p, { uRes: [this.sw, this.sh] }); K.tri(); }
  /* a light meter: the bright part of what stands there gets a light tone that still has room above it */
  meter() {
    const { gl } = this, w = this.sw, h = this.sh, b = new Float32Array(w * h * 4), L = []; this.small(); gl.readPixels(0, 0, w, h, gl.RGBA, gl.FLOAT, b); for (let i = 0; i < b.length; i += 4 * 7) if (b[i + 3] > this.n * .5) L.push((.3 * b[i] + .59 * b[i + 1] + .11 * b[i + 2]) / this.n); L.sort((a, b) => a - b);
    const hi = L[Math.floor(L.length * .9)] || .5, mid = L[Math.floor(L.length * .5)] || .2, e = clamp(Math.min(.46 / Math.max(hi, .01), .20 / Math.max(mid, .004)), .015, 12); this.metered = true; if (Math.abs(Math.log2(e / this.exp)) > .06) { this.exp = e; this.n = 0; }
  }
  /* develop what has been gathered, on the canvas */
  show() { if (!this.top || !this.n) return; const { gl, K, pD: p, look: L } = this; this.small(); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.b); gl.generateMipmap(gl.TEXTURE_2D); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, this.W, this.H2); gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.useProgram(p.p); K.bind(p, 'uC', 0, this.top.t); K.bind(p, 'uB', 1, this.b); K.uni(p, { uCount: this.n, uExp: this.exp * 2 ** L.exposure, uGrain: L.grain, uVig: L.vig, uSat: L.sat, uCon: L.con, uBloom: L.bloom, uRes: [this.W, this.H2] }); K.tri(); }
}
