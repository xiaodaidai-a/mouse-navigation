"use strict";
const $ = id => document.getElementById(id);
const view = $("view");
const V = THREE.Vector3;
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(38, 1, .2, 1200);
let renderer;
try {
  renderer = new THREE.WebGLRenderer({alpha:true, antialias:true});
} catch (error) {
  view.textContent = "无法启动三维场景，请在浏览器中启用硬件加速后刷新。";
  $("start").disabled = true;
  throw error;
}
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
view.prepend(renderer.domElement);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
scene.add(new THREE.HemisphereLight(0xffffff,0xa9c8ec,1.85));
const sun = new THREE.DirectionalLight(0xfff6e6,2.15);
sun.position.set(-95,260,120);
sun.castShadow = true;
Object.assign(sun.shadow.camera,{left:-225,right:225,top:225,bottom:-225,near:1,far:560});
sun.shadow.mapSize.set(2048,2048);
sun.shadow.normalBias = .09;
scene.add(sun);

const cube = new THREE.BoxGeometry(), cylinder = new THREE.CylinderGeometry(1,1,1,24);
const materials = new Map();
function shape(geometry,color,x,y,z,w,h,d,parent=scene) {
  if (!materials.has(color)) materials.set(color,new THREE.MeshStandardMaterial({color,roughness:.74}));
  const mesh = new THREE.Mesh(geometry,materials.get(color));
  mesh.position.set(x,y,z);
  mesh.scale.set(w,h,d);
  mesh.castShadow = mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}
const box = (color,...args) => shape(cube,color,...args);
const tube = (color,x,y,z,r,h,parent) => shape(cylinder,color,x,y,z,r,h,r,parent);
const white=0xf6fbff, blue=0x2574cf, navy=0x173e6a, steel=0x7796ac;
const lawn=0x8dd6b7, concrete=0xd5e1e8;
const pad = new V(-144,1.7,92);
const sites = [
  ["光伏站",-144,-46,6,"组件表面正常"],
  ["配电站",96,46,11,"绝缘子外观正常"],
  ["通信站",-48,-92,20,"天线状态正常"],
  ["储罐区",144,-92,15,"管道温升异常，建议复查"],
  ["控制中心",0,46,17,"屋顶设备正常"],
  ["泵站",48,-46,9,"水泵运转正常"]
].map(([name,x,z,roof,result],i)=>({name,x,z,roof,result,i}));

