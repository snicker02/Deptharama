/* photo.js — a photograph of the relief, followed ray by ray. Grown from engine/photo.js of Delirium.
   What the camera sees is drawn anew for every sample from another point of the lens, so the picture on the relief stays as
   sharp as it is and whatever is out of focus blurs as it does through glass. From there light is followed for real: to the
   two lights, off one slope onto the next, out into the room. For that every triangle sits in a tree of boxes (bvh.js).
   While something is being moved, quick() shows the same thing with plain light. MIT, Brad Stefanov */
import { HEAD, bench } from './gl.js?v=1.3.0';
import { cast } from './bvh.js?v=1.3.0';
import { MODE } from './relief.js?v=1.3.0';

/* a block of 64 × 64 × 64 soft random values, eight cells wide, that repeats on every side */
function clouds() {
  const n = 64, O = new Uint8Array(n * n * n), rand = (x, y, z, c, k) => { let h = Math.imul((x + c) % c, 374761393) + Math.imul((y + c) % c, 668265263) + Math.imul((z + c) % c, 2147483647) + k * 974711 | 0; h = Math.imul(h ^ h >>> 13, 1274126177); return ((h ^ h >>> 16) >>> 0) / 4294967296; };
  const add = (c, k, amp, S) => { const G = new Float32Array(c * c * c), s = n / c; for (let z = 0; z < c; z++) for (let y = 0; y < c; y++) for (let x = 0; x < c; x++) G[(z * c + y) * c + x] = rand(x, y, z, c, k); const I = [], F = []; for (let i = 0; i < n; i++) { const q = i / s; I[i] = Math.floor(q); const f = q - I[i]; F[i] = f * f * (3 - 2 * f); }
    for (let z = 0, o = 0; z < n; z++) for (let y = 0; y < n; y++) { const z0 = I[z] * c, z1 = (I[z] + 1) % c * c, y0 = I[y], y1 = (y0 + 1) % c, a = (z0 + y0) * c, b = (z0 + y1) * c, d = (z1 + y0) * c, e = (z1 + y1) * c, fy = F[y], fz = F[z]; for (let x = 0; x < n; x++, o++) { const p = I[x], q = (p + 1) % c, f = F[x], m = k => G[k + p] + (G[k + q] - G[k + p]) * f, u = m(a) + (m(b) - m(a)) * fy, v = m(d) + (m(e) - m(d)) * fy; S[o] += (u + (v - u) * fz) * amp; } } };
  const S = new Float32Array(n * n * n); add(8, 1, .65, S); add(16, 2, .35, S); for (let i = 0; i < O.length; i++) O[i] = Math.round(S[i] * 255); return [O, n];
}
const WIDE = 4096, VQ = HEAD + 'layout(location=0) in vec2 a; void main(){ gl_Position=vec4(a,0.,1.); }';
export const add = (a, b, k = 1) => a.map((v, i) => v + b[i] * k), sub = (a, b) => a.map((v, i) => v - b[i]), dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], len = a => Math.hypot(...a), clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const norm = v => { const l = len(v) || 1; return v.map(x => x / l); }, cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const lin = hex => [1, 3, 5].map(i => (parseInt(hex.slice(i, i + 2), 16) / 255) ** 2.2);
const halton = (i, b) => { let f = 1, r = 0; while (i > 0) { f /= b; r += f * (i % b); i = Math.floor(i / b); } return r; };

const HASH = `uint hsh(uint x){ x=x*747796405u+2891336453u; x=((x>>((x>>28u)+4u))^x)*277803737u; return (x>>22u)^x; }
float h1(uint s,uint k){ return float(hsh(s*31u+k*7919u)&0xffffffu)/16777216.; }
`;
/* what everything is made of. The relief can be of two materials, the second for its far parts: uM1 color and metal; uM2 how much of
   the picture's color, roughness, gloss, pattern; uM3 how far light travels inside, for red, green and blue, and whether it is glass */
