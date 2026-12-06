package com.iruna.assistant;

import android.content.*;
import android.graphics.*;
import android.os.SystemClock;
import android.widget.Toast;
import com.google.mlkit.vision.common.InputImage;
import com.google.mlkit.vision.text.*;
import com.google.mlkit.vision.text.latin.TextRecognizerOptions;
import org.json.*;
import java.util.*;
import java.util.regex.*;

/** Read-only scanner. Never sends gestures or deletes an item. */
final class InventoryMonitor {
 private final Context context;
 private final SharedPreferences prefs;
 private TextRecognizer recognizer;
 private boolean busy,closed;
 private long nextScan,nextReminder,lastFrame;
 private int lastMinutes;
 private boolean timerWasOn;
 private Set<String> previous=new HashSet<>(),logged=new HashSet<>();
 private String previousRows="";
 private static final Pattern MESSAGE=Pattern.compile("^You discarded\\s*<([^<>]+)>[.!]?$",Pattern.CASE_INSENSITIVE);
 private static final Pattern QUANTITY=Pattern.compile("^[0-9]{1,2}$");
 InventoryMonitor(Context c){context=c;prefs=InventoryRules.prefs(c);status("Ready · read-only inventory scanner");}
 private void status(String s){if(!s.equals(prefs.getString("status","")))prefs.edit().putString("status",s).apply();}
 void tick(Bitmap frame,long frameTime,boolean gameVisible,int mode){
  if(closed)return;long now=SystemClock.elapsedRealtime();boolean timer=prefs.getBoolean("timer",false);int minutes=Math.max(1,Math.min(120,prefs.getInt("minutes",15)));
  if(timer&&(!timerWasOn||minutes!=lastMinutes)){nextReminder=now+minutes*60000L;}timerWasOn=timer;lastMinutes=minutes;
  if(timer&&gameVisible&&now>=nextReminder){nextReminder=now+minutes*60000L;Toast.makeText(context,"Inventory cleanup reminder · review your collectibles",Toast.LENGTH_LONG).show();}
  if(timer){long remaining=Math.max(0,(nextReminder-now+999)/1000);String time=String.format(Locale.ROOT,"%d:%02d",remaining/60,remaining%60);if(!time.equals(prefs.getString("countdown","")))prefs.edit().putString("countdown",time).apply();}
  else if(!prefs.getString("countdown","").isEmpty())prefs.edit().remove("countdown").apply();
  if(!prefs.getBoolean("tracking",false)){previous.clear();logged.clear();previousRows="";status("Tracking off");return;}
  if(!gameVisible||frame==null||now-frameTime>1500||frame.getWidth()<=frame.getHeight()){return;}
  if(busy||now<nextScan||frameTime==lastFrame)return;
  nextScan=now+(mode==PerformanceSettings.SAVER?4000:mode==PerformanceSettings.HIGH?1800:2500);lastFrame=frameTime;
  if(recognizer==null)recognizer=TextRecognition.getClient(TextRecognizerOptions.DEFAULT_OPTIONS);
  int w=Math.min(1800,frame.getWidth()),h=Math.max(1,Math.round(frame.getHeight()*w/(float)frame.getWidth()));Bitmap image=Bitmap.createScaledBitmap(frame,w,h,true);
  busy=true;
  recognizer.process(InputImage.fromBitmap(image,0)).addOnSuccessListener(result->{if(!closed&&prefs.getBoolean("tracking",false))parse(result,w,h);}).addOnFailureListener(e->{if(!closed)status("Text recognition failed · "+e.getClass().getSimpleName());}).addOnCompleteListener(task->{busy=false;if(image!=frame)image.recycle();});
 }
 private void parse(Text result,int w,int h){
  ArrayList<Text.Line> lines=new ArrayList<>();for(Text.TextBlock b:result.getTextBlocks())lines.addAll(b.getLines());
  Set<String> current=new HashSet<>();boolean collectibles=false,items=false,discard=false,lock=false;
  for(Text.Line l:lines){Rect r=l.getBoundingBox();if(r==null)continue;String t=l.getText().trim();
   if(r.centerY()>h*.78f&&r.centerX()>w*.22f&&r.centerX()<w*.80f){Matcher m=MESSAGE.matcher(t);if(m.matches()&&InventoryRules.valid(m.group(1)))current.add(InventoryRules.clean(m.group(1)));}
   if(r.centerY()<h*.25f&&t.equalsIgnoreCase("Collectibles"))collectibles=true;
   if(r.centerX()<w*.25f&&t.equalsIgnoreCase("Items"))items=true;
   if(r.centerX()>w*.65f&&t.equalsIgnoreCase("Discard"))discard=true;
   if(r.centerX()>w*.65f&&t.equalsIgnoreCase("Lock"))lock=true;
  }
  for(String name:current)if(previous.contains(name)&&!logged.contains(name)){InventoryRules.observe(prefs,name,"Observed chat message (OCR)");logged.add(name);}
  logged.retainAll(current);previous=current;
  if(collectibles&&items&&discard&&lock){
   ArrayList<Text.Element> elements=new ArrayList<>();for(Text.Line l:lines)for(Text.Element e:l.getElements()){Rect r=e.getBoundingBox();if(r!=null&&r.centerX()>w*.25f&&r.centerX()<w*.68f&&r.centerY()>h*.23f&&r.centerY()<h*.76f)elements.add(e);}
   JSONArray rows=new JSONArray();
   ArrayList<Text.Element> nums=new ArrayList<>();for(Text.Element e:elements){Rect r=e.getBoundingBox();if(r.centerX()>w*.60f&&QUANTITY.matcher(e.getText()).matches()){int n=Integer.parseInt(e.getText());if(n>=1&&n<=99)nums.add(e);}}
   nums.sort(Comparator.comparingInt(e->e.getBoundingBox().centerY()));
   for(Text.Element n:nums){Rect nr=n.getBoundingBox();ArrayList<Text.Element> words=new ArrayList<>();for(Text.Element e:elements){Rect r=e.getBoundingBox();if(r.right<w*.60f&&Math.abs(r.centerY()-nr.centerY())<Math.max(nr.height(),r.height())*.55f)words.add(e);}words.sort(Comparator.comparingInt(e->e.getBoundingBox().left));StringBuilder name=new StringBuilder();for(Text.Element e:words){if(name.length()>0)name.append(' ');name.append(e.getText());}String item=InventoryRules.clean(name.toString());if(InventoryRules.valid(item)&&item.matches(".*[A-Za-z].*"))try{rows.put(new JSONObject().put("name",item).put("quantity",Integer.parseInt(n.getText())));}catch(JSONException ignored){}}
   String encoded=rows.toString();if(encoded.equals(previousRows)&&!encoded.equals(prefs.getString("visible","[]")))prefs.edit().putString("visible",encoded).apply();previousRows=encoded;
   status("Collectibles visible · "+rows.length()+" candidate stacks · review OCR names");
  }else{previousRows="";status("Tracking chat · open Collectibles for stack preview");}
 }
 void close(){closed=true;if(recognizer!=null)recognizer.close();prefs.edit().remove("countdown").putString("status","Session stopped · saved history retained").apply();}
}
