package com.iruna.assistant;
import android.graphics.*;

/** Read-only visual cast-bar observation; never controls gestures. */
final class CastBarObserver {
 static final class Reading {
  final RectF box; final int percent; final String phase; final int width,height,epoch; final long time;
  Reading(RectF b,int p,String phase,int w,int h,int epoch,long t){box=b;percent=p;this.phase=phase;width=w;height=h;this.epoch=epoch;time=t;}
  String label(){return phase+" ~"+percent+"%";}
 }
 private Reading previous;
 private int previousEpoch=-1;private RectF locked;private int lockedWidth,lockedHeight;private long lastSearch;volatile long lastSeen=0,fastSamples=0,fullSearches=0;volatile RectF trackedBox;volatile int trackedEpoch=-1;volatile long lastScan=0,recoveries=0,misses=0;private long lastLocalSearch;private Rect cachedViewport;
 private static boolean cyan(int c){int r=Color.red(c),g=Color.green(c),b=Color.blue(c);return g>85&&b>85&&g-r>40&&b-r>35&&Math.abs(g-b)<65;}
 private static boolean dark(int c){return Math.max(Color.red(c),Math.max(Color.green(c),Color.blue(c)))<48;}
 private static int pixel(Bitmap b,float x,float y){return b.getPixel(Math.max(0,Math.min(b.getWidth()-1,Math.round(x))),Math.max(0,Math.min(b.getHeight()-1,Math.round(y))));}
 private static final float[] SAMPLE_ROWS={.32f,.50f,.68f};
 private interface Pixels{int get(float x,float y);}
 private static final class Candidate{RectF box;int percent;float score;Candidate(RectF r,int p,float s){box=r;percent=p;score=s;}}
 private Candidate search(Pixels pixels,int width,int height,Rect v){
  float w=v.width(),h=v.height(),cx=v.exactCenterX(),cy=v.top+.319f*h;
  Candidate best=null;
  for(float scale:new float[]{1,.85f,1.15f,.70f,1.30f})for(float basis:new float[]{w*.0855f,h*.185f}){
   float bw=basis*scale,bh=h*.0167f*scale;
   for(int ix=-2;ix<=2;ix++)for(int iy=-3;iy<=3;iy++){
    float x=cx+ix*w*.004f,y=cy+iy*h*.003f,l=x-bw/2,r=x+bw/2,t=y-bh/2,bot=y+bh/2;
    if(l<0||t<0||r>=width||bot>=height)continue;
    int n=48,fill=0,black=0,edge=0;boolean ended=false;int holes=0;
    for(int k=0;k<n;k++){
     float px=l+bw*(k+.5f)/n;int c=0,d=0;
     for(float f:SAMPLE_ROWS){int p=pixels.get(px,t+bh*f);if(cyan(p))c++;if(dark(p))d++;}
     if(c>=2){if(ended){holes++;}else fill++;}else{ended=true;if(d>=2)black++;}
     if(dark(pixels.get(px,t+bh*.04f)))edge++;if(dark(pixels.get(px,bot-bh*.04f)))edge++;
    }
    if(fill<4||holes>1||black<Math.max(0,(n-fill)*.72f)||edge<58)continue;
    if(!dark(pixels.get(l+bw*.008f,y))&&!dark(pixels.get(l-bw*.015f,y)))continue;
    float score=edge+black+fill*1.2f-4*Math.abs(ix)-2*Math.abs(iy)-12*Math.abs(scale-1);
    if(best==null||score>best.score)best=new Candidate(new RectF(l,t,r,bot),Math.min(100,Math.round(fill*100f/n)),score);
   }
  }return best;
 }
 void resetTracking(){previousEpoch=-1;locked=null;previous=null;trackedBox=null;trackedEpoch=-1;cachedViewport=null;lastSearch=0;lastLocalSearch=0;lastSeen=0;misses=0;}
 private void prepare(int w,int h,int epoch){
 if(previousEpoch!=epoch||lockedWidth!=w||lockedHeight!=h){previous=null;locked=null;trackedBox=null;lastSeen=0;lastSearch=0;lastLocalSearch=0;trackedEpoch=-1;cachedViewport=null;previousEpoch=epoch;lockedWidth=w;lockedHeight=h;}
 }
 boolean isLocked(int w,int h,int epoch){return locked!=null&&lockedWidth==w&&lockedHeight==h&&previousEpoch==epoch;}
 private Candidate sampleLocked(Pixels pixels,int w,int h,boolean wider){
 if(locked==null)return null;
 float l=locked.left*w,t=locked.top*h,bw=locked.width()*w,bh=locked.height()*h;
 Candidate best=null;
 for(float dx:wider?new float[]{0,-.05f,.05f,-.12f,.12f}:new float[]{0,-.02f,.02f})for(float dy:wider?new float[]{0,-.25f,.25f,-.60f,.60f,-1f,1f}:new float[]{0,-.10f,.10f}){
 float x=l+dx*bw,y=t+dy*bh;int fill=0,darkRest=0,edge=0,holes=0;boolean ended=false;
 for(int k=0;k<48;k++){
 float px=x+bw*(k+.5f)/48;int c=0,d=0;
 for(float frac:SAMPLE_ROWS){int p=pixels.get(px,y+bh*frac);if(cyan(p))c++;if(dark(p))d++;}
 if(c>=2){if(ended)holes++;else fill++;}else{ended=true;if(d>=2)darkRest++;}
 if(dark(pixels.get(px,y+bh*.04f)))edge++;if(dark(pixels.get(px,y+bh*.96f)))edge++;
 }
 if(fill<2||holes>3||darkRest<Math.max(0,(48-fill)*.58f)||edge<48)continue;
 float score=edge+darkRest+fill*1.2f-10*(Math.abs(dx)+Math.abs(dy));
 if(best==null||score>best.score)best=new Candidate(new RectF(x,y,x+bw,y+bh),Math.min(100,Math.round(fill*100f/48)),score);
 }
 return best;
 }
 private Reading reading(Candidate c,int w,int h,long now,int epoch){
 if(c==null)return null;
 String phase="Cast bar";
 if(previous!=null&&now-previous.time<=1200){int delta=c.percent-previous.percent;if(delta>=3)phase="Casting";else if(delta<=-3)phase="Cooldown";else phase=previous.phase;}
 RectF normalized=new RectF(c.box.left/w,c.box.top/h,c.box.right/w,c.box.bottom/h);
 lastSeen=now;previous=new Reading(normalized,c.percent,phase,w,h,epoch,now);return previous;
 }
 private void lock(Candidate c,int w,int h,int epoch){
 if(locked!=null)recoveries++;
 locked=new RectF(c.box.left/w,c.box.top/h,c.box.right/w,c.box.bottom/h);trackedBox=new RectF(locked);trackedEpoch=epoch;
 }
 // Cheap colour preflight avoids spending the full search budget on empty frames.
 private boolean hint(Pixels p,Rect v){
 float w=v.width(),h=v.height(),cx=v.exactCenterX(),cy=v.top+.319f*h;
 for(int y=-8;y<=8;y++)for(int x=-12;x<=3;x++)
 if(cyan(p.get(cx+x*w*.005f,cy+y*h*.003f)))return true;
 return false;
 }
 private Reading track(Pixels p,int w,int h,long now,int epoch,Rect viewport){
 prepare(w,h,epoch);lastScan=now;
 Candidate c=sampleLocked(p,w,h,false);
 if(c!=null){misses=0;return reading(c,w,h,now,epoch);}
 misses++;
 if(locked!=null&&now-lastLocalSearch>=120){
 lastLocalSearch=now;c=sampleLocked(p,w,h,true);
 if(c!=null){lock(c,w,h,epoch);misses=0;return reading(c,w,h,now,epoch);}
 }
 Rect full=new Rect(0,0,w,h);
 if(now-lastSearch>=150&&(hint(p,full)||(viewport!=null&&hint(p,viewport)))){
 lastSearch=now;fullSearches++;c=search(p,w,h,full);
 if(c==null&&viewport!=null)c=search(p,w,h,viewport);
 if(c!=null){lock(c,w,h,epoch);misses=0;return reading(c,w,h,now,epoch);}
 }
 return null;
 }
 Reading observePlane(android.media.Image.Plane plane,int w,int h,long now,int epoch){
 if(w<=h)return null;
 java.nio.ByteBuffer buf=plane.getBuffer();int stride=plane.getRowStride(),pixelStride=plane.getPixelStride(),base=buf.position(),limit=buf.limit();
 if(pixelStride<4||stride<=0)return null;
 fastSamples++;
 return track((x,y)->{int xx=Math.max(0,Math.min(w-1,Math.round(x))),yy=Math.max(0,Math.min(h-1,Math.round(y)));int i=base+yy*stride+xx*pixelStride;if(i<base||i+2>=limit)return 0;return 0xff000000|((buf.get(i)&255)<<16)|((buf.get(i+1)&255)<<8)|(buf.get(i+2)&255);},w,h,now,epoch,cachedViewport);
 }
 Reading observe(Bitmap b,long now,int epoch){
 if(b==null||b.getWidth()<=b.getHeight())return null;
 prepare(b.getWidth(),b.getHeight(),epoch);Rect viewport=ScreenGeometry.viewport(b);cachedViewport=ScreenGeometry.inset(viewport,b)?viewport:null;return track((x,y)->pixel(b,x,y),b.getWidth(),b.getHeight(),now,epoch,cachedViewport);
 }
}