const STUFF = `uniform vec4 uM1[2], uM2[2], uM3[2]; uniform vec3 uGround, uFrameCol, uSheet[16]; uniform float uGlow, uFrameMet, uFrameRough, uWood, uGroundRough, uTwo, uSheets, uAmount; uniform vec2 uHalf; uniform sampler2D uMask, uH;
float mGloss, mClear; vec3 mDeep;
float grain(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f); uvec2 q=uvec2(ivec2(i)+20000); float a=h1(q.x+q.y*9973u,1u), b=h1(q.x+1u+q.y*9973u,1u), c=h1(q.x+(q.y+1u)*9973u,1u), d=h1(q.x+1u+(q.y+1u)*9973u,1u); return mix(mix(a,b,f.x),mix(c,d,f.x),f.y); }
/* soft clouds in space, from a small block of them that repeats (worked out here, a shader of this size would take Windows many seconds) */
uniform sampler3D uCloud;
float cloud(vec3 p){ return textureLod(uCloud,p*.125,0.).r*.77+textureLod(uCloud,p*.5125+.37,0.).r*.23; }
/* which of the two materials is at this place of the relief */
int part(vec2 at){ return uTwo>.5&&textureLod(uMask,vec2(at.x/uHalf.x*.5+.5,.5-at.y/uHalf.y*.5),0.).r>.5?1:0; }
void inner(int k){ mGloss=uM2[k].z; mClear=uM3[k].w; mDeep=uM3[k].xyz; }
/* patterns that run through the solid, so that carving cuts into them */
vec3 pattern(int k,vec3 c,vec3 at){
  if(k==1){ vec3 q=at*vec3(1.5,1.5,1.9)+vec3(3.,1.,7.); q+=1.7*(vec3(cloud(q*.9),cloud(q*.9+11.),cloud(q*.9+23.))-.5); float a=abs(cloud(q*.8+4.)-.5), b=abs(cloud(q*1.7+31.)-.5), m=smoothstep(.35,.62,cloud(at*1.3+2.)); return mix(c*(.93+.1*cloud(q*2.)),vec3(.15,.16,.19),clamp(m*(.60*smoothstep(.016,.0,a)+.20*smoothstep(.09,0.,a))+(.25+.3*m)*smoothstep(.010,0.,b),0.,.8)); }
  if(k==2){ float a=cloud(at*2.3+vec3(1.,4.,2.)), b=cloud(at*vec3(7.,5.,6.)+8.); return mix(c,c*vec3(1.9,1.5,1.6)+.03,smoothstep(.42,.72,a))*(.45+.95*b); }
  if(k==3){ float n=cloud(at*vec3(.8,2.2,2.)+3.)-.5, r=length(vec2(at.y*.85+.35+n*.22,at.z*2.6+1.15+n*.25))*13., t=fract(r), ring=smoothstep(0.,.72,t)*(1.-smoothstep(.86,1.,t)), g=grain(vec2(at.x*5.,(at.y+at.z*1.7)*150.)), h=grain(vec2(at.x*22.,(at.y+at.z)*420.)); return mix(c*1.12,c*vec3(.50,.40,.32),ring*.72)*(.74+.34*g+.10*h); }
  if(k==4) return c*(.93+.05*grain(at.xy*vec2(210.,90.)+at.z*31.)+.05*grain(at.yx*vec2(330.,120.)+at.z*13.));
  if(k==5) return c*(.90+.18*cloud(at*3.+2.));
  return c; }
void stuff(int mode,vec3 pic,vec2 uv,vec3 at,out vec3 alb,out float met,out float rough,out vec3 em){
  em=vec3(0.); met=0.; inner(0); mClear=0.; mDeep=vec3(0.);
  if(mode==0||mode==1){ int m=part(at.xy); inner(m); if(uSheets>1.5) pic=uSheet[int(clamp(ceil(at.z/uAmount*(uSheets-1.)-.12),0.,15.))]; vec4 a=uM1[m], c=uM2[m]; float l=dot(pic,vec3(.2126,.7152,.0722)); alb=mix(pattern(int(c.w),a.rgb,at),a.w>.5?mix(pic,pic/max(l,.02)*.6,.35):pic*(int(c.w)==4?.92+.08*grain(at.xy*vec2(210.,90.)):.92),c.x); alb=clamp(alb,vec3(.004),vec3(.96)); met=a.w; rough=c.y; em=pic*uGlow*smoothstep(.18,.75,max(l,max(pic.r,max(pic.g,pic.b))*.62))*(mode==0?1.:0.); return; }
  if(mode==3){ alb=uFrameCol; met=uFrameMet; rough=uFrameRough; if(uWood>.5){ float g=grain(vec2(uv.x*3.,uv.y*140.+grain(uv*vec2(4.,9.))*7.)), k=grain(vec2(uv.x*30.,uv.y*420.)); alb*=.55+.6*g+.25*k; } return; }
  alb=uGround*(.95+.07*grain(at.xy*vec2(26.,26.)+at.z*17.)); rough=uGroundRough; }
/* the relief's own height and slope at a place, exactly as its triangles have it */
float high(ivec2 q){ return texelFetch(uH,q,0).r*uAmount; }
void top(vec2 at,out vec3 p,out vec3 n){ ivec2 s=textureSize(uH,0); vec2 c=2.*uHalf/vec2(s-1), g=clamp(vec2(at.x+uHalf.x,uHalf.y-at.y)/c,vec2(0.),vec2(s-1)-.001); ivec2 q=ivec2(g); vec2 f=g-vec2(q); float a=high(q), b=high(q+ivec2(1,0)), d=high(q+ivec2(0,1)), e=high(q+1); vec2 k=f.x+f.y<1.?vec2(b-a,d-a):vec2(e-d,e-b); float z=f.x+f.y<1.?a+f.x*k.x+f.y*k.y:e-(1.-f.x)*k.x-(1.-f.y)*k.y; p=vec3(-uHalf.x+g.x*c.x,uHalf.y-g.y*c.y,z); n=normalize(vec3(-k.x/c.x,k.y/c.y,1.)); }
/* cut glass: small flat faces, each as steep as the relief is in the middle of it */
vec3 facet(vec3 at,vec3 n){ vec2 g=at.xy*13., i=floor(g), best=vec2(0.); float m=9.; for(int y=-1;y<2;y++)for(int x=-1;x<2;x++){ vec2 e=i+vec2(x,y); uvec2 u=uvec2(ivec2(e)+500); vec2 c=e+.15+.7*vec2(h1(u.x+u.y*997u,3u),h1(u.x+u.y*997u,4u)); float d=dot(c-g,c-g); if(d<m){ m=d; best=c; } }
  ivec2 s=textureSize(uH,0), c=ivec2((best/13./uHalf*vec2(.5,-.5)+.5)*vec2(s-1)+.5), k=max(ivec2(1),ivec2(.022/uHalf*.5*vec2(s-1)+.5)), lo=ivec2(0), hi=s-1; vec2 D=4.*uHalf*vec2(k)/vec2(s-1); vec3 f=normalize(vec3(-(high(clamp(c+ivec2(k.x,0),lo,hi))-high(clamp(c-ivec2(k.x,0),lo,hi)))/D.x,(high(clamp(c+ivec2(0,k.y),lo,hi))-high(clamp(c-ivec2(0,k.y),lo,hi)))/D.y,1.)); vec2 j=(vec2(h1(uint(int(best.x*91.)+9000),5u),h1(uint(int(best.y*91.)+9000),6u))-.5)*.16; return normalize(mix(n,normalize(f+vec3(j,0.)),.85)); }
/* haze that lies in front of the back wall and gets thicker towards it. uFog: how much, where it ends, where it is thickest */
`;
const AIR = `uniform vec3 uFog, uFogCol, uKX, uKD; uniform vec2 uBeam;
float thick(float z){ return clamp((uFog.y-z)/(uFog.y-uFog.z),0.,1.); }
bool inFog(vec3 e,vec3 d,float L,out float t0,out float t1){ t0=t1=0.; if(uFog.x<.001) return false; float z=abs(d.z)<1e-4?1e-4:d.z, a=(uFog.y-e.z)/z, b=(uFog.z-e.z)/z; t0=max(0.,min(a,b)); t1=min(L,max(a,b)); return t1>t0; }
float murk(vec3 e,vec3 d,float t0,float t){ return uFog.x*(t-t0)*.5*(thick(e.z+d.z*t0)+thick(e.z+d.z*t)); }
/* the first light may come through a screen with slits */
float slit(vec3 p,vec3 from){ if(uBeam.x<.001) return 1.; vec3 k=p-from; float u=dot(k,uKX)/max(dot(k,uKD),.1)*4.2*uBeam.y+.37, c=floor(u), f=u-c, w=.26+.36*h1(uint(int(c)+4000),9u); return mix(1.,smoothstep(0.,.10,f)*(1.-smoothstep(w,w+.10,f))*1.6+.03,uBeam.x); }
`;
/* the relief drawn from its heights alone, so that a brush stroke shows at once; everything around it comes with its own corners */
const VG = HEAD + `layout(location=0) in vec3 aP; layout(location=1) in vec3 aN; layout(location=2) in vec3 aU; uniform sampler2D uH, uUV; uniform float uClean; uniform vec2 uHalf, uShift, uSize, uMove, uTilt; uniform float uFocus; uniform float uAmount, uTan, uAsp, uFront, uNear, uFar; uniform vec3 uEye, uX, uY, uFwd; out vec3 vP, vN; out vec2 vU; flat out int vM;
float hh(ivec2 q){ ivec2 s=textureSize(uH,0); return texelFetch(uH,clamp(q,ivec2(0),s-1),0).r*uAmount; }
void main(){ vec3 p=aP, n=aN; vU=aU.xy; vM=int(aU.z);
  if(uFront>.5){ ivec2 s=textureSize(uH,0), q=ivec2(gl_VertexID%s.x,gl_VertexID/s.x), a=max(q-1,ivec2(0)), b=min(q+1,s-1); vec2 u=vec2(q)/vec2(s-1), d=2.*uHalf/vec2(s-1); p=vec3((u.x*2.-1.)*uHalf.x,(1.-u.y*2.)*uHalf.y,hh(q)); n=normalize(vec3(-(hh(ivec2(b.x,q.y))-hh(ivec2(a.x,q.y)))/(float(b.x-a.x)*d.x),(hh(ivec2(q.x,b.y))-hh(ivec2(q.x,a.y)))/(float(b.y-a.y)*d.y),1.)); vU=uClean>.5?texelFetch(uUV,q,0).xy:u; vM=0; }
  vP=p; vN=n; vec3 e=p-uEye; float z=dot(e,uFwd); vec2 c=vec2(dot(e,uX)/(uTan*uAsp),dot(e,uY)/uTan); c+=uShift*(z+dot(uTilt,c+uShift*uFocus)); gl_Position=vec4(c*uSize+uMove*z,(uFar+uNear)/(uFar-uNear)*z-2.*uFar*uNear/(uFar-uNear),z); }`;
