package com.iruna.assistant;

import android.content.Context;
import android.content.SharedPreferences;
import android.content.res.ColorStateList;
import android.graphics.Typeface;
import android.view.View;
import android.widget.*;

/** Local performance preferences. Capture cadence is independent of battle timings. */
final class PerformanceSettings extends LinearLayout {
 static final int SAVER=0,BALANCED=1,HIGH=2;
 private static final String PREFS="performance",KEY="mode";
 private static final String[] NAMES={"Battery Saver","Balanced","High Performance"};
 private final SharedPreferences prefs;
 private final RadioGroup group;
 private final RadioButton[] options=new RadioButton[3];
 private final TextView detail;
 private boolean syncing;
 private final SharedPreferences.OnSharedPreferenceChangeListener listener=(p,key)->{if(KEY.equals(key)||key==null)sync();};
 static SharedPreferences preferences(Context c){return c.getSharedPreferences(PREFS,Context.MODE_PRIVATE);}
 static int mode(SharedPreferences p){int n=p.getInt(KEY,BALANCED);return n>=SAVER&&n<=HIGH?n:BALANCED;}
 static String name(int n){return NAMES[Math.max(SAVER,Math.min(HIGH,n))];}
 static int interval(int mode,boolean healing,boolean active,boolean scanning){
  if(scanning)return mode==HIGH?200:350;
  if(healing)return mode==HIGH?200:350;
  if(active)return mode==SAVER?600:mode==HIGH?200:350;
  return mode==SAVER?1000:mode==HIGH?400:700;
 }
 static int buffInterval(int mode){return mode==SAVER?2500:mode==HIGH?1000:1500;}
 PerformanceSettings(Context c){
  super(c);prefs=preferences(c);setOrientation(VERTICAL);
  TextView intro=new TextView(c);intro.setText("Choose how often the assistant processes screen images. Changes take effect during a session.");intro.setTextSize(13);intro.setTextColor(EmeraldUi.MUTED);intro.setPadding(0,dp(5),0,dp(9));addView(intro);
  group=new RadioGroup(c);group.setOrientation(VERTICAL);addView(group,new LayoutParams(-1,-2));
  for(int i=0;i<3;i++){
   RadioButton b=new RadioButton(c);b.setId(View.generateViewId());b.setText(NAMES[i]);b.setTextSize(15);b.setTextColor(EmeraldUi.TEXT);b.setTypeface(Typeface.create("sans-serif-medium",Typeface.NORMAL));b.setButtonTintList(new ColorStateList(new int[][]{new int[]{android.R.attr.state_checked},new int[]{}},new int[]{EmeraldUi.ACCENT,0xff789689}));b.setMinHeight(dp(46));b.setPadding(dp(8),0,dp(6),0);b.setBackground(EmeraldUi.capsule(c,false));
   RadioGroup.LayoutParams lp=new RadioGroup.LayoutParams(-1,-2);lp.bottomMargin=dp(6);group.addView(b,lp);options[i]=b;
  }
  detail=new TextView(c);detail.setTextColor(EmeraldUi.MUTED);detail.setTextSize(12);detail.setPadding(dp(6),dp(6),dp(6),dp(4));addView(detail);
  group.setOnCheckedChangeListener((g,id)->{if(syncing)return;for(int i=0;i<3;i++)if(options[i].getId()==id){prefs.edit().putInt(KEY,i).apply();sync();break;}});
  sync();
 }
 private int dp(int n){return EmeraldUi.dp(getContext(),n);}
 private void sync(){
  int n=mode(prefs);syncing=true;group.check(options[n].getId());
  for(int i=0;i<3;i++)options[i].setBackground(EmeraldUi.capsule(getContext(),i==n));
  detail.setText((n==SAVER?"Reduces image processing when idle. Healing keeps the normal scan rate.":n==HIGH?"Faster HUD refresh; may increase battery use and heat.":"Recommended balance of responsiveness and battery use.")+"\nIdle "+interval(n,false,false,false)+" ms · Active "+interval(n,false,true,false)+" ms · Healing "+interval(n,true,true,false)+" ms\nAttack intervals, buff timers and heal thresholds are unchanged.");
  syncing=false;
 }
 @Override protected void onAttachedToWindow(){super.onAttachedToWindow();prefs.registerOnSharedPreferenceChangeListener(listener);sync();}
 @Override protected void onDetachedFromWindow(){prefs.unregisterOnSharedPreferenceChangeListener(listener);super.onDetachedFromWindow();}
}
