(async()=>{
 const g=globalThis.__SLOP_DRIFT__,{attach}=await import('/tests/autopilot.js'), models=await import('/src/render/ModelCar.js');
 cancelAnimationFrame(g.frameHandle);
 const take=new URLSearchParams(location.search).get('take'), [,car,rig,light]=take.split('-');
 await models.loadCarModels([car]);attach({targetSpeed:60,lateralAccel:18});g.beginRun('roam');g.hud.hideLoading();g.applyTimeOfDay(light);g.setCar(car);
 const road=g.world.roads[g.world.routes.loop.roadId],cam=g.cameraRig.camera;
 // Choose a long, fast sweeper. Avoid abrupt crests and bends which need heavy braking.
 let start=100,best=Infinity;
 for(let s=100;s<road.length-230;s+=10){
   let cost=0;for(let k=0;k<=165;k+=11){let f=road.frameAt(s+k,{});cost+=Math.abs(Math.abs(f.curvature)-.0035)+Math.max(0,Math.abs(f.ty)-.07)*.22;}
   if(cost<best){best=cost;start=s}
 }
 const pose=g.world.getSpawn('loop',start),roadFrame=road.frameAt(start,{});g.vehicle.teleport(pose);
 const state=g.vehicle.getState(),travel=state.forward.clone(),slide=rig==='door'||rig==='nose';
 g.vehicle.velocity.copy(travel).multiplyScalar(slide?48:55);
 if(slide){g.vehicle.quaternion.multiply(new g.vehicle.quaternion.constructor().setFromAxisAngle(state.up.clone().normalize(),.40));}
 const normal=g.input.update.bind(g.input);let current=0;
 g.input.update=()=>{const x=normal();x.throttle=.92;x.brake=0;
 if(rig==='wing' && current>=22 && current<32){x.handbrake=true;x.steer=.72}
 if(rig==='wing' && current>=22 && current<32){x.handbrake=true;x.steer=.72}if(slide && current<15){x.handbrake=true;x.steer=.19;}return x};
 let now=g.lastTime;const dir=travel.clone(),right=travel.clone(),at=travel.clone();
 const fixed=road.frameAt(start+78,{});g.renderer.setPixelRatio(1);g.renderer.setSize(720,1280,false);
 globalThis.capture=i=>{
  current=i;g.__draw=false;for(let j=0;j<2;j++){now+=1000/60;g.onFrame(now);cancelAnimationFrame(g.frameHandle)}g.__draw=true;
  const v=g.vehicle.getState(),p=v.position;dir.lerp(v.velocity.clone().normalize(),.16).normalize();right.set(-dir.z,0,dir.x).normalize();
  let back=-8,side=1,up=2,ahead=2,lookHeight=.55,fov=62;
  if(rig==='hero'){back=9.8;side=4.8*Math.cos(i*.029);up=1.25+i*.014;fov=54;ahead=0;}
  if(rig==='wing'){back=-7.2;side=-3.4;up=1.55;fov=62;ahead=.6}
  if(rig==='hero'){back=9.8;side=4.8*Math.cos(i*.029);up=1.25+i*.014;fov=54;ahead=0;}
  if(rig==='wing'){back=-7.2;side=-3.4;up=1.55;fov=62;ahead=.6}
  if(rig==='door'){back=-4.1-i*.035;side=4.3-i*.022;up=1.25+i*.008;fov=64}
  if(rig==='nose'){back=8.2;side=-2.9+Math.min(2,i*.035);up=1.55;fov=53;ahead=0;}
  if(rig==='crane'){back=-10;side=-6*Math.cos(i*.024);up=15-i*.095;fov=62}
  if(rig==='bumper'){back=2.6;side=-.6;up=.64;lookHeight=.92;ahead=32;fov=76;}
  cam.position.copy(p).addScaledVector(dir,back).addScaledVector(right,side);cam.position.y+=up;
  if(rig==='pass'){cam.position.set(fixed.x+fixed.rx*5.6,fixed.y+1.2,fixed.z+fixed.rz*5.6);ahead=0;fov=68}
  cam.position.y=Math.max(cam.position.y,g.world.heightAt(cam.position.x,cam.position.z)+.65);
  at.copy(p).addScaledVector(dir,ahead);at.y+=lookHeight;cam.lookAt(at);cam.aspect=720/1280;cam.fov=fov;cam.updateProjectionMatrix();
  g.atmosphere.update(0,cam,p);g.terrain.update(cam);g.scenery.update(cam.position,0,g.atmosphere.isNight,p,cam);g.renderer.render(g.scene,cam);
  return {jpg:g.canvas.toDataURL('image/jpeg',.93).split(',')[1],motion:[+v.speedKmh.toFixed(1),+(v.slipAngle*180/Math.PI).toFixed(1),+p.x.toFixed(1),+p.z.toFixed(1)]}
 };return [g.map.id,g.carId,rig,start];
})()