const buildings=[];
box(0x5886ac,0,-4,0,350,6,242);
box(0xe2eef8,0,-1,0,350,1.8,242);
box(0x758ca4,0,0,0,346,.2,238);
const crown=new THREE.DodecahedronGeometry(1);
function tree(x,z) {
  tube(0x876952,x,2,z,.5,3);
  shape(crown,Math.abs(x)%3?0x269d83:0x55bd85,x,4.5,z,2.6,3.7,2.6);
}
const glass=[0x457fa9,0x3d6998,0x6398be,0x487a91,0x769ebd];
function tower(x,z,w,d,h,k) {
  const tint=glass[k%glass.length], trim=k%3===0?0xb9d4eb:0xecf5fb;
  box(tint,x,h/2,z,w,h,d);
  for(let y=4;y<h;y+=4) box(trim,x,y,z,w+.45,k%2?.75:1.4,d+.45);
  for(let a of [-1,1]) for(let b of [-1,1]) box(trim,x+a*(w/2-.45),h/2,z+b*(d/2-.45),1.35,h,1.35);
  if(k%3===1) for(let a of [-1,1]) box(white,x+a*w/5,h/2,z,1.1,h,d+.4);
  box(trim,x,h,z,w+.6,1,d+.6);
  box(0x94b2c8,x,h+.55,z,w-2,.35,d-2);
  box(trim,x,h+1.9,z,w*.46,2.6,d*.4);
  for(let a of [-1,1]) tube(steel,x+a*2,h+3.6,z,1.45,.9);
  buildings.push({x,z,w:w+1,d:d+1,top:h+4.1});
}
for(let i=-3;i<=3;i++) for(let j=-2;j<=2;j++) {
  const x=48*i,z=46*j,k=(i+3)*5+j+2;
  box(concrete,x,.38,z,39,.56,37);
  box(lawn,x,.68,z,36,.15,34);
  for(let a of [-1,1]) for(let b of [-1,1]) tree(x+a*16,z+b*15);
  if([pad,...sites].some(p=>p.x===x&&p.z===z)) continue;
  const h=24+(k*31%58)+(j<0?16:0)-(j===2?10:0);
  if(k%3===0) tower(x,z,27,26,h+6,k);
  else for(let a of [-1,1]) {
    const side=a===1?h:24+(k*17%42);
    if(k%2) tower(x+a*9,z,14,23,side,k+(a+1));
    else tower(x,z+a*9,22,14,side,k+(a+1));
  }
}
for(let x=-168;x<=168;x+=48) for(let z=-110;z<115;z+=9) box(white,x,.15,z,.45,.08,4);
for(let z=-115;z<=115;z+=46) for(let x=-159;x<=159;x+=9) box(white,x,.15,z,4,.08,.45);
for(let i=0;i<34;i++) {
  const x=-166+(i%7)*48,z=-103+(i*37%202);
  box([white,blue,0xf9ac35,navy][i%4],x,.96,z,2,1.6,4.8);
  box(0x325172,x,1.9,z,1.85,.6,2.9);
}
for(const s of sites) {
  const {x,z,i}=s;
  box(concrete,x,.82,z,30,.25,30);
  if(i===0) {
    for(let a=-10;a<=10;a+=5) for(let b of [-9,0,9]) {
      box(steel,x+a,2,z+b,.6,3,.8);
      box(0x1254a2,x+a,4,z+b,4.65,.6,8).rotation.x=.32;
    }
  } else if(i===3) {
    for(let a of [-7,7]) for(let b of [-7,7]) {
      tube(white,x+a,7,z+b,6,13);
      tube(blue,x+a,10,z+b,6.2,1.6);
      tube(steel,x+a,14,z+b,6.1,1);
    }
  } else if(i===1) {
    for(let a of [-10,0,10]) {
      box(steel,x+a,4,z,8,7,20);
      box(white,x+a,8,z,9,1,21);
      for(let b of [-7,0,7]) tube(0xe4972f,x+a,9.5,z+b,1.5,2);
    }
  } else {
    const h=i===2?7:s.roof-2;
    box(white,x,h/2,z,24,h,22);
    for(let y=3;y<h;y+=4) box(0x236699,x,y,z,24.4,2,22.4);
    box(blue,x,h,z,25,1,23);
    if(i===2) {
      tube(white,x,13,z,1,13);
      for(let a of [-1,1]) box(0xf86642,x+a*1.6,17,z,1.3,5,2);
    } else for(let a of [-6,0,6]) box(steel,x+a,h+1,z,4,2,8);
  }
}
tube(navy,pad.x,.82,pad.z,14,.24);
tube(white,pad.x,.96,pad.z,12,.1);
tube(blue,pad.x,1.03,pad.z,11,.08);
for(let x of [-3,3]) box(white,pad.x+x,1.1,pad.z,1.8,.08,12);
box(white,pad.x,1.1,pad.z,6,.08,1.8);

// Batch the fixed meshes by geometry and material.
const batches = new Map();
for(const m of [...scene.children]) if(m.isMesh) {
  const key=m.geometry.id+"-"+m.material.id;
  if(!batches.has(key)) batches.set(key,[]);
  batches.get(key).push(m);
  m.updateMatrix();
  scene.remove(m);
}
for(const list of batches.values()) {
  const mesh=new THREE.InstancedMesh(list[0].geometry,list[0].material,list.length);
  list.forEach((m,i)=>mesh.setMatrixAt(i,m.matrix));
  mesh.castShadow=mesh.receiveShadow=true;
  scene.add(mesh);
}

