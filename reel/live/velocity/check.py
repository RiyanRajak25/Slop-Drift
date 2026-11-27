from pathlib import Path
import cv2,numpy as np,subprocess,imageio_ffmpeg as ff
d=Path(__file__).parent; p=d.parent/'Switchback-Velocity.mp4';a=cv2.VideoCapture(str(p));b=cv2.VideoCapture(str(d.parent/'Switchback.mp4'));thumbs=[];deltas=[]
for i in range(460):
 ok,im=a.read();assert ok,i
 if i<112:
  ok,old=b.read();deltas.append(cv2.absdiff(old,im).mean())
 if i in (35,108,133,169,212,242,283,315,348,382,422,459): thumbs.append(cv2.resize(im,(135,240)))
assert not a.read()[0];print('opening pixel MAE',np.mean(deltas),'last frame peak',im.max(),'fps',a.get(5));assert im.max()<5
cv2.imwrite(str(d/'master-review.jpg'),np.vstack([np.hstack(thumbs[k:k+4]) for k in (0,4,8)]))
def soundtrack(f):return np.frombuffer(subprocess.check_output([ff.get_ffmpeg_exe(),'-v','error','-i',str(f),'-vn','-ac','1','-ar','8000','-f','f32le','-']),np.float32)
w=soundtrack(p);ref=soundtrack(d/'film/music.m4a');print('audio corr',np.corrcoef(w[8000:100000],ref[8000:100000])[0,1])
