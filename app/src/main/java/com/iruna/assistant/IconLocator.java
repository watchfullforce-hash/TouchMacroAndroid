package com.iruna.assistant;
import android.graphics.*;
import java.util.*;
/** Experimental visual search, with ambiguity rejection. Not a confidence probability. */
final class IconLocator {
 static final class Match {
 final float x,y,width,height;final double similarity,margin;final Bitmap preview;
 Match(float x,float y,float width,float height,double similarity,double margin,Bitmap preview){this.x=x;this.y=y;this.width=width;this.height=height;this.similarity=similarity;this.margin=margin;this.preview=preview;}
 float core=0;double verification=-1;boolean usable(){return similarity>=88&&margin>=4&&verification>=84;}
 }
 private static final class Candidate {int x,y,s;double v=-1;}
 static Match find(Bitmap frame,Bitmap icon){
 if(frame==null||icon==null||frame.getWidth()<=frame.getHeight())return null;
 Match grid=findGrid(frame,icon);if(grid!=null)return grid;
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
 if(match.core>0){if(rim(frame,match.x,match.y,match.width)<6)return -1;int[] t=gridTemplate(icon);return t==null?-1:gridScore(frame,t,match.x,match.y,match.width*match.core);}
 int n=11;Bitmap ref=Bitmap.createScaledBitmap(icon,n,n,true);
 int[] a=new int[n*n],b=new int[n*n];ref.getPixels(a,0,n,0,0,n,n);if(ref!=icon)ref.recycle();
 double diff=0,edges=0;int count=0,pairs=0;
 for(int y=0;y<n;y++)for(int x=0;x<n;x++){int i=y*n+x;int px=(int)((match.x+((x+.5f)/n-.5f)*match.width)*frame.getWidth()),py=(int)((match.y+((y+.5f)/n-.5f)*match.height)*frame.getHeight());if(px<0||py<0||px>=frame.getWidth()||py>=frame.getHeight())return -1;b[i]=frame.getPixel(px,py);if(Color.alpha(a[i])>=200){diff+=distance(a[i],b[i]);count++;}}
 for(int y=0;y<n;y++)for(int x=0;x<n;x++){int i=y*n+x;if(Color.alpha(a[i])<200)continue;if(x+1<n&&Color.alpha(a[i+1])>=200){edges+=Math.abs(luma(a[i])-luma(a[i+1])-luma(b[i])+luma(b[i+1]));pairs++;}if(y+1<n&&Color.alpha(a[i+n])>=200){edges+=Math.abs(luma(a[i])-luma(a[i+n])-luma(b[i])+luma(b[i+n]));pairs++;}}
 if(count<30||pairs<20)return -1;return 100*Math.max(0,1-.75*diff/(765*count)-.25*edges/(510*pairs));
 }
 // Standard three-by-three shortcut layout, validated by visible circular rims.
 // Coordinates are a layout hypothesis only; all nine positions compete by image content.
 private static int[] gridTemplate(Bitmap icon){
 Bitmap ref=Bitmap.createScaledBitmap(icon,11,11,true);int[] a=new int[121];ref.getPixels(a,0,11,0,0,11,11);if(ref!=icon)ref.recycle();
 int lo=255,hi=0,visible=0;for(int i=0;i<a.length;i++){int p=a[i],alpha=Color.alpha(p);if(alpha>35)visible++;int r=(Color.red(p)*alpha+18*(255-alpha))/255,g=(Color.green(p)*alpha+18*(255-alpha))/255,b=(Color.blue(p)*alpha+18*(255-alpha))/255;a[i]=Color.rgb(r,g,b);lo=Math.min(lo,luma(a[i]));hi=Math.max(hi,luma(a[i]));}
 return visible>=3&&hi-lo>=40?a:null;
 }
 private static int pixelAt(Bitmap f,float x,float y){int px=Math.max(0,Math.min(f.getWidth()-1,Math.round(x*f.getWidth()))),py=Math.max(0,Math.min(f.getHeight()-1,Math.round(y*f.getHeight())));return f.getPixel(px,py);}
 private static int rim(Bitmap f,float x,float y,float diameter){int hit=0;float radius=diameter/2,aspect=f.getWidth()/(float)f.getHeight();
 for(int i=0;i<16;i++){double a=i*Math.PI/8;for(float q:new float[]{.88f,.94f,1f,1.06f}){int p=pixelAt(f,x+(float)Math.cos(a)*radius*q,y+(float)Math.sin(a)*radius*q*aspect);int r=Color.red(p),g=Color.green(p),b=Color.blue(p);if(r>135&&g>110&&r>=g*.9&&g>=b*1.02){hit++;break;}}}return hit;}
 private static double gridScore(Bitmap f,int[] a,float x,float y,float core){
 double delta=0,sa=0,sb=0,saa=0,sbb=0,sab=0;int n=0;float aspect=f.getWidth()/(float)f.getHeight();
 for(int j=0;j<11;j++)for(int i=0;i<11;i++){float dx=(i-5)/11f,dy=(j-5)/11f;if(dx*dx+dy*dy>.18)continue;int p=a[j*11+i],q=pixelAt(f,x+dx*core,y+dy*core*aspect);double u=luma(p),v=luma(q);delta+=distance(p,q);sa+=u;sb+=v;saa+=u*u;sbb+=v*v;sab+=u*v;n++;}
 double den=Math.sqrt(Math.max(0,(n*saa-sa*sa)*(n*sbb-sb*sb)));double corr=den>1?(n*sab-sa*sb)/den:0;return 100*(.65*Math.max(0,1-delta/(765*n))+.35*Math.max(0,corr));
 }
 private static Match findGrid(Bitmap f,Bitmap icon){
 int[] t=gridTemplate(icon);if(t==null)return null;float aspect=f.getWidth()/(float)f.getHeight();double best=-1,second=-1;float bx=0,by=0,bd=0,bc=0;int slots=0;
 for(int row=0;row<3;row++)for(int col=0;col<3;col++){float baseX=.772f+.071f*col,baseY=.192f+.154f*row;int rimBest=0;float x=baseX,y=baseY,d=.046f;
 for(int ix=-2;ix<=2;ix++)for(int iy=-2;iy<=2;iy++)for(float size:new float[]{.042f,.046f,.050f}){float cx=baseX+ix*.003f,cy=baseY+iy*.003f*aspect;int ring=rim(f,cx,cy,size);if(ring>rimBest){rimBest=ring;x=cx;y=cy;d=size;}}
 if(rimBest<7)continue;slots++;double slotBest=-1;float core=.8f;
 for(float c:new float[]{.60f,.72f,.84f,.96f}){double score=gridScore(f,t,x,y,d*c);if(score>slotBest){slotBest=score;core=c;}}
 if(slotBest>best){second=best;best=slotBest;bx=x;by=y;bd=d;bc=core;}else if(slotBest>second)second=slotBest;
 }
 if(slots<5||best<65)return null;Bitmap small=Bitmap.createScaledBitmap(f,Math.min(900,f.getWidth()),Math.max(1,Math.round(f.getHeight()*Math.min(900,f.getWidth())/(float)f.getWidth())),true);Bitmap preview=small.copy(Bitmap.Config.ARGB_8888,true);if(small!=f)small.recycle();Canvas c=new Canvas(preview);Paint p=new Paint(Paint.ANTI_ALIAS_FLAG);p.setColor(0xffffcf72);p.setStyle(Paint.Style.STROKE);p.setStrokeWidth(3);float bw=bd*preview.getWidth(),bh=bd*aspect*preview.getHeight();c.drawRect(bx*preview.getWidth()-bw/2,by*preview.getHeight()-bh/2,bx*preview.getWidth()+bw/2,by*preview.getHeight()+bh/2,p);
 Match m=new Match(bx,by,bd,bd*aspect,best,best-Math.max(0,second),preview);m.core=bc;return m;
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
