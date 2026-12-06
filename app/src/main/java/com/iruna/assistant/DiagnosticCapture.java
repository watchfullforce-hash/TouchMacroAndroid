package com.iruna.assistant;
import android.content.*;
import android.graphics.Bitmap;
import android.net.Uri;
import android.os.*;
import android.provider.MediaStore;
import java.io.*;
import java.util.concurrent.*;
import java.util.zip.*;

/** Explicit, bounded export of existing consented game frames. */
final class DiagnosticCapture {
 interface Result {void done(String message,Uri shareUri,Exception failure);}
 private static final class Sample {
  final Bitmap bitmap;final long time;final String report;
  Sample(Bitmap b,long t,String r){bitmap=b;time=t;report=r;}
 }
 private final Context context;private final Result result;private final boolean trace;
 private final ArrayBlockingQueue<Sample> queue=new ArrayBlockingQueue<>(2);
 private final long start=SystemClock.elapsedRealtime()+3000;
 private final long end;
 private volatile boolean cancelled=false,finished=false;
 private volatile int dropped,offered,written;
 private long lastOffered;
 DiagnosticCapture(Context c,boolean trace,Result r){context=c.getApplicationContext();this.trace=trace;result=r;end=start+(trace?12000:8000);}
 boolean active(){return !finished&&!cancelled;}
 String progress(){long now=SystemClock.elapsedRealtime();return now<start?"Capture in "+((start-now+999)/1000)+"s":now<=end?(trace?"Recording "+written+" frames · "+((end-now+999)/1000)+"s left":"Waiting for screenshot…"):"Saving diagnostic…";}
 String counts(){return "offered "+offered+" · written "+written+" · dropped "+dropped;}
 void cancel(){cancelled=true;queue.clear();}
 void start(){new Thread(this::write,"Iruna-diagnostic-export").start();}
 void offer(Bitmap bitmap,long time,String report){
  if(!active()||time<start||time>end||time-lastOffered<100)return;
  lastOffered=time;offered++;if(!queue.offer(new Sample(bitmap,time,report)))dropped++;
 }
 private String copyToDownloads(File file){
  if(Build.VERSION.SDK_INT<29)return "Use Share to save or send this file.";
  Uri uri=null;ContentResolver resolver=context.getContentResolver();
  try{
   ContentValues v=new ContentValues();v.put(MediaStore.MediaColumns.DISPLAY_NAME,file.getName());v.put(MediaStore.MediaColumns.MIME_TYPE,trace?"application/zip":"image/jpeg");v.put(MediaStore.MediaColumns.RELATIVE_PATH,"Download/Iruna Assistant");v.put(MediaStore.MediaColumns.IS_PENDING,1);
   uri=resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI,v);if(uri==null)throw new IOException("Downloads provider returned no URI.");
   try(InputStream in=new FileInputStream(file);OutputStream out=resolver.openOutputStream(uri)){
    if(out==null)throw new IOException("Downloads provider returned no stream.");byte[] bytes=new byte[65536];int n;while((n=in.read(bytes))!=-1)out.write(bytes,0,n);
   }
   ContentValues ready=new ContentValues();ready.put(MediaStore.MediaColumns.IS_PENDING,0);resolver.update(uri,ready,null,null);return "Saved in Downloads/Iruna Assistant.";
  }catch(Exception e){if(uri!=null)try{resolver.delete(uri,null,null);}catch(Exception ignored){}return "Downloads export failed: "+e+"\nThe private copy is ready. Use Share.";}
 }
 private void write(){
  File file=null;Uri share=null;Exception failure=null;String message="";
  try{
   File dir=new File(context.getCacheDir(),"diagnostic-exports");if(!dir.exists()&&!dir.mkdirs())throw new IOException("Could not create diagnostic folder.");
   File[] old=dir.listFiles();if(old!=null)for(File f:old)if(f.isFile()&&System.currentTimeMillis()-f.lastModified()>86400000L)f.delete();
   String name="Iruna-"+(trace?"cast-trace-":"screenshot-")+System.currentTimeMillis()+(trace?".zip":".jpg");file=new File(dir,name);
   try(OutputStream output=new BufferedOutputStream(new FileOutputStream(file))){
    if(trace){
     try(ZipOutputStream zip=new ZipOutputStream(output)){
      zip.setLevel(0);StringBuilder index=new StringBuilder("Elapsed ms | dimensions | HUD | detector result\n");
      while(!cancelled&&(SystemClock.elapsedRealtime()<=end||!queue.isEmpty())){
       Sample s=queue.poll(100,TimeUnit.MILLISECONDS);if(s==null)continue;
       Bitmap b=s.bitmap;int w=b.getWidth(),h=b.getHeight();int x=Math.round(w*.36f),y=Math.round(h*.18f),r=Math.round(w*.66f),bottom=Math.round(h*.45f);
       Bitmap crop=Bitmap.createBitmap(b,x,y,r-x,bottom-y);
       try{zip.putNextEntry(new ZipEntry(String.format(java.util.Locale.ROOT,"frame-%04d.jpg",written+1)));if(!crop.compress(Bitmap.CompressFormat.JPEG,92,zip))throw new IOException("Frame encoding failed.");zip.closeEntry();written++;}finally{if(crop!=b)crop.recycle();}
       index.append(written).append(" | ").append(s.time-start).append(" | ").append(w).append("x").append(h).append(" | ").append(s.report).append('\n');
      }
      index.append(counts()).append('\n');zip.putNextEntry(new ZipEntry("trace.txt"));zip.write(index.toString().getBytes(java.nio.charset.StandardCharsets.UTF_8));zip.closeEntry();
     }
    }else{
     while(!cancelled&&(SystemClock.elapsedRealtime()<=end||!queue.isEmpty())){Sample s=queue.poll(100,TimeUnit.MILLISECONDS);if(s==null)continue;if(!s.bitmap.compress(Bitmap.CompressFormat.JPEG,95,output))throw new IOException("Screenshot encoding failed.");written=1;break;}
    }
   }
   if(cancelled)throw new IOException("Diagnostic capture cancelled. "+counts());
   if(written==0)throw new IOException("No gameplay frames received. "+counts()+". Keep Iruna visible until capture finishes.");
   share=Uri.parse("content://com.iruna.assistant.diagnostics/"+name);
   message=name+"\n"+counts()+"\n"+copyToDownloads(file);
  }catch(Exception e){failure=e;if(file!=null)file.delete();}
  finally{finished=true;queue.clear();result.done(message,share,failure);}
 }
}
