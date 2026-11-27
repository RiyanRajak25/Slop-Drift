(async()=>{
const g=globalThis.__SLOP_DRIFT__, auto=await import('/tests/autopilot.js');cancelAnimationFrame(g.frameHandle);auto.attach({targetSpeed:22,lateralAccel:10});g.beginRun('roam');g.hud.hideLoading();g.renderer.setPixelRatio(1);
const width=720,height=1280,cam=g.cameraRig.camera,road=g.world.roads[g.world.routes.loop.roadId];
let bend=200,best=0;
for(let s=100;s<road.length-250;s+=8){const a=road.frameAt(s,{}),k=Math.abs(a.curvature);if(k>.014&&k<.045&&a.y>best){best=a.y;bend=s}}
g.vehicle.teleport(g.world.getSpawn('loop',bend-48));const init=g.vehicle.getState();g.vehicle.velocity.copy(init.forward).multiplyScalar(19);
const input=g.input.update.bind(g.input);let frame=0;
g.input.update=()=>{const x=input();if((g.map.id==='alpine'?frame>=46&&frame<(location.search.includes('onboard')?57:68):frame>=45&&frame<56)){x.handbrake=true;x.steer=Math.max(-1,Math.min(1,(g.map.id==='alpine'?0.88:x.steer*1.6)));}return x};
const onboard=location.search.includes('onboard');if(onboard){g.cameraRig.setMode('cockpit');g.applyTimeOfDay('sunset')}let now=g.lastTime;const draw=g.renderer.render.bind(g.renderer);let priorDir=null;
globalThis.capture=(i)=>{
 frame=i;
 if(i===120){g.applyTimeOfDay(onboard?'day':'night')}
 g.renderer.setSize(width,height,false);cam.aspect=width/height;g.__draw=false;
 for(let j=0;j<2;j++){now+=1000/60;g.onFrame(now);cancelAnimationFrame(g.frameHandle)}
 g.__draw=true;const s=g.vehicle.getState(),p=s.position,d=s.forward,r=s.right;
 const t=i/239,h=i<72?94*Math.pow(1-i/72,1.6)+5:4.5;
 const side=i<72?22*Math.pow(1-i/72,2):2*Math.sin((i-72)*.024);
 const back=i<72?9+9*(1-i/72):9;
 const a=priorDir??d.clone();a.lerp(d,.17).normalize();priorDir=a;
 const az=g.map.id==='alpine'?1.18*Math.exp(-i/200)+0.32:0;const tx=side+Math.sin(az)*back,tz=Math.cos(az)*back;if(!onboard){cam.position.set(p.x-a.x*tz+r.x*tx,p.y+(g.map.id==='alpine'?2.35+11*Math.exp(-i/23):h),p.z-a.z*tz+r.z*tx);
 cam.lookAt(p.x+a.x*2,p.y+1.15,p.z+a.z*2);cam.fov=i<72?58:52;cam.updateProjectionMatrix();}
 g.atmosphere.update(0,cam,p);g.terrain.update(cam);g.scenery.update(cam.position,0,g.atmosphere.isNight,p,cam);
 draw(g.scene,cam);
 return {jpg:g.canvas.toDataURL('image/jpeg',.93).split(',')[1],motion:[+s.speedKmh.toFixed(1),+(s.slipAngle*180/Math.PI).toFixed(1),+p.x.toFixed(1),+p.z.toFixed(1)]}
};return [g.map.id,bend,road.length,g.state];
})()