const drone=new THREE.Group(), propellers=[];
scene.add(drone);
box(white,0,.65,0,4,1.9,5,drone);
box(blue,0,1.64,0,2.6,.24,4,drone);
box(navy,0,-.18,2,1.85,1.1,1.4,drone);
tube(0x39ddff,0,-.14,2.8,.38,.32,drone).rotation.x=Math.PI/2;
for(const sign of [-1,1]) {
  box(navy,0,.54,0,12.8,.61,.78,drone).rotation.y=sign*Math.PI/4;
  for(const z of [-4.3,4.3]) {
    tube(navy,sign*4.3,1,z,1,1.5,drone);
    tube(z>0?0x00ded1:0xff6734,sign*4.3,1.5,z,1.06,.4,drone);
    propellers.push(box(0x132f50,sign*4.3,2,z,6.5,.2,.65,drone));
  }
}
const scanner=new THREE.Mesh(new THREE.ConeGeometry(5,1,32,1,true),
  new THREE.MeshBasicMaterial({color:0x00d4ee,transparent:true,opacity:.32,side:THREE.DoubleSide,depthWrite:false}));
scene.add(scanner);
scanner.visible=false;
drone.scale.setScalar(.6);
for(const site of sites) {
  const label=document.createElement("label");
  label.className="site";
  label.innerHTML='<b>0'+(site.i+1)+'</b>'+site.name+'<input type="checkbox" checked>';
  $("sites").append(label);
  site.check=label.querySelector("input");
  site.marker=document.createElement("span");
  site.marker.textContent=(site.i+1)+" · "+site.name;
  $("markers").append(site.marker);
  site.gate=new THREE.Mesh(new THREE.TorusGeometry(3,1,8,24),new THREE.MeshBasicMaterial({color:0x00ac7d}));
  site.gate.rotation.x=Math.PI/2;
  scene.add(site.gate);
  site.check.onchange=reset;
}
let queue, route, visited, phase, paused, early, height, distance, total, remaining, index;
const atHeight=p=>new V(p.x,height,p.z);
// Temporary construction zones extend through every available flight level.
const zones=[[-120,0],[24,-46],[96,-23]].map(([x,z])=>{
  const b={x,z,w:27,d:26,top:105};
  const geo=new THREE.BoxGeometry(b.w,b.top,b.d);
  const mesh=new THREE.Mesh(geo,new THREE.MeshBasicMaterial({color:0xff4324,transparent:true,opacity:.22,depthWrite:false}));
  mesh.position.set(x,b.top/2,z);
  mesh.add(new THREE.LineSegments(new THREE.EdgesGeometry(geo),new THREE.LineBasicMaterial({color:0xe83e21})));
  scene.add(mesh);
  return {...b,mesh};
});
const flightLines=new THREE.Group();
scene.add(flightLines);
const directLine=new THREE.LineSegments(new THREE.BufferGeometry(),
  new THREE.LineDashedMaterial({color:0xff3d19,dashSize:4,gapSize:2,depthTest:false,transparent:true}));
