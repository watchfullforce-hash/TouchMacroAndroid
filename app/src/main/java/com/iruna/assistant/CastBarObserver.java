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
 private int previousEpoch=-1;private RectF locked,anchor;private int lockedWidth,lockedHeight;private long lastSearch;volatile long lastSeen=0,fastSamples=0,fullSearches=0;volatile RectF trackedBox;volatile int trackedEpoch=-1;volatile long lastScan=0,recoveries=0,misses=0,bitmapSamples=0,bitmapHits=0;private long lastLocalSearch,lastBitmapSearch;private Rect cachedViewport;
 private static boolean cyan(int c){int r=Color.red(c),g=Color.green(c),b=Color.blue(c);return g>85&&b>85&&g-r>40&&b-r>35&&Math.abs(g-b)<65;}
 private static boolean dark(int c){return Math.max(Color.red(c),Math.max(Color.green(c),Color.blue(c)))<48;}
 private static int pixel(Bitmap b,float x,float y){return b.getPixel(Math.max(0,Math.min(b.getWidth()-1,Math.round(x))),Math.max(0,Math.min(b.getHeight()-1,Math.round(y))));}
 private static final float[] SAMPLE_ROWS={.32f,.50f,.68f};
 private interface Pixels{int get(float x,float y);}
 private static final class Candidate{RectF box;int percent;float score;Candidate(RectF r,int p,float s){box=r;percent=p;score=s;}}
 /** Sample inside the fill, not the black outline. Calibrated against a
  * 2340x1080 cast trace; all dimensions are relative to the viewport. */
 private Candidate sampleTraceBar(Pixels pixels,float l,float t,float bw,float bh,int w,int h){
  if(bw<24||bh<6||l<0||t<0||l+bw>=w||t+bh>=h)return null;
  final int n=64;int fill=0,black=0,edge=0,holes=0;boolean ended=false;
  for(int k=0;k<n;k++){
   float x=l+bw*(.025f+.95f*(k+.5f)/n);int c=0,d=0;
   for(float f:SAMPLE_ROWS){int p=pixels.get(x,t+bh*f);if(cyan(p))c++;if(dark(p))d++;}
   if(c>=2){if(ended)holes++;else fill++;}else{ended=true;if(d>=2)black++;}
   if(dark(pixels.get(x,t)))edge++;
   if(dark(pixels.get(x,t+bh*.90f)))edge++;
  }
  if(fill<2||holes>1||black<(n-fill)*.80f||edge<90)return null;
  return new Candidate(new RectF(l,t,l+bw,t+bh),Math.min(100,Math.round(fill*100f/n)),edge+black+fill);
 }
 private Candidate sampleTraceViewport(Pixels pixels,int w,int h,Rect v){
  float bw=v.width()*.085f,bh=v.height()*.0167f;
  return sampleTraceBar(pixels,v.exactCenterX()-bw/2,v.top+v.height()*.319f-bh/2,bw,bh,w,h);
 }
 private Candidate search(Pixels pixels,int width,int height,Rect v){
  Candidate calibrated=sampleTraceViewport(pixels,width,height,v);if(calibrated!=null)return calibrated;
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
 void resetTracking(){previousEpoch=-1;locked=null;anchor=null;previous=null;trackedBox=null;trackedEpoch=-1;cachedViewport=null;lastSearch=0;lastLocalSearch=0;lastBitmapSearch=0;lastSeen=0;misses=0;}
 private void prepare(int w,int h,int epoch){
 if(previousEpoch!=epoch||lockedWidth!=w||lockedHeight!=h){previous=null;locked=null;anchor=null;trackedBox=null;lastSeen=0;lastSearch=0;lastLocalSearch=0;lastBitmapSearch=0;trackedEpoch=-1;cachedViewport=null;previousEpoch=epoch;lockedWidth=w;lockedHeight=h;}
 }
 boolean isLocked(int w,int h,int epoch){return locked!=null&&lockedWidth==w&&lockedHeight==h&&previousEpoch==epoch;}
 private Candidate sampleLocked(Pixels pixels,int w,int h,boolean wider){
 if(locked==null)return null;
 float l=locked.left*w,t=locked.top*h,bw=locked.width()*w,bh=locked.height()*h;
 Candidate calibrated=sampleTraceBar(pixels,l,t,bw,bh,w,h);if(calibrated!=null)return calibrated;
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
 private void lock(Candidate c,int w,int h,int epoch,boolean fromFullSearch){
 if(locked!=null)recoveries++;
 locked=new RectF(c.box.left/w,c.box.top/h,c.box.right/w,c.box.bottom/h);trackedBox=new RectF(locked);trackedEpoch=epoch;if(fromFullSearch||anchor==null)anchor=new RectF(locked);
 }
 Reading observePlane(android.media.Image.Plane plane,int w,int h,long now,int epoch){
 if(w<=h||!isLocked(w,h,epoch))return null;
 java.nio.ByteBuffer buf=plane.getBuffer();int stride=plane.getRowStride(),pixelStride=plane.getPixelStride(),base=buf.position(),limit=buf.limit();
 if(pixelStride<4||stride<=0)return null;
 fastSamples++;
 Pixels p=(x,y)->{int xx=Math.max(0,Math.min(w-1,Math.round(x))),yy=Math.max(0,Math.min(h-1,Math.round(y)));int i=base+yy*stride+xx*pixelStride;if(i<base||i+2>=limit)return 0;return 0xff000000|((buf.get(i)&255)<<16)|((buf.get(i+1)&255)<<8)|(buf.get(i+2)&255);};lastScan=now;Candidate c=sampleLocked(p,w,h,false);if(c==null){misses++;return null;}misses=0;return reading(c,w,h,now,epoch);
 }
 Reading observe(Bitmap b,long now,int epoch){
 if(b==null||b.getWidth()<=b.getHeight())return null;
 int w=b.getWidth(),h=b.getHeight();prepare(w,h,epoch);lastScan=now;bitmapSamples++;
 Pixels p=(x,y)->pixel(b,x,y);
 Candidate c=sampleLocked(p,w,h,false);
 if(c==null&&locked!=null&&now-lastLocalSearch>=120){
 lastLocalSearch=now;c=sampleLocked(p,w,h,true);if(c!=null&&anchor!=null&&(Math.abs(c.box.centerX()/w-anchor.centerX())>anchor.width()*.35f||Math.abs(c.box.centerY()/h-anchor.centerY())>anchor.height()*1.5f))c=null;if(c!=null)lock(c,w,h,epoch,false);
 }
 // Restore the original bitmap search. It must not be blocked by the fast
 // plane scanner's timestamps or by a colour preflight that can miss small fills.
 if(c==null&&now-lastBitmapSearch>=120){
 lastBitmapSearch=now;fullSearches++;
 Rect full=new Rect(0,0,w,h);c=search(p,w,h,full);
 if(c==null){Rect viewport=ScreenGeometry.viewport(b);if(ScreenGeometry.inset(viewport,b))c=search(p,w,h,viewport);}
 if(c!=null)lock(c,w,h,epoch,true);
 }
 if(c==null){misses++;return null;}
 bitmapHits++;misses=0;return reading(c,w,h,now,epoch);
 }
}