/* the surface under every pixel, without any light */
const FG = HEAD + HASH + STUFF + `in vec3 vP, vN; in vec2 vU; flat in int vM; uniform sampler2D uPic; uniform float uBump, uPicLod, uClean; uniform vec3 uCam; layout(location=0) out vec4 oC; layout(location=1) out vec4 oN; layout(location=2) out vec4 oP;
vec2 oct(vec3 n){ n/=abs(n.x)+abs(n.y)+abs(n.z); return n.z>=0.?n.xy:(1.-abs(n.yx))*vec2(n.x<0.?-1.:1.,n.y<0.?-1.:1.); }
float lum(vec2 u){ vec3 c=textureLod(uPic,u,uPicLod).rgb; return sqrt(dot(c,vec3(.2126,.7152,.0722))); }
void main(){ vec3 n=normalize(vN), g=cross(dFdx(vP),dFdy(vP)); g=dot(g,g)>0.?normalize(g):n; if(dot(g,uCam-vP)<0.) g=-g; if(dot(n,g)<0.) n=-n; float steep=vM==0&&uClean>.5?1.-smoothstep(.25,.6,g.z):0.; vec3 pic=mix(texture(uPic,vU,-.4).rgb,textureLod(uPic,vU,uPicLod+3.).rgb,steep), alb, em; float met, rough; stuff(vM,pic,vU,vP,alb,met,rough,em); if(met<.5) rough=mix(rough,max(rough,.9),steep);
  if(vM==0&&mClear>.5){ n=facet(vP,n); if(dot(n,g)<.05) n=normalize(n+g*(.06-dot(n,g))); } else if(vM==0&&uBump*(1.-steep)>.001){ vec2 e=.5/1024./uHalf; vec2 d=vec2(lum(vU+vec2(e.x,0.))-lum(vU-vec2(e.x,0.)),lum(vU+vec2(0.,e.y))-lum(vU-vec2(0.,e.y))); d-=clamp(d,-.009,.009); d=clamp(d,-.2,.2); n=normalize(n+vec3(-d.x,d.y,0.)*uBump*(1.-steep)*5.); if(dot(n,g)<.05) n=normalize(n+g*(.05-dot(n,g)+.01)); }
  float glow=max(em.r,max(em.g,em.b)); vec2 e=floor((oct(g)*.5+.5)*4095.+.5); float kind=(met>.5?1.:0.)+(vM<2&&part(vP.xy)==1?2.:0.)+(vM==0?4.:0.)+(vM==1?8.:0.); oC=vec4(pow(clamp(alb,0.,1.),vec3(1./2.2)),kind/15.); if(glow>.01) oC.rgb=pow(clamp(em/glow,0.,1.),vec3(1./2.2)); oN=vec4(n,glow>.01?1.+glow:rough); oP=vec4(vP,1.+e.x*4096.+e.y); }`;

