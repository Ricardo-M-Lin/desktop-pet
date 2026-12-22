import * as T from "./three-vendor.js";
import { GLTFLoader } from "./three-vendor.js";
import nav from "./nav.js";
const $=id=>document.getElementById(id), cv=$("view"), V=T.Vector3, clamp=T.MathUtils.clamp;
$("chat").onclick=()=>window.home.chat();
$("leave").onclick=$("back").onclick=()=>window.home.leave();
let timer;
function note(t){clearTimeout(timer);$("toast").textContent=t;$("toast").className="on";timer=setTimeout(()=>$("toast").className="",1900)}
async function open(){
const renderer=new T.WebGLRenderer({canvas:cv,antialias:true,alpha:true,powerPreference:'high-performance'});
renderer.shadowMap.enabled=true;renderer.shadowMap.type=T.PCFSoftShadowMap;renderer.shadowMap.autoUpdate=false;
const cam=new T.OrthographicCamera(-1,1,1,-1,.001,5),scene=new T.Scene();
const bytes=await window.home.model();
const g=await new GLTFLoader().parseAsync(bytes,'');
scene.add(g.scene);const pet=g.scene.getObjectByName('Miko'),house=g.scene.getObjectByName('Sakura_House');
// Clip only obstructions on the camera side of the character. Keep the floor under her feet.
const mask={value:0},charView={value:new V()},level={value:.02};
house.material.onBeforeCompile=shader=>{
 shader.uniforms.cutMask=mask;shader.uniforms.charView=charView;shader.uniforms.level=level;
 shader.vertexShader='varying float floorHeight;\n'+shader.vertexShader.replace('#include <project_vertex>','#include <project_vertex>\n floorHeight=(modelMatrix*vec4(transformed,1.0)).y;');
 shader.fragmentShader='uniform float cutMask; uniform float level; uniform vec3 charView; varying float floorHeight;\n'+shader.fragmentShader.replace('#include <clipping_planes_fragment>',`#include <clipping_planes_fragment>
   vec3 gap=-vViewPosition-charView;
   if (cutMask>0.0 && floorHeight>level+.004 && gap.z>.010){
    float distanceToBody=length(vec2(gap.x, max(0.,abs(gap.y)-.020)));
    float thinning=1.-smoothstep(cutMask*.36,cutMask,distanceToBody);
    float grain=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
    if (grain<thinning) discard;
   }`);
};
house.castShadow=true;house.receiveShadow=true;house.material.side=T.DoubleSide;
house.material.map.anisotropy=Math.min(8,renderer.capabilities.getMaxAnisotropy());
pet.material.side=T.DoubleSide;pet.material.roughness=.95;
const sky=new T.HemisphereLight(0xfff7f2,0xffddd9,1.75);scene.add(sky)
const sun=new T.DirectionalLight(0xfff4e5,1.61);sun.position.set(-.75,1.9,1.05);scene.add(sun);
sun.castShadow=true;Object.assign(sun.shadow.camera,{left:-.76,right:.76,bottom:-.75,top:.75,near:.3,far:4});
sun.shadow.mapSize.set(2048,2048);sun.shadow.bias=-.00025;sun.shadow.normalBias=.0012;
const fill=new T.DirectionalLight(0xfff7f2,.63);fill.position.set(1,.63,.17);scene.add(fill)
const floor=new T.Mesh(new T.PlaneGeometry(6,6),new T.ShadowMaterial({opacity:.22,color:0x60263a}));floor.rotation.x=-Math.PI/2;floor.position.y=-.002;floor.receiveShadow=true;scene.add(floor)
function softShadow(){
 const c=document.createElement('canvas');c.width=c.height=128;const ctx=c.getContext('2d'),grad=ctx.createRadialGradient(64,64,1,64,64,62)
 grad.addColorStop(0,"rgba(52,13,22,.51)");grad.addColorStop(.42,"rgba(60,20,24,.25)");grad.addColorStop(1,"rgba(60,10,23,0)");ctx.fillStyle=grad;ctx.fillRect(0,0,128,128);
 let o=new T.Mesh(new T.PlaneGeometry(.054,.033),new T.MeshBasicMaterial({map:new T.CanvasTexture(c),transparent:true,depthWrite:false}));o.rotation.x=-Math.PI/2;scene.add(o);return o
}
let shadow=softShadow();renderer.shadowMap.needsUpdate=true
const marker=new T.Mesh(new T.RingGeometry(.012,.014,48),new T.MeshBasicMaterial({color:0xca405b,transparent:true,opacity:.8,side:T.DoubleSide}));marker.rotation.x=-Math.PI/2;scene.add(marker);marker.visible=false;
const nodes=new Map(nav.ids.map((id,i)=>[id,new V((id%200-100)*.005,nav.heights[i]*.001+.00045,(Math.floor(id/200)-100)*.005)]));
const stops=Object.entries(nav.dest);
function closest(x,z,limit=5,entries=nodes){let best=limit*limit,res;for(let [id,p] of entries){let d=(p.x-x)**2+(p.z-z)**2;if(d<best){best=d;res=id}}return res}
const roomNodes=stops.map(([name,id])=>[name,nodes.get(id)]);
function nameAt(p){return closest(p.x,p.z,5,roomNodes)}
function route(start,end){
 let q=[start],prev=new Map([[start,null]]),i=0;
 while(i<q.length){
 let n=q[i++];if(n===end){let a=[];while(n!==start){a.push(n);n=prev.get(n)}return a.reverse()}
 for(const step of [1,-1,200,-200,201,199,-199,-201]){
 let k=n+step;if(!nodes.has(k)||prev.has(k))continue;
 if(step%200&&Math.abs(step)>1){let dy=Math.sign(step)*200;if(!nodes.has(n+dy)||!nodes.has(k-dy))continue}
 prev.set(k,n);q.push(k)}
 }return null
}
let here=nav.dest['客厅'],path=[],mode=0,theta=-.13,pitch=.94,zoom=1,walk=0,clock=0,paused=false,auto=false,phase=0,face=theta,hello=-5,after=0,fade=0;
const saveKey="eri.sakura.node.v1";
try {
 const id=Number(localStorage.getItem(saveKey));
 if(nodes.has(id)) here=id;
} catch {}
function remember(){try {localStorage.setItem(saveKey,String(here))} catch {}}
addEventListener("pagehide",remember);
document.addEventListener("visibilitychange",()=>{if(document.hidden) remember()});
window.home.onReply(()=>{
 if(!paused && !path.length && !fade && !held.size){hello=clock;face=theta}
});
let loc=nodes.get(here).clone(),focus=new V(.015,.056,-.015),span=1,aspect=1,az=theta,el=pitch,offset=new V();
const buttons=new Map(),held=new Set();
function refresh(name){for(let [key,b] of buttons)b.classList.toggle('active',key===name)}
function setAuto(v){auto=v;$('roam').classList.toggle('active',v);$('roam').textContent=v?'结束散步':'自由散步';after=clock+.15}
function pause(v){paused=v;$('pause').textContent=v?'继续':'暂停';$('pause').classList.toggle('active',v)}
function go(id,manual=true){
 if(fade)return;
 if(manual){pause(false);setAuto(false);hello=-5}
 let planned=route(here,id),goal=nodes.get(id);if(planned&&loc.distanceTo(nodes.get(here))>.0001)planned.unshift(here);
 if(!planned){path=[];fade=.48;$('fade').style.opacity=1;marker.visible=false;
 setTimeout(()=>{here=id;remember();loc.copy(goal);if(mode)focus.copy(loc).y+=.038;face=theta;pet.rotation.y=theta;refresh(nameAt(goal));$('fade').style.opacity=0;fade=0;after=clock+2;note('已切换到'+nameAt(goal))},245);
 return}
 path=planned;marker.position.copy(goal);marker.position.y+=.0013;marker.visible=!!path.length;after=clock+2;refresh(nameAt(goal));
}
for(let [name,id] of stops){
 let b=document.createElement('button');b.textContent=name;b.onclick=()=>go(id);$('rooms').append(b);buttons.set(name,b)
}
refresh(nameAt(loc))
function setMode(m){
 mode=m;zoom=1;theta=[-.13,-.31,-.31][mode];pitch=[.94,.78,.235][mode];offset.set(0,0,0);
 for(let b of document.querySelectorAll('[data-m]'))b.classList.toggle('active',+b.dataset.m===mode)
 $('hint').textContent=mode===2?'拖动环绕人物　·　滚轮缩放　·　点击人物打招呼':'点击地面移动　·　拖动旋转　·　滚轮缩放　·　方向键行走'
 if(!path.length)face=theta;
}
for(let b of document.querySelectorAll('[data-m]'))b.onclick=()=>setMode(+b.dataset.m)
$('reset').onclick=()=>setMode(0);
$('pause').onclick=()=>pause(!paused)
$('roam').onclick=()=>{pause(false);if(auto){path=[];marker.visible=false}setAuto(!auto)}
function wave(){if(fade)return;pause(false);setAuto(false);path=[];face=theta;hello=clock;marker.visible=false;if(mode===0)setMode(2);$('status').textContent='你好呀！'}
$('wave').onclick=wave;
function fit(){aspect=innerWidth/innerHeight;renderer.setPixelRatio(Math.min(devicePixelRatio,1.75));renderer.setSize(innerWidth,innerHeight)}
fit();addEventListener('resize',fit)
let down=null;
cv.onpointerdown=e=>{cv.setPointerCapture(e.pointerId);down=[e.clientX,e.clientY,theta,pitch,false,offset.clone(),e.button===2||e.shiftKey]}
cv.oncontextmenu=e=>e.preventDefault();
cv.onpointermove=e=>{if(!down)return;let dx=e.clientX-down[0],dy=e.clientY-down[1];if(Math.hypot(dx,dy)>4)down[4]=true;
 if(!down[4])return;
 if(!mode&&down[6]){offset.copy(down[5]).add(new V(-dx,0,-dy/Math.max(.3,Math.sin(pitch))).applyAxisAngle(new V(0,1,0),theta).multiplyScalar(span/innerHeight));offset.clampLength(0,.49)}
 else {theta=down[2]-dx*.006;pitch=clamp(down[3]+dy*.005,.065,1.54)}}
cv.onpointercancel=()=>down=null;
cv.onpointerup=e=>{let d=down;down=null;if(!d||d[4]||d[6])return;
 const ray=new T.Raycaster();ray.setFromCamera({x:e.clientX/innerWidth*2-1,y:1-e.clientY/innerHeight*2},cam)
 if(ray.ray.distanceToPoint(new V(loc.x,loc.y+.043,loc.z))<.024||mode===2){wave();return}
 let t=ray.ray.intersectPlane(new T.Plane(new V(0,1,0),-.021),new V());let id=t&&closest(t.x,t.z,.045);
 if(id!=null)go(id);else note('请点空地，或从下方选择房间')
}
cv.onwheel=e=>{e.preventDefault();zoom=clamp(zoom*Math.exp(-e.deltaY*.0011),.65,mode===0?5:2.35);if(mode===0&&zoom<=1)offset.set(0,0,0)},{passive:false}
const keys=['ArrowUp','ArrowDown','ArrowLeft','ArrowRight','KeyW','KeyA','KeyS','KeyD']
onkeydown=e=>{if(keys.includes(e.code)){e.preventDefault();held.add(e.code);setAuto(false);pause(false)}
 if(e.code==='Escape')setMode(0);if(e.code==='Space'&&e.target===document.body){e.preventDefault();wave()}}
onkeyup=e=>held.delete(e.code);onblur=()=>held.clear()
const key=(a,b)=>+(held.has(a)||held.has(b))
let last=performance.now(),anim=pet.morphTargetInfluences;
function loop(now){
 if(now!==last && (document.hidden || now-last<31)){requestAnimationFrame(loop);return}
 let dt=Math.min(.075,(now-last)/1000);last=now;
 if(!paused&&!fade){
 clock+=dt
 if(held.size&&path.length===0){
 let vec=new V(key('KeyD','ArrowRight')-key('KeyA','ArrowLeft'),0,key('KeyS','ArrowDown')-key('KeyW','ArrowUp')).applyAxisAngle(new V(0,1,0),theta);
 let dx=Math.round(vec.x),dz=Math.round(vec.z),to=here+dz*200+dx
 if(nodes.has(to)&&(!dz||!dx||nodes.has(here+dx)&&nodes.has(here+dz*200)))path=[to]
 }else if(held.size&&path.length>1){path=[];marker.visible=false}
 if(!path.length&&auto&&clock>after){
 const list=nav.ids.filter(k=>nodes.get(k).distanceTo(loc)>.058&&nodes.get(k).distanceTo(loc)<.235).sort(()=>.5-Math.random());
 for(let id of list.slice(0,65)){let r=route(here,id);if(r&&r.length>9){go(id,false);break}}after=clock+1.5
 }
 let moving=path.length>0,travel=dt*.059;
 if(moving){
 const ahead=nodes.get(path[Math.min(path.length-1,3)]);
 face=Math.atan2(ahead.x-loc.x,ahead.z-loc.z)
 while(path.length&&travel>0){
 let target=nodes.get(path[0]),dist=loc.distanceTo(target)
 if(dist<=travel){loc.copy(target);here=path.shift();travel-=dist}else{loc.lerp(target,travel/dist);travel=0}
 }
 if(!path.length){remember();marker.visible=false;after=clock+1.7;refresh(nameAt(loc));if(!held.size)face=theta}
 }
 walk+=(+moving-walk)*(1-Math.exp(-17*dt));phase+=dt*8.6*walk
 let step=Math.sin(phase),u=clock-hello;
 let greet=u>0&&u<1.8?Math.sin(Math.PI*u/1.8):0;
 anim[0]=step*walk;anim[1]=Math.max(0,Math.cos(phase))*walk;anim[2]=Math.max(0,-Math.cos(phase))*walk;
 anim[3]=.5-.5*Math.cos(clock*2.4);anim[4]=.07*Math.sin(clock*1.65)+greet*.83;anim[5]=greet*(.7+.27*Math.sin(u*12));
 let diff=face-pet.rotation.y;pet.rotation.y+=Math.atan2(Math.sin(diff),Math.cos(diff))*(1-Math.exp(-11*dt));
 pet.position.copy(loc);pet.position.y+=Math.abs(step)*walk*.0012;pet.rotation.z=.025*walk*step
 shadow.position.copy(loc);shadow.position.y+=.0008;marker.scale.setScalar(1+.11*Math.sin(clock*5))
 const status=greet>0?'你好呀！':'打招呼';if($('status').textContent!==status)$('status').textContent=status
 }
 const k=1-Math.exp(-9*dt);az+=(theta-az)*k;el+=(pitch-el)*k
 let aim=mode?new V(loc.x,loc.y+.038,loc.z):new V(.015,.056,-.015).add(offset);
 focus.lerp(aim,k);
 const factor=mode===0 ? (innerHeight<650?1.14:1.06) : 1;
 let desired=(mode===0?Math.max(1.15/aspect,1.04):mode===1?Math.max(.42/aspect,.33):Math.max(.099/aspect,.123))*factor/zoom;
 span+=(desired-span)*k;
 cam.top=span/2;cam.bottom=-cam.top;cam.right=span*aspect/2;cam.left=-cam.right;
 const direction=new V(Math.sin(az)*Math.cos(el),Math.sin(el),Math.cos(az)*Math.cos(el))
 cam.position.copy(focus).addScaledVector(direction,1.55);cam.near=.005;
 cam.lookAt(focus);cam.updateProjectionMatrix();cam.updateMatrixWorld();
 charView.value.set(loc.x,loc.y+.038,loc.z).applyMatrix4(cam.matrixWorldInverse);level.value=loc.y;mask.value=mode===1?.054:mode===2?.33:0;
 renderer.render(scene,cam)
 requestAnimationFrame(loop)
}
loop(last);
$('loading').style.display='none';
window.home.ready();
}
open().catch(err=>{
 console.error(err.message);
 $('message').textContent='小屋没能加载，请检查模型文件和显卡硬件加速。';
 $('back').hidden=false;
});
