from pathlib import Path
import cv2,numpy as np,json,subprocess,imageio_ffmpeg as ff
d=Path(__file__).parent; film=d/'film';exe=ff.get_ffmpeg_exe()
# Output-frame boundaries follow the original music excerpt.
cuts=[(112,156,'mussoorie-tokyo-wing-day',12,58),(156,181,'alpine-gt-nose-day',0,24),(181,226,'jungle-thar-crane-day',31,75),(226,254,'alpine-gt-pass-day',28,55),(254,298,'alpine-gt-hero-sunset',1,44),(298,333,'mussoorie-tokyo-bumper-night',8,42),(333,362,'mussoorie-tokyo-door-sunset',8,36),(362,395,'mussoorie-tokyo-wing-day',59,91),(395,460,'alpine-gt-hero-sunset',45,104)]
p=subprocess.Popen([exe,'-y','-v','error','-f','rawvideo','-pix_fmt','bgr24','-s','720x1280','-r','30','-i','-','-c:v','libx264','-crf','16','-preset','fast','-pix_fmt','yuv420p',str(film/'drive.mp4')],stdin=subprocess.PIPE)
src=cv2.VideoCapture(str(d.parent/'film'/'drive.mp4'))
for i in range(112):
 ok,im=src.read();assert ok;p.stdin.write(im.tobytes())
src.release()
for begin,end,take,first,last in cuts:
 telemetry=json.loads((d/take/'drive.json').read_text())
 speed=[r[0] for r in telemetry[first:last+1]];print(take,round(min(speed)),round(max(speed)))
 gamma=.75 if 'night' in take else .86 if 'sunset' in take else .97
 lut=np.uint8(255*(np.arange(256)/255)**gamma)
 for k in range(begin,end):
  f=round(first+(last-first)*(k-begin)/(end-begin-1));im=cv2.LUT(cv2.imread(str(d/take/f'{f:04}.jpg')),lut)
  if im.shape[:2] != (1280,720):
   im=cv2.resize(im,(720,1280),interpolation=cv2.INTER_LINEAR)
  p.stdin.write(im.tobytes())
p.stdin.close();assert p.wait()==0
# Add a short tire breakaway at the first drift and a roadside pass-by under the supplied song.
sounds=d.parents[2]/'car-sound'
cmd=[exe,'-y','-v','error','-i',str(d.parent/'film/music.m4a'),'-i',str(sounds/'kenney_skid.ogg'),'-stream_loop','-1','-i',str(sounds/'engine_5.wav'),'-filter_complex','[1:a]atrim=duration=0.88,asetpts=PTS-STARTPTS,highpass=f=650,volume=0.15,afade=t=out:st=0.44:d=0.44,adelay=4030:all=1[sk];[2:a]atrim=duration=0.98,asetpts=PTS-STARTPTS,afade=t=in:d=0.42,afade=t=out:st=0.54:d=0.44,volume=0.38,adelay=7560:all=1[pass];[0:a][sk][pass]amix=inputs=3:normalize=0:duration=first,alimiter=limit=0.98:latency=1[a]','-map','[a]','-b:a','256k',str(film/'music.m4a')]
subprocess.run(cmd,check=True)