const TRACE = HEAD + HASH + STUFF + AIR + `precision highp usampler2D;
uniform sampler2D uC, uN, uP, uNode, uTri, uBack, uPrev, uPic; uniform usampler2D uShade; uniform float uWas;
uniform vec3 uEye, uMid, uKeyAt, uKeyCol, uRimAt, uRimCol, uTop, uBot, uBox1, uBox2, uBox2At, uFill; uniform vec3 uX, uY, uFwd; uniform vec2 uTilt, uPupil; uniform int uBounce; uniform float uTan, uAsp, uSwirl, uGlassy, uSee, uKeyR, uRimR, uEps, uCap, uExp, uSoftBack, uSideLod; uniform vec2 uFull, uOff; uniform uint uTurn; out vec4 o;
uint rs; float rnd(){ rs=rs*747796405u+2891336453u; uint w=((rs>>((rs>>28u)+4u))^rs)*277803737u; return float((w>>22u)^w)*2.3283064e-10; }
vec2 pair(int k){ /* evenly spread from frame to frame, and different from pixel to pixel */ vec2 r=vec2(rnd(),rnd()); if(k>4) return r; uint s=hsh(uint(gl_FragCoord.x)+hsh(uint(gl_FragCoord.y)+uint(k)*7919u)); vec2 a=k==0?vec2(.7548777,.5698403):k==1?vec2(.4142136,.7320508):k==2?vec2(.2360680,.6457513):k==3?vec2(.3166248,.6055513):vec2(.1231056,.3588989); return fract(vec2(h1(s,1u),h1(s,2u))+float(uTurn)*a); }
vec3 vn3o(vec2 e){ vec3 n=vec3(e,1.-abs(e.x)-abs(e.y)); float t=max(-n.z,0.); n.x+=n.x>=0.?-t:t; n.y+=n.y>=0.?-t:t; return normalize(n); }
ivec2 at(int i){ return ivec2(i%${WIDE},i/${WIDE}); }
/* the nearest triangle along a ray, or whether there is any before m. Glass lets the light through, colored: pass */
vec3 pass;
bool through(int i,vec3 h){ if(texelFetch(uShade,at(i*2+1),0).w>1u) return false; int m=part(h.xy); if(uM3[m].w<.5) return false; vec3 c=textureLod(uPic,vec2(h.x/uHalf.x*.5+.5,.5-h.y/uHalf.y*.5),uSideLod).rgb; pass*=.96*sqrt(mix(uM1[m].rgb,c,uM2[m].x)); return true; }
bool trace(vec3 p,vec3 d,float m,bool any1,out int tri,out vec3 b){
  vec3 q=vec3(abs(d.x)<1e-8?1e-8:d.x,abs(d.y)<1e-8?1e-8:d.y,abs(d.z)<1e-8?1e-8:d.z), iv=1./q, oi=p*iv; int st[40]; int sp=0, k=0; tri=-1; b=vec3(0.,0.,m);
  for(int g=0;g<700;g++){
    if(k>=0){ int e=k*4; vec4 a0=texelFetch(uNode,at(e),0), a1=texelFetch(uNode,at(e+1),0), b0=texelFetch(uNode,at(e+2),0), b1=texelFetch(uNode,at(e+3),0);
      vec3 l=a0.xyz*iv-oi, h=a1.xyz*iv-oi, s=min(l,h), t=max(l,h); float n0=max(max(s.x,s.y),max(s.z,0.)), f0=min(min(t.x,t.y),min(t.z,b.z)); l=b0.xyz*iv-oi; h=b1.xyz*iv-oi; s=min(l,h); t=max(l,h); float n1=max(max(s.x,s.y),max(s.z,0.)), f1=min(min(t.x,t.y),min(t.z,b.z));
      bool x=n0<=f0*1.0000004, y=n1<=f1*1.0000004; int i0=int(a0.w), i1=int(b0.w); if(x&&y){ if(n1<n0){ int z=i0; i0=i1; i1=z; } if(sp<40) st[sp++]=i1; k=i0; continue; } if(x){ k=i0; continue; } if(y){ k=i1; continue; } }
    else { int c=-k, n=c&7, f=c>>3; for(int i=f;i<f+n;i++){ vec4 u=texelFetch(uTri,at(i*3),0), v=texelFetch(uTri,at(i*3+1),0), w=texelFetch(uTri,at(i*3+2),0); vec3 e1=vec3(u.w,v.xy), e2=vec3(v.zw,w.x), h=cross(q,e2); float D=dot(e1,h); if(abs(D)<1e-14) continue; D=1./D; vec3 s=p-u.xyz; float x=dot(s,h)*D; if(x<0.||x>1.) continue; vec3 r=cross(s,e1); float y=dot(q,r)*D; if(y<0.||x+y>1.) continue; float t=dot(e2,r)*D; if(t>0.&&t<b.z){ if(any1&&uGlassy>.5&&through(i,p+q*t)) continue; b=vec3(x,y,t); tri=i; if(any1) return true; } } }
    if(sp==0) break; k=st[--sp]; }
  return tri>=0; }
/* what a ray finds that leaves the scene: a soft room of light, with two big screens in it that shine on metal and glaze */
vec3 room(vec3 d){ vec3 c=mix(uBot,uTop,smoothstep(0.,1.,d.y*.5+.5)); float a=max(0.,dot(d,normalize(uKeyAt-uMid))), b=max(0.,dot(d,uBox2At)); return c+uBox1*smoothstep(.80,.93,a)+uBox2*smoothstep(.84,.95,b); }
/* the surface of a triangle met on the way */
void skin(int i,vec3 b,vec3 d,vec3 hit,out vec3 alb,out float met,out float rough,out vec3 em,out vec3 n,out vec3 gn,out bool enter){
  uvec4 a=texelFetch(uShade,at(i*2),0), c=texelFetch(uShade,at(i*2+1),0); vec4 u=texelFetch(uTri,at(i*3),0), v=texelFetch(uTri,at(i*3+1),0), w=texelFetch(uTri,at(i*3+2),0); gn=normalize(cross(vec3(u.w,v.xy),vec3(v.zw,w.x)));
  float z=1.-b.x-b.y; n=vn3o(unpackSnorm2x16(a.x))*z+vn3o(unpackSnorm2x16(a.y))*b.x+vn3o(unpackSnorm2x16(a.z))*b.y; n=dot(n,n)>1e-6?normalize(n):gn; enter=dot(gn,d)*(dot(n,gn)<0.?-1.:1.)<0.; if(dot(gn,d)>0.) gn=-gn; if(dot(n,gn)<0.) n=-n; if(dot(n,d)>-.02) n=normalize(n-d*(dot(n,d)+.02));
  vec2 uv=unpackHalf2x16(c.x)*z+unpackHalf2x16(c.y)*b.x+unpackHalf2x16(c.z)*b.y; int mode=int(c.w); vec3 pic=mode<2?textureLod(uPic,uv,uSideLod).rgb:vec3(0.); stuff(mode,pic,uv,hit,alb,met,rough,em); if(mode==0&&mClear>.5){ n=facet(hit,n); if(dot(n,gn)<0.) n=-n; if(dot(n,d)>-.02) n=normalize(n-d*(dot(n,d)+.02)); } if(mode!=0) mDeep=vec3(0.); }
float D1(float nh,float a){ float d=nh*nh*(a*a-1.)+1.; return a*a/(3.14159*d*d); }
float V1(float nl,float nv,float a){ float k=a*.5; return .25/((nl*(1.-k)+k)*(nv*(1.-k)+k)); }
vec3 body(vec3 l,vec3 v,vec3 n,vec3 alb,float met,float rough){ float nl=max(dot(n,l),0.), nv=max(dot(n,v),.02); vec3 h=normalize(l+v); float f=pow(1.-max(dot(h,v),0.),5.); vec3 F=mix(vec3(.045*mGloss),alb,met); F+=(1.-F)*f*(1.-rough)*min(1.,mGloss); return (alb*(1.-met)*(1.-F)/3.14159+F*D1(max(dot(n,h),0.),rough*rough)*V1(nl,nv,rough*rough))*nl; }
/* a point on a ball of light, seen from p */
vec3 ball(vec3 c,float R,vec2 r,vec3 p){ vec3 k=normalize(c-p), t=normalize(abs(k.y)<.9?cross(k,vec3(0,1,0)):cross(k,vec3(1,0,0))), w=cross(k,t); float q=sqrt(r.x)*R, a=6.2831853*r.y; return c+(t*cos(a)+w*sin(a))*q-p; }
/* light that sinks in comes out again nearby: where, and how much of it (Christensen and Burley's profile). The relief is a
   field of heights, so the place where it comes out is found without a search */
vec3 seep(inout vec3 p,out vec3 n,vec3 k){ float c=rnd()*3., u=rnd(), dc=c<1.?k.x:c<2.?k.y:k.z, r=max(1e-4,u<.25?-dc*log(max(u*4.,1e-5)):-3.*dc*log(max((u-.25)/.75,1e-5))), a=6.2831853*rnd(); vec2 w=p.xy+r*vec2(cos(a),sin(a)); w=sign(w)*(uHalf-abs(uHalf-abs(w))); w=clamp(w,-uHalf,uHalf); vec3 q; top(w,q,n); float D=max(length(q-p),1e-4); p=q;
  vec3 R=(exp(-D/k)+exp(-D/(3.*k)))/(k*D), f=(exp(-r/k)+exp(-r/(3.*k)))/(k*r); return min(R/max(dot(f,vec3(1./3.)),1e-6)/sqrt(max(n.z,.12)),vec3(3.)); }
vec3 behind(vec3 l){ float z=dot(l,uFwd); return z>.05?textureLod(uBack,vec2(dot(l,uX)/uAsp,dot(l,uY))/(z*uTan)*.5+.5,uSoftBack*.6).rgb/uExp:room(l); }
void main(){
  vec2 px=gl_FragCoord.xy, scr=px/uFull*2.-1.; ivec2 q=ivec2(px-uOff); vec4 P=texelFetch(uP,q,0); rs=hsh(uint(px.x)+hsh(uint(px.y)+hsh(uTurn+77u))); vec3 rad=vec3(0.); vec4 was=uWas>0.?texelFetch(uPrev,ivec2(px),0):vec4(0.);
  /* towards the corners the barrel of an old lens cuts off part of the light */
  if(uSwirl>.001&&length(uPupil+scr*vec2(uAsp,1.)/length(vec2(uAsp,1.))*uSwirl)>1.){ o=was; return; }
  bool miss=P.w<.5; vec3 d=miss?normalize(uFwd+uX*scr.x*uTan*uAsp+uY*scr.y*uTan):normalize(P.xyz-uEye), thr=vec3(1.), p=P.xyz; float t0, t1, L0=miss?1e4:length(p-uEye); bool fog=inFog(uEye,d,L0,t0,t1); if(fog){ float T=exp(-murk(uEye,d,t0,t1)); rad+=(1.-T)*uFogCol*(uTop+uBot)*.5; thr*=T; }
  if(miss){ rad+=thr*textureLod(uBack,px/uFull,uSoftBack).rgb/uExp; if(!fog){ o=vec4(rad,1./4096.)+was; return; } }
  vec4 A=texelFetch(uC,q,0), N=texelFetch(uN,q,0); vec3 n=normalize(N.xyz+vec3(0.,0.,1e-9)), alb=pow(A.rgb,vec3(2.2)); float e=P.w-1.; vec3 gn=vn3o(vec2(floor(e/4096.),mod(e,4096.))/4095.*2.-1.); if(dot(gn,d)>0.) gn=-gn; if(dot(n,gn)<0.) n=-n; if(dot(n,d)>-.02) n=normalize(n-d*(dot(n,d)+.02));
  int kind=int(A.a*15.+.5), mt=(kind>>1)&1; float met=float(kind&1), rough=N.w; inner(mt); if(kind<4){ mClear=0.; } if((kind&4)==0) mDeep=vec3(0.);
  vec3 em=vec3(0.), tone=alb; if(rough>1.){ em=alb*(rough-1.); alb*=.5; rough=uM2[mt].y; }
  /* one loop with a single search in it: the shadow rays to both lights and the way on take turns. Written out one after the
     other, the search would be pasted in at every place, and Windows would take a minute over it */
  int stage=fog?-1:0, b=0, panes=0; bool enter=true; float pick1=0.; vec2 r=vec2(0.); vec3 v=-d, s=p;
  for(int it=0;it<40;it++){
    vec3 l=vec3(0.), pend=vec3(0.); float far=1e6; bool go=false; pass=vec3(1.);
    if(stage<0){ /* one speck of the haze between here and there, lit by one of the lights */
      float t=mix(t0,t1,fract(h1(hsh(uint(px.x)+hsh(uint(px.y)+4242u)),7u)+float(uTurn)*.6180340)); s=uEye+d*t; bool key=rnd()<.6; vec3 c=key?uKeyAt:uRimAt, to=ball(c,key?uKeyR:uRimR,vec2(rnd(),rnd()),s), k=c-uMid; float L=length(to); l=to/L; far=L; pend=(key?uKeyCol*slit(s,uKeyAt)/.6:uRimCol/.4)*min(2.2,dot(k,k)/(L*L))*uFogCol*uFog.x*thick(s.z)*exp(-murk(uEye,d,t0,t))*(t1-t0)*.17; pend=min(pend,vec3(uCap)); go=max(pend.x,max(pend.y,pend.z))>1e-5; }
    if(stage==0){ if(miss) break; rad+=min(thr*em,vec3(b==0?40.:uCap)); bool glass=mClear>.5; if(b>=uBounce||panes>7){ rad+=thr*((glass?tone:alb)*uFill); break; } v=-d; s=p+gn*uEps; r=pair(b*2); pick1=rnd(); stage=1;
      if(glass){ tone=alb; alb=vec3(0.); if(!enter) stage=3; }
      else if(mDeep.x>0.&&met<.5){ float in1=b==0?.72:.9; if(rnd()<in1){ thr*=seep(p,n,mDeep)/in1; gn=n; v=n; d=-n; s=p+n*uEps; mGloss=0.; } else { thr/=1.-in1; alb=vec3(0.); } } }
    if(stage==1){ vec3 to=ball(uKeyAt,uKeyR,r,p), k=uKeyAt-uMid; float L=length(to); l=to/L; far=L-uEps*2.; pend=thr*uKeyCol*slit(p,uKeyAt)*min(2.2,dot(k,k)/(L*L)); go=true; }
    else if(stage==2){ if(uRimCol.r+uRimCol.g+uRimCol.b>.001){ vec3 to=ball(uRimAt,uRimR,vec2(rnd(),rnd()),p), k=uRimAt-uMid; float L=length(to); l=to/L; far=L-uEps*2.; pend=thr*uRimCol*min(2.2,dot(k,k)/(L*L)); go=true; } }
    else if(stage==3&&mClear>.5){ /* glass: thrown back, or on through it, bent */
      float a=max(rough*rough,.0004), x=rnd(), an=6.2831853*rnd(), c2=sqrt((1.-x)/(1.+(a*a-1.)*x)), s2=sqrt(max(0.,1.-c2*c2)); vec3 t=normalize(abs(n.y)<.9?cross(n,vec3(0,1,0)):cross(n,vec3(1,0,0))), h=normalize(t*cos(an)*s2+cross(n,t)*sin(an)*s2+n*c2); if(dot(h,d)>0.) h=n; vec3 R=refract(d,h,enter?1./1.5:1.5); bool whole=dot(R,R)<.01; float c=whole?0.:enter?-dot(d,h):-dot(R,h), F=whole?1.:.04+.96*pow(1.-clamp(c,0.,1.),5.);
      if(rnd()<F) l=reflect(d,h); else { l=R; thr*=sqrt(tone); } s=p+gn*uEps*(dot(l,gn)>0.?1.:-1.); go=true; }
    else if(stage==3){ /* and on to wherever the light may have come from */
      r=pair(b*2+1); float nv=max(dot(n,v),.02), f0=pow(1.-nv,5.); vec3 F=mix(vec3(.045*mGloss),alb,met); F+=(1.-F)*f0*(1.-rough)*min(1.,mGloss); float pS=mix(clamp(dot(F,vec3(.333))*2.,.06,.6),1.,met); vec3 t=normalize(abs(n.y)<.9?cross(n,vec3(0,1,0)):cross(n,vec3(1,0,0))), w=cross(n,t); float an=6.2831853*r.y;
      if(pick1<pS){ float a=rough*rough, c2=sqrt((1.-r.x)/(1.+(a*a-1.)*r.x)), s2=sqrt(max(0.,1.-c2*c2)); vec3 h=t*cos(an)*s2+w*sin(an)*s2+n*c2; l=reflect(d,h); float nl=dot(n,l); if(nl<=0.) break; thr*=F*V1(nl,nv,a)*4.*nl*max(dot(v,h),0.)/max(c2,.01)/pS; }
      else { float q1=sqrt(r.x); l=t*cos(an)*q1+w*sin(an)*q1+n*sqrt(max(0.,1.-r.x)); thr*=alb*(1.-met)*(1.-F)/(1.-pS); }
      if(dot(gn,l)<=0.) break; thr=min(thr,vec3(5.)); if(max(thr.x,max(thr.y,thr.z))<.004) break; go=true; }
    if((stage==1||stage==2)&&go){ go=dot(l,n)>0.&&dot(l,gn)>0.; if(go){ pend=min(pend*body(l,v,n,alb,met,rough),vec3(uCap)); go=max(pend.x,max(pend.y,pend.z))>.0008; } }
    if(go){ int tri; vec3 hit; bool any1=trace(s,l,far,stage<3,tri,hit);
      if(stage<3){ if(!any1) rad+=pend*pass; }
      else { bool was1=mClear>.5; if(!any1){ rad+=min(thr*(b==0&&panes>0&&uSee>.5?behind(l):room(l)),vec3(uCap)); break; } p=s+l*hit.z; d=l; skin(tri,hit,d,p,alb,met,rough,em,n,gn,enter); if(was1) panes++; else b++; stage=0; continue; } }
    stage++;
  }
  if(any(isnan(rad))||any(isinf(rad))) rad=vec3(0.); o=vec4(rad,miss?1./4096.:1.)+was; }`;
