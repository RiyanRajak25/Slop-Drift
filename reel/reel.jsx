import React from 'react';
import {AbsoluteFill, Audio, Composition, Img, OffthreadVideo, Sequence, registerRoot, staticFile, useCurrentFrame} from 'remotion';

const shots = [
  {frames:90, file:'rally.png', tag:'RALLY HATCH', title:['THROW IT','SIDEWAYS.'], sub:'Mountain drift racing', focus:'52%'},
  {frames:120, file:'mussoorie.mp4', tag:'MUSSOORIE', title:['INTO THE','SWITCHBACKS.'], sub:'From Mall Road to Nag Tibba', focus:'50%'},
  {frames:90, file:'cockpit.png', tag:'COCKPIT VIEW', title:['FIND YOUR','LINE.'], sub:'Through the windscreen', focus:'50%'},
  {frames:105, file:'alpine.mp4', tag:'ALPINE PEAK', title:['CHASE THE','SUMMIT.'], sub:'From lakeside to snow line', focus:'50%'},
  {frames:135, file:'gt3.png', tag:'PORSCHE GT3 R', title:['SLOP','DRIFT.'], sub:'Play in your browser', focus:'51%'},
];
const orange='#ff602f', ivory='#fff6e6';
function Shot({shot,index}) {
  const f=useCurrentFrame(), progress=f/shot.frames, last=index===4;
  const media={width:'100%',height:'100%',objectFit:'cover',objectPosition:shot.focus+' center',transform:'scale('+(1.015+.075*progress)+')'};
  const label={fontFamily:'Consolas, monospace',letterSpacing:4,fontWeight:700,fontSize:30};
  return <AbsoluteFill style={{background:'#161917',color:ivory,overflow:'hidden',fontFamily:'Arial'}}>
    <div style={{position:'absolute',inset:'0 0 40%',overflow:'hidden'}}>
      {shot.file.endsWith('mp4')?<OffthreadVideo src={staticFile(shot.file)} muted style={media}/>:<Img src={staticFile(shot.file)} style={media}/>}
      <div style={{position:'absolute',inset:0,background:'linear-gradient(180deg,rgba(12,15,12,.62),transparent 25%,transparent 77%,rgba(12,15,12,.45))'}}/>
    </div>
    <div style={{position:'absolute',top:115,left:70,...label}}>SLOP / DRIFT</div>
    <div style={{position:'absolute',top:1068,left:70,...label,background:orange,color:'#161917',padding:'10px 16px'}}>{shot.tag}</div>
    <div style={{position:'absolute',top:1150,height:9,width:'100%',background:orange}}/>
    <div style={{position:'absolute',top:1210,left:68,transform:'translateY('+Math.max(0,1-f/7)*25+'px)',fontFamily:'Impact, sans-serif',fontSize:shot.title[1].length>10?142:164,lineHeight:.97,letterSpacing:-3}}>{shot.title[0]}<br/>{shot.title[1]}</div>
    <div style={{position:'absolute',left:75,top:1560,fontSize:41,color:'#c7cabe'}}>{shot.sub}</div>
    <div style={{position:'absolute',top:1665,left:75,right:75,borderTop:'2px solid #61665c',paddingTop:25,display:'flex',justifyContent:'space-between',...label,fontSize:27}}>
      <span style={{color:orange}}>{last?'SLOP-DRIFT.VERCEL.APP':'MOUNTAIN SERIES'}</span><span>{String(index+1).padStart(2,'0')} / 05</span>
    </div>
  </AbsoluteFill>;
}
function Reel(){let from=0;return <AbsoluteFill>{shots.map((shot,index)=>{const start=from;from+=shot.frames;return <Sequence key={shot.file} from={start} durationInFrames={shot.frames}><Shot shot={shot} index={index}/></Sequence>})}<Audio src={staticFile('sound.wav')}/></AbsoluteFill>}
registerRoot(()=> <Composition id="SlopDrift" component={Reel} width={1080} height={1920} fps={30} durationInFrames={540}/>);
