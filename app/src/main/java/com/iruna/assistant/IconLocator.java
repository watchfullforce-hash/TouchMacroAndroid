package com.iruna.assistant;
import android.graphics.*;
import java.util.*;
/** Experimental visual search, with ambiguity rejection. Not a confidence probability. */
final class IconLocator {
 static final class Match {
 final float x,y;final double similarity,margin;final Bitmap preview;
 Match(float x,float y,double similarity,double margin,Bitmap preview){this.x=x;this.y=y;this.similarity=similarity;this.margin=margin;this.preview=preview;}
 boolean usable(){return similarity>=88&&margin>=4;}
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
 Candidate other=search(scene,w,h,template,count,best);
 int x=Math.max(0,(int)(best.x*frame.getWidth()/(float)w)),y=Math.max(0,(int)(best.y*frame.getHeight()/(float)h));
 int sw=Math.min(frame.getWidth()-x,Math.max(1,Math.round(best.s*frame.getWidth()/(float)w))),sh=Math.min(frame.getHeight()-y,Math.max(1,Math.round(best.s*frame.getHeight()/(float)h)));
 Bitmap crop=Bitmap.createBitmap(frame,x,y,sw,sh);
 return new Match((best.x+best.s/2f)/w,(best.y+best.s/2f)/h,best.v,best.v-Math.max(0,other.v),crop);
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
