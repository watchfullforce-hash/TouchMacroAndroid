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
 private int previousEpoch=-1;
 private static boolean cyan(int c){int r=Color.red(c),g=Color.green(c),b=Color.blue(c);return g>85&&b>85&&g-r>40&&b-r>35&&Math.abs(g-b)<65;}
 private static boolean dark(int c){return Math.max(Color.red(c),Math.max(Color.green(c),Color.blue(c)))<48;}
 private static int pixel(Bitmap b,float x,float y){return b.getPixel(Math.max(0,Math.min(b.getWidth()-1,Math.round(x))),Math.max(0,Math.min(b.getHeight()-1,Math.round(y))));}
 private static final class Candidate{RectF box;int percent;float score;Candidate(RectF r,int p,float s){box=r;percent=p;score=s;}}
 private Candidate search(Bitmap b,Rect v){
  float w=v.width(),h=v.height(),cx=v.exactCenterX(),cy=v.top+.319f*h;
  Candidate best=null;
  for(float scale:new float[]{1,.85f,1.15f,.70f,1.30f})for(float basis:new float[]{w*.0855f,h*.185f}){
   float bw=basis*scale,bh=h*.0167f*scale;
   for(int ix=-2;ix<=2;ix++)for(int iy=-3;iy<=3;iy++){
    float x=cx+ix*w*.004f,y=cy+iy*h*.003f,l=x-bw/2,r=x+bw/2,t=y-bh/2,bot=y+bh/2;
    if(l<0||t<0||r>=b.getWidth()||bot>=b.getHeight())continue;
    int n=48,fill=0,black=0,edge=0;boolean ended=false;int holes=0;
    for(int k=0;k<n;k++){
     float px=l+bw*(k+.5f)/n;int c=0,d=0;
     for(float f:new float[]{.32f,.50f,.68f}){int p=pixel(b,px,t+bh*f);if(cyan(p))c++;if(dark(p))d++;}
     if(c>=2){if(ended){holes++;}else fill++;}else{ended=true;if(d>=2)black++;}
     if(dark(pixel(b,px,t+bh*.04f)))edge++;if(dark(pixel(b,px,bot-bh*.04f)))edge++;
    }
    if(fill<4||holes>1||black<Math.max(0,(n-fill)*.72f)||edge<58)continue;
    if(!dark(pixel(b,l+bw*.008f,y))&&!dark(pixel(b,l-bw*.015f,y)))continue;
    float score=edge+black+fill*1.2f-4*Math.abs(ix)-2*Math.abs(iy)-12*Math.abs(scale-1);
    if(best==null||score>best.score)best=new Candidate(new RectF(l,t,r,bot),Math.min(100,Math.round(fill*100f/n)),score);
   }
  }return best;
 }
 Reading observe(Bitmap b,long now,int epoch){
  if(previousEpoch!=epoch){previous=null;previousEpoch=epoch;}
  if(b==null||b.getWidth()<=b.getHeight()){previous=null;return null;}
  Rect full=new Rect(0,0,b.getWidth(),b.getHeight());Candidate c=search(b,full);
  if(c==null){Rect viewport=ScreenGeometry.viewport(b);if(ScreenGeometry.inset(viewport,b))c=search(b,viewport);}
  if(c==null){previous=null;return null;}
  String phase="Cast bar";
  if(previous!=null&&now-previous.time<=1600&&Math.abs(c.box.centerX()-previous.box.centerX()*b.getWidth())<b.getWidth()*.012f&&Math.abs(c.box.centerY()-previous.box.centerY()*b.getHeight())<b.getHeight()*.012f){
   int delta=c.percent-previous.percent;
   if(delta>=4)phase="Casting";else if(delta<=-4)phase="Cooldown";else phase=previous.phase;
  }
  RectF normalized=new RectF(c.box.left/b.getWidth(),c.box.top/b.getHeight(),c.box.right/b.getWidth(),c.box.bottom/b.getHeight());
  previous=new Reading(normalized,c.percent,phase,b.getWidth(),b.getHeight(),epoch,now);return previous;
 }
}
