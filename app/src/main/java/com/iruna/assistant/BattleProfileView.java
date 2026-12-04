package com.iruna.assistant;
import android.content.*;
import android.graphics.Typeface;
import android.graphics.Bitmap;
import android.graphics.drawable.GradientDrawable;
import android.view.View;
import android.widget.*;
final class BattleProfileView extends LinearLayout {
 private final SharedPreferences prefs;
 private final Runnable[] assign;
 private final WikiCatalog wiki;
 private final Capture capture;
 private final LinearLayout slots;
 private String job;
 private final TextView[] states=new TextView[5];private final ImageView[] previews=new ImageView[5];private final Button[] confirms=new Button[5];
 private final int green=0xff39ff88, fg=0xffe5f4eb, muted=0xffa3b7ab;
 BattleProfileView(Context c,Runnable[] actions){
 super(c);assign=actions;capture=(Capture)c;wiki=new WikiCatalog(c);prefs=c.getSharedPreferences("smart_battle_profile",0);job=prefs.getString("class","Adventurer");setOrientation(VERTICAL);setPadding(dp(10),dp(10),dp(10),dp(10));setBackground(bg(0xff0b100e,0xff365442));
 TextView heading=label("SMART BATTLE  /  PROFILE",green,18);heading.setTypeface(Typeface.DEFAULT_BOLD);addView(heading);
 addView(label("1. Pick class   2. Pick skills   3. Scan all",muted,12));
 addView(label(wiki.summary(),muted,12));addView(label("CHARACTER CLASS",muted,12));
 slots=new LinearLayout(c);slots.setOrientation(VERTICAL);
 picker(this,job,SkillCatalog.CLASSES,s->{if(!job.equals(s)){for(int i=0;i<5;i++)capture.clearProfileShortcut(i);job=s;prefs.edit().putString("class",job).apply();render();}});
 Button scanAll=button("SCAN ALL SELECTED SKILLS");addView(scanAll);scanAll.setOnClickListener(v->{Bitmap[] icons=new Bitmap[5];boolean found=false;for(int i=0;i<5;i++){String skill=prefs.getString(job+":"+i,"Not selected");icons[i]=wiki.icon(job,skill);confirms[i].setVisibility(GONE);confirms[i].setOnClickListener(null);previews[i].setVisibility(GONE);states[i].setText(icons[i]!=null?"Ready to scan":skill.equals("Not selected")?"Not selected":"No reference icon; assign manually.");found|=icons[i]!=null;}if(found)capture.scanSlots(icons,states.clone(),previews.clone(),confirms.clone());else Toast.makeText(getContext(),"No selected skills have reference images",Toast.LENGTH_LONG).show();});addView(slots);render();
 }
 interface Choice{void selected(String s);}
 private int dp(int n){return Math.round(n*getResources().getDisplayMetrics().density);}
 private GradientDrawable bg(int color,int edge){GradientDrawable d=new GradientDrawable();d.setColor(color);d.setCornerRadius(dp(10));d.setStroke(dp(1),edge);return d;}
 private TextView label(String s,int color,int size){TextView t=new TextView(getContext());t.setText(s);t.setTextColor(color);t.setTextSize(size);t.setPadding(dp(6),dp(5),dp(6),dp(5));return t;}
 private Button button(String s){Button b=new Button(getContext());b.setText(s);b.setAllCaps(false);b.setTextColor(fg);b.setTextSize(13);b.setMinHeight(dp(44));b.setBackground(bg(0xff19251e,0xff365442));LinearLayout.LayoutParams p=new LinearLayout.LayoutParams(-1,-2);p.setMargins(0,dp(4),0,dp(4));b.setLayoutParams(p);return b;}
 private void picker(LinearLayout parent,String current,String[] options,Choice cb){
 Button trigger=button(current+"  ▾");parent.addView(trigger);LinearLayout choices=new LinearLayout(getContext());choices.setOrientation(VERTICAL);choices.setVisibility(GONE);parent.addView(choices);trigger.setOnClickListener(v->{if(choices.getVisibility()==VISIBLE){choices.setVisibility(GONE);return;}choices.removeAllViews();for(String s:options){Button b=button(s);choices.addView(b);b.setOnClickListener(w->{trigger.setText(s+"  ▾");choices.setVisibility(GONE);cb.selected(s);});}choices.setVisibility(VISIBLE);});
 }
 private void render(){
 slots.removeAllViews();String[] names={"Attack","Buff 1","Buff 2","Buff 3","Heal · Highest priority"};int[] colors={0xffff9999,0xffc4a5ff,0xffc4a5ff,0xffc4a5ff,green};
 for(int i=0;i<5;i++){final int index=i;final String key=job+":"+i;LinearLayout card=new LinearLayout(getContext());card.setOrientation(VERTICAL);card.setPadding(dp(9),dp(6),dp(9),dp(6));card.setBackground(bg(0xff151e19,0xff293b31));LinearLayout.LayoutParams lp=new LinearLayout.LayoutParams(-1,-2);lp.topMargin=dp(8);slots.addView(card,lp);TextView title=label(names[i],colors[i],15);title.setTypeface(Typeface.DEFAULT_BOLD);card.addView(title);
 String value=prefs.getString(key,"Not selected");TextView state=label("Choose a skill, then find its icon.",muted,12);
 ImageView preview=new ImageView(getContext());preview.setAdjustViewBounds(true);preview.setScaleType(ImageView.ScaleType.FIT_CENTER);preview.setVisibility(GONE);
 Button confirm=button("Confirm match and save shortcut");confirm.setVisibility(GONE);states[i]=state;previews[i]=preview;confirms[i]=confirm;
 ImageView reference=new ImageView(getContext());reference.setScaleType(ImageView.ScaleType.FIT_CENTER);Bitmap ref=wiki.icon(job,value);reference.setImageBitmap(ref);reference.setVisibility(ref==null?GONE:VISIBLE);card.addView(reference,new LinearLayout.LayoutParams(-1,dp(52)));
 picker(card,value,wiki.options(job,i==0?0:i==4?2:1),s->{if(!prefs.getString(key,"Not selected").equals(s))capture.clearProfileShortcut(index);prefs.edit().putString(key,s).apply();Bitmap b=wiki.icon(job,s);reference.setImageBitmap(b);reference.setVisibility(b==null?GONE:VISIBLE);confirm.setVisibility(GONE);confirm.setOnClickListener(null);preview.setVisibility(GONE);state.setText("Selection saved. Find or assign shortcut before enabling.");});
 Button scan=button("Scan again");card.addView(state);card.addView(preview,new LinearLayout.LayoutParams(-1,dp(155)));card.addView(confirm);
 scan.setOnClickListener(v->{String skill=prefs.getString(key,"Not selected");confirm.setVisibility(GONE);preview.setVisibility(GONE);Bitmap icon=wiki.icon(job,skill);if(icon==null){state.setText("No reference icon available. Use manual shortcut assignment.");return;}capture.scanSlot(index,icon,state,preview,confirm);});
 LinearLayout extras=new LinearLayout(getContext());extras.setOrientation(VERTICAL);extras.setVisibility(GONE);Button more=button("More options ▾");card.addView(more);card.addView(extras);more.setOnClickListener(v->{boolean show=extras.getVisibility()!=VISIBLE;extras.setVisibility(show?VISIBLE:GONE);more.setText(show?"More options ▴":"More options ▾");});extras.addView(scan);Button link=button("Assign shortcut manually");extras.addView(link);link.setOnClickListener(v->{confirm.setVisibility(GONE);v.setEnabled(false);try{assign[index].run();}finally{v.setEnabled(true);}});
 }
 addFooter();
 }
 private void addFooter(){slots.addView(label("Confirm the matched shortcuts, then enable actions on the Battle tab. Changing class or skill clears the affected assignments. Reference data: irunawiki.com.",muted,11));}
}
