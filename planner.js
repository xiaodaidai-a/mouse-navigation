"use strict";
// Horizontal cross-section at cruise altitude. Obstacles include a safety
// envelope around the airframe. Tangency on the expanded boundary is safe.
function flightGraph(stops, buildings, altitude, clearance = 7) {
  const blocks = buildings.filter(b => b.top + 4 > altitude).map(b => ({
    x0:b.x-b.w/2-clearance, x1:b.x+b.w/2+clearance,
    z0:b.z-b.d/2-clearance, z1:b.z+b.d/2+clearance
  }));
  const eps = 1e-7;
  function crosses(a,b,r) {
    let low=0, high=1;
    for (const axis of ["x","z"]) {
      const p=a[axis], delta=b[axis]-p;
      const min=r[axis+"0"]+eps, max=r[axis+"1"]-eps;
      if (Math.abs(delta)<eps) {
        if (p<=min || p>=max) return false;
      } else {
        const t=(min-p)/delta, u=(max-p)/delta;
        low=Math.max(low,Math.min(t,u));
        high=Math.min(high,Math.max(t,u));
        if(low>=high) return false;
      }
    }
    return true;
  }
  const clear=(a,b)=>!blocks.some(r=>crosses(a,b,r));
  const nodes=stops.slice();
  // A shortest polyline around rectangular obstacles bends at exposed corners.
  for(const r of blocks) for(const x of [r.x0,r.x1]) for(const z of [r.z0,r.z1]) {
    const p={x,z};
    if(clear(p,p)) nodes.push(p);
  }
  const edges=nodes.map(()=>[]);
  for(let i=0;i<nodes.length;i++) for(let j=0;j<i;j++) {
    const a=nodes[i], b=nodes[j];
    if(!clear(a,b)) continue;
    const cost=Math.hypot(a.x-b.x,a.z-b.z);
    edges[i].push([j,cost]);edges[j].push([i,cost]);
  }
  // Dijkstra from each inspection point, reusing the graph for every visit order.
  const legs=stops.map((_,source)=>{
    const costs=nodes.map(()=>Infinity), parent=[], done=[];
    costs[source]=0;
    for(;;) {
      let u=-1;
      for(let i=0;i<nodes.length;i++) if(!done[i] && costs[i]<(u<0?Infinity:costs[u])) u=i;
      if(u<0) break;
      done[u]=true;
      for(const [v,w] of edges[u]) if(costs[u]+w<costs[v]) {
        costs[v]=costs[u]+w;parent[v]=u;
      }
    }
    return stops.map((_,target)=>{
      const points=[];
      if(Number.isFinite(costs[target])) {
        for(let i=target;i!==source;i=parent[i]) points.unshift(nodes[i]);
      }
      return {cost:costs[target],points};
    });
  });
  const leg=(a,b)=>legs[stops.indexOf(a)][stops.indexOf(b)];
  function optimize(start,targets,end) {
    let best=Infinity, result=null;
    function visit(from,left,path,length) {
      if(length>=best) return;
      if(!left.length) {
        const cost=length+leg(from,end).cost;
        if(cost<best) {best=cost;result=path;}
        return;
      }
      for(const s of left) visit(s,left.filter(o=>o!==s),[...path,s],length+leg(from,s).cost);
    }
    visit(start,targets,[],0);
    return result;
  }
  return {leg,clear,optimize,blocks};
}
