package com.iruna.assistant;
import android.graphics.Bitmap;
import android.graphics.Rect;
import android.graphics.Color;

/** Detect nearly black letterbox strips; never change the physical coordinate space. */
final class ScreenGeometry {
 static Rect viewport(Bitmap b){
  int w=b.getWidth(),h=b.getHeight();
  Rect full=new Rect(0,0,w,h);
  if(w<=h||w<320||h<180)return full;
  int left=edge(b,true,false,w/4),right=edge(b,true,true,w/4);
  int top=edge(b,false,false,h/5),bottom=edge(b,false,true,h/5);
  // Only accept substantial paired bars, not a dark game edge or a navigation handle.
  if(Math.min(left,right)<w*.012f||Math.abs(left-right)>w*.065f||left>=w/4||right>=w/4){left=0;right=0;}
  if(Math.min(top,bottom)<h*.018f||Math.abs(top-bottom)>h*.065f||top>=h/5||bottom>=h/5){top=0;bottom=0;}
  Rect r=new Rect(left,top,w-right,h-bottom);
  if(r.width()<=r.height()||r.width()<w*.55f||r.height()<h*.60f)return full;
  return r;
 }
 private static int edge(Bitmap b,boolean column,boolean reverse,int limit){
  int size=column?b.getWidth():b.getHeight();
  int across=column?b.getHeight():b.getWidth();
  int step=Math.max(1,size/400),last=0;
  for(int offset=0;offset<limit;offset+=step){
   int p=reverse?size-1-offset:offset,bright=0;
   for(int i=1;i<=48;i++){
    int q=Math.min(across-1,i*across/49);
    int c=column?b.getPixel(p,q):b.getPixel(q,p);
    if(Math.max(Color.red(c),Math.max(Color.green(c),Color.blue(c)))>18)bright++;
    if(bright>1)break;
   }
   if(bright>1)return last;
   last=Math.min(limit,offset+step);
  }return limit;
 }
 static boolean inset(Rect r,Bitmap b){return r.left!=0||r.top!=0||r.right!=b.getWidth()||r.bottom!=b.getHeight();}
 static boolean agrees(Rect a,Rect b,int w,int h){return Math.abs(a.left-b.left)<=w*.005f&&Math.abs(a.right-b.right)<=w*.005f&&Math.abs(a.top-b.top)<=h*.005f&&Math.abs(a.bottom-b.bottom)<=h*.005f;}
 static Bitmap crop(Bitmap b,Rect r){return Bitmap.createBitmap(b,r.left,r.top,r.width(),r.height());}
 static float[][] mapHud(float[][] boxes,Rect r,int w,int h){
  if(boxes==null)return null;
  float[][] out=new float[2][4];
  for(int i=0;i<2;i++){out[i][0]=(r.left+boxes[i][0]*r.width())/w;out[i][1]=(r.top+boxes[i][1]*r.height())/h;out[i][2]=(r.left+boxes[i][2]*r.width())/w;out[i][3]=(r.top+boxes[i][3]*r.height())/h;}return out;
 }
 private ScreenGeometry(){}
}
