from pathlib import Path
import cv2,numpy as np,subprocess,imageio_ffmpeg as ff
here=Path(__file__).parent; out=here/'film'; exe=ff.get_ffmpeg_exe()
fps=30; W,H=720,1280
# Each cut lands on a bass attack in the supplied excerpt. Time warps select source camera frames.
shots=[(0,112,'mussoorie',0,118),(112,155,'mussoorie',120,165),(155,212,'alpine',29,80),(212,239,'alpine-onboard',62,90),(239,269,'mussoorie',165,214),(269,327,'alpine-onboard',116,179),(327,355,'alpine',156,187),(355,408,'alpine-onboard',181,239),(408,460,'mussoorie',190,239)]
def read(m,i):
 return cv2.imread(str(here/m/f'{min(239,max(0,i)):04}.jpg'))
def sample(m,k):
 i=int(k);u=k-i
 return cv2.addWeighted(read(m,i),1-u,read(m,i+1),u,0)
def grade(im,night):
 gamma=.70 if night else .96
 tab=np.clip(((np.arange(256)/255)**gamma)*255,0,255).astype('uint8')
 return cv2.LUT(im,tab)
def inset(bg,fg,u):
 # A tilted moving print expands until its edges pass out of shot.
 e=u*u*(3-2*u);width=W*(.42+1.18*e);height=width*H/W;cx=W*(.60-.1*e);cy=H*(.46+.04*e)
 padded=cv2.copyMakeBorder(fg,9,9,9,9,cv2.BORDER_CONSTANT,value=(175,208,222))
 pts=cv2.boxPoints(((cx,cy),(width,height),-8*(1-e)))
 src=np.float32([[0,padded.shape[0]],[0,0],[padded.shape[1],0],[padded.shape[1],padded.shape[0]]])
 mat=cv2.getPerspectiveTransform(src,pts.astype('float32'));cv2.warpPerspective(padded,mat,(W,H),bg,borderMode=cv2.BORDER_TRANSPARENT)
 return bg
p=subprocess.Popen([exe,'-y','-loglevel','error','-f','rawvideo','-pixel_format','bgr24','-video_size','720x1280','-framerate','30','-i','-','-c:v','libx264','-preset','fast','-crf','16','-pix_fmt','yuv420p',str(out/'drive.mp4')],stdin=subprocess.PIPE)
for j,(a,b,m,first,last) in enumerate(shots):
 for n in range(a,b):
  t=(n-a)/(b-a-1); ramp=t if j else .78*t+.22*t*t
  k=first+(last-first)*ramp;im=grade(sample(m,k),k>=120 and m!='alpine-onboard')
  if j in (1,4) and n>=b-14:
   u=(n-b+14)/13; nm=shots[j+1][2]; nf=shots[j+1][3];im=inset(im,grade(read(nm,nf-14+n-b+14),False),u)
  if n>443:im=(im.astype(float)*max(0,(453-n)/10)).astype('uint8')
  p.stdin.write(im.tobytes())
p.stdin.close();assert p.wait()==0
music=Path.home()/'Downloads/Trevor Daniel - Falling (Official Music Video).mp3'
subprocess.run([exe,'-y','-v','error','-ss','26.55','-i',str(music),'-t',str(460/30),'-af','afade=t=in:d=0.07,afade=t=out:st=14.58:d=0.52,volume=0.90','-c:a','aac','-b:a','256k',str(out/'music.m4a')],check=True)