const TONE = `vec3 film(vec3 x){ return clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.,1.); }
/* the light that film turns into this color */
vec3 unfilm(vec3 y){ y=min(y,vec3(.97)); vec3 a=2.51-2.43*y, b=.03-.59*y, c=-.14*y; return (-b+sqrt(max(b*b-4.*a*c,0.)))/(2.*a); }`;
/* what stands behind it all: a studio wall far out of focus, with lights in the picture's own colors */
const IRIS = `uniform int uIris;
/* how far out in the opening of the lens a place is: 1 on its rim */
float rim(vec2 q){ if(uIris==1){ q=abs(q)/1.08; return max(q.x*.8660254+q.y*.5,q.y)/.8660254; }
  if(uIris==2){ q=q*1.12+vec2(0.,.366); float y=1.22*q.y-.78*sqrt(abs(q.x)); return sqrt(q.x*q.x*1.25+y*y); }
  if(uIris==3){ float a=abs(mod(atan(q.x,q.y)+.6283185,1.2566371)-.6283185); vec2 p=length(q)/1.22*vec2(cos(a),sin(a)); return p.x+p.y*1.9626105*(1.-.46*.809017)/(1.9626105*.46*.5877853); }
  return length(q); }
`;
const BACK = HEAD + HASH + TONE + IRIS + `uniform vec2 uRes; uniform float uBokeh, uSwirl, uWide; uniform vec3 uTop, uBot, uCols[5]; out vec4 o;
void main(){ vec2 u=gl_FragCoord.xy/uRes; float A=uRes.x/uRes.y; vec2 v=(u-.5)*vec2(A,1.); vec3 c=mix(uBot,uTop,smoothstep(-.6,.65,v.y)); c=mix(c,uTop*1.25,.6*exp(-dot(v,v)*3.5));
  for(int k=0;k<2;k++){ float n=k==0?3.2:6.; vec2 g=v*n+vec2(7.3*float(k),2.7), i=floor(g); for(int y=-1;y<2;y++)for(int x=-1;x<2;x++){ vec2 e=i+vec2(x,y); uint s=hsh(uint(int(e.x)+300)+hsh(uint(int(e.y)+300)+uint(k)*91u)); if(h1(s,1u)>.5) continue; float r=mix(.18,.42,h1(s,2u))*uWide, l; vec2 w=(g-e-.5-(vec2(h1(s,3u),h1(s,4u))-.5)*.6)/r; l=max(rim(w),uSwirl>.001?length(w+v/length(vec2(A,1.))*2.*uSwirl):0.); vec3 t=uCols[int(h1(s,5u)*5.)]; c+=(1.-smoothstep(.90,1.,l))*(.7+.3*smoothstep(.6,.95,l))*mix(t,uTop,.4)*uBokeh*(.10+.5*h1(s,6u)); } }
  o=vec4(unfilm(min(c,vec3(.97))),1.); }`;
