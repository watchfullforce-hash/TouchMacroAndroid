package com.iruna.assistant;
import android.graphics.*;
import java.util.*;
/** Experimental visual search, with ambiguity rejection. Not a confidence probability. */
final class IconLocator {
 static final class Match {
 final float x,y,width,height;final double similarity,margin;final Bitmap preview;
 Match(float x,float y,float width,float height,double similarity,double margin,Bitmap preview){this.x=x;this.y=y;this.width=width;this.height=height;this.similarity=similarity;this.margin=margin;this.preview=preview;}
 double verification=-1;boolean usable(){return similarity>=88&&margin>=4&&verification>=84;}
 }
 private static final class Candidate {int x,y,s;double v=-1;}
 static Match find(Bitmap frame,Bitmap icon){
 if(frame==null||icon==null||frame.getWidth()<=frame.getHeight())return null;
 int w=640,h=Math.max(1,frame.getHeight()*w/frame.getWidth());
 Bitmap small=Bitmap.createScaledBitmap(frame,w,h,true),ref=Bitmap.createScaledBitmap(icon,7,7,true);
 int[] scene=new int[w*h], template=new int[49];small.getPixels(scene,0,w,0,0,w,h);ref.getPixels(template,0,7,0,0,7,7);
 if(small!=frame)small.recycle();if(ref!=icon)ref.recycle();
 int count=0,min=765,max=0;for(int c:template)if(Color.alpha(c)>=200){count++;int v=Color.red(c)+Color.green(c)+Color.blue(c);min=Math.min(min,v);max=Math.max(max,v);}
 if(count<12||max-min<65)return null;
 Candidate best=search(scene,w,h,template,count,null);
 if(best.v<0)return null;
 best=refine(scene,w,h,template,count,best);
 Candidate other=search(scene,w,h,template,count,best);
 int x=Math.max(0,(int)(best.x*frame.getWidth()/(float)w)),y=Math.max(0,(int)(best.y*frame.getHeight()/(float)h));
 int sw=Math.min(frame.getWidth()-x,Math.max(1,Math.round(best.s*frame.getWidth()/(float)w))),sh=Math.min(frame.getHeight()-y,Math.max(1,Math.round(best.s*frame.getHeight()/(float)h)));
 // Show full game context with a marked candidate, not a misleading isolated crop.
 Bitmap crop=Bitmap.createScaledBitmap(frame,Math.min(frame.getWidth(),900),Math.max(1,Math.round(frame.getHeight()*Math.min(frame.getWidth(),900)/(float)frame.getWidth())),true).copy(Bitmap.Config.ARGB_8888,true);
 Canvas canvas=new Canvas(crop);Paint paint=new Paint(Paint.ANTI_ALIAS_FLAG);paint.setColor(0xff39ff88);paint.setStyle(Paint.Style.STROKE);paint.setStrokeWidth(3);
 float rx=crop.getWidth()/(float)frame.getWidth(),ry=crop.getHeight()/(float)frame.getHeight();
 canvas.drawRect(x*rx,y*ry,(x+sw)*rx,(y+sh)*ry,paint);
 return new Match((best.x+best.s/2f)/w,(best.y+best.s/2f)/h,sw/(float)frame.getWidth(),sh/(float)frame.getHeight(),best.v,best.v-Math.max(0,other.v),crop);
 }
 static double verify(Bitmap frame,Bitmap icon,Match match){
 if(frame==null||icon==null||match==null)return -1;
 int n=11;Bitmap ref=Bitmap.createScaledBitmap(icon,n,n,true);
 int[] a=new int[n*n],b=new int[n*n];ref.getPixels(a,0,n,0,0,n,n);if(ref!=icon)ref.recycle();
 double diff=0,edges=0;int count=0,pairs=0;
 for(int y=0;y<n;y++)for(int x=0;x<n;x++){int i=y*n+x;int px=(int)((match.x+((x+.5f)/n-.5f)*match.width)*frame.getWidth()),py=(int)((match.y+((y+.5f)/n-.5f)*match.height)*frame.getHeight());if(px<0||py<0||px>=frame.getWidth()||py>=frame.getHeight())return -1;b[i]=frame.getPixel(px,py);if(Color.alpha(a[i])>=200){diff+=distance(a[i],b[i]);count++;}}
 for(int y=0;y<n;y++)for(int x=0;x<n;x++){int i=y*n+x;if(Color.alpha(a[i])<200)continue;if(x+1<n&&Color.alpha(a[i+1])>=200){edges+=Math.abs(luma(a[i])-luma(a[i+1])-luma(b[i])+luma(b[i+1]));pairs++;}if(y+1<n&&Color.alpha(a[i+n])>=200){edges+=Math.abs(luma(a[i])-luma(a[i+n])-luma(b[i])+luma(b[i+n]));pairs++;}}
 if(count<30||pairs<20)return -1;return 100*Math.max(0,1-.75*diff/(765*count)-.25*edges/(510*pairs));
 }
 private static int distance(int a,int b){return Math.abs(Color.red(a)-Color.red(b))+Math.abs(Color.green(a)-Color.green(b))+Math.abs(Color.blue(a)-Color.blue(b));}
 private static int luma(int a){return (Color.red(a)*3+Color.green(a)*6+Color.blue(a))/10;}
 private static Candidate refine(int[] image,int w,int h,int[] t,int count,Candidate seed){
 Candidate best=seed;int radius=Math.max(2,seed.s/5);
 for(int s=Math.max(6,seed.s-3);s<=seed.s+3;s++)
 for(int y=Math.max(0,seed.y-radius);y<=Math.min(h-s,seed.y+radius);y++)
 for(int x=Math.max(0,seed.x-radius);x<=Math.min(w-s,seed.x+radius);x++){
 int delta=0;
 for(int j=0;j<49;j++){int a=t[j];if((a>>>24)<200)continue;int px=x+Math.min(s-1,(int)((j%7+.5)*s/7)),py=y+Math.min(s-1,(int)((j/7+.5)*s/7));int b=image[py*w+px];delta+=Math.abs(((a>>16)&255)-((b>>16)&255))+Math.abs(((a>>8)&255)-((b>>8)&255))+Math.abs((a&255)-(b&255));}
 double v=100*(1-delta/(765.0*count));if(v>best.v){Candidate c=new Candidate();c.x=x;c.y=y;c.s=s;c.v=v;best=c;}
 }return best;
 }
 private static Candidate search(int[] image,int w,int h,int[] template,int count,Candidate exclude){
 Candidate best=new Candidate();
 for(int s:new int[]{7,9,11,13,16,19,23,27,32,38,45,54,64}){
 int[] offsets=new int[49];for(int j=0;j<49;j++)offsets[j]=Math.min(s-1,(int)((j/7+.5)*s/7))*w+Math.min(s-1,(int)((j%7+.5)*s/7));
 int step=Math.max(1,s/5);
 for(int y=0;y<=h-s;y+=step)for(int x=0;x<=w-s;x+=step){
 if(exclude!=null&&Math.abs(x+s/2f-exclude.x-exclude.s/2f)<Math.max(s,exclude.s)&&Math.abs(y+s/2f-exclude.y-exclude.s/2f)<Math.max(s,exclude.s))continue;
 int delta=0,base=y*w+x;
 for(int j=0;j<49;j++){int a=template[j];if((a>>>24)<200)continue;int b=image[base+offsets[j]];delta+=Math.abs(((a>>16)&255)-((b>>16)&255))+Math.abs(((a>>8)&255)-((b>>8)&255))+Math.abs((a&255)-(b&255));}
 double score=100.0*(1-delta/(765.0*count));if(score>best.v){best.v=score;best.x=x;best.y=y;best.s=s;}
 }}
 return best;
 }
}