directLine.renderOrder=5;
scene.add(directLine);
const tubeMaterial=new THREE.MeshBasicMaterial({color:0x0053ff});
const cornerMaterial=new THREE.MeshBasicMaterial({color:0xffac11});
const cornerShape=new THREE.SphereGeometry(1.75,12,8);
function drawLine(points,conflicts) {
  for(const m of flightLines.children) if(m.geometry!==cornerShape) m.geometry.dispose();
  flightLines.clear();
  for(let i=1;i<points.length;i++) {
    const a=points[i-1], b=points[i];
    if(a.distanceTo(b)<.001) continue;
    const segment=new THREE.Mesh(new THREE.CylinderGeometry(.76,.76,a.distanceTo(b),8),tubeMaterial);
    segment.position.lerpVectors(a,b,.5);
    segment.quaternion.setFromUnitVectors(new V(0,1,0),b.clone().sub(a).normalize());
    flightLines.add(segment);
    if(b.turn) {
      const marker=new THREE.Mesh(cornerShape,cornerMaterial);
      marker.position.copy(b);
      flightLines.add(marker);
    }
  }
  directLine.geometry.dispose();
  directLine.geometry=new THREE.BufferGeometry().setFromPoints(conflicts);
  if(conflicts.length) directLine.computeLineDistances();
  directLine.visible=$("compare").checked && !!conflicts.length;
}
$("compare").onchange=()=>directLine.visible=$("compare").checked;
let graph, blocked=false;
function makePlan(start,selected,takeoff,returnOnly=false) {
  const origin=takeoff?pad:start;
  const obstacles=$("zones").checked?[...buildings,...zones]:buildings;
  const stops=[...new Set([origin,...selected,pad])];
  const next=flightGraph(stops,obstacles,height);
  const order=$("method").value==="short"?next.optimize(origin,selected,pad):selected;
  if(!order || !next.clear(origin,origin)) return false;
  let from=origin, extra=0;
  const conflicts=[], path=takeoff?[atHeight(pad)]:[];
  if(selected.length || returnOnly) {
    for(const to of [...order,pad]) {
      const leg=next.leg(from,to);
      if(!Number.isFinite(leg.cost)) return false;
      const a=atHeight(from), b=atHeight(to);
      if(!next.clear(a,b)) conflicts.push(a,b);
      extra+=leg.cost-a.distanceTo(b);
      for(const p of leg.points) {
        const v=atHeight(p);
        v.turn=p!==to;
        v.destination=to===pad?null:to;
        path.push(v);
      }
      from=to;
    }
    path.push(pad);
  } else path.length=0;
  graph=next;
  route=[...visited,...order];
  queue=path;index=0;
  total=distance+queue.reduce((sum,p,i)=>sum+p.distanceTo(queue[i-1]||start),0);
  drawLine([start,...queue],conflicts);
  for(const z of zones) z.mesh.visible=$("zones").checked;
  $("analysis").textContent="直线受阻 "+conflicts.length/2+" 段　·　绕行 "+queue.filter(p=>p.turn).length+" 次转向　·　增加 "+Math.round(extra)+" 米";
  return true;
}
function reset() {
  height=pad.y+parseInt($("height").value);
  visited=new Set();
  phase="ready"; paused=early=false; distance=0;
  drone.position.copy(pad); drone.rotation.set(0,0,0);
  scanner.visible=false;
  blocked=!makePlan(pad,sites.filter(s=>s.check.checked),true);
  if(blocked) {
    queue=[];route=[];total=0;drawLine([],[]);
    $("analysis").textContent="未找到可行航线，请调整高度或禁飞区";
  }
  $("records").textContent="暂无记录";
  refresh();
}
$("zones").onchange=()=>{
  if(phase==="ready"||phase==="done") return reset();
  const takeoff=drone.position.y<height;
  if(!makePlan(drone.position,route.filter(s=>!visited.has(s)),takeoff)) {
    $("zones").checked=!$("zones").checked;
    log("新禁飞区与当前位置或任务冲突，已保留原航线",true);
    return;
  }
  scanner.visible=false;phase="fly";
  log("禁飞区已更新，已从当前位置重新规划");
  refresh();
};
function log(text,warning=false) {
  const item=document.createElement("div");
  item.textContent=text;
  if(warning) item.className="warning";
  if(!$("records").children.length) $("records").textContent="";
  $("records").prepend(item);
}
function refresh() {
  const active=phase!=="ready" && phase!=="done";
  const target=queue[index]?.destination;
  const climbing=active && !early && drone.position.y<height && !index;
  const returning=early || (active && !climbing && !target);
  $("zones").disabled=returning && active;
  $("start").textContent=active?(paused?"继续巡检":"暂停"):(phase==="done"?"再次巡检":"开始巡检");
  $("start").disabled=blocked||(!route.length&&!early);
  $("home").disabled=!active||returning;
  $("all").textContent=route.length===sites.length?"清空":"全选";
  for(const el of [$("all"),$("method"),$("height"),...sites.map(s=>s.check)]) el.disabled=active;
  $("state").textContent=blocked?"航线受阻":!route.length&&!early?"请选择巡检点":paused?"已暂停":phase==="ready"?"待起飞":
    phase==="done"?(early?"已提前返航":"巡检完成"):returning?"返航中":
    climbing?"起飞中":(phase==="scan"?"检测中 · ":"飞往 · ")+target.name;
  $("progress").textContent=visited.size+" / "+route.length;
  $("length").textContent=Math.round(total)+" 米";
  for(const site of sites) {
    site.gate.visible=site.check.checked && !early;
    site.gate.position.copy(atHeight(site));
    site.gate.material.color.set(visited.has(site)?0x00977c:0x1469ed);
    site.marker.className=visited.has(site)?"done":target===site?"current":"";
    site.check.parentElement.classList.toggle("visited",visited.has(site));
  }
  $("route").replaceChildren();
  const steps=early?[...visited]:route;
  for(const [i,s] of [null,...steps,null].entries()) {
    if(i) $("route").append(" → ");
    const node=document.createElement("span");
    node.textContent=s?s.name:"停机坪";
    node.className=visited.has(s)?"done":(s===target&&s)||(active&&!s&&i&&(returning))?"current":"";
    $("route").append(node);
  }
  if(!route.length&&!early) $("route").textContent="请先选择至少一个巡检点";
  telemetry();
}
function telemetry() {
  const altitude=Math.max(0,Math.round(drone.position.y-pad.y))+" 米";
  const flown=Math.round(distance)+" 米";
  if($("altitude").textContent!==altitude) $("altitude").textContent=altitude;
  if($("distance").textContent!==flown) $("distance").textContent=flown;
}
$("all").onclick=()=>{
  for(const s of sites) s.check.checked=route.length!==sites.length;
  reset();
};
$("method").onchange=$("height").onchange=$("reset").onclick=reset;
$("start").onclick=()=>{
  if(phase==="done") reset();
  if(phase==="ready") {phase="fly";log("任务开始，无人机起飞");}
  else paused=!paused;
  refresh();
};
$("home").onclick=()=>{
  if(drone.position.y<height) {
    queue=[pad];index=0;total=distance+drone.position.distanceTo(pad);
    drawLine([drone.position,pad],[]);
    $("analysis").textContent="垂直降落至停机坪";
  } else if(!makePlan(drone.position,[],false,true)) {
    log("无法规划返航路线",true);return;
  }
  early=true; paused=false; phase="fly"; scanner.visible=false;
  log("已中止剩余巡检，正在返航");refresh();
};
function fly(dt) {
  if(paused || phase==="ready" || phase==="done") return;
  const site=queue[index].destination;
  if(phase==="scan") {
    remaining-=dt;
    if(remaining<=0) {
      visited.add(site);log(site.name+" · "+site.result,site.i===3);
      scanner.visible=false;phase="fly";index++;refresh();
    }
    return;
  }
  const offset=queue[index].clone().sub(drone.position);
  const left=offset.length();
  const step=Math.min(left,dt*(Math.abs(offset.y)>.01?6:12));
  if(offset.x||offset.z) drone.rotation.y=Math.atan2(offset.x,offset.z);
  distance+=step;
  if(left>step) {drone.position.addScaledVector(offset,step/left);return;}
  drone.position.copy(queue[index]);
  if(queue[index].turn) {
    index++;
  } else if(site) {
    phase="scan";remaining=2.5;
    scanner.scale.y=height-site.roof;
    scanner.position.set(site.x,(height+site.roof)/2,site.z);
    scanner.visible=true;
  } else if(++index===queue.length) {
    phase="done";
    log("已降落，共巡检 "+visited.size+" 个点");
  }
  refresh();
}