/* plain light for while something moves: the key light with a shadow felt out along the heights */
const QUICK = HEAD + HASH + TONE + AIR + `uniform sampler2D uC, uN, uP, uBack, uH; uniform vec4 uM3[2]; uniform vec3 uKeyAt, uKeyCol, uRimAt, uRimCol, uTop, uBot, uEye, uGround; uniform vec2 uRes, uHalf; uniform float uExp, uAmount, uKeyR; out vec4 o; vec3 uKeyCol0;
void main(){ vec2 u=gl_FragCoord.xy/uRes; ivec2 q=ivec2(u*vec2(textureSize(uP,0))); q=min(q,textureSize(uP,0)-1); vec4 P=texelFetch(uP,q,0); if(P.w<.5){ o=vec4(pow(film(texture(uBack,u).rgb),vec3(1./2.2)),1.); return; }
  vec4 A=texelFetch(uC,q,0), N=texelFetch(uN,q,0); int kind=int(A.a*15.+.5); A.a=float(kind&1); vec4 inn=kind>3?uM3[(kind>>1)&1]:vec4(0.); float wrap=min(.45,inn.y*9.); vec3 alb=pow(A.rgb,vec3(2.2)), n=normalize(N.xyz), l=normalize(uKeyAt-P.xyz), m=normalize(uRimAt-P.xyz), v=normalize(uEye-P.xyz); float lit=1.;
  for(int i=1;i<=28;i++){ float t=.014*float(i)*(1.+float(i)*.05); vec3 p=P.xyz+n*.006+l*t; vec2 w=vec2(p.x/uHalf.x*.5+.5,.5-p.y/uHalf.y*.5); if(p.z>uAmount*1.25) break; if(any(lessThan(w,vec2(0.)))||any(greaterThan(w,vec2(1.)))) continue; ivec2 s=textureSize(uH,0); float h=texelFetch(uH,ivec2(w*vec2(s-1)+.5),0).r*uAmount; lit=min(lit,1.-smoothstep(0.,.01+t*uKeyR*.25,h-p.z)); }
  vec3 h=normalize(l+v); float r=N.w>1.?.5:N.w, sp=pow(max(dot(n,h),0.),2./max(r*r*r*r,.002))*(.06+A.a)*.5/max(r*r,.05); vec3 amb=mix(uBot,uTop,n.y*.5+.5);
  uKeyCol0=uKeyCol*slit(P.xyz,uKeyAt); if(inn.w>.5) alb*=mix(uGround*1.6,vec3(1.),.35); vec3 c=alb*(uKeyCol0*max((dot(n,l)+wrap)/(1.+wrap),0.)*mix(lit,1.,wrap)/3.1416+uRimCol*max(dot(n,m),0.)/3.1416+amb)+mix(vec3(1.),alb,A.a)*uKeyCol0*sp*lit*max(dot(n,l),0.)*.3; if(N.w>1.) c+=alb*(N.w-1.); float t0, t1; vec3 dd=P.xyz-uEye; float L=length(dd); dd/=L; if(inFog(uEye,dd,L,t0,t1)){ float T=exp(-murk(uEye,dd,t0,t1)); c=c*T+(1.-T)*uFogCol*((uTop+uBot)*.5+uKeyCol0*.15+uRimCol*.1); }
  o=vec4(pow(film(c*uExp),vec3(1./2.2)),1.); }`;
const MANY = `float many(float a){ return max(1.,floor(a)+floor(fract(a)*4096.+.5)); }
`;
const SMALL = HEAD + MANY + `uniform sampler2D uC; uniform vec2 uRes; out vec4 o; void main(){ ivec2 s=textureSize(uC,0), q=ivec2(gl_FragCoord.xy/uRes*vec2(s)); vec4 c=vec4(0.); int k=max(1,int(float(s.y)/uRes.y)); for(int y=0;y<4;y++)for(int x=0;x<4;x++){ vec4 t=texelFetch(uC,min(q+ivec2(x,y)*k/4,s-1),0); float m=many(t.a); c+=vec4(t.rgb,floor(t.a))/m; } o=c/16.; }`;
const DEVELOP = HEAD + TONE + MANY + `uniform sampler2D uC, uB; uniform float uExp, uGrain, uVig, uSat, uCon, uBloom; uniform vec2 uRes; out vec4 o;
float h(vec2 p){ return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453); }
void main(){ vec2 s=vec2(textureSize(uC,0)), u=gl_FragCoord.xy/uRes; vec4 raw=texelFetch(uC,ivec2(u*s),0); vec3 c=raw.rgb/many(raw.a), g=vec3(0.); for(int i=0;i<4;i++) g+=textureLod(uB,u,float(i)*1.2+.8).rgb*.25; c=mix(c,g,uBloom*.16); c+=max(g-1.2/uExp,0.)*uBloom*.5;
  c=pow(film(c*uExp),vec3(1./2.2)); float l=dot(c,vec3(.299,.587,.114)); c=mix(vec3(l),c,uSat); c=mix(c,c*c*(3.-2.*c),uCon); vec2 v=(u-.5)*2.; c*=1.-uVig*.40*smoothstep(.35,1.9,dot(v,v)); float k=1000./uRes.y; vec2 f=floor(gl_FragCoord.xy*min(1.,k*1.4)); c+=(h(f)+h(f+17.)-1.)*uGrain*.075*(1.-abs(l-.45)); o=vec4(clamp(c+(h(f+5.)-.5)/255.,0.,1.),1.); }`;

export const FINISHES = {   // tint: how much of the picture's color each one takes on when chosen; shine: how smooth it is; deep: how far light gets inside, inside: in which color; grain: its pattern
  picture: { name: 'As pictured', base: '#d8d2c8', met: 0, tint: 1, shine: .45 },
  glazed: { name: 'Glazed tile', base: '#e8e4da', met: 0, tint: 1, shine: .88 },
  plaster: { name: 'White plaster', base: '#efeae0', met: 0, tint: 0, shine: .15 },
  clay: { name: 'Terracotta', base: '#c9744f', met: 0, tint: .12, shine: .2 },
  stone: { name: 'Dark slate', base: '#5a6068', met: 0, tint: .15, shine: .5 },
  bronze: { name: 'Bronze', base: '#c89a66', met: 1, tint: .12, shine: .66 },
  gold: { name: 'Gold', base: '#ffd37a', met: 1, tint: 0, shine: .74 },
  silver: { name: 'Silver', base: '#f0f0ee', met: 1, tint: 0, shine: .72 },
  foil: { name: 'Colored metal', base: '#e8e8e8', met: 1, tint: .9, shine: .72 },
  marble: { name: 'Marble', base: '#f3f0ea', met: 0, tint: 0, shine: .74, deep: .3, inside: [1, .86, .72], grain: 1 },
  jade: { name: 'Jade', base: '#4d7b5c', met: 0, tint: 0, shine: .86, deep: .5, inside: [.6, 1, .7], grain: 2 },
  wax: { name: 'Wax', base: '#f1cda0', met: 0, tint: .15, shine: .55, deep: .58, inside: [1, .5, .22], grain: 5 },
  wood: { name: 'Carved wood', base: '#c08a55', met: 0, tint: 0, shine: .4, grain: 3 },
  glass: { name: 'Cut glass', base: '#eef7f4', met: 0, tint: .85, shine: .97, clear: 1 },
  paper: { name: 'Layered paper', base: '#f2eee4', met: 0, tint: 1, shine: .06, grain: 4, layers: 8 }
};
export const FRAMES = { none: { name: 'None' }, black: { name: 'Black', c: '#1b1a1a', rough: .35 }, white: { name: 'White', c: '#ece8df', rough: .45 }, wood: { name: 'Wood', c: '#8a5a35', rough: .45, wood: 1 }, gold: { name: 'Gold', c: '#e9bd6a', rough: .32, met: 1 } };
export const IRISES = { round: 'Round', hex: 'Hexagon', heart: 'Heart', star: 'Star' };
const FINAL = new Set(['exposure', 'grain', 'vig', 'sat', 'con', 'bloom']), CAMERA = new Set(['yaw', 'pitch', 'zoom', 'panX', 'panY', 'fov', 'blur', 'focus', 'tilt', 'tiltTurn']);
/* the same openings as in IRIS above */
const rimOf = [(x, y) => Math.hypot(x, y), (x, y) => { x = Math.abs(x) / 1.08; y = Math.abs(y) / 1.08; return Math.max(x * .8660254 + y * .5, y) / .8660254; }, (x, y) => { x *= 1.12; y = y * 1.12 + .366; const q = 1.22 * y - .78 * Math.sqrt(Math.abs(x)); return Math.sqrt(x * x * 1.25 + q * q); }, (x, y) => { const t = 1.2566371, a = Math.abs(((Math.atan2(x, y) + t / 2) % t + t) % t - t / 2), r = Math.hypot(x, y) / 1.22; return r * Math.cos(a) + r * Math.sin(a) * (1 - .46 * .809017) / (.46 * .5877853); }];
const spots = [[], [], [], []], tried = [0, 0, 0, 0];
/* the i-th place in the opening of the lens, evenly spread */
export function pupil(iris, i) {
  if (!iris) { const r = Math.sqrt(halton(i + 1, 11)), a = halton(i + 1, 13) * Math.PI * 2; return [r * Math.cos(a), r * Math.sin(a)]; }
  const L = spots[iris]; while (L.length <= i) { const k = ++tried[iris], x = halton(k, 2) * 2.8 - 1.4, y = halton(k, 3) * 2.8 - 1.4; if (rimOf[iris](x, y) <= 1) L.push([x, y]); } return L[i];
}

