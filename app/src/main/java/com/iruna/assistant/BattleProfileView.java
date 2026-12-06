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
 private final LinearLayout slots,classArea,inventoryArea; private TextView inventoryStatus;
 private final String[] roleNames={"Attack","Buff 1","Buff 2","Buff 3","Heal"}; private final java.util.ArrayList<Runnable> inventoryRefresh=new java.util.ArrayList<>(); private LinearLayout openRoleMenu; private int profile; private EditText searchField; private TextView setupStatus; private Button saveMatches; private boolean reviewRequested=false;
 private String job;
 private LinearLayout openChoices; private Button openTrigger; private String openTitle;
 private final TextView[] states=new TextView[5];private final ImageView[] previews=new ImageView[5];private final Button[] confirms=new Button[5];
 private final int green=0xff39ff88, fg=0xffe5f4eb, muted=0xffa3b7ab;
 BattleProfileView(Context c,Runnable[] actions){
 super(c);assign=actions;capture=(Capture)c;wiki=new WikiCatalog(c);prefs=c.getSharedPreferences("smart_battle_profile",0);job=prefs.getString("class","Adventurer");setOrientation(VERTICAL);setPadding(dp(4),dp(4),dp(4),dp(4));setBackground(bg(0xff0b100e,0xff0b100e));
 TextView heading=label("Shortcut studio",fg,22);heading.setTypeface(Typeface.DEFAULT_BOLD);addView(heading);
 addView(label("Shortcuts are scanned automatically when the game opens. Choose your class only if you want skill-name suggestions.",muted,12));
 profile=prefs.getInt("profile",0);if(profile<0||profile>2)profile=0;
 LinearLayout profiles=new LinearLayout(c);profiles.setOrientation(HORIZONTAL);addView(profiles);profiles.setVisibility(GONE);Button[] buttons=new Button[3];
 for(int i=0;i<3;i++){final int p=i;Button b=button("Profile "+(i+1));buttons[i]=b;profiles.addView(b,new LinearLayout.LayoutParams(0,-2,1));b.setTextColor(i==profile?green:fg);b.setOnClickListener(v->{if(p==profile)return;saveProfile();closeChoices();for(int k=0;k<5;k++)capture.clearProfileShortcut(k);profile=p;job=prefs.getString("saved:"+p+":class","Adventurer");SharedPreferences.Editor ed=prefs.edit().putInt("profile",p).putString("class",job);for(int k=0;k<5;k++)ed.putString(job+":"+k,prefs.getString("saved:"+p+":"+k,"Not selected"));ed.apply();for(int k=0;k<3;k++)buttons[k].setTextColor(k==profile?green:fg);renderClass();render();});}
 addView(label("CHARACTER CLASS · OPTIONAL",muted,12));
 slots=new LinearLayout(c);slots.setOrientation(VERTICAL);
 classArea=new LinearLayout(c);classArea.setOrientation(VERTICAL);addView(classArea);renderClass();
 Button inventoryScan=button("⌖  Refresh detected shortcuts");inventoryScan.setTextColor(0xff071c12);inventoryScan.setBackground(bg(green,green));addView(inventoryScan);inventoryStatus=label("Waiting for the automatic game scan",muted,12);addView(inventoryStatus);inventoryArea=new LinearLayout(c);inventoryArea.setOrientation(VERTICAL);addView(inventoryArea);inventoryScan.setOnClickListener(v->scanInventory());
 Button manual=button("Manual skill setup ▾");addView(manual);LinearLayout manualArea=new LinearLayout(c);manualArea.setOrientation(VERTICAL);manualArea.setVisibility(GONE);addView(manualArea);manual.setOnClickListener(v->{boolean show=manualArea.getVisibility()!=VISIBLE;manualArea.setVisibility(show?VISIBLE:GONE);manual.setText(show?"Manual skill setup ▴":"Manual skill setup ▾");});
 setupStatus=label("Select skills to begin",muted,12);manualArea.addView(setupStatus);
 Button scanAll=button("Scan selected skills");scanAll.setTextColor(green);manualArea.addView(scanAll);scanAll.setOnClickListener(v->scanSelected());
 saveMatches=button("Save reviewed matches");saveMatches.setVisibility(GONE);manualArea.addView(saveMatches);saveMatches.setOnClickListener(v->{int count=0;for(Button b:confirms)if(b!=null&&b.getVisibility()==VISIBLE&&b.hasOnClickListeners()){b.performClick();count++;}reviewRequested=false;refreshSetup();if(count>0)Toast.makeText(getContext(),"Review saved shortcut status below",Toast.LENGTH_SHORT).show();});
 manualArea.addView(slots);render();
 }
 void refreshSetup(){if(setupStatus==null)return;int selected=0,ready=0,review=0;for(int i=0;i<5;i++){if(!prefs.getString(job+":"+i,"Not selected").equals("Not selected")){selected++;if(capture.shortcutAssigned(i))ready++;}if(confirms[i]!=null&&confirms[i].getVisibility()==VISIBLE)review++;}
 String msg=selected==0?"1. Choose your skills below":review>0?"3. Review "+review+" outlined match"+(review==1?"":"es")+" below, then save":ready==selected?"Setup ready · "+ready+"/"+selected+" selected shortcuts saved":"2. "+ready+"/"+selected+" selected shortcuts saved";
 if(!msg.contentEquals(setupStatus.getText()))setupStatus.setText(msg);
 saveMatches.setVisibility(review>0&&reviewRequested?VISIBLE:GONE);}
 void autoScan(){scanInventory();}
 private void scanInventory(){
 closeChoices();closeRoleMenu();inventoryRefresh.clear();inventoryArea.removeAllViews();inventoryStatus.setText("Scanning visible shortcut icons…");final String scanJob=job;final int scanProfile=profile;
 java.util.LinkedHashMap<String,Bitmap> refs=new java.util.LinkedHashMap<>();for(String skill:wiki.skills(job).keySet()){Bitmap b=referenceIcon(skill);if(b!=null)refs.put(skill,b);}
 capture.scanInventory(refs,(results,message)->{for(Bitmap b:refs.values())if(b!=null&&!b.isRecycled())b.recycle();if(!scanJob.equals(job)||profile!=scanProfile)return;
 inventoryArea.removeAllViews();if(results==null){inventoryStatus.setText(message);return;}
 int suggested=0;for(IconLocator.VisibleSkill r:results)if(r.suggested())suggested++;
 inventoryStatus.setText(results.size()+" visible slots · "+suggested+" suggested matches\nTap a shortcut to assign its role.");
 if(results.isEmpty()){inventoryArea.addView(label("No supported shortcut grid detected. Open the shortcut page and retry.",muted,12));return;}
 LinearLayout grid=new LinearLayout(getContext());grid.setOrientation(VERTICAL);inventoryArea.addView(grid);
 LinearLayout detailArea=new LinearLayout(getContext());detailArea.setOrientation(VERTICAL);inventoryArea.addView(detailArea);
 TextView selectedHint=label("Select a captured icon to configure its role",muted,12);detailArea.addView(selectedHint);
 final LinearLayout[] gridRow={null};int position=0;
 for(IconLocator.VisibleSkill r:results){
 if(position++%3==0){gridRow[0]=new LinearLayout(getContext());gridRow[0].setOrientation(HORIZONTAL);grid.addView(gridRow[0]);}
 LinearLayout tile=new LinearLayout(getContext());tile.setOrientation(VERTICAL);tile.setGravity(android.view.Gravity.CENTER);tile.setPadding(dp(3),dp(9),dp(3),dp(8));tile.setBackground(bg(0xff161f1a,0xff293b31));LinearLayout.LayoutParams tp=new LinearLayout.LayoutParams(0,-2,1);tp.setMargins(dp(3),dp(3),dp(3),dp(3));gridRow[0].addView(tile,tp);
 ImageView tileIcon=new ImageView(getContext());tileIcon.setImageBitmap(r.image);tileIcon.setScaleType(ImageView.ScaleType.FIT_CENTER);tile.addView(tileIcon,new LayoutParams(dp(44),dp(44)));
 TextView tileName=label("Slot "+r.number,fg,11);tileName.setGravity(android.view.Gravity.CENTER);tile.addView(tileName);
 TextView tileRole=label("Unassigned",muted,10);tileRole.setSingleLine(true);tileRole.setGravity(android.view.Gravity.CENTER);tile.addView(tileRole);
 LinearLayout card=new LinearLayout(getContext());card.setOrientation(VERTICAL);card.setPadding(dp(8),dp(6),dp(8),dp(6));card.setBackground(bg(0xff151e19,0xff293b31));LayoutParams lp=new LayoutParams(-1,-2);lp.topMargin=dp(6);detailArea.addView(card,lp);card.setVisibility(GONE);
 LinearLayout line=new LinearLayout(getContext());line.setOrientation(HORIZONTAL);line.setGravity(android.view.Gravity.CENTER_VERTICAL);card.addView(line);ImageView icon=new ImageView(getContext());icon.setImageBitmap(r.image);line.addView(icon,new LayoutParams(dp(44),dp(44)));LinearLayout info=new LinearLayout(getContext());info.setOrientation(VERTICAL);line.addView(info,new LayoutParams(0,-2,1));
 TextView identity=label("Slot "+r.number+" · "+(r.suggested()?r.name:"Unidentified"),r.suggested()?green:0xffffcf72,14);info.addView(identity);
 if(!r.name.isEmpty())info.addView(label((r.suggested()?"Suggested · ":"Closest candidate: "+r.name+" · ")+Math.round(r.score)+" similarity",muted,11));
 if(!r.suggested()&&!r.alternative.isEmpty())info.addView(label("Alternative: "+r.alternative,muted,11));
 final String[] chosenName={r.suggested()?r.name:"Unidentified"};
 TextView assignedRole=label("",green,13);info.addView(assignedRole);
 LinearLayout menu=new LinearLayout(getContext());menu.setOrientation(VERTICAL);menu.setVisibility(GONE);card.addView(menu);
 Button roleButton=button("Assign role ▾");card.addView(roleButton);
 Runnable open=()->{closeChoices();closeRoleMenu();for(int j=0;j<detailArea.getChildCount();j++)detailArea.getChildAt(j).setVisibility(GONE);card.setVisibility(VISIBLE);openRoleMenu=menu;menu.setVisibility(VISIBLE);card.requestFocus();card.post(()->card.requestRectangleOnScreen(new android.graphics.Rect(0,0,card.getWidth(),Math.min(card.getHeight(),dp(180))),false));};
 tile.setOnClickListener(v->open.run());tile.setContentDescription("Configure shortcut "+r.number);
 roleButton.setOnClickListener(v->open.run());line.setOnClickListener(v->open.run());line.setClickable(true);
 TextView feedback=label("",muted,12);menu.addView(feedback);
 Button[] roleButtons=new Button[5];LinearLayout roleRow=null;
 for(int k=0;k<5;k++){final int role=k;if(k%2==0){roleRow=new LinearLayout(getContext());roleRow.setOrientation(HORIZONTAL);menu.addView(roleRow);}Button action=button(roleNames[k]);roleButtons[k]=action;LinearLayout.LayoutParams rp=new LinearLayout.LayoutParams(0,-2,1);rp.setMargins(dp(3),dp(3),dp(3),dp(3));roleRow.addView(action,rp);
 action.setOnClickListener(v->{String result=capture.assignInventoryRole(r,role);if(!result.isEmpty()){feedback.setText(result);return;}
 String name=chosenName[0].equals("Unidentified")||chosenName[0].equals("Other shortcut")?"Shortcut "+r.number:chosenName[0];
 prefs.edit().putString(job+":"+role,name).apply();saveProfile();closeRoleMenu();renderManual();refreshInventoryRoles();Toast.makeText(getContext(),roleNames[role]+" saved · enable in Battle",Toast.LENGTH_SHORT).show();});}
 Button remove=button("Remove role");menu.addView(remove);remove.setOnClickListener(v->{int role=capture.roleAt(r);if(role<0)return;capture.clearProfileShortcut(role);prefs.edit().putString(job+":"+role,"Not selected").apply();saveProfile();closeRoleMenu();renderManual();refreshInventoryRoles();});
 java.util.LinkedHashSet<String> names=new java.util.LinkedHashSet<>();names.add("Unidentified");names.addAll(wiki.skills(job).keySet());names.add("Other shortcut");picker(menu,chosenName[0],names.toArray(new String[0]),name->{chosenName[0]=name;identity.setText("Slot "+r.number+" · "+name+" (reviewed)");identity.setTextColor(name.equals("Unidentified")?0xffffcf72:green);});
 inventoryRefresh.add(()->{int assigned=capture.roleAt(r);tileRole.setText(assigned<0?"Unassigned":roleNames[assigned]);tileRole.setTextColor(assigned<0?muted:green);tile.setBackground(bg(assigned<0?0xff161f1a:0xff193126,assigned<0?0xff293b31:green));assignedRole.setText(assigned<0?"Not assigned":roleNames[assigned]+" · Saved");assignedRole.setTextColor(assigned<0?muted:green);roleButton.setText(assigned<0?"Assign role":"Change role");remove.setVisibility(assigned<0?GONE:VISIBLE);
 for(int k=0;k<5;k++){roleButtons[k].setText(roleNames[k]+(assigned==k?" · Current":capture.shortcutAssigned(k)?" · Replace existing":""));roleButtons[k].setEnabled(assigned<0||assigned==k);}
 });
 }
 refreshInventoryRoles();
 inventoryArea.addView(label("Choose each role once. The assistant remembers the captured icon and tries to restore its position on future sessions. Review unmatched roles and enable them in Battle. Refresh after changing shortcut pages.",muted,11));
 });
 }
 private void closeRoleMenu(){if(openRoleMenu!=null){openRoleMenu.setVisibility(GONE);openRoleMenu=null;}}
 private void refreshInventoryRoles(){for(Runnable r:inventoryRefresh)r.run();}
 private Bitmap referenceIcon(String skill){Bitmap learned=capture.learnedIcon(job,skill);return learned!=null?learned:wiki.icon(job,skill);}
 private void scanSelected(){closeChoices();Bitmap[] icons=new Bitmap[5];boolean found=false;reviewRequested=true;for(int i=0;i<5;i++){String skill=prefs.getString(job+":"+i,"Not selected");icons[i]=referenceIcon(skill);confirms[i].setVisibility(GONE);confirms[i].setOnClickListener(null);previews[i].setVisibility(GONE);states[i].setText(icons[i]!=null?"Ready to scan":skill.equals("Not selected")?"Not selected":"No reference icon; use Teach from game.");found|=icons[i]!=null;}if(found)capture.scanSlots(icons,states.clone(),previews.clone(),confirms.clone());else Toast.makeText(getContext(),"Choose skills with reference icons, or use manual assignment",Toast.LENGTH_LONG).show();refreshSetup();}
 private void saveProfile(){SharedPreferences.Editor ed=prefs.edit().putString("saved:"+profile+":class",job);for(int i=0;i<5;i++)ed.putString("saved:"+profile+":"+i,prefs.getString(job+":"+i,"Not selected"));ed.apply();}
 private void renderClass(){classArea.removeAllViews();picker(classArea,job,SkillCatalog.CLASSES,s->{if(!job.equals(s)){for(int i=0;i<5;i++)capture.clearProfileShortcut(i);job=s;prefs.edit().putString("class",job).apply();saveProfile();render();capture.nextAutoScan=0;capture.layoutReady=false;}});}
 void closeSearch(){closeChoices();closeRoleMenu();}
 interface Choice{void selected(String s);}
 private int dp(int n){return Math.round(n*getResources().getDisplayMetrics().density);}
 private GradientDrawable bg(int color,int edge){GradientDrawable d=new GradientDrawable();d.setColor(color);d.setCornerRadius(dp(14));d.setStroke(dp(1),edge);return d;}
 private TextView label(String s,int color,int size){TextView t=new TextView(getContext());t.setText(s);t.setTextColor(color);t.setTextSize(size);t.setPadding(dp(4),dp(3),dp(4),dp(3));return t;}
 private Button button(String s){Button b=new Button(getContext());b.setText(s);b.setAllCaps(false);b.setTextColor(fg);b.setTextSize(12);b.setTypeface(Typeface.create("sans-serif-medium",Typeface.NORMAL));b.setMinHeight(dp(40));b.setMinimumHeight(dp(40));b.setPadding(dp(6),dp(6),dp(6),dp(6));b.setBackgroundTintList(null);b.setBackground(bg(0xff19251e,0xff2b3d32));LinearLayout.LayoutParams p=new LinearLayout.LayoutParams(-1,-2);p.setMargins(0,dp(4),0,dp(4));b.setLayoutParams(p);return b;}
 private void closeChoices(){if(searchField!=null){capture.endSearchInput(searchField);searchField=null;}if(openChoices!=null)openChoices.setVisibility(GONE);if(openTrigger!=null)openTrigger.setText(openTitle+"  ▾");openChoices=null;openTrigger=null;openTitle=null;}
 private void picker(LinearLayout parent,String current,String[] options,Choice cb){
 final String[] selected={current};final int[] page={0};final int size=6;
 Button trigger=button(current+"  ▾");parent.addView(trigger);LinearLayout choices=new LinearLayout(getContext());choices.setOrientation(VERTICAL);choices.setVisibility(GONE);parent.addView(choices);
 EditText query=new EditText(getContext());query.setSingleLine(true);query.setTextColor(fg);query.setHintTextColor(muted);query.setHint("Search by name");query.setTextSize(14);query.setFocusable(false);choices.addView(query);
 LinearLayout results=new LinearLayout(getContext());results.setOrientation(VERTICAL);choices.addView(results);
 Runnable draw=()->{results.removeAllViews();java.util.ArrayList<String> filtered=new java.util.ArrayList<>();String q=query.getText().toString().trim().toLowerCase(java.util.Locale.ROOT);for(String o:options)if(o.toLowerCase(java.util.Locale.ROOT).contains(q))filtered.add(o);
 int total=Math.max(1,(filtered.size()+size-1)/size);page[0]=Math.min(page[0],total-1);int from=page[0]*size,to=Math.min(filtered.size(),from+size);
 results.addView(label(filtered.isEmpty()?"No matches":(from+1)+"–"+to+" of "+filtered.size(),muted,11));
 for(int j=from;j<to;j++){final String value=filtered.get(j);Button b=button((value.equals(selected[0])?"✓  ":"")+value);if(value.equals(selected[0]))b.setTextColor(green);results.addView(b);b.setOnClickListener(w->{selected[0]=value;openTitle=value;closeChoices();trigger.setText(value+"  ▾");cb.selected(value);});}
 if(total>1){LinearLayout nav=new LinearLayout(getContext());nav.setOrientation(HORIZONTAL);Button prev=button("‹ Previous"),next=button("Next ›");prev.setEnabled(page[0]>0);next.setEnabled(page[0]+1<total);nav.addView(prev,new LinearLayout.LayoutParams(0,-2,1));nav.addView(next,new LinearLayout.LayoutParams(0,-2,1));results.addView(nav);prev.setOnClickListener(v->{page[0]--;renderChoices(trigger);});next.setOnClickListener(v->{page[0]++;renderChoices(trigger);});}
 };trigger.setTag(draw);
 query.setOnClickListener(v->{searchField=query;capture.beginSearchInput(query);});
 query.addTextChangedListener(new android.text.TextWatcher(){public void beforeTextChanged(CharSequence s,int st,int c,int a){}public void onTextChanged(CharSequence s,int st,int before,int count){page[0]=0;draw.run();}public void afterTextChanged(android.text.Editable e){}});
 query.setOnEditorActionListener((v,action,event)->{capture.endSearchInput(query);searchField=null;return true;});
 trigger.setOnClickListener(v->{if(openChoices==choices){closeChoices();return;}closeChoices();openChoices=choices;openTrigger=trigger;openTitle=selected[0];query.setText("");int index=java.util.Arrays.asList(options).indexOf(selected[0]);page[0]=Math.max(0,index)/size;trigger.setText(selected[0]+"  ▴");choices.setVisibility(VISIBLE);draw.run();});
 }
 private void renderChoices(Button trigger){Object draw=trigger.getTag();if(draw instanceof Runnable)((Runnable)draw).run();}
 private void render(){
 if(inventoryArea!=null){closeRoleMenu();inventoryRefresh.clear();inventoryArea.removeAllViews();inventoryStatus.setText("Waiting for automatic scan · "+job);}renderManual();}
 private void renderManual(){closeChoices();reviewRequested=false;slots.removeAllViews();String[] names={"Attack","Buff 1","Buff 2","Buff 3","Heal · Highest priority"};int[] colors={0xffff9999,0xffc4a5ff,0xffc4a5ff,0xffc4a5ff,green};
 for(int i=0;i<5;i++){final int index=i;final String key=job+":"+i;LinearLayout card=new LinearLayout(getContext());card.setOrientation(VERTICAL);card.setPadding(dp(9),dp(6),dp(9),dp(6));card.setBackground(bg(0xff151e19,0xff293b31));LinearLayout.LayoutParams lp=new LinearLayout.LayoutParams(-1,-2);lp.topMargin=dp(8);slots.addView(card,lp);TextView title=label(names[i],colors[i],15);title.setTypeface(Typeface.DEFAULT_BOLD);card.addView(title);
 String value=prefs.getString(key,"Not selected");TextView state=label(capture.shortcutAssigned(index)?"Shortcut saved · ready to enable":value.equals("Not selected")?"Choose a skill":"Find or assign shortcut",muted,12);
 ImageView preview=new ImageView(getContext());preview.setAdjustViewBounds(true);preview.setScaleType(ImageView.ScaleType.FIT_CENTER);preview.setVisibility(GONE);
 Button confirm=button("Confirm match and save shortcut");confirm.setVisibility(GONE);states[i]=state;previews[i]=preview;confirms[i]=confirm;
 LinearLayout selectionRow=new LinearLayout(getContext());selectionRow.setOrientation(HORIZONTAL);selectionRow.setGravity(android.view.Gravity.CENTER_VERTICAL);card.addView(selectionRow);ImageView reference=new ImageView(getContext());reference.setScaleType(ImageView.ScaleType.FIT_CENTER);Bitmap ref=referenceIcon(value);reference.setImageBitmap(ref);reference.setVisibility(ref==null?GONE:VISIBLE);selectionRow.addView(reference,new LinearLayout.LayoutParams(dp(40),dp(40)));LinearLayout pickerColumn=new LinearLayout(getContext());pickerColumn.setOrientation(VERTICAL);selectionRow.addView(pickerColumn,new LinearLayout.LayoutParams(0,-2,1));
 picker(pickerColumn,value,wiki.options(job,i==0?0:i==4?2:1),s->{if(!prefs.getString(key,"Not selected").equals(s))capture.clearProfileShortcut(index);prefs.edit().putString(key,s).apply();saveProfile();Bitmap b=referenceIcon(s);reference.setImageBitmap(b);reference.setVisibility(b==null?GONE:VISIBLE);confirm.setVisibility(GONE);confirm.setOnClickListener(null);preview.setVisibility(GONE);state.setText(capture.shortcutAssigned(index)?"Shortcut saved":"Find or assign shortcut");refreshSetup();});
 Button scan=button("Scan again");card.addView(state);card.addView(preview,new LinearLayout.LayoutParams(-1,dp(155)));card.addView(confirm);
 Button teach=button("Teach from game");card.addView(teach);teach.setTextColor(green);teach.setOnClickListener(v->{closeChoices();String skill=prefs.getString(key,"Not selected");if(skill.equals("Not selected")){state.setText("Choose a skill first.");return;}confirm.setVisibility(GONE);confirm.setOnClickListener(null);preview.setVisibility(GONE);capture.teachShortcut(index,job,skill,state,()->{Bitmap learned=referenceIcon(skill);reference.setImageBitmap(learned);reference.setVisibility(learned==null?GONE:VISIBLE);refreshSetup();});});
 scan.setOnClickListener(v->{closeChoices();String skill=prefs.getString(key,"Not selected");confirm.setVisibility(GONE);preview.setVisibility(GONE);Bitmap icon=referenceIcon(skill);if(icon==null){state.setText("No reference icon available. Use Teach from game.");return;}capture.scanSlot(index,icon,state,preview,confirm);});
 LinearLayout extras=new LinearLayout(getContext());extras.setOrientation(VERTICAL);extras.setVisibility(GONE);Button more=button("More options ▾");card.addView(more);card.addView(extras);more.setOnClickListener(v->{boolean show=extras.getVisibility()!=VISIBLE;extras.setVisibility(show?VISIBLE:GONE);more.setText(show?"More options ▴":"More options ▾");});extras.addView(scan);Button details=button("Skill information");extras.addView(details);TextView detail=label("",muted,12);detail.setVisibility(GONE);extras.addView(detail);details.setOnClickListener(v->{boolean show=detail.getVisibility()!=VISIBLE;detail.setText(wiki.details(job,prefs.getString(key,"Not selected")));detail.setVisibility(show?VISIBLE:GONE);});Button link=button("Assign shortcut manually");extras.addView(link);link.setOnClickListener(v->{closeChoices();confirm.setVisibility(GONE);v.setEnabled(false);try{assign[index].run();}finally{v.setEnabled(true);}});
 }
 addFooter();refreshSetup();
 }
 private void addFooter(){slots.addView(label("If scanning fails, Teach from game lets you tap the real skill once. Learned icons are stored locally. Review matches before saving. Changing class or skill clears its old shortcut. Profiles save selections; timers are shared. " + wiki.summary() + " · Source: irunawiki.com.",muted,11));}
}
