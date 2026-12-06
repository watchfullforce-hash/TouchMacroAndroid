package com.iruna.assistant;
import android.content.*;
import android.graphics.Typeface;
import android.view.*;
import android.widget.*;
import org.json.JSONObject;
import java.util.*;

final class InventoryPanel extends LinearLayout {
 private final SharedPreferences prefs;
 private final TextView status;
 private final Switch tracking,timer;
 private final Spinner interval;
 private final LinearLayout items;
 private final boolean editable;
 private boolean syncing=false;
 private int tab=0;
 private final int[] intervals={1,5,10,15,20,30,45,60,120};
 private final SharedPreferences.OnSharedPreferenceChangeListener listener=(p,k)->{if("status".equals(k)||"countdown".equals(k))refreshStatus();else refresh();};
 InventoryPanel(Context c,boolean editable){
  super(c);this.editable=editable;prefs=InventoryRules.prefs(c);setOrientation(VERTICAL);
  addView(label("Inventory cleanup · review mode",EmeraldUi.TEXT,16,true));
  addView(label("Discard history and item rules. This version never taps Discard automatically.",EmeraldUi.MUTED,12,false));
  tracking=new Switch(c);tracking.setText("Track discard messages");tracking.setTextColor(EmeraldUi.TEXT);addView(tracking);
  timer=new Switch(c);timer.setText("Timed cleanup reminder");timer.setTextColor(EmeraldUi.TEXT);addView(timer);
  interval=new Spinner(c);ArrayList<String> choices=new ArrayList<>();for(int n:intervals)choices.add("Every "+n+" minutes");interval.setAdapter(new ArrayAdapter<String>(c,android.R.layout.simple_spinner_dropdown_item,choices));addView(interval,new LayoutParams(-1,dp(48)));
  status=label("",EmeraldUi.ACCENT,12,false);addView(status);
  if(editable){
   EditText name=new EditText(c);name.setSingleLine(true);name.setHint("Exact item name");name.setTextColor(EmeraldUi.TEXT);name.setHintTextColor(EmeraldUi.MUTED);addView(name);
   LinearLayout buttons=new LinearLayout(c);addView(buttons);
   Button keep=button("Always keep",()->{String n=name.getText().toString();if(!InventoryRules.valid(n)){name.setError("Enter an item name");return;}InventoryRules.rule(prefs,n,"keep");name.setText("");});
   Button discard=button("Approve discard",()->{String n=name.getText().toString();if(!InventoryRules.valid(n)){name.setError("Enter an item name");return;}InventoryRules.rule(prefs,n,"discard");name.setText("");});
   buttons.addView(keep,new LayoutParams(0,-2,1));buttons.addView(discard,new LayoutParams(0,-2,1));
   EditText quantity=new EditText(c);quantity.setSingleLine(true);quantity.setInputType(android.text.InputType.TYPE_CLASS_NUMBER);quantity.setHint("Discarded stack quantity (optional)");quantity.setTextColor(EmeraldUi.TEXT);quantity.setHintTextColor(EmeraldUi.MUTED);addView(quantity);addView(button("Record a manual discard",()->{String n=name.getText().toString();if(!InventoryRules.valid(n)){name.setError("Enter the discarded item name");return;}int q=0;String value=quantity.getText().toString().trim();if(!value.isEmpty()){try{q=Integer.parseInt(value);}catch(Exception ignored){}if(q<1||q>99){quantity.setError("Enter 1–99 per stack");return;}}InventoryRules.observe(prefs,n,"Manually reported",q);name.setText("");quantity.setText("");}));
  }else addView(label("Add item names from the main app's Settings. Existing rules can also be changed below.",EmeraldUi.MUTED,12,false));
  LinearLayout tabs=new LinearLayout(c);addView(tabs);
  String[] labels={"Visible","History","Keep","Discard"};
  for(int i=0;i<4;i++){final int n=i;tabs.addView(button(labels[i],()->{tab=n;refreshItems();}),new LayoutParams(0,-2,1));}
  items=new LinearLayout(c);items.setOrientation(VERTICAL);addView(items);
  tracking.setOnCheckedChangeListener((v,on)->{if(!syncing)prefs.edit().putBoolean("tracking",on).apply();});
  timer.setOnCheckedChangeListener((v,on)->{if(!syncing)prefs.edit().putBoolean("timer",on).apply();});
  interval.setOnItemSelectedListener(new android.widget.AdapterView.OnItemSelectedListener(){public void onNothingSelected(AdapterView<?> p){}public void onItemSelected(AdapterView<?> p,View v,int position,long id){if(!syncing&&prefs.getInt("minutes",15)!=intervals[position])prefs.edit().putInt("minutes",intervals[position]).apply();}});
  refresh();
 }
 private int dp(int n){return EmeraldUi.dp(getContext(),n);}
 private TextView label(String s,int color,int size,boolean bold){TextView t=new TextView(getContext());t.setText(s);t.setTextColor(color);t.setTextSize(size);t.setPadding(dp(4),dp(5),dp(4),dp(5));if(bold)t.setTypeface(Typeface.DEFAULT_BOLD);return t;}
 private Button button(String s,Runnable r){Button b=new Button(getContext());b.setText(s);b.setAllCaps(false);b.setTextSize(12);b.setTextColor(EmeraldUi.TEXT);b.setBackground(EmeraldUi.capsule(getContext(),false));b.setOnClickListener(v->r.run());return b;}
 private void refreshStatus(){String time=prefs.getString("countdown","");status.setText(prefs.getString("status","Start a session to track discard messages.")+(time.isEmpty()?"":"\nNext reminder: "+time));}
 private void refresh(){syncing=true;tracking.setChecked(prefs.getBoolean("tracking",false));timer.setChecked(prefs.getBoolean("timer",false));int m=prefs.getInt("minutes",15);int index=3;for(int i=0;i<intervals.length;i++)if(intervals[i]==m)index=i;interval.setSelection(index);syncing=false;refreshStatus();refreshItems();}
 private void refreshItems(){
  items.removeAllViews();String kind=tab==1?"history":"rules";int shown=0;ArrayList<JSONObject> entries=new ArrayList<>();if(tab==0){try{org.json.JSONArray a=new org.json.JSONArray(prefs.getString("visible","[]"));for(int i=0;i<a.length();i++){JSONObject item=a.optJSONObject(i);if(item!=null)entries.add(item);}}catch(Exception ignored){}}else entries=InventoryRules.entries(prefs,kind);
  for(JSONObject entry:entries){
   String name=entry.optString("name");String rule=InventoryRules.ruleFor(prefs,name);
   if(tab==2&&!rule.equals("keep")||tab==3&&!rule.equals("discard"))continue;
   if(shown++>=100){items.addView(label("Showing the first 100 entries.",EmeraldUi.MUTED,11,false));break;}
   LinearLayout card=new LinearLayout(getContext());card.setOrientation(VERTICAL);card.setPadding(dp(8),dp(4),dp(8),dp(6));card.setBackground(EmeraldUi.glass(getContext(),0xff071c13,0xff286348,14));LayoutParams lp=new LayoutParams(-1,-2);lp.topMargin=dp(6);items.addView(card,lp);
   card.addView(label(name,EmeraldUi.TEXT,15,true));
   String info=rule.equals("keep")?"Protected":rule.equals("discard")?"Approved for future discard":"Review / untouched";
   if(tab==0)info+=" · observed stack: "+entry.optInt("quantity")+" (last scan)";if(tab==1)info+=" · "+entry.optString("source")+"\nLast recorded "+java.text.DateFormat.getDateTimeInstance().format(new Date(entry.optLong("last")))+(entry.optInt("lastQuantity")>0?" · stack "+entry.optInt("lastQuantity"):" · quantity unknown")+(entry.optLong("reportedQuantity")>0?"\nManually reported total: "+entry.optLong("reportedQuantity"):"");
   card.addView(label(info,EmeraldUi.MUTED,11,false));
   LinearLayout actions=new LinearLayout(getContext());card.addView(actions);
   actions.addView(button("Keep",()->InventoryRules.rule(prefs,name,"keep")),new LayoutParams(0,-2,1));
   actions.addView(button("Discard",()->InventoryRules.rule(prefs,name,"discard")),new LayoutParams(0,-2,1));
   actions.addView(button("Review",()->InventoryRules.rule(prefs,name,"review")),new LayoutParams(0,-2,1));
  }
  if(shown==0)items.addView(label(tab==0?"No collectible stacks read yet. Enable tracking, close the overlay, and open Collectibles.":tab==1?"No discard messages recorded yet.": "No items in this list.",EmeraldUi.MUTED,12,false));
 }
 @Override protected void onAttachedToWindow(){super.onAttachedToWindow();prefs.registerOnSharedPreferenceChangeListener(listener);refresh();}
 @Override protected void onDetachedFromWindow(){prefs.unregisterOnSharedPreferenceChangeListener(listener);super.onDetachedFromWindow();}
}