export class Photo {
  constructor(gl, lean) {
    this.gl = gl; this.lean = lean; this.n = 0; this.exp = .5; this.look = null; this.metered = false; this.blend = false; this.mesh = 0; this.garbage = [];
    if (!gl.getExtension('EXT_color_buffer_float')) throw new Error('This device cannot follow light: its graphics lack floating-point pictures.');
    this.blend = !!gl.getExtension('EXT_float_blend'); this.af = gl.getExtension('EXT_texture_filter_anisotropic');
    const K = this.K = bench(gl); this.pG = K.prog(VG, FG); this.pR = K.prog(VQ, TRACE); this.pQ = K.prog(VQ, QUICK); this.pB = K.prog(VQ, BACK); this.pS = K.prog(VQ, SMALL); this.pD = K.prog(VQ, DEVELOP); this.strip = lean ? .02 : .04;
    { const [d, n] = clouds(), t = this.tCloud = gl.createTexture(); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_3D, t); gl.texImage3D(gl.TEXTURE_3D, 0, gl.R8, n, n, n, 0, gl.RED, gl.UNSIGNED_BYTE, d); [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER].forEach(k => gl.texParameteri(gl.TEXTURE_3D, k, gl.LINEAR)); [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T, gl.TEXTURE_WRAP_R].forEach(k => gl.texParameteri(gl.TEXTURE_3D, k, gl.REPEAT)); }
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
  /* which parts are of the second material: 0 the first, 255 the second, row 0 on top */
  parts(M, w, h) { const { gl } = this; if (!this.tM || this.mw !== w || this.mh !== h) { if (this.tM) gl.deleteTexture(this.tM); this.tM = this.K.tex(w, h, gl.R8, gl.RED, gl.UNSIGNED_BYTE, true); this.mw = w; this.mh = h; } gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.tM); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, w, h, gl.RED, gl.UNSIGNED_BYTE, M); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4); this.restart(); if (this.look && this.U) this.light(); }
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
  cam(i) { const C = this.C, L = this.look, u = i || !(L.swirl > 0) ? pupil(Math.max(0, Object.keys(IRISES).indexOf(L.iris)), i) : [0, 0], x = u[0] * this.A, y = u[1] * this.A; return { ...C, u, tilt: this.T, focus: this.F, eye: C.eye.map((e, j) => e + C.X[j] * x + C.Y[j] * y), sh: [x / this.F, y / this.F], jit: [halton(i + 1, 2) - .5, halton(i + 1, 3) - .5] }; }
  /* the place in the scene under a spot of the picture (0..1 from the lower left), or null */
  spot(p) { if (!this.V || !this.C) return null; const { eye, f, X, Y, tn, asp } = this.C, d = norm([0, 1, 2].map(i => f[i] + X[i] * (p[0] * 2 - 1) * tn * asp + Y[i] * (p[1] * 2 - 1) * tn)), t = cast(this.V, eye, d); return t < 0 ? null : add(eye, d, t); }
  /* where a place in the scene lies in the picture */
  seen(q) { const { eye, f, X, Y, tn, asp } = this.C, e = sub(q, eye), z = dot(e, f); return [dot(e, X) / z / tn / asp * .5 + .5, dot(e, Y) / z / tn * .5 + .5]; }
  aim() {
    if (!this.look || !this.G || !this.W) return; const L = this.look, C = this.C = this.lens(); let q = L.focus; if (q && q.uv) q = this.onRelief(q.uv);
    if (q) this.F = dot(sub(q, C.eye), C.f);
    else if (this.V) { const D = []; for (let j = -3; j <= 3; j++) for (let i = -3; i <= 3; i++) if (Math.hypot(i, j) < 3.7) { const s = this.spot([.5 + i * .085, .52 + j * .075]); if (s) D.push(dot(sub(s, C.eye), C.f)); } D.sort((a, b) => a - b); this.F = D.length ? D[Math.floor(D.length * .28)] : C.dist; } else this.F = C.dist;
    this.F = Math.max(.03, this.F); this.A = this.F * C.tn * .5 * L.blur ** 1.6;
    /* a tilted lens: the sharp plane leans, so that only a band stays sharp. It still goes through the spot that was picked */
    const t = (L.tilt || 0) * .95, a = (L.tiltTurn || 0) * Math.PI / 180; this.T = [-Math.sin(a) * t * Math.min(1, C.asp), Math.cos(a) * t]; if (t && q) { const s = this.seen(q); this.F = Math.max(.03, this.F * Math.max(.15, 1 + this.T[0] * (s[0] * 2 - 1) + this.T[1] * (s[1] * 2 - 1))); } this.restart();
  }
  onRelief([u, v]) { const { hx, hy, gw, gh } = this.G; return [(u * 2 - 1) * hx, (1 - v * 2) * hy, this.H[Math.round(clamp(v, 0, 1) * (gh - 1)) * gw + Math.round(clamp(u, 0, 1) * (gw - 1))] * this.amount]; }
  uvAt(q) { const { hx, hy } = this.G; return [q[0] / hx * .5 + .5, .5 - q[1] / hy * .5]; }

  /* ── how it is to look ── */
  set(L) {
    const old = this.look; this.look = L; if (!this.G || !this.W) return; const changed = old ? Object.keys(L).filter(k => JSON.stringify(L[k]) !== JSON.stringify(old[k])) : null; if (changed && !changed.length) return;
    if (changed && changed.every(k => FINAL.has(k))) return;      // only developed differently: no new light needed
    if (!changed || changed.some(k => !FINAL.has(k) && !CAMERA.has(k))) { this.metered = false; this.light(); this.backdrop(); } else if (changed.includes('blur')) this.backdrop();
    this.aim();
  }
  light() {
    const L = this.look, F = FINISHES[L.finish], two = !!FINISHES[L.finish2] && !!this.tM, F2 = two ? FINISHES[L.finish2] : F, R = FRAMES[L.frame], mid = this.mid = [0, 0, this.amount * .4], from = (a, e, D) => { a *= Math.PI / 180; e *= Math.PI / 180; return add(mid, [Math.cos(a) * Math.cos(e), Math.sin(a) * Math.cos(e), Math.sin(e)], D); }, D = 4.2, warm = [1 + .16 * (L.warm * 2 - 1) + .06, 1, 1 - .34 * (L.warm * 2 - 1) - .08], key = from(L.angle, L.height, D), rim = from(L.angle2, 24, D), KD = norm(sub(mid, key)), fog = L.fog || 0, gloss = (f, s) => f.met ? 1 : .35 + 1.3 * s;
    const M = [[F, L.tint, L.shine, L.deep], [F2, two ? L.tint2 : L.tint, two ? L.shine2 : L.shine, two ? F2.deep || 0 : L.deep]], deep = (f, d) => f.met || f.clear || !(d > 0) ? [0, 0, 0] : (f.inside || [1, .7, .5]).map(q => Math.max(5e-4, q * .085 * d * d));
    this.U = { uKeyAt: key, uKeyR: D * (.012 + .05 * L.soft + .26 * L.soft * L.soft), uKeyCol: warm.map(q => q * 9.5 * L.key), uRimAt: rim, uRimR: D * .14, uRimCol: lin(L.color2).map(q => q * 9 * L.key2), uTop: [.92, .98, 1.1].map(q => q * .42 * L.fill), uBot: [.15, .14, .135].map(q => q * L.fill), uBox1: warm.map(q => q * 2.8 * L.key), uBox2: [1.3, 1.6, 2.1].map(q => q * L.fill), uBox2At: norm([-(key[0] - mid[0]), 1.2, 2.2]), uFill: [.22, .23, .25].map(q => q * L.fill), uM1: M.flatMap(([f]) => [...lin(f.base), f.met]), uM2: M.flatMap(([f, t, s]) => [t, .92 - .82 * s, gloss(f, s), f.grain || 0]), uM3: M.flatMap(([f, , , d]) => [...deep(f, d), f.clear || 0]), uTwo: two ? 1 : 0, uGlassy: M.some(([f]) => f.clear) ? 1 : 0, uSee: L.place === 'air' ? 1 : 0, uSheets: this.sheets ? this.sheets.length : 0, uSheet: Array.from({ length: 16 }, (_, i) => this.sheets ? this.sheets[Math.min(i, this.sheets.length - 1)] : [0, 0, 0]).flat(),
      uFog: [5.5 * fog ** 1.5, this.amount * 1.05 + .3, L.place === 'wall' ? -.095 : -1.1], uFogCol: lin(L.fogColor || '#e6ebf0'), uKD: KD, uKX: norm(cross(KD, Math.abs(KD[2]) > .995 ? [0, 1, 0] : [0, 0, 1])), uBeam: [L.beams || 0, 1.2 / (.12 + .75 * (L.beamWidth ?? .35))], uSwirl: (L.swirl || 0) * .85, uCap: this.lean ? 5 : 9,
      uGlow: L.glow * L.glow * 9, uBump: L.bump, uGround: lin(L.wall), uGroundRough: L.place === 'table' ? .55 : .8, uFrameCol: lin(R.c || '#808080'), uFrameMet: R.met || 0, uFrameRough: R.rough || .5, uWood: R.wood || 0 };
  }
  backdrop() {
    const { gl, K, pB: p, look: L } = this, c = lin(L.wall); gl.bindFramebuffer(gl.FRAMEBUFFER, this.fK); gl.viewport(0, 0, this.kw, this.kh); gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.useProgram(p.p); K.uni(p, { uRes: [this.kw, this.kh], uBokeh: L.bokeh * 2, uWide: .45 + 1.35 * L.blur, uSwirl: (L.swirl || 0) * .85, uIris: Math.max(0, Object.keys(IRISES).indexOf(L.iris)), uTop: c.map(q => q * .62 + .006), uBot: c.map(q => q * .10 + .002) }); gl.uniform3fv(p.u.uCols, new Float32Array((this.colors || Array(5).fill('#c0a080')).flatMap(lin))); K.tri();
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.k); gl.generateMipmap(gl.TEXTURE_2D); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T].forEach(k => gl.texParameteri(gl.TEXTURE_2D, k, gl.MIRRORED_REPEAT));
  }

  /* ── what the camera sees, into the part of a W × H picture that starts at x, y ── */
  surface(q, W, H, x, y, tw = this.tw, th = this.th) {
    const { gl, K, pG: p, G } = this; gl.bindFramebuffer(gl.FRAMEBUFFER, this.fG); gl.viewport(0, 0, tw, th); gl.disable(gl.SCISSOR_TEST); gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LESS); gl.depthMask(true); gl.disable(gl.BLEND); gl.disable(gl.CULL_FACE); for (let k = 0; k < 3; k++) gl.clearBufferfv(gl.COLOR, k, [0, 0, 0, 0]); gl.clearBufferfv(gl.DEPTH, 0, [1]);
    gl.useProgram(p.p); K.bind(p, 'uPic', 0, this.tPic); K.bind(p, 'uH', 1, this.tH); K.bind(p, 'uUV', 2, this.tU || this.tH); K.bind(p, 'uMask', 3, this.tM || this.tPic); K.bind(p, 'uCloud', 4, this.tCloud, true); const s = [W / tw, H / th];
    K.uni(p, { ...this.U, uClean: this.clean, uHalf: [G.hx, G.hy], uAmount: this.amount, uTan: q.tn, uAsp: q.asp, uNear: Math.max(.004, q.dist * .015), uFar: 90, uEye: q.eye, uCam: q.eye, uX: q.X, uY: q.Y, uFwd: q.f, uShift: [q.sh[0] / (q.tn * q.asp), q.sh[1] / q.tn], uTilt: q.tilt || [0, 0], uFocus: q.focus || 1, uSize: s, uMove: [s[0] - 1 - 2 * x / tw + 2 * q.jit[0] / tw, s[1] - 1 - 2 * y / th + 2 * q.jit[1] / th], uPicLod: Math.max(0, Math.log2(Math.max(this.picW, this.picH) / 1024)), uFront: 1 });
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
        [['uC', g[0]], ['uN', g[1]], ['uP', g[2]], ['uNode', this.tN], ['uTri', this.tT], ['uShade', this.tS], ['uBack', this.k], ['uPrev', from ? from.t : this.k], ['uPic', this.tPic], ['uH', this.tH], ['uMask', this.tM || this.tPic]].forEach(([n, t], u) => K.bind(pR, n, u, t)); K.bind(pR, 'uCloud', 11, this.tCloud, true);
        K.uni(pR, { ...U, uAmount: this.amount, uHalf: [this.G.hx, this.G.hy], uX: q.X, uY: q.Y, uFwd: q.f, uTan: q.tn, uAsp: q.asp, uTilt: q.tilt, uPupil: q.u.map(v => v * .86), uMid: this.mid, uEye: q.eye, uEps: Math.max(3e-4, this.F * 1.6e-4), uExp: this.exp, uWas: from && i ? 1 : 0, uBounce: this.lean ? 3 : 4, uTurn: i, uOff: [x, y], uFull: [W, H], uSoftBack: .6, uSideLod: Math.max(0, Math.log2(Math.max(this.picW, this.picH) / 700)) }); K.tri(); gl.disable(gl.SCISSOR_TEST); gl.disable(gl.BLEND); s += k; yield k / H; } }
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
    const { gl } = this, w = this.sw, h = this.sh, b = new Float32Array(w * h * 4), L = []; this.small(); gl.readPixels(0, 0, w, h, gl.RGBA, gl.FLOAT, b); for (let i = 0; i < b.length; i += 4 * 7) if (b[i + 3] > .5) L.push(.3 * b[i] + .59 * b[i + 1] + .11 * b[i + 2]); L.sort((a, b) => a - b);
    const hi = L[Math.floor(L.length * .9)] || .5, mid = L[Math.floor(L.length * .5)] || .2, e = clamp(Math.min(.46 / Math.max(hi, .01), .20 / Math.max(mid, .004)), .015, 12); this.metered = true; if (Math.abs(Math.log2(e / this.exp)) > .06) { this.exp = e; this.n = 0; }
  }
  /* develop what has been gathered, on the canvas */
  show() { if (!this.top || !this.n) return; const { gl, K, pD: p, look: L } = this; this.small(); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.b); gl.generateMipmap(gl.TEXTURE_2D); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, this.W, this.H2); gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.useProgram(p.p); K.bind(p, 'uC', 0, this.top.t); K.bind(p, 'uB', 1, this.b); K.uni(p, { uExp: this.exp * 2 ** L.exposure, uGrain: L.grain, uVig: L.vig, uSat: L.sat, uCon: L.con, uBloom: L.bloom, uRes: [this.W, this.H2] }); K.tri(); }
}