// Orbit around the park or around the moving aircraft.
let yaw=.32,pitch=.67,zoom=1,follow=false,topView=false;
function switchCamera(mode) {
  topView=mode==="top";follow=mode===true;
  yaw=topView?0:.16;pitch=topView?1.5707:follow ? .9:.84;zoom=1;
  document.querySelector(".hint").textContent=topView?"俯视航线 · 滚轮缩放":"拖动旋转 · 滚轮缩放";
  $("top").classList.toggle("selected",topView);
  $("overview").classList.toggle("selected",!follow&&!topView);
  $("follow").classList.toggle("selected",follow);
}
$("center").onclick=()=>switchCamera(topView?"top":follow);
$("top").onclick=()=>switchCamera("top");
$("overview").onclick=()=>switchCamera(false);
$("follow").onclick=()=>switchCamera(true);
const canvas=renderer.domElement;
let drag=null;
canvas.onpointerdown=e=>{canvas.setPointerCapture(e.pointerId);drag=[e.clientX,e.clientY];};
canvas.onlostpointercapture=()=>drag=null;
canvas.onpointermove=e=>{
  if(!drag||topView)return;
  yaw-=(e.clientX-drag[0])*.008;
  pitch=THREE.MathUtils.clamp(pitch+(e.clientY-drag[1])*.007,.16,1.54);
  drag=[e.clientX,e.clientY];
};
canvas.addEventListener("wheel",e=>{
  e.preventDefault();
  zoom=THREE.MathUtils.clamp(zoom*Math.exp(e.deltaY*.001),.45,1.8);
},{passive:false});
function resize() {
  renderer.setSize(view.clientWidth,view.clientHeight,false);
  camera.aspect=view.clientWidth/view.clientHeight;camera.updateProjectionMatrix();
}
new ResizeObserver(resize).observe(view);
const overhead=new THREE.OrthographicCamera(-1,1,1,-1,.1,800);
overhead.position.set(0,400,0);
overhead.up.set(0,0,-1);
overhead.lookAt(0,0,0);
const locator=document.createElement("i");
locator.className="aircraft-position";
$("markers").append(locator);
const focus=new V(), projection=new V();
function updateView() {
  if(follow) focus.copy(drone.position);
  else focus.set(0,9,0);
  const radius=zoom*(follow?68:Math.max(454,665/camera.aspect));
  camera.position.setFromSphericalCoords(radius,Math.PI/2-pitch,yaw).add(focus);
  camera.lookAt(focus);
  if(topView) {
    const half=zoom*Math.max(155,191/camera.aspect);
    overhead.top=half;overhead.bottom=-half;
    overhead.right=half*camera.aspect;overhead.left=-overhead.right;
    overhead.updateProjectionMatrix();
  }
  const activeCamera=topView?overhead:camera;
  renderer.render(scene,activeCamera);
  projection.copy(drone.position).project(activeCamera);
  locator.hidden=phase==="ready"||phase==="done"||projection.z>1||projection.z< -1;
  locator.style.left=(projection.x+1)*50+"%";
  locator.style.top=(1-projection.y)*50+"%";
  for(const s of sites) {
    projection.set(s.x,height+4,s.z).project(activeCamera);
    s.marker.hidden=!s.check.checked || projection.z>1 || projection.z< -1;
    s.marker.style.left=(projection.x+1)*50+"%";
    s.marker.style.top=(1-projection.y)*50+"%";
  }
}
let last=0;
function frame(now) {
  const elapsed=Math.min((now-last)/1000,.15);
  last=now;
  fly(elapsed*Number($("rate").value));
  if(!paused && (phase==="fly"||phase==="scan")) propellers.forEach((p,i)=>p.rotation.y+=elapsed*42*(i%2?1:-1));

  telemetry();updateView();requestAnimationFrame(frame);
}
resize();switchCamera(false);reset();requestAnimationFrame(frame);
