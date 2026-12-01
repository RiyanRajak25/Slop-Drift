import { surveyDepots, setHollowRails } from './hollowDistricts.js';
import { surveySites } from './hollowSites.js';
import { Road } from './Road.js';
import { CONFIG } from '../config.js';
import { smoothstep } from '../core/math.js';

// The districts follow the same valley at different elevations. Survey each ring
// before scaling it so the event distance is independent of the road sample rate.
const TAU = Math.PI * 2;
// The old gallery is replaced by a natural massif on the Vanishing Road. The
// road keeps its surveyed grade while the mountain is raised around it; a
// watertight rock shell and monumental portals turn the bore into a cave.
const CAVE = { s0: 3950, s1: 4550, roofHalf: 24, shellHalf: 9.8, shellHeight: 12.4, height: 176, radius: 245 };
function elevation(x,z) {
  return 19 + 5*Math.sin(x/167) + 6*Math.cos(z/194) + 3*Math.sin((x-z)/95)
    +40*Math.exp(-(((x+850)/245)**2+((z+590)/210)**2));
}
function ring(length, id) {
  const points = [];
  for (let i=0;i<512;i++) {
    const t = i*TAU/512;
    const radius = 1 + .08*Math.sin(3*t) + .07*Math.cos(5*t) + .024*Math.sin(9*t+id);
    // District-specific bends: a folded hillside switchback, a dogleg through
    // the old quarter and a long waterfront sweep on the main road.
    const ridge=id===2?Math.exp(-((t-3.87)**2)/.054):0;
    const turn=id===1?.049*Math.sin(8*t+.7):0;
    const bend=t+ridge*.032*Math.sin((t-3.87)*21);
    points.push([(radius+turn+ridge*.10*Math.cos((t-3.87)*19))*Math.cos(bend),
      .84*(radius+turn)*Math.sin(bend)]);
  }
  let perimeter=0;
  points.forEach(([x,z],i)=>{
    const next=points[(i+1)%points.length];
    perimeter+=Math.hypot(next[0]-x,next[1]-z);
  });
  return points.map(([x,z])=>[x*length/perimeter,z*length/perimeter]);
}
export async function buildHollowCreek(world,stage) {
  await stage(.07,'Surveying Hollow Creek');
  const rings=[ring(5000,0),ring(3000,1),ring(7000,2)];
  const names=['Hollow Creek Circuit','Forgotten Quarter','Vanishing Road'];
  function road(points,closed,name,width) {
    const sample=world.constructor.resamplePolyline(points.flat(),points.map(([x,z])=>elevation(x,z)),closed,3);
    const config={...world.config.road,halfWidth:width,maxBank:0};
    const result=new Road({id:world.roads.length,name,closed,points:sample.points,heights:sample.profile,config,
      flatten:new Float32Array(sample.points.length).fill(1)});
    world.roads.push(result);
    return result;
  }
  rings.forEach((p,i)=>road(p,true,names[i],[5.5,4,4.6][i]));
  // Each street connects at both ends. Stagger the forks so a missed turn
  // leaves a usable recovery route in either direction.
  for (const [a,b,index] of [[1,0,24],[0,2,88],[1,0,200],[0,2,260],[1,0,372],[0,2,430]]) {
    const start=rings[a][index], end=rings[b][(index+17)%512];
    const p=Array.from({length:49},(_,j)=>{
      const t=j/48, sway=16*Math.sin(t*TAU);
      return [start[0]+(end[0]-start[0])*t+sway,start[1]+(end[1]-start[1])*t-sway];
    });
    road(p,false,'Cross street',4);
  }
  // The old service cutting forks out of the tunnel and rejoins beyond the mine.
  const outer=world.roads[2], cut=[];
  for(let j=0;j<=48;j++){
    const t=j/48, f=outer.frameAt(2504+t*222,{});
    const offset=39*Math.sin(Math.PI*t);
    cut.push([f.x+offset*f.rx,f.z+offset*f.rz]);
  }
  road(cut,false,'Mine service cutting',3.3);
  world.mineGate=world.roads[9].frameAt(28,{});
  // Survey the cave corridor once. Every massif query blends smooth Gaussian
  // capsules along the core of the bore so sharp interior bends never create a
  // nearest-sample seam across the mountain face.
  const caveRoad=world.roads[2],caveSamples=[],massifCapsules=[];
  let caveMinX=Infinity,caveMaxX=-Infinity,caveMinZ=Infinity,caveMaxZ=-Infinity;
  for(let s=CAVE.s0-120;s<=CAVE.s1+120;s+=8){
    const f=caveRoad.frameAt(s,{});
    caveSamples.push({x:f.x,z:f.z,s,y:f.y});
    caveMinX=Math.min(caveMinX,f.x);caveMaxX=Math.max(caveMaxX,f.x);
    caveMinZ=Math.min(caveMinZ,f.z);caveMaxZ=Math.max(caveMaxZ,f.z);
  }
  for(let s=CAVE.s0+10;s<=CAVE.s1-10;s+=16){
    const f=caveRoad.frameAt(s,{});
    const endTaper=smoothstep(CAVE.s0-25,CAVE.s0+125,s)*(1-smoothstep(CAVE.s1-125,CAVE.s1+25,s));
    const peak=.86+.18*Math.sin(s*.008+1.2);
    const rad=CAVE.radius*(.55+.45*Math.pow(endTaper,.55));
    massifCapsules.push({x:f.x,z:f.z,endTaper,peak,rad});
  }
  const massif=(x,z)=>{
    if(x<caveMinX-360||x>caveMaxX+360||z<caveMinZ-360||z>caveMaxZ+360)return 0;
    let accum=0,maxDome=0,maxRidge=0;
    for(let i=0;i<massifCapsules.length;i++){
      const c=massifCapsules[i];
      const dx=x-c.x,dz=z-c.z,d2=dx*dx+dz*dz;
      if(d2>=c.rad*c.rad)continue;
      const d=Math.sqrt(d2);
      const ridge=1-smoothstep(34,c.rad,d);
      const dome=CAVE.height*c.peak*c.endTaper*Math.pow(ridge,1.18);
      if(dome>maxDome)maxDome=dome;
      if(ridge>maxRidge)maxRidge=ridge;
      const u=dome/CAVE.height;
      accum+=u*u*u*u;
    }
    if(accum<=1e-8)return 0;
    const smoothDome=Math.max(maxDome*.45,CAVE.height*Math.pow(accum,.25)*.78);
    // Pure world-space ridges and crags: zero dependence on curve parameter s.
    const ridgeNoise=(12*Math.sin(x*.016+z*.012)+6.5*Math.sin(x*.043-z*.029)+2.8*Math.cos(x*.097+z*.068))*maxRidge;
    return Math.max(0,smoothDome+ridgeNoise);
  };
  const bank=world.roads[0].frameAt(2350,{});
  const lakeX=bank.x-110*bank.rx,lakeZ=bank.z-110*bank.rz;
  world.creek={x:lakeX,z:lakeZ,y:elevation(bank.x,bank.z)-2.4};
  const plant=world.roads[2].frameAt(4980,{});
  const mill={x:plant.x-34*plant.rx,z:plant.z-34*plant.rz};
  const millY=elevation(mill.x,mill.z);
  const ground=(x,z)=>{
    const dx=x-mill.x,dz=z-mill.z;
    const edge=Math.max(Math.abs(dx*plant.tx+dz*plant.tz)-26,Math.abs(dx*plant.rx+dz*plant.rz)-20);
    if(edge<7){const t=Math.max(0,edge/7);return millY*(1-t)+elevation(x,z)*t;}
    const d=Math.hypot((x-lakeX)/102,(z-lakeZ)/90);
    const natural=elevation(x,z)+massif(x,z), t=Math.min(1,Math.max(0,(d-.77)/.23));
    return (world.creek.y-4)*(1-t)+natural*t;
  };
  const caveStart=caveRoad.frameAt(CAVE.s0,{}),caveEnd=caveRoad.frameAt(CAVE.s1,{});
  world.cave={roadId:2,...CAVE,start:caveStart,end:caveEnd,massif,surface:ground};
  await world.grid.fill(ground,f=>stage(.15+.45*f,'Grading the creek valley'));
  await world.grid.carve(world.roads,[],world.config.road);
  // `carve()` keeps the approach open, but cuts a trench through the massif.
  // Restore the mountain over the bore while leaving a clean open throat at
  // s0..s0+10 and s1-10..s1 hidden completely inside the portal cliff collar,
  // so no 6 m terrain triangle can slice across the cave entrance.
  {
    const {size,cell,heights,half}=world.grid,c=world.cave;
    const pad=380,otherRoads=world.roads.filter(rd=>rd.id!==c.roadId),loc={};
    const minX=Math.max(0,Math.floor((caveMinX-pad+half)/cell)),maxX=Math.min(size-1,Math.ceil((caveMaxX+pad+half)/cell));
    const minZ=Math.max(0,Math.floor((caveMinZ-pad+half)/cell)),maxZ=Math.min(size-1,Math.ceil((caveMaxZ+pad+half)/cell));
    for(let iz=minZ;iz<=maxZ;iz++){
      const z=iz*cell-half;
      for(let ix=minX;ix<=maxX;ix++){
        const x=ix*cell-half;
        if(!caveRoad.locate(x,z,loc)||loc.beyondEnd||loc.s<c.s0-8||loc.s>c.s1+8)continue;
        let blocked=false;
        for(const rd of otherRoads){
          if(rd.locate(x,z,loc)&&!loc.beyondEnd&&loc.distance<26){blocked=true;break;}
        }
        if(blocked)continue;
        const flankAlpha=smoothstep(c.shellHalf+1.5,c.shellHalf+10.5,loc.distance);
        const spanAlpha=smoothstep(c.s0+11,c.s0+21,loc.s)*(1-smoothstep(c.s1-21,c.s1-11,loc.s));
        const restore=Math.max(spanAlpha,flankAlpha*smoothstep(c.s0-8,c.s0+4,loc.s)*(1-smoothstep(c.s1-4,c.s1+8,loc.s)));
        if(restore<=0)continue;
        const i=iz*size+ix,h=ground(x,z);
        const target=heights[i]+(h-heights[i])*restore;
        if(target>heights[i])heights[i]=target;
      }
    }
    world.grid.updateRange();
  }
  world.buildRoutes();
  for (const [id,index] of [['quarter',1],['vanishing',2]]) {
    const r=world.roads[index], count=Math.round(r.length/CONFIG.race.checkpointSpacing);
    world.routes[id]={id,roadId:index,closed:true,direction:1,startS:40,finishS:40,length:r.length,
      checkpoints:Array.from({length:count-1},(_,i)=>(40+(i+1)*r.length/count)%r.length)};
  }
  world.sites=surveySites(world);
  world.depots=surveyDepots(world);
  setHollowRails(world);
  const dock=world.sites.wharf;
  dock.y=Math.max(dock.y,world.creek.y+.48);
  world.dock=dock;
  world.labels=[[0,40,'The Last Garage'],[1,470,'Clock Square'],[0,2350,'East Wharf'],[2,3940,'Signal Tunnel'],[2,4980,'Blackwater Mill']].map(([i,s,name])=>{
    const {x,z}=world.roads[i].frameAt(s,{});return {x,z,name};
  });
  world.landmarkLabels=Object.values(world.sites).filter(p=>p.id!=='garage').map(({id,x,z,name})=>({id,x,z,name}));
  world.built=true;
  await stage(.9,'Opening the abandoned streets');
  return world;
}
