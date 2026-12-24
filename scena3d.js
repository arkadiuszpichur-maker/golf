/* scena3d.js (golf-v38): scena 3D aplikacji GOLF. Wczytywana dopiero po otwarciu widoku 3D, wymaga three.min.js (r128, licencja MIT).
   SWIAT = teren prawdziwego dołka (zdjęcie satelitarne + obrysy z mapy + drzewa); GOLF3D(API) = kamera, tory piłek i sterowanie.
   Dane podaje aplikacja (index.html, blok „golf-v38: scena 3D”). Nie zmienia żadnych danych. */
/* swiat.js: teren prawdziwego dołka w 3D (three.js r128).
   Układ: x = metry na wschód, z = metry na południe, y = wysokość; początek w środku greenu (jak golf-uklad-1, tylko y zdjęcia w dół).
   Podłoże: zdjęcie satelitarne + ostre krawędzie z obrysów (fairway, green, bunkry, woda, tee, ścieżki). Drzewa w miejscach z mapy. */
const SWIAT=(()=>{
const T=THREE,TEL=!!window.GOLF3D_TEL,Q=TEL?{main:1280,pat:1024,blisko:150,trawa:3600,dpr:1.75}:{main:2048,pat:2048,blisko:340,trawa:9000,dpr:2};
let R,S,C,W=0,H=0,ok=false,w=null,G=null,P=null,czas=0,dpr=Math.min(Q.dpr,devicePixelRatio||1);
const SUN=(()=>{const az=152*Math.PI/180,el=36*Math.PI/180;return new T.Vector3(Math.sin(az)*Math.cos(el),Math.sin(el),-Math.cos(az)*Math.cos(el))})();
const U={uSun:{value:SUN},uT:{value:0},uCam:{value:new T.Vector3()},uGory:{value:1},uGora:{value:0},uMg:{value:1}};
const h2=(x,y)=>{const s=Math.sin(x*127.1+y*311.7)*43758.5453;return s-Math.floor(s)},rnd=i=>h2(i,i*.37+3);
function vn(x,y){const a=Math.floor(x),b=Math.floor(y),u=x-a,v=y-b,p=u*u*(3-2*u),q=v*v*(3-2*v);return (h2(a,b)*(1-p)+h2(a+1,b)*p)*(1-q)+(h2(a,b+1)*(1-p)+h2(a+1,b+1)*p)*q}
const fal=(x,z)=>(vn(x/62+9,z/62+4)-.5)*2.1+(vn(x/23+31,z/23+7)-.5)*.5;

/* ---------- wspólny GLSL ---------- */
const GL=`
uniform vec3 uSun,uCam;uniform float uT,uGory,uMg;
float hh(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hh(i),hh(i+vec2(1,0)),f.x),mix(hh(i+vec2(0,1)),hh(i+vec2(1,1)),f.x),f.y);}
float fb(vec2 p){float s=0.,a=.5;for(int i=0;i<5;i++){s+=a*vn(p);p=p*2.03+7.1;a*=.5;}return s;}
vec3 hz(vec3 d){vec2 q=normalize(d.xz+1e-4),s=normalize(uSun.xz);float k=max(0.,dot(q,s));return mix(vec3(.47,.63,.83),vec3(.98,.86,.70),pow(k,4.)*.75);}
vec3 niebo(vec3 d){float e=max(d.y,0.);vec3 c=mix(hz(d),vec3(.075,.215,.56),pow(min(1.,e*1.9),.62));float s=max(0.,dot(d,uSun));c+=vec3(1.,.82,.55)*(pow(s,900.)*7.+pow(s,60.)*.32+pow(s,8.)*.10);return c;}
vec3 mgla(vec3 c,vec3 p){vec3 v=p-uCam;float d=length(v);return mix(c,mix(hz(v)*.50,hz(v),smoothstep(900.,5200.,d)),(1.-exp(-pow(d/1250.,1.35)))*uMg);}
vec3 fin(vec3 c){c=max(mix(vec3(dot(c,vec3(.3,.59,.11))),c,.90),0.);c=clamp((c*(2.51*c+.03))/(c*(2.43*c+.59)+.14),0.,1.);return pow(c,vec3(1./2.2));}
`;
const mat=(v,f,u,o)=>new T.ShaderMaterial(Object.assign({uniforms:Object.assign({},U,u||{}),vertexShader:'uniform float uT;uniform vec3 uCam,uSun;\n'+v,fragmentShader:'precision highp float;\n'+GL+f},o||{}));

/* ---------- niebo, chmury, góry ---------- */
const nieboMat=()=>mat(`varying vec3 vD;void main(){vD=position;vec4 p=projectionMatrix*mat4(mat3(viewMatrix))*vec4(position,1.);gl_Position=p.xyww;}`,`
varying vec3 vD;
float gr(float a){return fb(vec2(a*5.,3.))*.62+fb(vec2(a*21.,9.))*.26+vn(vec2(a*90.,2.))*.05;}
void main(){vec3 d=normalize(vD);vec3 c=niebo(d);
 if(d.y>.004){vec2 q=d.xz/(d.y+.09);float n=fb(q*1.15+vec2(uT*.004,3.)),m=fb(q*3.1+n*1.6);float k=smoothstep(.50,.82,n*.72+m*.34)*smoothstep(.0,.16,d.y);vec3 cl=mix(vec3(.80,.85,.92),vec3(1.35,1.28,1.18),smoothstep(.75,.45,m*.7+n*.3));c=mix(c,cl,k*.82);}
 float az=atan(d.x,-d.z);
 if(uGory>.5){float o=smoothstep(-.30,.55,cos(az+.35));float r=(.020+.092*gr(az+2.))*o,r2=(.010+.050*gr(az*1.4+7.))*o;
  float k=smoothstep(r+.0012,r-.0012,d.y);float re=fb(vec2(az*46.,d.y*230.));vec3 g=mix(vec3(.30,.40,.54),vec3(.42,.50,.60),re);float sn=smoothstep(.050,.072,d.y+re*.022-.010);g=mix(g,vec3(.93,.95,1.),sn*.85*(.55+.45*re));g=mix(g,hz(d),.34);c=mix(c,g,k*step(.001,r));
  k=smoothstep(r2+.001,r2-.001,d.y);g=mix(vec3(.17,.27,.31),vec3(.23,.34,.34),fb(vec2(az*70.,d.y*160.)));c=mix(c,mix(g,hz(d),.30),k*step(.001,r2));}
 else{float s=az-3.665+6.2832*step(.5,-sign(az)*1.);s=min(abs(az+2.618),6.2832-abs(az+2.618));float r=.0135*exp(-s*s/.0045)+.003+.002*vn(vec2(az*9.,1.));c=mix(c,mix(vec3(.30,.42,.55),hz(d),.45),smoothstep(r+.0008,r-.0008,d.y));}
 {float r=.0055+.0055*fb(vec2(az*60.,4.))+.002*vn(vec2(az*420.,1.));c=mix(c,mix(vec3(.060,.095,.055),hz(d)*.62,.62),smoothstep(r+.0007,r-.0007,d.y));}
 gl_FragColor=vec4(fin(c),1.);}`,{},{side:T.BackSide,depthWrite:false,depthTest:false});

/* ---------- podłoże ---------- */
const VG=`varying vec3 vW;void main(){vW=position;gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);}`;
const FG=`varying vec3 vW;uniform sampler2D uSat,uLow,uA,uB,uD,uN,uNo;uniform vec4 uSR,uR,uX;uniform vec2 uPas;uniform float uOst,uGora;
void main(){
 if(uX.z>0.&&vW.x>uX.x&&vW.x<uX.x+uX.z&&vW.z>uX.y&&vW.z<uX.y+uX.w)discard;
 vec2 p=vW.xz,us=(p-uSR.xy)/uSR.zw,um=(p-uR.xy)/uR.zw;float d=distance(vW,uCam);
 vec3 n1=texture2D(uNo,p*.23).rgb,n2=texture2D(uNo,p*.037).rgb,n3=texture2D(uNo,vec2(p.x*.82-p.y*.57,p.x*.57+p.y*.82)*1.31).rgb,n4=texture2D(uNo,vec2(p.x*.31+p.y*.95,-p.x*.95+p.y*.31)*4.1+n3.rg*.35).rgb;
 vec2 wo=(n1.rg-.5)*uOst/uR.zw;vec3 A=texture2D(uA,um+wo).rgb,B=texture2D(uB,um+wo).rgb,D=texture2D(uD,um).rgb;
 float bl=1.-smoothstep(6.,75.,d),bb=1.-smoothstep(2.,24.,d),fr=1.-uGora;
 vec3 sat=pow(texture2D(uSat,us).rgb,vec3(2.2))*1.75,low=pow(texture2D(uLow,us).rgb,vec3(2.2))*1.75;
 vec3 N=normalize(vec3((texture2D(uN,um).r-.5)*2.,.75,(texture2D(uN,um).g-.5)*2.));
 float zi=mix(1.,(.52+.96*n3.r),bl*.85)*mix(1.,(.50+1.0*n4.g*(.6+.8*n3.b)),bb*.60);
 vec3 ro=mix(sat,mix(low,vec3(.078,.125,.034),.55),bl*.62+.10)*(.80+.40*n2.g)*zi;
 vec3 c=ro;vec3 wn=N;
 float w1=smoothstep(.42,.58,B.b);c=mix(c,mix(sat,vec3(.40,.30,.18)*(.6+.8*n1.b),.35+.4*bl)*mix(1.,zi,.4),w1*fr);
 float s1=sin(dot(p,uPas)*.449),s2=sin(dot(p,vec2(-uPas.y,uPas.x))*.449);float pa=smoothstep(-.25,.25,s1)*.5+smoothstep(-.25,.25,s2)*.5;
 vec3 fa=mix(sat,vec3(.105,.180,.040),.55)*(.84+.32*pa)*(.90+.20*n2.r)*mix(1.,.74+.52*n3.g,bl*.7)*mix(1.,.68+.64*n4.r,bb*.6);
 float f=smoothstep(.44,.56,A.r);c=mix(c,fa,f*(.92*fr+.0));
 float te=smoothstep(.44,.56,B.g);float s3=smoothstep(-.3,.3,sin(dot(p,uPas)*2.1));c=mix(c,mix(sat,vec3(.115,.198,.048),.62)*(.88+.24*s3)*mix(1.,.76+.48*n3.g,bl*.7)*mix(1.,.72+.56*n4.r,bb*.6),te*fr);
 float ko=smoothstep(.10,.42,A.g)*(1.-smoothstep(.45,.6,A.g));c=mix(c,vec3(.085,.150,.036)*(.85+.3*n3.r),ko*.75*fr);
 float g=smoothstep(.46,.56,A.g);float s4=smoothstep(-.35,.35,sin(dot(p,uPas)*3.3));vec3 gr=mix(sat,vec3(.150,.262,.074),.74)*(.92+.16*s4)*(.95+.10*n2.b)*mix(1.,.86+.28*n4.g,bb*.55);c=mix(c,gr,g*(.95*fr));
 float sc=smoothstep(.42,.58,B.r*0.+D.g);c=mix(c,mix(sat,vec3(.56,.47,.38),.55)*(.85+.3*n3.b),sc*fr);
 float b=smoothstep(.45,.55,A.b);float gra=sin((p.x*uPas.y+p.y*uPas.x)*17.+n1.r*9.+n2.g*14.);vec3 pi=vec3(.80,.70,.52)*(.90+.18*n3.b)*(1.+.05*gra*bb);float br=smoothstep(.18,.45,A.b)*(1.-smoothstep(.50,.72,A.b));
 c=mix(c,mix(sat*1.1,pi,.55+.4*bl),b*mix(1.,fr,.6));c*=1.-.38*br*fr;if(b>.5)wn.xz+=vec2(uPas.y,uPas.x)*gra*.05*bb+(n3.rg-.5)*.25*bl;else wn.xz+=(n3.rb-.5)*.42*bl*(1.-g*.8)*(1.-f*.5);
 wn=normalize(wn);float cie=D.r*(1.-.0*uGora);
 float la=max(0.,dot(wn,uSun))/uSun.y;vec3 sl=vec3(1.10,1.02,.88)*la*(1.-cie*.74),am=vec3(.40,.44,.48)*(.75+.25*wn.y);c*=(sl*.80+am*.62)*1.12;
 float wo2=smoothstep(.45,.55,B.r);if(wo2>.01){vec3 v=normalize(vW-uCam);vec2 q=p*.9+uT*vec2(.22,.13);vec3 nn=normalize(vec3((texture2D(uNo,q*.21).r-.5)*.34+(texture2D(uNo,-q*.077+uT*.01).g-.5)*.30,1.,(texture2D(uNo,q*.19+.3).b-.5)*.34));vec3 r=reflect(v,nn);r.y=abs(r.y)+.02;float fe=.05+.95*pow(1.-max(0.,dot(-v,nn)),4.);vec3 wa=mix(mix(sat*.7,vec3(.035,.11,.12),.45),niebo(normalize(r)),clamp(fe,0.,.88));wa=mix(wa,wa*.55,D.r*.4);c=mix(c,wa,wo2);}
 c=mix(c,sat*.92,uGora*.55*(1.-wo2));
 gl_FragColor=vec4(fin(mgla(c,vW)),1.);}`;
const FD=`varying vec3 vW;uniform vec4 uX;uniform vec3 uLas;uniform sampler2D uNo;void main(){if(vW.x>uX.x&&vW.x<uX.x+uX.z&&vW.z>uX.y&&vW.z<uX.y+uX.w)discard;float n=vn(vW.xz*.012)*.6+vn(vW.xz*.05)*.4;vec3 c=mix(uLas,uLas*vec3(1.7,1.6,1.3),smoothstep(.45,.75,n))*(.75+.5*texture2D(uNo,vW.xz*.05).r);gl_FragColor=vec4(fin(mgla(c,vW)),1.);}`;

/* ---------- tekstury pomocnicze ---------- */
const cnv=(a,b)=>{const c=document.createElement('canvas');c.width=a;c.height=b;return c};
function tex(c,o){const t=new T.CanvasTexture(c);t.flipY=false;t.wrapS=t.wrapT=(o&&o.rep)?T.RepeatWrapping:T.ClampToEdgeWrapping;t.anisotropy=o&&o.an!=null?o.an:R.capabilities.getMaxAnisotropy();t.generateMipmaps=true;t.minFilter=T.LinearMipmapLinearFilter;return t}
let NO,FO=[];
function szum(){const n=256,d=new Uint8Array(n*n*4),pv=(x,y,p,s)=>{const f=n/p,a=Math.floor(x/p),b=Math.floor(y/p),u=x/p-a,v=y/p-b,q=u*u*(3-2*u),r=v*v*(3-2*v),z=(i,j)=>h2(((i%f)+f)%f+s*17,((j%f)+f)%f+s*31);return (z(a,b)*(1-q)+z(a+1,b)*q)*(1-r)+(z(a,b+1)*(1-q)+z(a+1,b+1)*q)*r};
  for(let y=0;y<n;y++)for(let x=0;x<n;x++)for(let k=0;k<3;k++){const v=.34*pv(x,y,32,k+1)+.28*pv(x,y,8,k+5)+.22*pv(x,y,4,k+9)+.16*h2(x+k*300,y);d[(y*n+x)*4+k]=Math.max(0,Math.min(255,(v-.5)*1.7*255+128))}
  for(let i=3;i<d.length;i+=4)d[i]=255;const t=new T.DataTexture(d,n,n,T.RGBAFormat);t.wrapS=t.wrapT=T.RepeatWrapping;t.magFilter=T.LinearFilter;t.minFilter=T.LinearMipmapLinearFilter;t.generateMipmaps=true;t.anisotropy=4;t.needsUpdate=true;return t}
function lisc(ig){const c=cnv(512,256),g=c.getContext('2d');g.fillStyle=ig?'rgba(66,92,44,0)':'rgba(80,105,45,0)';g.clearRect(0,0,512,256);
  const N=ig?300:210;for(let i=0;i<N;i++){const kp=i%9,ka=kp*.698+.3,kr=kp?68:0,a=rnd(i+(ig?0:900))*6.283,r=Math.pow(rnd(i+77),.7)*(ig?46:44),x=128+Math.cos(ka)*kr+Math.cos(a)*r,y=128+Math.sin(ka)*kr*.9+Math.sin(a)*r*.8,l=Math.max(0,Math.min(1,rnd(i+300)*.65+(150-y)/260+.12)),b=ig?48+l*112:64+l*120;
    if(ig){g.strokeStyle=`rgb(${b*.66|0},${b*.80|0},${b*.40|0})`;g.lineWidth=1.5;for(let k=0;k<11;k++){const q=rnd(i*9+k)*6.283,m=9+rnd(i+k*5)*13;g.beginPath();g.moveTo(x,y);g.lineTo(x+Math.cos(q)*m,y+Math.sin(q)*m*.8);g.stroke()}}
    else{g.fillStyle=`rgb(${b*.66|0},${b*.88|0},${b*.34|0})`;g.beginPath();g.ellipse(x,y,6+l*7,3.5+l*4,a,0,6.3);g.fill()}}
  const z=g.createLinearGradient(256,0,512,0);z.addColorStop(0,'#2c231c');z.addColorStop(.45,'#6e5643');z.addColorStop(1,'#33271f');g.fillStyle=z;g.fillRect(260,0,252,256);for(let i=0;i<150;i++){g.fillStyle=`rgba(${i%2?30:150},${i%2?22:112},${i%2?16:84},.35)`;g.fillRect(260+rnd(i+5)*250,rnd(i+50)*256,2+rnd(i)*3,12+rnd(i+9)*40)}
  return tex(c,{an:2})}

/* ---------- drzewo: pień + poduszki igieł lub liści (wysokość = 1) ---------- */
function drzewo(ig,s){const po=[],no=[],uv=[],ao=[],V=(p,n,u,v,a)=>{po.push(p[0],p[1],p[2]);no.push(n[0],n[1],n[2]);uv.push(u,v);ao.push(a)};
  const rura=(a,b,r0,r1)=>{const d=[b[0]-a[0],b[1]-a[1],b[2]-a[2]],n=7,L=Math.hypot(...d),t=d.map(x=>x/L),p=Math.abs(t[1])<.9?[t[2],0,-t[0]]:[1,0,0],l=Math.hypot(...p),e=p.map(x=>x/l),f=[t[1]*e[2]-t[2]*e[1],t[2]*e[0]-t[0]*e[2],t[0]*e[1]-t[1]*e[0]];
    const q=(i,k)=>{const w=i/n*6.2832,c=Math.cos(w),z=Math.sin(w),r=k?r1:r0,m=[e[0]*c+f[0]*z,e[1]*c+f[1]*z,e[2]*c+f[2]*z],o=k?b:a;return [[o[0]+m[0]*r,o[1]+m[1]*r,o[2]+m[2]*r],m,.52+.46*i/n,k?1:0]};
    for(let i=0;i<n;i++){const A=q(i,0),B=q(i+1,0),D=q(i,1),E=q(i+1,1);[A,D,B,B,D,E].forEach(z=>V(z[0],z[1],z[2],z[3],.8))}};
  const g=[(rnd(s)-.5)*.10,ig?.62:.42,(rnd(s+1)-.5)*.10];rura([0,-.02,0],g,ig?.0145:.021,ig?.010:.013);
  const cy=ig?.80:.62,rx=ig?.36:.31,ry=ig?.155:.35;for(let i=0;i<(ig?6:5);i++){const a=i*1.05+rnd(s+i)*.8,r=rx*(.45+.3*rnd(s+i+9));rura(g,[g[0]+Math.cos(a)*r,cy+(rnd(s+i+4)-.55)*ry*.7,g[2]+Math.sin(a)*r],.009,.003)}
  const pod=[],K=ig?7:8;for(let i=0;i<K;i++){const a=i/K*6.283+rnd(s+i*3)*.7,r=i?(.50+.42*rnd(s+i*5)):0;pod.push([g[0]+Math.cos(a)*r*rx,cy+(rnd(s+i*7)-.42)*ry*(ig?.75:1.05)*(1-r*.35),g[2]+Math.sin(a)*r*rx,ig?.17+.07*rnd(s+i):.17+.06*rnd(s+i)])}
  const N=ig?(TEL?120:190):(TEL?120:180);for(let i=0;i<N;i++){const c=pod[i%K],a=rnd(s+i*2+40)*6.283,z=rnd(s+i*3+90)*(ig?1.25:1.8)-(ig?.25:.8),q=Math.sqrt(Math.max(0,1-Math.min(1,z*z))),R0=c[3]*(.62+.42*rnd(s+i+12)),n=[Math.cos(a)*q,z,Math.sin(a)*q],p=[c[0]+n[0]*R0,c[1]+n[1]*R0*(ig?.52:.92),c[2]+n[2]*R0],si=(ig?.080:.078)*(.75+.6*rnd(s+i+60));
    const t=rnd(s+i*11)*6.283,e=[Math.cos(t),(rnd(s+i+7)-.5)*.5,Math.sin(t)],k=[-e[2]*.55+n[0]*.2,.62+.3*rnd(s+i+8),e[0]*.55+n[2]*.2],zz=(p[1]-(cy-ry))/(2*ry),am=Math.max(.32,Math.min(1.12,.38+.72*zz+(R0/c[3]-.8)*.3)),nn=[n[0]*.8+(p[0]-g[0])*1.2,n[1]*.7+.55,n[2]*.8+(p[2]-g[2])*1.2],l=Math.hypot(...nn),m=nn.map(x=>x/l);
    const v=(x,y)=>[p[0]+e[0]*x*si+k[0]*y*si,p[1]+e[1]*x*si+k[1]*y*si,p[2]+e[2]*x*si+k[2]*y*si],a1=v(-1,-1),b1=v(1,-1),c1=v(1,1),d1=v(-1,1);[[a1,0,1],[b1,.498,1],[c1,.498,0],[a1,0,1],[c1,.498,0],[d1,0,0]].forEach(o=>V(o[0],m,o[1],o[2],am))}
  const B=new T.BufferGeometry();B.setAttribute('position',new T.Float32BufferAttribute(po,3));B.setAttribute('normal',new T.Float32BufferAttribute(no,3));B.setAttribute('uv',new T.Float32BufferAttribute(uv,2));B.setAttribute('ao',new T.Float32BufferAttribute(ao,1));return B}
const VT=`attribute float ao;attribute vec4 poz;attribute vec4 bar;uniform float uImp;varying vec2 vU;varying float vA;varying vec3 vN,vW,vB;varying float vL;
void main(){float s=sin(bar.w),c=cos(bar.w);vec3 p=position*poz.w,n=normal;p=vec3(p.x*c-p.z*s,p.y,p.x*s+p.z*c);n=vec3(n.x*c-n.z*s,n.y,n.x*s+n.z*c);p.x+=sin(uT*1.1+poz.x*.3)*.012*p.y*p.y*.06;vW=p+vec3(poz.x,poz.y,poz.z);vU=uv;vA=ao;vN=n;vB=bar.rgb;vL=step(uv.x,.499);gl_Position=projectionMatrix*viewMatrix*vec4(vW,1.);}`;
const FT=`uniform sampler2D uTx;varying vec2 vU;varying float vA;varying vec3 vN,vW,vB;varying float vL;
void main(){vec4 t=texture2D(uTx,vU);if(vL>.5&&t.a<.42)discard;vec3 k=pow(t.rgb,vec3(2.2));vec3 v=normalize(uCam-vW);float la=clamp(dot(normalize(vN),uSun)*.62+.38,0.,1.);float pr=pow(max(0.,dot(-v,uSun)),3.)*.55*vL;vec3 c=k*mix(vec3(1.),vB,vL)*(vec3(1.15,1.05,.86)*la*vA*2.0+vec3(.40,.48,.58)*(.30+.55*vA)+vec3(.7,.75,.25)*pr*vA);gl_FragColor=vec4(fin(mgla(c*.80,vW)),1.);}`;
/* impostor: to samo drzewo narysowane raz do tekstury, dla dalszego planu */
const VI=`attribute vec4 poz;attribute vec4 bar;varying vec2 vU;varying vec3 vW,vB;varying float vK;void main(){vec3 c=vec3(poz.x,poz.y,poz.z),f=normalize(vec3(uCam.x-c.x,0.,uCam.z-c.z)),r=vec3(f.z,0.,-f.x);vec3 p=c+r*position.x*poz.w*1.1+vec3(0.,position.y*poz.w*1.1-.04*poz.w,0.);vU=vec2((uv.x*sign(bar.w-.5)*.98+.5*(1.-sign(bar.w-.5)*.98)+floor(fract(bar.w*7.)*3.))/3.,uv.y);vK=dot(f,normalize(vec3(uSun.x,0.,uSun.z)));vB=bar.rgb;vW=p;gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);}`;
const FI=`uniform sampler2D uTx;varying vec2 vU;varying vec3 vW,vB;varying float vK;void main(){vec4 t=texture2D(uTx,vU);if(t.a<.45)discard;vec3 k=pow(t.rgb/max(t.a,.01),vec3(2.2));vec3 c=k*vB*(1.02+.34*vK);gl_FragColor=vec4(fin(mgla(c*.92,vW)),1.);}`;

let gN,gD,gS,mT,mI,mTr,mFl,mPo,mPi,mZn,mDz,imp;const DR={};
function gatunek(ig){const k=ig?'ig':'li';if(DR[k])return DR[k];const tx=lisc(ig),ge=[0,1,2].map(i=>drzewo(ig,i*53+(ig?11:211)));
  const rt=new T.WebGLRenderTarget(TEL?768:1536,TEL?256:512,{generateMipmaps:true,minFilter:T.LinearMipmapLinearFilter});const sc=new T.Scene(),cam=new T.OrthographicCamera(-1.5,1.5,1,0,-5,5);cam.position.set(0,0,0);
  const m=new T.ShaderMaterial({uniforms:Object.assign({},U,{uTx:{value:tx}}),side:T.DoubleSide,vertexShader:`attribute float ao;varying vec2 vU;varying float vA;varying vec3 vN;void main(){vU=uv;vA=ao;vN=normal;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,fragmentShader:`uniform sampler2D uTx;uniform vec3 uSun;varying vec2 vU;varying float vA;varying vec3 vN;void main(){vec4 t=texture2D(uTx,vU);if(vU.x<.499&&t.a<.42)discard;vec3 k=pow(t.rgb,vec3(2.2));float la=clamp(dot(normalize(vN),normalize(vec3(.35,uSun.y,.75)))*.62+.38,0.,1.);k*=vec3(1.15,1.05,.86)*la*vA*1.75+vec3(.40,.48,.58)*(.30+.55*vA);gl_FragColor=vec4(pow(k,vec3(1./2.2)),1.);}`});
  ge.forEach((g,i)=>{const o=new T.Mesh(g,m);o.scale.setScalar(.91);o.position.set(i-1,.036,0);sc.add(o)});
  const cc=new T.Color(),ca=R.getClearAlpha();R.getClearColor(cc);R.setRenderTarget(rt);R.setClearColor(ig?0x4a6238:0x566d30,0);R.clear();R.render(sc,cam);R.setRenderTarget(null);R.setClearColor(cc,ca);
  return DR[k]={tx,ge,rt}}

/* ---------- maski z obrysów ---------- */
function sciezka(g,o,X,Y,s){const n=o.length/2,p=i=>{const k=((i%n)+n)%n;return [(o[k*2]-X)*s,(o[k*2+1]-Y)*s]};g.beginPath();const a=p(0),z=p(-1);g.moveTo((a[0]+z[0])/2,(a[1]+z[1])/2);for(let i=0;i<n;i++){const b=p(i),c=p(i+1);g.quadraticCurveTo(b[0],b[1],(b[0]+c[0])/2,(b[1]+c[1])/2)}g.closePath()}
function maski(X,Y,sw,sh,s,cien){const a=Math.round(sw*s),b=Math.round(sh*s),M=[0,1,2].map(()=>{const c=cnv(a,b),g=c.getContext('2d',{willReadFrequently:true});g.fillStyle='#000';g.fillRect(0,0,a,b);g.globalCompositeOperation='lighter';return g});
  const K={f:[0,'#f00'],g:[0,'#0f0'],b:[0,'#00f'],w:[1,'#f00'],t:[1,'#0f0'],s:[1,'#00f'],p:[2,'#0f0']};
  w.o.forEach(o=>{const k=K[o[0]];let x0=1e9,x1=-1e9,y0=1e9,y1=-1e9;for(let i=0;i<o[1].length;i+=2){x0=Math.min(x0,o[1][i]);x1=Math.max(x1,o[1][i]);y0=Math.min(y0,o[1][i+1]);y1=Math.max(y1,o[1][i+1])}if(x1<X||x0>X+sw||y1<Y||y0>Y+sh)return;const g=M[k[0]];g.fillStyle=k[1];sciezka(g,o[1],X,Y,s);g.fill()});
  if(cien){const q=Math.min(1,s>6?.34:.6),c=cnv(Math.max(2,a*q|0),Math.max(2,b*q|0)),g=c.getContext('2d'),z=s*q,dx=-SUN.x/SUN.y,dz=-SUN.z/SUN.y;
    for(const t of w.T){const h=t.h,r=h*(w.ig?.36:.31);if(t.x<X-22||t.x>X+sw+22||t.z<Y-22||t.z>Y+sh+22)continue;const cx=(t.x-X+dx*h*.78)*z,cy=(t.z-Y+dz*h*.78)*z;g.strokeStyle='rgba(255,0,0,.55)';g.lineWidth=Math.max(.6,.34*z);g.beginPath();g.moveTo((t.x-X)*z,(t.z-Y)*z);g.lineTo(cx,cy);g.stroke();g.fillStyle='rgba(255,0,0,.36)';
      for(let i=0;i<7;i++){const u=rnd(t.i*7+i)*6.283,v=rnd(t.i*3+i)*r*.62;g.beginPath();g.ellipse(cx+Math.cos(u)*v*z,cy+Math.sin(u)*v*z,r*.56*z,r*.50*z,0,0,6.3);g.fill()}}
    const f=w.fl;g.strokeStyle='rgba(255,0,0,.8)';g.lineWidth=Math.max(.5,.05*z);g.beginPath();g.moveTo((f[0]-X)*z,(f[1]-Y)*z);g.lineTo((f[0]-X+dx*2.2)*z,(f[1]-Y+dz*2.2)*z);g.stroke();
    M[2].imageSmoothingEnabled=true;M[2].drawImage(c,0,0,a,b)}
  return M}
function rozmyj(A,n,m,r){const B=new Float32Array(A.length);for(let k=0;k<2;k++){for(let y=0;y<m;y++){let s=0;for(let x=-r;x<=r;x++)s+=A[y*n+Math.max(0,Math.min(n-1,x))];for(let x=0;x<n;x++){B[y*n+x]=s/(2*r+1);s+=A[y*n+Math.min(n-1,x+r+1)]-A[y*n+Math.max(0,x-r)]}}
  for(let x=0;x<n;x++){let s=0;for(let y=-r;y<=r;y++)s+=B[Math.max(0,Math.min(m-1,y))*n+x];for(let y=0;y<m;y++){A[y*n+x]=s/(2*r+1);s+=B[Math.min(m-1,y+r+1)*n+x]-B[Math.max(0,y-r)*n+x]}}}return A}
/* wysokości: łagodna fala, green wyżej, bunkier niżej, woda płasko */
function wys(X,Y,sw,sh,k){const n=Math.round(sw/k)+1,m=Math.round(sh/k)+1,M=maski(X,Y,sw,sh,1/k,false).map(g=>g.getImageData(0,0,g.canvas.width,g.canvas.height)),cw=M[0].width,ch=M[0].height,F=(i,c)=>{const A=new Float32Array(n*m),d=M[i].data;for(let y=0;y<m;y++)for(let x=0;x<n;x++)A[y*n+x]=d[(Math.min(ch-1,y)*cw+Math.min(cw-1,x))*4+c]/255;return A};
  const r=v=>Math.max(1,Math.round(v/k)),gr=rozmyj(F(0,1),n,m,r(3.2)),bu=rozmyj(F(0,2),n,m,r(.55)),bo=rozmyj(F(0,2),n,m,r(1.9)),wa=rozmyj(F(1,0),n,m,r(1.6)),te=rozmyj(F(1,1),n,m,r(1.1)),A=new Float32Array(n*m);
  for(let y=0;y<m;y++)for(let x=0;x<n;x++){const i=y*n+x,a=X+x*k,b=Y+y*k;let h=fal(a,b);h=h*(1-gr[i]*.35)+gr[i]*.45+te[i]*.38;h+=.42*Math.max(0,bo[i]-bu[i]*.6)-1.05*bu[i];h=h*(1-wa[i])-1.15*wa[i];const e=Math.min(a-w.sat[0],w.sat[0]+w.sat[2]-a,b-w.sat[1],w.sat[1]+w.sat[3]-b);A[i]=h*Math.max(0,Math.min(1,e/30))}
  return {X,Y,k,n,m,A,sw,sh,M,cw,ch}}
function bil(g,a,b){const x=Math.max(0,Math.min(g.n-1.001,(a-g.X)/g.k)),y=Math.max(0,Math.min(g.m-1.001,(b-g.Y)/g.k)),i=x|0,j=y|0,u=x-i,v=y-j,q=j*g.n+i;return (g.A[q]*(1-u)+g.A[q+1]*u)*(1-v)+(g.A[q+g.n]*(1-u)+g.A[q+g.n+1]*u)*v}
const hgt=(a,b)=>{if(P&&a>P.X&&a<P.X+P.sw&&b>P.Y&&b<P.Y+P.sh)return bil(P,a,b);return G?bil(G,a,b):0};
function normy(g){const d=new Uint8Array(g.n*g.m*4);for(let y=0;y<g.m;y++)for(let x=0;x<g.n;x++){const i=y*g.n+x,a=g.A[y*g.n+Math.max(0,x-1)]-g.A[y*g.n+Math.min(g.n-1,x+1)],b=g.A[Math.max(0,y-1)*g.n+x]-g.A[Math.min(g.m-1,y+1)*g.n+x];d[i*4]=Math.max(0,Math.min(255,a/(2*g.k)*96+128));d[i*4+1]=Math.max(0,Math.min(255,b/(2*g.k)*96+128));d[i*4+3]=255}const t=new T.DataTexture(d,g.n,g.m,T.RGBAFormat);t.magFilter=t.minFilter=T.LinearFilter;t.needsUpdate=true;return t}
function siatka(X,Y,sw,sh,k,f){const n=Math.round(sw/k),m=Math.round(sh/k),p=new Float32Array((n+1)*(m+1)*3),ix=new Uint32Array(n*m*6);let q=0;for(let y=0;y<=m;y++)for(let x=0;x<=n;x++){const a=X+sw*x/n,b=Y+sh*y/m;p[q++]=a;p[q++]=f(a,b);p[q++]=b}q=0;for(let y=0;y<m;y++)for(let x=0;x<n;x++){const i=y*(n+1)+x;ix[q++]=i;ix[q++]=i+n+1;ix[q++]=i+1;ix[q++]=i+1;ix[q++]=i+n+1;ix[q++]=i+n+2}const g=new T.BufferGeometry();g.setAttribute('position',new T.BufferAttribute(p,3));g.setIndex(new T.BufferAttribute(ix,1));g.boundingSphere=new T.Sphere(new T.Vector3(X+sw/2,0,Y+sh/2),Math.hypot(sw,sh));return g}
const zdejm=o=>{if(!o)return;S.remove(o);if(o.geometry)o.geometry.dispose();if(o.material){for(const k of ['uA','uB','uD','uN'])if(o.material.uniforms[k]&&o.material.uniforms[k].value)o.material.uniforms[k].value.dispose();o.material.dispose()}};

/* ---------- świat jednego dołka ---------- */
let sat=null,low=null,las=new T.Color(.05,.09,.035);
function wczytaj(ww,img){if(!ok)return;w=ww;U.uGory.value=w.ig?1:0;P=null;G=null;
  const [X,Y,sw,sh]=w.sat;if(sat)sat.dispose();if(low)low.dispose();const c=cnv(img.width,img.height),g=c.getContext('2d',{willReadFrequently:true});g.drawImage(img,0,0);sat=tex(c);const l=cnv(48,Math.max(8,Math.round(48*sh/sw))),lg=l.getContext('2d');lg.imageSmoothingQuality='high';lg.drawImage(cnv2(c,384),0,0,l.width,l.height);low=tex(l,{an:1});
  const sm=cnv(Math.round(sw/3),Math.round(sh/3)),sg=sm.getContext('2d',{willReadFrequently:true});sg.drawImage(cnv2(c,sm.width*2),0,0,sm.width,sm.height);const sd=sg.getImageData(0,0,sm.width,sm.height).data,kol=(a,b)=>{const i=(Math.max(0,Math.min(sm.height-1,(b-Y)/3|0))*sm.width+Math.max(0,Math.min(sm.width-1,(a-X)/3|0)))*4;return [sd[i],sd[i+1],sd[i+2]]};
  w.T=[];let R0=0,G0=0,B0=0;const nT=w.tr.length/2;for(let i=0;i<nT;i++){const a=w.tr[i*2]+rnd(i)*2-1,b=w.tr[i*2+1]+rnd(i+.5)*2-1,k=kol(a,b);R0+=k[0];G0+=k[1];B0+=k[2];w.T.push({x:a,z:b,h:(w.ig?9.5:11)+rnd(i+2)*(w.ig?6.5:8),i,k})}
  const sr=[R0/nT||60,G0/nT||75,B0/nT||45];w.T.forEach(t=>{const j=.70+.42*rnd(t.i+8);t.c=[0,1,2].map(q=>Math.max(.72,Math.min(1.35,Math.pow(t.k[q]/sr[q],.5)))*j);if(w.jes){const u=rnd(t.i+70);if(u<.30)t.c=[2.5*j,1.35*j,.55*j];else if(u<.46)t.c=[2.7*j,.95*j,.45*j];else if(u<.62)t.c=[1.7*j,1.25*j,.7*j]}});
  las.setRGB(...sr.map(v=>Math.pow(v/255,2.2)*2.9));
  G=wys(X,Y,sw,sh,1.6);const s=Math.min(Q.main/Math.max(sw,sh),4),M=maski(X,Y,sw,sh,s,true);zdejm(gN);zdejm(gD);zdejm(gS);gD=null;
  const u=()=>({uSat:{value:sat},uLow:{value:low},uNo:{value:NO},uSR:{value:new T.Vector4(X,Y,sw,sh)},uPas:{value:new T.Vector2(.8,.6)},uGora:U.uGora});w.u=u;
  gN=new T.Mesh(siatka(X,Y,sw,sh,3.2,(a,b)=>bil(G,a,b)),mat(VG,FG,Object.assign(u(),{uA:{value:tex(M[0].canvas)},uB:{value:tex(M[1].canvas)},uD:{value:tex(M[2].canvas)},uN:{value:normy(G)},uR:{value:new T.Vector4(X,Y,sw,sh)},uX:{value:new T.Vector4(0,0,0,0)},uOst:{value:.7}})));gN.frustumCulled=false;S.add(gN);
  const z=5200,ge=new T.PlaneGeometry(z*2,z*2,1,1);ge.rotateX(-Math.PI/2);ge.translate(X+sw/2,-.02,Y+sh/2);gS=new T.Mesh(ge,mat(VG,FD,{uX:{value:new T.Vector4(X+.5,Y+.5,sw-1,sh-1)},uLas:{value:las},uNo:{value:NO}}));gS.frustumCulled=false;S.add(gS);
  w.dal=[];for(let i=0;i<(TEL?600:1500);i++){const a=rnd(i+.21)*6.283,q=Math.pow(rnd(i+.77),.7),ex=Math.cos(a),ey=Math.sin(a),m=Math.min((sw/2)/Math.max(.001,Math.abs(ex)),(sh/2)/Math.max(.001,Math.abs(ey)));const r=m+4+q*300;w.dal.push({x:X+sw/2+ex*r,z:Y+sh/2+ey*r,h:(w.ig?10:12)+rnd(i+5)*7,i:i+4000,c:w.ig?[.7+.35*rnd(i),.7+.35*rnd(i),.72]:(w.jes&&rnd(i+3)<.45?[2.1,1.25,.6]:[1,1,.8]),y0:1})}
  const D=gatunek(w.ig);mT.forEach((m,i)=>{m.geometry=inst(D.ge[i],m._n);m.material.uniforms.uTx.value=D.tx});mI.material.uniforms.uTx.value=D.rt.texture;
  flaga()}
const cnv2=(c,a)=>{const o=cnv(a,Math.max(1,Math.round(a*c.height/c.width))),g=o.getContext('2d');g.imageSmoothingQuality='high';g.drawImage(c,0,0,o.width,o.height);return o};
/* wycinek o dużej dokładności wokół gracza albo greenu */
function wycinek(a,b){if(!w)return;const r=TEL?84:104,x=Math.max(w.sat[0]+2,Math.min(w.sat[0]+w.sat[2]-r-2,a-r/2)),y=Math.max(w.sat[1]+2,Math.min(w.sat[1]+w.sat[3]-r-2,b-r/2));if(P&&Math.hypot(P.X-x,P.Y-y)<9)return;
  P=null;const g=wys(x,y,r,r,.32);for(let j=0;j<g.m;j++)for(let i=0;i<g.n;i++){const e=Math.min(i,j,g.n-1-i,g.m-1-j)*g.k/6;if(e<1){const q=j*g.n+i,s=e*e*(3-2*e);g.A[q]=g.A[q]*s+bil(G,g.X+i*g.k,g.Y+j*g.k)*(1-s)}}
  const M=maski(x,y,r,r,Q.pat/r,true);zdejm(gD);P=g;
  gD=new T.Mesh(siatka(x,y,r,r,.62,(p,q)=>bil(P,p,q)),mat(VG,FG,Object.assign(w.u(),{uA:{value:tex(M[0].canvas)},uB:{value:tex(M[1].canvas)},uD:{value:tex(M[2].canvas)},uN:{value:normy(P)},uR:{value:new T.Vector4(x,y,r,r)},uX:{value:new T.Vector4(0,0,0,0)},uOst:{value:.30}})));gD.frustumCulled=false;S.add(gD);gN.material.uniforms.uX.value.set(x+.4,y+.4,r-.8,r-.8);flaga()}

/* ---------- drzewa i trawa pod kamerą ---------- */
function inst(g,n){const o=new T.InstancedBufferGeometry();for(const k in g.attributes)o.setAttribute(k,g.attributes[k]);if(g.index)o.setIndex(g.index);const a=new T.InstancedBufferAttribute(new Float32Array(n*4),4),b=new T.InstancedBufferAttribute(new Float32Array(n*4),4);o.setAttribute('poz',a);o.setAttribute('bar',b);o.instanceCount=0;return o}
/* v: {cx,cz kamera, sx,sz start, dx,dz kierunek, l długość, r promień wolny} */
function obsada(v,bez){if(!w||!ok)return;const L=[];if(!bez){for(const t of w.T){const a=t.x-v.sx,b=t.z-v.sz,f=a*v.dx+b*v.dz,s=Math.abs(-a*v.dz+b*v.dx),dc=Math.hypot(t.x-v.cx,t.z-v.cz);if(dc<v.r)continue;const c=(t.x-v.cx)*v.dx+(t.z-v.cz)*v.dz;if(c>0&&f<v.l*.9&&s<v.w+Math.min(7,c*.05))continue;if(v.ot&&c>0&&f<4&&s<7+c*.46)continue;t.d=dc;L.push(t)}
    for(const t of w.dal){t.d=Math.hypot(t.x-v.cx,t.z-v.cz)+400;L.push(t)}}
  L.sort((a,b)=>a.d-b.d);const n=[0,0,0];let k=0;const put=(g,i,t)=>{const y=t.y0?0:hgt(t.x,t.z);g.attributes.poz.array.set([t.x,y-.1,t.z,t.h],i*4)};
  L.forEach((t,i)=>{if(i<Q.blisko&&!t.y0){const m=t.i%3,g=mT[m].geometry;if(n[m]<mT[m]._n){put(g,n[m],t);g.attributes.bar.array.set([t.c[0],t.c[1],t.c[2],rnd(t.i+1)*6.28],n[m]*4);n[m]++;return}}if(k<mI._n){put(mI.geometry,k,t);mI.geometry.attributes.bar.array.set([t.c[0],t.c[1],t.c[2],rnd(t.i+1)],k*4);k++}});
  mT.forEach((m,i)=>{m.geometry.instanceCount=n[i];m.geometry.attributes.poz.needsUpdate=m.geometry.attributes.bar.needsUpdate=true});mI.geometry.instanceCount=k;mI.geometry.attributes.poz.needsUpdate=mI.geometry.attributes.bar.needsUpdate=true;
  const g=mTr.geometry,A=g.attributes.poz.array,B=g.attributes.bar.array;let q=0;if(!bez&&P){const px=(i,c,a,b)=>{const x=Math.min(P.cw-1,(a-P.X)/P.k|0),y=Math.min(P.ch-1,(b-P.Y)/P.k|0);return P.M[i].data[(y*P.cw+x)*4+c]};
    for(let i=0;i<Q.trawa*1.6&&q<Q.trawa;i++){const f=1.2+Math.pow(rnd(i+.13),1.7)*30,s=(rnd(i+.71)-.5)*(f*1.7+4),a=v.cx+v.dx*f-v.dz*s,b=v.cz+v.dz*f+v.dx*s;if(a<P.X+1||a>P.X+P.sw-1||b<P.Y+1||b>P.Y+P.sh-1)continue;if(px(0,1,a,b)>40||px(0,2,a,b)>30||px(1,0,a,b)>30||px(1,1,a,b)>90||px(2,1,a,b)>60||px(1,2,a,b)>70)continue;const fw=px(0,0,a,b)>90;if(fw&&(f>11||i%2))continue;A.set([a,hgt(a,b),b,fw?.028+.018*rnd(i):.07+.10*rnd(i+3)],q*4);const j=.7+.6*rnd(i+9);B.set([j,j,j*.9,rnd(i+4)*6.28],q*4);q++}}
  g.instanceCount=q;g.attributes.poz.needsUpdate=g.attributes.bar.needsUpdate=true}
function flaga(){if(!w)return;const [a,b]=w.fl,y=hgt(a,b);mPo.position.set(a,y,b);mFl.position.set(a,y,b);mDz.position.set(a,y+.012,b)}
function skalaFlagi(k){mPo.scale.set(Math.max(1,k*1.15),k,Math.max(1,k*1.15));mFl.scale.setScalar(k)}
function pilka(a,b,tee,kol){mPi.visible=a!=null;mZn.visible=!!tee;if(a==null)return;const y=hgt(a,b);mPi.position.set(a,y+(tee?.10:.045),b);if(tee){mZn.position.set(a,y,b);mZn.rotation.y=-tee[0];mZn.children.forEach(c=>c.material.uniforms.uK.value.set(kol||'#f2c21a'))}}

/* ---------- start ---------- */
function init(cv){try{R=new T.WebGLRenderer({canvas:cv,antialias:!TEL||dpr<1.5,powerPreference:'high-performance'})}catch(e){return false}
  R.autoClear=true;S=new T.Scene();C=new T.PerspectiveCamera();C.matrixAutoUpdate=false;NO=szum();
  const sk=new T.Mesh(new T.SphereGeometry(10,48,24),nieboMat());sk.frustumCulled=false;sk.renderOrder=-5;S.add(sk);
  mT=[0,1,2].map(i=>{const n=Math.ceil(Q.blisko/2),m=new T.Mesh(inst(drzewo(true,i),1),mat(VT,FT,{uTx:{value:null},uImp:{value:0}},{side:T.DoubleSide}));m._n=n;m.frustumCulled=false;S.add(m);return m});
  const pg=new T.PlaneGeometry(1,1);pg.translate(0,.5,0);mI=new T.Mesh(inst(pg,2600),mat(VI,FI,{uTx:{value:null}},{side:T.DoubleSide}));mI._n=2600;mI.frustumCulled=false;S.add(mI);
  const bg=new T.BufferGeometry();bg.setAttribute('position',new T.Float32BufferAttribute([-.05,0,0,.05,0,0,-.035,.55,0,.035,.55,0,0,1,0],3));bg.setIndex([0,1,2,2,1,3,2,3,4]);
  mTr=new T.Mesh(inst(bg,Q.trawa),mat(`attribute vec4 poz;attribute vec4 bar;varying float vY;varying vec3 vB,vW;void main(){float s=sin(bar.w),c=cos(bar.w),b=position.y*position.y;vec3 p=vec3(position.x*(.10+poz.w)*.55,position.y*poz.w,b*poz.w*.55);p.x+=sin(uT*1.7+poz.x*2.+poz.z)*.10*b*poz.w;p=vec3(p.x*c-p.z*s,p.y,p.x*s+p.z*c);vY=position.y;vB=bar.rgb;vW=p+poz.xyz;gl_Position=projectionMatrix*viewMatrix*vec4(vW,1.);}`,`varying float vY;varying vec3 vB,vW;void main(){vec3 c=mix(vec3(.030,.055,.014),vec3(.150,.230,.060),vY)*vB;gl_FragColor=vec4(fin(mgla(c*1.15,vW)),1.);}`,{},{side:T.DoubleSide}));mTr.frustumCulled=false;S.add(mTr);
  const VP=`varying vec3 vN,vW;varying vec2 vU;uniform float uFa;void main(){vec3 p=position;if(uFa>.5){float k=uv.x;p.z+=sin(k*7.-uT*5.5)*.055*k+sin(k*3.-uT*3.)*.05*k;p.y-=.10*k*k;}vU=uv;vN=normalize(mat3(modelMatrix)*normal);vec4 q=modelMatrix*vec4(p,1.);vW=q.xyz;gl_Position=projectionMatrix*viewMatrix*q;}`,FP=`varying vec3 vN,vW;varying vec2 vU;uniform vec3 uK;uniform float uFa;void main(){vec3 k=pow(uK,vec3(2.2));float l=.45+.75*max(0.,dot(normalize(vN),uSun));if(uFa>.5)l=.95+.28*sin(vU.x*7.-uT*5.5);gl_FragColor=vec4(fin(mgla(k*l*1.25,vW)),1.);}`,mp=(k,f)=>mat(VP,FP,{uK:{value:new T.Color(k)},uFa:{value:f||0}},{side:T.DoubleSide});
  const po=new T.CylinderGeometry(.018,.018,2.25,8);po.translate(0,1.12,0);mPo=new T.Mesh(po,mp('#fffdf5'));const fl=new T.PlaneGeometry(.62,.42,18,4);fl.translate(.32,2.02,0);mFl=new T.Mesh(fl,mp('#e0261c',1));mDz=new T.Mesh(new T.CircleGeometry(.075,24).rotateX(-Math.PI/2),mp('#10130f'));mPi=new T.Mesh(new T.SphereGeometry(.06,18,12),mp('#ffffff'));mZn=new T.Group();[-1.7,1.7].forEach(x=>{const m=new T.Mesh(new T.SphereGeometry(.13,16,12),mp('#f2c21a'));m.position.set(x,.11,0);mZn.add(m)});[mPo,mFl,mDz,mPi,mZn].forEach(o=>{o.frustumCulled=false;S.add(o)});mZn.visible=mPi.visible=false;ok=true;return true}
function rozmiar(a,b){W=a;H=b;if(ok){R.setPixelRatio(dpr);R.setSize(a,b,false)}}
/* k: {P:[x,y,z], r,u,d wektory, f ogniskowa px, cy wysokość środka px} */
let ile=0,suma=0;
function rysuj(k,t){if(!ok||!w||!W)return;U.uT.value=t;U.uCam.value.set(...k.P);const m=C.matrixWorld;m.set(k.r[0],k.u[0],-k.d[0],k.P[0],k.r[1],k.u[1],-k.d[1],k.P[1],k.r[2],k.u[2],-k.d[2],k.P[2],0,0,0,1);C.matrixWorldInverse.copy(m).invert();const n=.25,f=9000,o=1-2*k.cy/H;C.projectionMatrix.set(2*k.f/W,0,0,0,0,2*k.f/H,-o,0,0,0,-(f+n)/(f-n),-2*f*n/(f-n),0,0,-1,0);C.projectionMatrixInverse.copy(C.projectionMatrix).invert();
  mFl.rotation.y=Math.atan2(-k.r[2],k.r[0])-.35;R.render(S,C)}
/* wolny telefon: mniej pikseli zamiast klatkowania */
function tempo(ms){if(ms>200)return;suma+=ms;if(++ile<40)return;const s=suma/ile;ile=suma=0;if(s>30&&dpr>.9){dpr=Math.max(.85,dpr*.8);rozmiar(W,H)}}
return {init,wczytaj,wycinek,obsada,rysuj,rozmiar,hgt,flaga:skalaFlagi,pilka,tempo,gora:(v,m)=>{U.uGora.value=v;U.uMg.value=v?0:(m==null?1:m)},get ok(){return ok}}
})();

window.GOLF3D=API=>{
const EL=API.el,$=i=>EL.querySelector('[data-s="'+i+'"]'),KM=()=>EL.querySelectorAll('[data-kam]'),cv=$('c'),cx=cv.getContext('2d');
const SY=API.sy,TN=API.typ,CO={ok:'#3df58c',mid:'#ffd22e',bad:'#ff4b37',non:'#ffffff',A:'#3f9bff',B:'#ff8a1f'};
const NAZ={tee:'Z tee',lay:'Lay-up i wyjścia',atak:'Atak na green',pitch:'Pitch',chip:'Chip',sand:'Bunkier przy greenie',putt:'Putt'};
const KR=['pitch','chip','sand','putt'],bl=v=>KR.includes(v);
const calm=matchMedia('(prefers-reduced-motion: reduce)');
let US=[],DO=[],ZR=null,AB=null,FS=null,ZL=false,TY='',po=()=>{},kon=()=>{},V='tee',R=1,K={},HO=1,CAM='gracz',sel=-1,W=0,H=0,dirty=true,DPR=1;
let pose=null,goal=null,off={y:0,p:0},anim=null,L=[],HIT=[],LAB=[],sc=null,tloI=0,amb=0,czas=0,nrW=0;
const SW={},med=a=>{const b=a.slice().sort((x,y)=>x-y),n=b.length;return n?(n%2?b[(n-1)/2]:(b[n/2-1]+b[n/2])/2):0};
const esc=s=>String(s).replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';'),lb=v=>String(Math.round(v*10)/10).replace('.',',');
const strona=b=>Math.abs(b)<(bl(V)?.7:3)?'na linii':(bl(V)?lb(Math.abs(b)):Math.round(Math.abs(b)))+' m w '+(b<0?'lewo':'prawo');
const kier=q=>[Math.sin(q),-Math.cos(q)],hg=(x,z)=>SWIAT.hgt(x,z);

/* ---------- kamera ---------- */
let C={};
function setCam(p){const y=p.yaw+off.y,f=Math.max(.012,Math.min(1.54,p.phi+off.p)),[dx,dz]=kier(y),sp=Math.sin(f),cp=Math.cos(f),wl=W<620?118:0,he=H-wl;
  const X=p.x-dx*cp*p.D,Z=p.z-dz*cp*p.D,Y=Math.max(hg(X,Z)+1.15,hg(p.x,p.z)+sp*p.D);const fo=Math.min(W*1.5,H*1.75)*(p.zoom||1),t=Math.min(1,f/.42);
  C={P:[X,Y,Z],r:[Math.cos(y),0,Math.sin(y)],d:[dx*cp,-sp,dz*cp],u:[dx*sp,cp,dz*sp],f:fo,phi:f,yaw:y};C.cy=he*((p.hor||.40)+(.5-(p.hor||.40))*t)+fo*Math.tan(Math.min(f,.42))*(1-t)}
const cam=(x,y,z)=>{const a=x-C.P[0],b=y-C.P[1],c=z-C.P[2];return [a*C.r[0]+c*C.r[2],a*C.u[0]+b*C.u[1]+c*C.u[2],a*C.d[0]+b*C.d[1]+c*C.d[2]]};
const pr=(x,y,z)=>{const q=cam(x,y,z);return q[2]<.35?null:[W/2+C.f*q[0]/q[2],C.cy-C.f*q[1]/q[2],q[2]]},pg=(x,z)=>pr(x,hg(x,z)+.02,z);
function line(P,st,lw,dash){cx.beginPath();let on=false;P.forEach(q=>{if(!q){on=false;return}on?cx.lineTo(q[0],q[1]):cx.moveTo(q[0],q[1]);on=true});cx.setLineDash(dash||[]);cx.strokeStyle=st;cx.lineWidth=lw;cx.stroke();cx.setLineDash([])}
const wolne=(x,y,w,h)=>{if(LAB.some(b=>Math.abs(b[0]-x)<(b[2]+w)/2&&Math.abs(b[1]-y)<(b[3]+h)/2))return false;LAB.push([x,y,w,h]);return true};
function txt(t,x,y,o){o=o||{};cx.font=(o.w||600)+' '+(o.s||14)+'px "Barlow Condensed",Barlow,sans-serif';cx.textAlign='center';cx.textBaseline='middle';if(o.bg){const w=cx.measureText(t).width+12,h=(o.s||14)+7;x=Math.max(w/2+4,Math.min(W-w/2-4,x));cx.fillStyle=o.bg;cx.beginPath();cx.roundRect(x-w/2,y-h/2,w,h,5);cx.fill()}else{cx.strokeStyle='rgba(6,20,20,.65)';cx.lineWidth=3;cx.lineJoin='round';cx.strokeText(t,x,y+.5)}cx.fillStyle=o.c||'#fff';cx.fillText(t,x,y+.5)}
const krag=(x,z,r,a,b)=>{const P=[];a=a||0;b=b==null?6.2832:b;const n=Math.max(14,Math.round((b-a)*11));for(let i=0;i<=n;i++){const t=a+(b-a)*i/n;P.push(pg(x+Math.sin(t)*r,z-Math.cos(t)*r))}return P};

/* ---------- lot ---------- */
function lot(l,t,c){if(t==='putt')return {ap:0,ca:0};if(t==='chip')return {ap:Math.min(4,l*.13),ca:.5};if(t==='pitch')return {ap:Math.min(12,l*.19),ca:.86};if(t==='sand')return {ap:l*.22,ca:.74};const n=API.nom(c)||150,q=l/n;return {ap:q<.4?l*.07:21*Math.min(1.12,Math.pow(q,1.05)),ca:n>=195?.94:.96}}
function tor(a,b,F,k){const P=[],n=46,ya=hg(a[0],a[1]),yc=hg(a[0]+(b[0]-a[0])*(F.ca||1),a[1]+(b[1]-a[1])*(F.ca||1));for(let i=0;i<=n;i++){const u=i/n*k,x=a[0]+(b[0]-a[0])*u,z=a[1]+(b[1]-a[1])*u;let y;if(F.ca&&u<F.ca){const v=u/F.ca,w=Math.pow(v,1.18);y=ya+(yc-ya)*v+F.ap*4*w*(1-w)+.05}else{y=hg(x,z)+.05;if(F.ca&&F.ap>1){const v=(u-F.ca)/(1-F.ca);y+=Math.min(.35,F.ap*.05)*Math.abs(Math.sin(v*6.28))*(1-v)*(1-v)}}P.push([x,y,z])}return P}
function trace(P,col,o){o=o||{};const w=(o.on?5:o.thin?2.2:3.2),Q=P.map(p=>pr(...p));if(!o.dim)line(P.map(p=>pg(p[0],p[2])),'rgba(5,25,15,.28)',w*.9);cx.lineCap='round';cx.lineJoin='round';cx.globalAlpha=o.dim?.30:1;line(Q,'rgba(4,18,16,.50)',w+2.6);if(!o.dim)line(Q,col+'38',w*3.6);line(Q,col,w);if(!o.thin&&!o.dim)line(Q,'rgba(255,255,255,.75)',w*.3);cx.globalAlpha=1;if(o.head){const q=Q[Q.length-1];if(q){cx.shadowColor=col;cx.shadowBlur=16;cx.fillStyle='#fff';cx.beginPath();cx.arc(q[0],q[1],5.5,0,6.3);cx.fill();cx.shadowBlur=0}}}
function spot(x,z,col,full,on,lab){const q=pg(x,z);if(!q)return null;const r=Math.max(5,Math.min(13,(bl(V)?.20:1.5)*C.f/q[2]))*(on?1.45:1),e=Math.max(.34,Math.sin(C.phi));cx.fillStyle='rgba(4,20,12,.35)';cx.beginPath();cx.ellipse(q[0]+1,q[1]+2,r+2,(r+2)*e,0,0,6.3);cx.fill();cx.beginPath();cx.ellipse(q[0],q[1],r,r*e,0,0,6.3);cx.fillStyle=full?col:'rgba(9,24,29,.55)';cx.fill();cx.strokeStyle=full?'#fff':col;cx.lineWidth=full?1.6:2.8;cx.stroke();if(on){cx.strokeStyle='#fff';cx.lineWidth=2.4;cx.beginPath();cx.ellipse(q[0],q[1],r+5,(r+5)*e,0,0,6.3);cx.stroke()}if(lab&&(wolne(q[0],q[1]-r*e-12,lab.length*7+14,20)||on))txt(lab,q[0],q[1]-r*e-12,{s:on?16:14,bg:'rgba(9,24,29,.82)'});return q}

/* chorągiewka nad torami, żeby cel był zawsze widoczny */
function choragiewka(x,z){const a=pg(x,z);if(!a)return;const h=Math.max(58,2.25*C.f/a[2]),w=h*.30;if(h>2.25*C.f/a[2]*1.02||V==='atak'||V==='pitch'){cx.lineCap='round';cx.strokeStyle='rgba(5,20,15,.55)';cx.lineWidth=5;cx.beginPath();cx.moveTo(a[0],a[1]);cx.lineTo(a[0],a[1]-h);cx.stroke();cx.strokeStyle='#fffdf4';cx.lineWidth=2.6;cx.stroke();const f=t=>Math.sin(t*4.2-czas*5)*w*.07*t;cx.beginPath();cx.moveTo(a[0]+1,a[1]-h);for(let i=0;i<=8;i++){const t=i/8;cx.lineTo(a[0]+1+t*w*1.35,a[1]-h+t*w*.12+f(t))}for(let i=8;i>=0;i--){const t=i/8;cx.lineTo(a[0]+1+t*w*1.35,a[1]-h+w*.92-t*w*.06+f(t))}cx.closePath();const g=cx.createLinearGradient(a[0],0,a[0]+w*1.35,0);g.addColorStop(0,'#c81d14');g.addColorStop(.45,'#f0382b');g.addColorStop(1,'#d3231a');cx.fillStyle=g;cx.fill();cx.fillStyle='rgba(6,16,12,.8)';cx.beginPath();cx.ellipse(a[0],a[1],4,2,0,0,6.3);cx.fill()}}

/* ---------- które uderzenia ---------- */
const pasuje=s=>(!ZR||ZR.includes(s.r))&&(!FS||FS(s))&&s.vw===V&&s.ok&&(V==='tee'||s.s)&&!(V==='atak'&&s.g===4&&!ZL);
function kat(s){if(AB)return AB(s.r);if(V==='tee'){if(s.g===4)return 'bad';if(s.k===1)return 'ok';if(!s.k&&!s.x)return 'non';return s.x&&Math.abs(s.b)>30?'bad':'mid'}if(V==='atak'){const d=Math.hypot(s.f-s.d,s.b);return s.p?'ok':d<=20?'mid':'bad'}return s.g<3?'ok':s.g===3?'mid':'bad'}
const bokT=s=>s.x?strona(s.b):s.k===1?'fairway':Math.abs(s.b)<3?(V==='tee'?'kierunek nieznany':'bok nieznany'):(s.b<0?'w lewo':'w prawo');
const PW=i=>{const t=i*2.399963;return [Math.sin(t),Math.cos(t)]};
function rozsun(){if(V==='putt'){L.forEach((s,i)=>{const [a,b]=PW(i),d=s.z==null?0:s.z*.9;s.y=s.x?s.b:a*d;s.fw=s.x?s.f:s.d+b*d});return}L.forEach(s=>{s.fw=s.f});const A=L.filter(s=>!s.x&&Math.abs(s.b)<3),z=bl(V)?1.1:V==='tee'&&API.nom(K.tee)>=195?11:6;L.forEach(s=>{s.y=s.b});A.sort((a,b)=>a.L-b.L).forEach((s,i)=>{const n=A.length;s.y=n>1?((i%2?-1:1)*(Math.floor(i/2)+.5))/(n/2)*z:0})}
function lista(){if(V==='dolek'){const h=SW[R+'_'+HO];if(!h||!h.sv)return [];let nr=0;return h.sh.map((s,i)=>{const a=h.b[i],e=h.b[i+1]||h.fl,o={r:R,h:HO,i:i+1,t:s[0],vw:s[6],c:s[1],g:s[2],m:s[3],st:s[4],a,e,L:Math.hypot(e[0]-a[0],e[1]-a[1]),nr:i+1+nr,pk:s[5],w:h};nr+=s[5]||0;return o})}
  return US.filter(s=>pasuje(s)&&(!K[V]||s.c===K[V]))}

/* ---------- tło: prawdziwe miejsce dobrane do uderzeń ---------- */
function kandydaci(){if(V==='tee')return API.tla(ZR,DO);
  if(!L.length)return [];const m=med(L.map(s=>V==='lay'?s.L:s.d))||1,A=L.filter(s=>SWM(s.r,s.h)&&(V!=='sand'||s.w)).map(s=>({r:s.r,h:s.h,s,o:Math.abs((V==='lay'?s.L:s.d)-m)/m+(V==='pitch'&&s.d>90?1:0)})).sort((a,b)=>a.o-b.o).filter((k,i,A)=>A.findIndex(x=>x.r===k.r&&x.h===k.h)===i).slice(0,9);
  A.forEach(k=>{k.o+=V==='putt'?0:API.korytarz(k.s)*.10});return A.sort((a,b)=>a.o-b.o).slice(0,6)}
const SWM=(r,h)=>DO.some(d=>d.r===r&&d.h===h&&d.ma);
async function swiat(r,h){const k=r+'_'+h,wz=API.znak(r);if(!SW[k]||SW[k].wz!==wz){const a=API.swiat(r,h);a.wz=wz;a.img=await new Promise((ok,nie)=>{const i=new Image();i.onload=()=>ok(i);i.onerror=()=>nie(new Error('zdjecie'));i.src=a.src});SW[k]=a;if(teraz===k)teraz='';const kl=Object.keys(SW);if(kl.length>24)delete SW[kl.find(x=>x!==k&&x!==teraz)]}return SW[k]}
let teraz='';
async function teren(r,h){const n=++nrW,k=r+'_'+h;if(!SW[k]){$('tloT').textContent='Wczytuję teren…';await new Promise(o=>setTimeout(o,20))}const w=await swiat(r,h);if(n!==nrW)return null;if(teraz!==k&&SWIAT.ok){SWIAT.wczytaj(w,w.img);teraz=k}return w}

/* ---------- ujęcia dla rodzaju uderzenia ---------- */
function ujecia(){const s=sc,[dx,dz]=s.k,F=s.F,S=s.S,poz=W>H*1.2,gd=n=>n*Math.min(W*1.5,H*1.75)/(poz?W*.86:H-(W<620?118:0)),q=s.q,na=(o,f)=>({x:o[0]+dx*f,z:o[1]+dz*f});
  if(V==='tee'||V==='lay'){const z=s.z,l=V==='tee'?33:26,wy=V==='tee'?7.4:6;return {gracz:{...na(S,z*.5),yaw:q,phi:Math.atan2(wy,z*.5+l),D:z*.5+l,hor:.45,zoom:1.34},dron:{...na(S,z*.55),yaw:q-.3,phi:.36,D:z*1.05},gora:{...na(S,z*.64),yaw:poz?q-Math.PI/2:q,phi:1.54,D:Math.max(gd(z*1.45),poz?150:0)}}[CAM]}
  const d=s.d,U={atak:[10+d*.28,2.2+d*.034,1.9],pitch:[6+d*.28,2.0+d*.036,1.8],putt:[2.6+d*.26,1.5+d*.07,1.12],chip:[4.6+d*.16,1.65+d*.045,1.1],sand:[8+d*.2,2.9+d*.06,1.12]}[V],a=Math.min(1,d*.02);
  return {gracz:{...na(S,d*.55),yaw:q-(V==='atak'||V==='pitch'?.02:.05),phi:Math.atan2(U[1],d*.55+U[0]),D:d*.55+U[0],zoom:U[2],hor:V==='atak'||V==='pitch'?.49:V==='sand'?.29:.34},flaga:{...na(F,V==='atak'?-5:-2),yaw:q-.16,phi:.20,D:V==='atak'?44:26,zoom:1.05,hor:.30},dron:{x:F[0]-dx*(V==='atak'?9:d*.16),z:F[1]-dz*(V==='atak'?9:d*.16),yaw:q-.34,phi:.40,D:V==='atak'?74:Math.max(13,d*1.05)},gora:{x:F[0]-dx*(V==='atak'?14:d*.3),z:F[1]-dz*(V==='atak'?14:d*.3),yaw:q,phi:1.54,D:V==='atak'?(W<620?170:165):Math.max(20,d*(W<620?2.3:2.4))}}[CAM]}
function zaPilka(s){const F=s.w.fl,c=s.L>4?s.e:F,y=Math.atan2(c[0]-s.a[0],-(c[1]-s.a[1])),l=Math.max(5,s.L),[dx,dz]=kier(y),bk=Math.max(3.4,Math.min(33,3.2+l*.16)),hh=Math.max(1.5,Math.min(9,1.5+l*.036)),D=l*.5+bk;return {x:s.a[0]+dx*l*.5,z:s.a[1]+dz*l*.5,yaw:y-(l>25?.07:.2),phi:Math.atan2(hh,D),D,zoom:l<25?.95:1.25,hor:l<25?.36:.46}}
const bezP=()=>V==='dolek'&&!L.length?SW[R+'_'+HO]:null;
function zTee(w){const S=w.b[0],q=Math.atan2(w.aim[0]-S[0],-(w.aim[1]-S[1])),[dx,dz]=kier(q);return {x:S[0]+dx*70,z:S[1]+dz*70,yaw:q-.03,phi:Math.atan2(9,96),D:96,hor:.42,zoom:1.2}}
function widok(){if(V!=='dolek')return sc?ujecia():null;const w=L.length?L[0].w:bezP();if(!w)return null;if(!L.length&&CAM==='gracz')return zTee(w);const F=w.fl,S=w.b[0],all=Math.hypot(F[0]-S[0],F[1]-S[1]),y=Math.atan2(F[0]-S[0],-(F[1]-S[1])),poz=W>H*1.2;
  if(CAM==='gora')return {x:(F[0]+S[0])/2,z:(F[1]+S[1])/2,yaw:poz?y-Math.PI/2:y,phi:1.54,D:Math.max((all+70)*Math.min(W*1.5,H*1.75)/(poz?W*.92:H-(W<620?118:0)),poz?200:0)};
  if(CAM==='dron')return {x:(F[0]+S[0])/2,z:(F[1]+S[1])/2,yaw:y-.26,phi:.42,D:all*.92+45};return zaPilka(L[Math.max(0,sel)])}
/* dokładny wycinek terenu, drzewa i trawa pod aktualne ujęcie */
function plan(p){if(!SWIAT.ok||!p)return;const [dx,dz]=kier(p.yaw),cx0=p.x-dx*p.D*Math.cos(p.phi),cz0=p.z-dz*p.D*Math.cos(p.phi),gora=CAM==='gora'?1:0;let S,F,l,A;
  if(bezP()){const w=bezP();S=w.b[0];F=w.fl;l=200;A=[S[0]+dx*30,S[1]+dz*30];SWIAT.pilka(S[0],S[1],null,w.tk)}
  else if(V==='dolek'){const s=L[Math.max(0,sel)];S=s.a;F=s.w.fl;l=s.L;const d=Math.hypot(F[0]-S[0],F[1]-S[1]),k=d<115?[F[0]+(S[0]-F[0])*Math.min(.5,22/d),F[1]+(S[1]-F[1])*Math.min(.5,22/d)]:[cx0+dx*36,cz0+dz*36];A=k;SWIAT.pilka(S[0],S[1],s.i===1&&s.vw!=='putt'?[Math.atan2(s.e[0]-S[0],-(s.e[1]-S[1]))]:null)}
  else{S=sc.S;F=sc.F;l=V==='tee'||V==='lay'?sc.z:sc.d;A=V==='tee'||V==='lay'?[S[0]+sc.k[0]*22,S[1]+sc.k[1]*22]:sc.d<62?[(S[0]+F[0])/2,(S[1]+F[1])/2]:[F[0]-sc.k[0]*16,F[1]-sc.k[1]*16];if(CAM==='flaga')A=[F[0],F[1]];else if(CAM==='gracz'&&(V==='atak'&&sc.d>=62))A=[F[0]-sc.k[0]*20,F[1]-sc.k[1]*20];SWIAT.pilka(S[0],S[1],V==='tee'||(V==='atak'&&sc.t==='tee3')?[sc.q]:null,V==='tee'?sc.w.tk:null)}
  SWIAT.wycinek(A[0],A[1]);SWIAT.gora(gora,CAM==='dron'?.10:1);SWIAT.obsada({ot:CAM==='gracz'&&l>45,cx:cx0,cz:cz0,sx:S[0],sz:S[1],dx,dz,l,r:CAM==='flaga'?14:CAM==='gracz'?(V==='tee'||V==='lay'||V==='atak'||l>60?16:7.5):5,w:V==='tee'||V==='lay'?13:bl(V)||l<40?3.5:V==='dolek'?12:8},gora);
  const df=Math.hypot(F[0]-cx0,F[1]-cz0);SWIAT.flaga(gora||V==='atak'||V==='pitch'?1:Math.max(1,Math.min(2.4,df/75)))}

/* ---------- rysowanie ---------- */
const prog=i=>{if(!anim)return 1;if(anim.mode==='razem')return Math.max(0,Math.min(1,(anim.t-i*anim.gap)/1500));return i<anim.i?1:i>anim.i?0:Math.max(0,Math.min(1,(anim.t-anim.w)/anim.d))};
function stozek(){const A=L.filter(s=>s.x&&s.f>5);if(A.length<4||anim||CAM==='gora')return;const a=A.map(s=>Math.atan2(s.b,s.f)).sort((x,y)=>x-y),n=a.length,lo=a[Math.floor(n*.12)],hi=a[Math.ceil(n*.88)-1],r=V==='tee'||V==='lay'?med(A.map(s=>s.f)):sc.d,P=[pg(sc.S[0],sc.S[1])],q=sc.q;if(!P[0])P[0]=pg(sc.S[0]+sc.k[0]*4,sc.S[1]+sc.k[1]*4);if(!P[0])return;for(let i=0;i<=16;i++){const t=q+lo+(hi-lo)*i/16;P.push(pg(sc.S[0]+Math.sin(t)*r,sc.S[1]-Math.cos(t)*r))}if(P.some(p=>!p))return;cx.beginPath();P.forEach((p,i)=>i?cx.lineTo(p[0],p[1]):cx.moveTo(p[0],p[1]));cx.closePath();cx.fillStyle='rgba(255,255,255,.17)';cx.fill();cx.strokeStyle='rgba(255,255,255,.55)';cx.lineWidth=1.3;cx.stroke()}
function draw(){dirty=false;if(!W||!pose)return;LAB=[];HIT=[];setCam(pose);if(SWIAT.ok)SWIAT.rysuj(C,czas);cx.setTransform(DPR,0,0,DPR,0,0);cx.clearRect(0,0,W,H);
  if(V==='dolek'){L.forEach((s,i)=>{const k=prog(i);if(k<=0)return;const c=CO[s.g<3?'ok':s.g===3?'mid':'bad'],on=i===sel;trace(tor(s.a,s.e,lot(s.L,s.vw,s.c),k),c,{on:on&&s.L>25,dim:sel>=0&&!on,head:k<1});if(k>=1&&(s.L>12||on||i===L.length-1)){const q=spot(s.e[0],s.e[1],c,true,on,on||(s.L>30&&C.phi>.3)?String(s.nr):'');if(q)HIT.push([q,i])}});return}
  if(!sc)return;const [dx,dz]=sc.k,S=sc.S,F=sc.F,q=sc.q,T=[],daleko=V==='tee'||V==='lay';
  if(daleko){const E=sc.z*1.32,st=sc.z>140?50:25;for(let d=st;d<=E;d+=st){const P=krag(S[0],S[1],d,q-.21,q+.21);line(P,'rgba(255,255,255,.62)',1.5);const a=P.find(p=>p);if(a&&a[1]<H-(W<620?130:20)&&wolne(Math.max(28,a[0]-18),a[1],50,18))T.push([d+' m',Math.max(28,a[0]-18),a[1]])}
    const M=[];for(let f=6;f<=E;f+=6)M.push(pg(S[0]+dx*f,S[1]+dz*f));line(M,'rgba(255,255,255,.85)',1.6,[8,8]);stozek()}
  else{const Z=V==='putt'?[1,3,5].map(k=>[k*.9,k+' kr.']):bl(V)?[3,5,10].map(k=>[k*.9,k+' kr.']):[10,20,30].map(k=>[k,k+' m']);stozek();Z.forEach(([r,t])=>{line(krag(F[0],F[1],r),'rgba(255,255,255,.72)',1.6);const a=pg(F[0]+Math.sin(q+1.25)*r,F[1]-Math.cos(q+1.25)*r);if(a&&a[0]<W-14&&wolne(a[0]+6,a[1]-9,44,16))T.push([t,a[0]+6,a[1]-9])})}
  const O=L.map((s,i)=>i).sort((a,b)=>(a===sel)-(b===sel));
  O.forEach(i=>{const s=L[i],k=prog(i);if(k<=0)return;const c=CO[kat(s)],on=i===sel,blad=!daleko&&s.d-s.f>sc.d*.85&&s.f<sc.d*.85,e=daleko||blad?[S[0]+dx*s.f-dz*s.y,S[1]+dz*s.f+dx*s.y]:[F[0]+dx*(s.fw-s.d)-dz*s.y,F[1]+dz*(s.fw-s.d)+dx*s.y];
    const P=tor(S,e,lot(daleko?s.L:Math.hypot(e[0]-S[0],e[1]-S[1]),s.vw,s.c),k);trace(P,c,{on,thin:!s.x&&!on,dim:sel>=0&&!on,head:k<1});if(k>=1){const z=spot(e[0],e[1],c,s.x,on,on||C.phi>.2?String(s.h):'');if(z)HIT.push([z,i,P])}});
  T.forEach(t=>txt(t[0],t[1],t[2],{s:15}));if(!daleko&&CAM!=='gora')choragiewka(F[0],F[1]);
  if(V==='atak'&&L.length>4&&!anim&&sel<0){const RC=L.filter(s=>s.x),z=RC.length>4?med(RC.map(s=>s.f-s.d)):0,a=pg(F[0]+dx*z,F[1]+dz*z),b=pg(F[0],F[1]);if(a&&b&&Math.abs(z)>2){line([b,a],'rgba(5,20,15,.6)',6);line([b,a],'#fff',3);line([[a[0]-11,a[1]],[a[0]+11,a[1]]],'#fff',3);txt('połowa dalej niż '+Math.round(Math.abs(z))+' m '+(z<0?'przed flagą':'za flagą')+(W<620?' ('+RC.length+' ręczn.)':' ('+RC.length+' ręcznie ustawionych)'),a[0],a[1]+21,{s:W<620?14:16,bg:'rgba(9,24,29,.86)'})}}}

/* ---------- ruch ---------- */
const ease=t=>t<.5?2*t*t:1-Math.pow(-2*t+2,2)/2;let last=0,raf=0;
function kick(){amb=9000;if(!raf){last=0;raf=requestAnimationFrame(step)}}
function step(ts){raf=0;if(!EL.isConnected){anim=null;goal=null;return}const ms=last?ts-last:16,dt=Math.min(60,ms);last=ts;czas+=dt/1000;let go=false;
  if(goal){goal.t=Math.min(1,goal.t+dt/goal.ms);const k=ease(goal.t),a=goal.a,b=goal.b;let dy=b.yaw-a.yaw;while(dy>Math.PI)dy-=2*Math.PI;while(dy<-Math.PI)dy+=2*Math.PI;const m=(u,v)=>u+(v-u)*k;pose={x:m(a.x,b.x),z:m(a.z,b.z),yaw:a.yaw+dy*k,phi:m(a.phi,b.phi),D:m(a.D,b.D),zoom:m(a.zoom||1,b.zoom||1),hor:m(a.hor||.4,b.hor||.4)};off={y:goal.o.y*(1-k),p:goal.o.p*(1-k)};if(goal.t>=1)goal=null;go=true;dirty=true}
  if(anim){anim.t+=dt;dirty=true;go=true;if(anim.mode==='razem'){if(anim.t>L.length*anim.gap+1500)stop()}else if(anim.t>anim.w+anim.d+anim.po){if(anim.jeden||anim.i>=L.length-1){const j=anim.jeden,s=j?anim.i:-1;stop();sel=s;napis();if(!j)kon(V)}else nast(anim.i+1)}}
  if(!calm.matches&&amb>0){amb-=dt;dirty=true;go=true}
  if(dirty)draw();if(go&&ms>1)SWIAT.tempo(ms);if((go||goal||anim)&&!document.hidden)raf=requestAnimationFrame(step)}
function lecDo(p,ms){if(!p)return;$('g').style.visibility='';plan(p);if(!pose||calm.matches||!ms){pose=p;off={y:0,p:0};goal=null;dirty=true;kick();return}goal={a:pose,b:p,o:{...off},t:0,ms};kick()}
const ikona=d=>$('goI').setAttribute('d',d);
function stop(){anim=null;$('goT').textContent=V==='dolek'?'Przelot':'Po kolei';ikona('M2 1l11 6-11 6z');dirty=true}
function nast(i,jeden){const s=L[i];sel=i;const f=V==='dolek';anim={mode:'kolej',i,t:0,w:f?900:120,d:s.vw==='putt'?1000:bl(s.vw)?1300:f?1900:1250,po:f?650:280,jeden};$('goT').textContent='Zatrzymaj';ikona('M2 2h10v10H2z');if(f&&CAM==='gracz')lecDo(zaPilka(s),800);napis();zazn();kick()}
function razem(){stop();sel=-1;napis();zazn();if(calm.matches||!L.length)return kick();anim={mode:'razem',t:0,gap:V==='dolek'?600:Math.min(170,2600/L.length)};kick()}

/* ---------- opisy ---------- */
const zost=s=>s.z===0?'do dołka':s.z!=null?'został putt '+lb(s.z)+' kr.':s.v?'dalej poza greenem':'';
function opis(s){if(V==='dolek')return [s.nr+'. '+API.kij(s.c)+', '+TN(s.t),(s.vw==='putt'?(s.st!=null?lb(s.st)+' kr.':''):(s.L<30?lb(s.L):Math.round(s.L))+' m')+', ocena '+SY[s.g]+(s.pk?', kara +'+s.pk:'')];
  const t=API.nazwa(s.r)+', dołek '+s.h+(K[V]?'':', '+API.kij(s.c)),r=s.f-s.d;
  if(V==='atak')return [t,'z '+Math.round(s.d)+' m, '+(Math.abs(r)<3?'na wysokości flagi':Math.round(Math.abs(r))+' m '+(r<0?'przed flagą':'za flagą'))+', '+bokT(s)+', ocena '+SY[s.g]];
  if(V==='putt')return [t,'z '+lb(s.u)+' kr., '+(s.z===0?'trafiony':s.z!=null?'zostało '+lb(s.z)+' kr.':'')+', ocena '+SY[s.g]];if(bl(V))return [t,'z '+Math.round(s.d)+' m, '+zost(s)+', ocena '+SY[s.g]];
  return [t,(s.s?'':'ok. ')+Math.round(s.L)+' m, '+bokT(s)+', ocena '+SY[s.g]]}
const ud=n=>n+(n===1?' uderzenie':n%10>1&&n%10<5&&(n%100<12||n%100>14)?' uderzenia':' uderzeń');
function napis(){const n=L.length,p=$('pd');po(L,sel,V,HO);p.hidden=!(sel>=0&&!anim&&V!=='dolek'&&L[sel]&&L[sel].s);if(sel>=0&&L[sel]){const o=opis(L[sel]);$('capT').textContent=o[0];$('capS').textContent=o[1];return}
  $('go').hidden=$('all').hidden=!!bezP();if(V==='dolek'){const h=SW[R+'_'+HO];$('capT').textContent=API.nazwa(R)+', dołek '+HO+(h?', par '+h.par:'');$('capS').textContent=bezP()?'Ustaw piłki na mapie dołka, a zobaczysz tu lot':h?ud(n)+(h.sh.some(s=>s[5])?' i kara':'')+', '+h.len+' m':'';return}
  $('capT').textContent=TY||NAZ[V]+(K[V]?', '+API.kij(K[V]):'');$('capS').textContent=!n?'Brak uderzeń z ustawionymi piłkami':ud(n)+(AB?': A '+L.filter(s=>AB(s.r)==='A').length+', B '+L.filter(s=>AB(s.r)==='B').length:V==='tee'?', na fairwayu '+L.filter(s=>s.k===1).length:V==='atak'?', na greenie '+L.filter(s=>s.p).length:V==='putt'?', trafione '+L.filter(s=>s.z===0).length:bl(V)?', putt do 3 kroków '+L.filter(s=>s.z!=null&&s.z<=3).length:', ocena 0 lub lepsza '+L.filter(s=>s.g<3).length)}
const zazn=()=>{};
function ui(){L=lista();if(V!=='dolek')rozsun();const kf=EL.querySelector('[data-kam=flaga]');kf.hidden=!(V==='atak'||V==='pitch');if(kf.hidden&&CAM==='flaga')CAM='gracz';if(sel>=L.length)sel=-1;
  KM().forEach(b=>{b.setAttribute('aria-pressed',b.dataset.kam===CAM);if(b.dataset.kam==='gracz')b.textContent=V==='dolek'?'Za piłką':V==='tee'?'Z tee':'Od gracza'});$('all').textContent=V==='dolek'?'Cały dołek':'Wszystkie';napis();dirty=true}
async function zmiana(ruch){stop();sel=-1;ui();$('tlo').parentNode.hidden=false;
  try{if(V==='dolek'){$('tlo').hidden=true;const w=await teren(R,HO);if(!w)return;sc=null;ui();$('tloT').textContent=w.len+' m, par '+w.par;pose=null;lecDo(widok(),0);kick();return}
    const A=kandydaci();$('tlo').hidden=A.length<2;if(!A.length){$('tloT').parentNode.hidden=true;sc=null;const z=DO.find(d=>d.ma);if(!teraz&&z)await teren(z.r,z.h);dirty=true;kick();return}
    const k=A[tloI%A.length],w=await teren(k.r,k.h);if(!w)return;const s=k.s,F=w.fl,m=med(L.map(z=>z.d));let S,q,d;
    if(V==='tee'){S=w.b[0];q=Math.atan2(w.aim[0]-S[0],-(w.aim[1]-S[1]));d=0}else{S=s.S;q=V==='lay'?s.q:Math.atan2(F[0]-S[0],-(F[1]-S[1]));d=Math.hypot(F[0]-S[0],F[1]-S[1])}
    sc={w,S,F,q,k:kier(q),d,t:s&&s.i===1?'tee3':s?s.t:'tee',z:V==='tee'?(API.nom(K.tee)>=195?215:Math.max(120,med(L.map(z=>z.L))*1.12)):Math.max(70,med(L.map(z=>z.L))*1.12)};
    $('tloT').textContent='Tło: '+API.nazwa(k.r)+', dołek '+k.h+(V==='tee'||V==='lay'?'':', '+Math.round(d)+' m do flagi');pose=null;lecDo(widok(),0);if(ruch!=='cicho')razem()}
  catch(e){pose=goal=null;$('g').style.visibility='hidden';cx.clearRect(0,0,W,H);$('tloT').parentNode.hidden=false;$('tloT').textContent=e&&e.message==='zdjecie'?'Brak zdjęcia tego dołka (brak internetu?)':'Nie udało się pokazać terenu'}}
async function pokaz(o){mierz();V=o.v;ZR=o.zr||null;{const q=API.dane(V==='dolek'?[o.r]:ZR);US=q.US;DO=q.DO}AB=o.ab||null;FS=o.fs||null;ZL=!!o.zle;TY=o.tyt||'';K[V]=o.k||'';CAM=o.cam||'gracz';tloI=0;if(V==='dolek'){R=o.r;HO=o.h}await zmiana(o.ruch);if(o.i!=null){const i=L.findIndex(x=>x.i===o.i);if(i>=0)calm.matches?(sel=i,lecDo(widok(),0),napis(),kick()):nast(i,true)}else if(o.lot&&!calm.matches){if(L.length)nast(0);else{const n=nrW;setTimeout(()=>{if(n===nrW)kon(V)},1500)}}}
/* pocztówka: dołek z tee jako obraz; tu() = czy nadal potrzebna */
async function foto(r,h,sz,wy,tu){stop();let w=null;try{w=await teren(r,h)}catch(e){return null}if(!w||!jest||!tu())return null;const S=w.b[0],F=w.fl,q=Math.atan2(w.aim[0]-S[0],-(w.aim[1]-S[1])),[dx,dz]=kier(q);W=sz;H=wy;SWIAT.rozmiar(W,H);CAM='gracz';const p={x:S[0]+dx*80,z:S[1]+dz*80,yaw:q-.03,phi:Math.atan2(13,114),D:114,hor:.36,zoom:1.05};pose=p;off={y:0,p:0};goal=null;
  SWIAT.pilka(S[0],S[1],null,w.tk);SWIAT.wycinek(S[0]+dx*30,S[1]+dz*30);SWIAT.gora(0,1);SWIAT.obsada({ot:true,cx:S[0]-dx*33,cz:S[1]-dz*33,sx:S[0],sz:S[1],dx,dz,l:220,r:16,w:13},0);SWIAT.flaga(2.4);setCam(p);SWIAT.rysuj(C,1.3);let u=null;try{u=$('g').toDataURL('image/jpeg',.86)}catch(e){}pose=null;W=H=0;return u}

/* ---------- sterowanie ---------- */
KM().forEach(b=>b.onclick=()=>{CAM=b.dataset.kam;KM().forEach(x=>x.setAttribute('aria-pressed',x===b));lecDo(widok(),1000)});
$('tlo').onclick=()=>{tloI++;zmiana('cicho')};
$('pd').onclick=()=>{const s=L[sel];if(s)naDolek(s)};let naDolek=()=>{};
$('go').onclick=()=>{if(anim&&anim.mode==='kolej'){const s=anim.i;stop();sel=s;napis();kick();return}if(!L.length)return;if(calm.matches){sel=(sel+1)%L.length;if(V==='dolek')lecDo(widok(),0);napis();zazn();kick();return}stop();nast(0)};
$('all').onclick=()=>{sel=-1;if(V==='dolek'){CAM='dron';ui()}lecDo(widok(),600);razem()};
let dr=null;const gr=(y,p)=>{goal=null;off={y,p:Math.max(.015-pose.phi,Math.min(1.5-pose.phi,p))};dirty=true;kick()};
cv.onpointerdown=e=>{dr={x:e.clientX,y:e.clientY,o:{...off},m:false};try{cv.setPointerCapture(e.pointerId)}catch(_){}};
cv.onpointermove=e=>{if(!dr||!pose)return;const dx=e.clientX-dr.x,dy=e.clientY-dr.y;if(Math.hypot(dx,dy)>6)dr.m=true;if(dr.m)gr(dr.o.y-dx*.0042,dr.o.p+dy*.0036)};
cv.onpointerup=e=>{if(!dr)return;const m=dr.m;dr=null;if(m||anim)return;const b=cv.getBoundingClientRect(),x=e.clientX-b.left,y=e.clientY-b.top;let best=-1,d=28;HIT.forEach(([q,i,P])=>{let t=Math.hypot(q[0]-x,q[1]-y);if(P)for(let j=0;j<P.length;j+=2){const w=pr(...P[j]);if(w)t=Math.min(t,Math.hypot(w[0]-x,w[1]-y)+7)}if(t<d){d=t;best=i}});sel=best===sel?-1:best;napis();zazn();dirty=true;kick()};
cv.onpointercancel=()=>{dr=null};
cv.onkeydown=e=>{const k={ArrowLeft:[-.08,0],ArrowRight:[.08,0],ArrowUp:[0,.06],ArrowDown:[0,-.06]}[e.key];if(!k||!pose)return;e.preventDefault();gr(off.y+k[0],off.p+k[1])};
document.addEventListener('visibilitychange',()=>{if(!document.hidden)kick()});
const mierz=()=>{const b=cv.getBoundingClientRect(),nw=Math.round(b.width),nh=Math.round(b.height);if(!nw||!nh)return;if(nw===W&&nh===H)return;const sz=nw!==W;W=nw;H=nh;DPR=Math.min(2,devicePixelRatio||1);cv.width=W*DPR;cv.height=H*DPR;SWIAT.rozmiar(W,H);dirty=true;if(pose){if(sz&&!anim){const p=widok();if(p){pose=p}}kick()}},ro=new ResizeObserver(mierz);
const jest=SWIAT.init($('g'));ro.observe(cv);if(!jest){$('tloT').textContent='Ta przeglądarka nie pokazuje terenu 3D'}
if(document.fonts)document.fonts.ready.then(()=>{dirty=true;kick()});
return {pokaz,mierz,foto,kam:()=>CAM,ruszaj:()=>{mierz();dirty=true;kick()},dziala:jest,wybierz:i=>{if(sel===i&&!anim){sel=-1;if(V==='dolek')lecDo(widok(),700);napis();kick()}else if(calm.matches){sel=i;if(V==='dolek')lecDo(widok(),0);napis();kick()}else nast(i,true)},stop:()=>{stop();if(EL.isConnected)kick()},opis,kolor:s=>CO[V==='dolek'?(s.g<3?'ok':s.g===3?'mid':'bad'):kat(s)],na:(a,b,c)=>{po=a;naDolek=b;kon=c}}
};

