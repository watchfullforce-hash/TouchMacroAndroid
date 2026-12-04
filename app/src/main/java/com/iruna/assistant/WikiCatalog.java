package com.iruna.assistant;
import android.content.Context;
import android.graphics.*;
import org.json.*;
import java.io.*;
import java.util.*;
final class WikiCatalog {
 private final Context context;
 private JSONObject classes=new JSONObject(), report=new JSONObject();
 WikiCatalog(Context c){context=c;try(InputStream in=c.getAssets().open("wiki/catalog.json");ByteArrayOutputStream out=new ByteArrayOutputStream()){byte[] buf=new byte[8192];int n;while((n=in.read(buf))!=-1)out.write(buf,0,n);JSONObject root=new JSONObject(out.toString("UTF-8"));classes=root.getJSONObject("classes");report=root.getJSONObject("report");}catch(Exception ignored){}}
 String summary(){return "Wiki catalogue: "+report.optInt("successful_classes")+" / 40 job pages, "+report.optInt("skill_rows")+" skill rows, "+report.optInt("icons")+" reference images";}
 private JSONArray rows(String job){JSONArray a=classes.optJSONArray(job);if(a!=null)return a;Iterator<String> keys=classes.keys();while(keys.hasNext()){String k=keys.next();if(k.equalsIgnoreCase(job))return classes.optJSONArray(k);}return null;}
 private String parent(String j){if(j.startsWith("Apprentice "))return SkillCatalog.PARENT.get(j.substring(11));if(j.equals("Adventurer")||j.equals("Ninja")||j.equals("Samurai")||j.equals("Minstrel")||j.equals("Alchemist"))return SkillCatalog.PARENT.get(j);if(SkillCatalog.PARENT.containsKey(j))return "Apprentice "+j;return null;}
 LinkedHashMap<String,JSONObject> skills(String job){LinkedHashMap<String,JSONObject> out=new LinkedHashMap<>();for(int i=0;job!=null&&i<10;i++,job=parent(job)){JSONArray a=rows(job);if(a==null)continue;for(int k=0;k<a.length();k++){JSONObject r=a.optJSONObject(k);if(r!=null&&"Active".equals(r.optString("type")))out.putIfAbsent(r.optString("name"),r);}}return out;}
 String[] options(String job,int role){LinkedHashSet<String> out=new LinkedHashSet<>();out.add("Not selected");if(role==0)out.add("Normal Attack");if(role==2)out.add("Healing item");Map<String,JSONObject> skills=skills(job);for(String s:SkillCatalog.options(job,role))if(skills.containsKey(s))out.add(s);String tag=role==0?"Attack":role==1?"Buff":"Heal";for(Map.Entry<String,JSONObject> e:skills.entrySet()){JSONArray tags=e.getValue().optJSONArray("suggested_roles");if(tags!=null)for(int i=0;i<tags.length();i++)if(tag.equals(tags.optString(i)))out.add(e.getKey());}out.addAll(skills.keySet());if(skills.isEmpty())Collections.addAll(out,SkillCatalog.options(job,role));out.add("Other / manual shortcut");return out.toArray(new String[0]);}
 String details(String job,String skill){JSONObject r=skills(job).get(skill);if(r==null)return "No documented details for this selection.";JSONArray tags=r.optJSONArray("suggested_roles");ArrayList<String> list=new ArrayList<>();if(tags!=null)for(int i=0;i<tags.length();i++)list.add(tags.optString(i));String desc=r.optString("description","");return r.optString("type")+(list.isEmpty()?"":" · Suggested: "+android.text.TextUtils.join(", ",list))+"\n"+(desc.isEmpty()?"Description unavailable":desc)+"\nSource: "+r.optString("source","Iruna Wiki");}
 Bitmap icon(String job,String skill){JSONObject r=skills(job).get(skill);if(r==null)return null;String p=r.optString("icon","");if(!p.startsWith("wiki/icons/"))return null;try(InputStream in=context.getAssets().open(p)){return BitmapFactory.decodeStream(in);}catch(Exception e){return null;}}
}
