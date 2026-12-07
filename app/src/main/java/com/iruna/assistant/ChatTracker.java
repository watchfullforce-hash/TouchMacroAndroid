package com.iruna.assistant;
import android.content.*;
import android.graphics.*;
import android.os.SystemClock;
import android.view.*;
import android.widget.*;
import com.google.mlkit.vision.common.InputImage;
import com.google.mlkit.vision.text.*;
import com.google.mlkit.vision.text.latin.TextRecognizerOptions;
import java.util.*;
/** Read-only OCR. Only a bottom chat crop is submitted to the recognizer. */
final class ChatTracker {
 private final Context context;
 private final SharedPreferences prefs;
 private final ChatSession session=new ChatSession();
 private TextRecognizer recognizer;
 private boolean busy,closed,visible;
 private int generation,epoch=-1;
 private long nextScan,lastFrame,nextUi,scans,lastSignature=Long.MIN_VALUE,unchanged,ocrMs,lastSubmit;
 private String status="Waiting for confirmed game HUD",lastRead="";
 private TextView summary,list,state;
 ChatTracker(Context c){context=c;prefs=c.getSharedPreferences("chat_tracker",0);}
 boolean enabled(){return prefs.getBoolean("enabled",true);}
 boolean visible(){return visible;}
 private static String fmt(long n){return String.format(Locale.UK,"%,d",n);}
 private String time(){long s=session.seconds(SystemClock.elapsedRealtime());return String.format(Locale.ROOT,"%02d:%02d:%02d",s/3600,(s/60)%60,s%60);}
 String overlay(){long now=SystemClock.elapsedRealtime();return "XP/hr "+(session.seconds(now)<10?"…":fmt(session.perHour(now)))+" · XP "+fmt(session.xp)+" · "+time();}
 String diagnostics(){return status+" · OCR crops "+scans+" · XP "+session.xp+" · drops "+session.totalDrops()+" · unchanged crops "+unchanged+" · OCR ms "+ocrMs+" · recovered windows "+session.recovered+" · unmatched windows "+session.skipped+" · last chat: "+lastRead;}
 private void pause(String why){if(visible){generation++;session.rebaseline();lastSignature=Long.MIN_VALUE;}visible=false;status=why;}
 void attach(LinearLayout parent){
  parent.addView(label("Session drops",18,EmeraldUi.TEXT));
  parent.addView(label("Read-only OCR · bottom chat box only.",12,EmeraldUi.MUTED));
  Switch toggle=new Switch(context);toggle.setText("Track XP and drops");toggle.setTextColor(EmeraldUi.TEXT);toggle.setChecked(enabled());parent.addView(toggle);
  toggle.setOnCheckedChangeListener((v,on)->{prefs.edit().putBoolean("enabled",on).apply();generation++;session.rebaseline();lastSignature=Long.MIN_VALUE;visible=false;status=on?"Waiting for game HUD":"Tracking off";refresh();});
  summary=label("",14,EmeraldUi.ACCENT);parent.addView(summary);
  state=label("",12,EmeraldUi.MUTED);parent.addView(state);
  Button reset=new Button(context);reset.setText("Reset XP and drops");reset.setAllCaps(false);reset.setTextColor(EmeraldUi.TEXT);reset.setBackground(EmeraldUi.capsule(context,false));parent.addView(reset);
  reset.setOnClickListener(v->{generation++;session.reset();lastSignature=Long.MIN_VALUE;lastRead="";status="Reset · return to game";refresh();});
  list=label("",15,EmeraldUi.TEXT);parent.addView(list);refresh();
 }
 private TextView label(String text,int size,int color){TextView v=new TextView(context);v.setText(text);v.setTextSize(size);v.setTextColor(color);int p=EmeraldUi.dp(context,6);v.setPadding(p,p,p,p);return v;}
 void refresh(){
  if(summary==null)return;
  summary.setText(overlay()+"\nTotal drops: "+fmt(session.totalDrops()));
  state.setText(status+"\nScans: "+scans+" · Recovered: "+session.recovered+" · Resyncs: "+session.skipped);
  StringBuilder s=new StringBuilder();for(Map.Entry<String,Long> e:session.drops.entrySet()){if(s.length()>0)s.append('\n');s.append(e.getKey()).append(" ×").append(fmt(e.getValue()));}
  list.setText(s.length()==0?"No new item drops recorded yet.":s.toString());
 }
 // From the 2340x1080 recording. Unsupported aspect ratios fail closed.
 private Rect region(Bitmap b){
  Rect v=ScreenGeometry.viewport(b);float ratio=v.width()/(float)v.height();
  if(Math.abs(ratio-2.16667f)>.065f)return null;
  Rect r=new Rect(v.left+(int)Math.ceil(v.width()*.307f),v.top+(int)Math.ceil(v.height()*.813f),v.left+(int)Math.floor(v.width()*.693f),v.bottom);
  if(r.width()<200||r.height()<60)return null;
  int dark=0,count=0;
  for(int i=1;i<=12;i++)for(int j=1;j<=8;j++){
   int c=b.getPixel(r.left+i*r.width()/13,r.top+j*r.height()/9);count++;
   if(Color.red(c)<105&&Color.green(c)<95&&Color.blue(c)<95)dark++;
  }
  return dark>=count*.55f?r:null;
 }
 void tick(Bitmap frame,long frameTime,boolean gameVisible,View bubble,int layoutEpoch,int mode){
  if(closed)return;long now=SystemClock.elapsedRealtime();
  if(layoutEpoch!=epoch){epoch=layoutEpoch;generation++;session.rebaseline();lastSignature=Long.MIN_VALUE;visible=false;}
  if(!enabled()){pause("Tracking off");ui(now);return;}
  if(!gameVisible||frame==null||now-frameTime>1500||frame.getWidth()<=frame.getHeight()){pause("Paused · waiting for confirmed HUD / close bubble");ui(now);return;}
  if(now<nextScan||busy||frameTime==lastFrame){ui(now);return;}
  nextScan=now+(mode==PerformanceSettings.SAVER?300:mode==PerformanceSettings.HIGH?100:150);lastFrame=frameTime;
  try{
   Rect r=region(frame);if(r==null){pause("Chat box not confirmed · use recorded landscape layout");ui(now);return;}
   if(bubble!=null&&bubble.isShown()){int[] xy=new int[2];bubble.getLocationOnScreen(xy);Rect br=new Rect(xy[0],xy[1],xy[0]+bubble.getWidth(),xy[1]+bubble.getHeight());if(Rect.intersects(r,br)){pause("Move bubble away from chat box");ui(now);return;}}
   visible=true;
   if(recognizer==null)recognizer=TextRecognition.getClient(TextRecognizerOptions.DEFAULT_OPTIONS);
   // Sample only the chat's yellow glyph pixels; skip unchanged windows briefly.
   long signature=1469598103934665603L;
   int stride=Math.max(1,r.height()/110);
   for(int y=r.top+1;y<r.bottom;y+=stride)for(int x=r.left+1;x<r.right;x+=stride*2){
    int p=frame.getPixel(x,y);int red=Color.red(p),green=Color.green(p),blue=Color.blue(p);
    signature=(signature^((red>140&&green>130&&blue<green*.88f)?1:0))*1099511628211L;
   }
   if(signature==lastSignature&&now-lastSubmit<1000){unchanged++;ui(now);return;}
   lastSignature=signature;lastSubmit=now;
   Bitmap crop=Bitmap.createBitmap(frame,r.left,r.top,r.width(),r.height());
   final int request=generation;busy=true;scans++;status="Scanning bottom chat only";
   try{
    recognizer.process(InputImage.fromBitmap(crop,0)).addOnSuccessListener(result->{
     if(closed||request!=generation||!visible||!enabled())return;
     ArrayList<Text.Line> found=new ArrayList<>();
     for(Text.TextBlock block:result.getTextBlocks())for(Text.Line line:block.getLines())if(line.getBoundingBox()!=null)found.add(line);
     found.sort(Comparator.comparingInt(l->l.getBoundingBox().centerY()));
     ArrayList<String> lines=new ArrayList<>();for(Text.Line line:found)lines.add(line.getText());
     ocrMs=SystemClock.elapsedRealtime()-now;lastRead=String.join(" | ",lines);if(lastRead.length()>500)lastRead=lastRead.substring(0,500);
     if(lines.isEmpty())lastSignature=Long.MIN_VALUE;session.observe(lines,SystemClock.elapsedRealtime());status=lines.isEmpty()?"Chat crop ready · waiting for text":"Tracking chat · "+lines.size()+" lines";ui(SystemClock.elapsedRealtime());
    }).addOnFailureListener(e->{if(!closed&&request==generation){lastSignature=Long.MIN_VALUE;status="Chat OCR error: "+e.getClass().getSimpleName();}}).addOnCompleteListener(task->{busy=false;crop.recycle();});
   }catch(Exception e){busy=false;crop.recycle();throw e;}
  }catch(Exception e){pause("Chat scan error: "+e.getClass().getSimpleName());}
  ui(now);
 }
 private void ui(long now){if(now>=nextUi){nextUi=now+1000;refresh();}}
 void close(){closed=true;generation++;visible=false;if(recognizer!=null)recognizer.close();}
}
