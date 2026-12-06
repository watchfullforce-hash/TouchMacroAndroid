package com.iruna.assistant;

import android.content.*;
import android.graphics.Bitmap;
import android.net.Uri;
import android.os.*;
import android.provider.MediaStore;
import java.io.*;
import java.util.concurrent.*;
import java.util.zip.*;

/** User-triggered export from the existing consented capture. No second projection. */
final class DiagnosticCapture {
 interface Result {void done(String message,Exception failure);}
 private static final class Sample {
  final Bitmap bitmap;final long time;final String report;
  Sample(Bitmap b,long t,String r){bitmap=b;time=t;report=r;}
 }
 private final Context context;private final Result result;private final boolean trace;
 private final ArrayBlockingQueue<Sample> queue=new ArrayBlockingQueue<>(2);
 private final long start=SystemClock.elapsedRealtime()+3000;
 private final long end;
 private volatile boolean cancelled=false,finished=false;
 private long lastOffered;private int dropped;
 DiagnosticCapture(Context c,boolean trace,Result r){context=c.getApplicationContext();this.trace=trace;result=r;end=start+(trace?12000:5000);}
 boolean active(){return !finished&&!cancelled;}
 void cancel(){cancelled=true;queue.clear();}
 void start(){new Thread(this::write,"Iruna-diagnostic-export").start();}
 void offer(Bitmap bitmap,long time,String report){
  if(!active()||time<start||time>end||time-lastOffered<100)return;
  lastOffered=time;if(!queue.offer(new Sample(bitmap,time,report)))dropped++;
 }
 private void write(){
  Uri uri=null;Exception failure=null;String message="";
  try{
   if(Build.VERSION.SDK_INT<29)throw new IOException("Diagnostic export requires Android 10 or newer.");
   String name="Iruna-"+(trace?"cast-trace-":"screenshot-")+System.currentTimeMillis()+(trace?".zip":".jpg");
   ContentValues v=new ContentValues();v.put(MediaStore.MediaColumns.DISPLAY_NAME,name);v.put(MediaStore.MediaColumns.MIME_TYPE,trace?"application/zip":"image/jpeg");v.put(MediaStore.MediaColumns.RELATIVE_PATH,"Download/Iruna Assistant");v.put(MediaStore.MediaColumns.IS_PENDING,1);
   ContentResolver resolver=context.getContentResolver();uri=resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI,v);if(uri==null)throw new IOException("Could not create Downloads file.");
   int count=0;
   try(OutputStream output=resolver.openOutputStream(uri)){
    if(output==null)throw new IOException("Could not open Downloads file.");
    if(trace){
     try(ZipOutputStream zip=new ZipOutputStream(output)){
      zip.setLevel(0);StringBuilder index=new StringBuilder("Elapsed ms | capture dimensions | HP/MP | detector result\n");
      while(!cancelled&&(SystemClock.elapsedRealtime()<=end||!queue.isEmpty())){
       Sample s=queue.poll(100,TimeUnit.MILLISECONDS);if(s==null)continue;
       Bitmap b=s.bitmap;int w=b.getWidth(),h=b.getHeight();int x=Math.round(w*.36f),y=Math.round(h*.18f),r=Math.round(w*.66f),bottom=Math.round(h*.45f);
       Bitmap crop=Bitmap.createBitmap(b,x,y,r-x,bottom-y);
       try{zip.putNextEntry(new ZipEntry(String.format(java.util.Locale.ROOT,"frame-%04d.jpg",++count)));if(!crop.compress(Bitmap.CompressFormat.JPEG,92,zip))throw new IOException("Frame encoding failed.");zip.closeEntry();}finally{if(crop!=b)crop.recycle();}
       index.append(count).append(" | ").append(s.time-start).append(" | ").append(w).append("x").append(h).append(" | ").append(s.report).append('\n');
      }
      index.append("Dropped export frames: ").append(dropped).append('\n');zip.putNextEntry(new ZipEntry("trace.txt"));zip.write(index.toString().getBytes(java.nio.charset.StandardCharsets.UTF_8));zip.closeEntry();
     }
    }else{
     while(!cancelled&&SystemClock.elapsedRealtime()<=end){Sample s=queue.poll(100,TimeUnit.MILLISECONDS);if(s==null)continue;if(!s.bitmap.compress(Bitmap.CompressFormat.JPEG,95,output))throw new IOException("Screenshot encoding failed.");count=1;break;}
    }
   }
   if(cancelled)throw new IOException("Diagnostic capture cancelled.");
   if(count==0)throw new IOException("No gameplay frames received. Close the assistant menu and return to Iruna.");
   ContentValues ready=new ContentValues();ready.put(MediaStore.MediaColumns.IS_PENDING,0);resolver.update(uri,ready,null,null);uri=null;
   message="Saved "+name+" in Downloads/Iruna Assistant ("+count+" frame"+(count==1?"":"s")+").";
  }catch(Exception e){failure=e;if(uri!=null)try{context.getContentResolver().delete(uri,null,null);}catch(Exception ignored){}}
  finally{finished=true;queue.clear();result.done(message,failure);}
 }
}
