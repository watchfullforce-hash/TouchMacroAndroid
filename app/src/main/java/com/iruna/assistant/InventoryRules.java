package com.iruna.assistant;
import android.content.*;
import org.json.*;
import java.util.*;

final class InventoryRules {
 static final String PREFS="inventory_cleanup";
 static SharedPreferences prefs(Context c){return c.getSharedPreferences(PREFS,Context.MODE_PRIVATE);}
 static String clean(String n){return n==null?"":n.trim().replaceAll("\\s+"," ");}
 static String key(String n){return clean(n).toLowerCase(Locale.ROOT);}
 static boolean valid(String n){return !clean(n).isEmpty()&&clean(n).length()<=80&&!clean(n).contains("<")&&!clean(n).contains(">");}
 static JSONObject read(SharedPreferences p,String name){try{return new JSONObject(p.getString(name,"{}"));}catch(Exception e){return new JSONObject();}}
 static synchronized void rule(SharedPreferences p,String name,String rule){
  name=clean(name);if(!valid(name))return;JSONObject o=read(p,"rules");try{if("review".equals(rule))o.remove(key(name));else o.put(key(name),new JSONObject().put("name",name).put("rule",rule));p.edit().putString("rules",o.toString()).apply();}catch(JSONException e){throw new IllegalStateException(e);}
 }
 static String ruleFor(SharedPreferences p,String name){JSONObject o=read(p,"rules").optJSONObject(key(name));return o==null?"review":o.optString("rule","review");}
 static void observe(SharedPreferences p,String name,String source){observe(p,name,source,0);}
 static synchronized void observe(SharedPreferences p,String name,String source,int quantity){
  name=clean(name);if(!valid(name))return;JSONObject o=read(p,"history");try{
   JSONObject prev=o.optJSONObject(key(name));if(prev==null)prev=new JSONObject().put("name",name).put("first",System.currentTimeMillis());
   prev.put("last",System.currentTimeMillis()).put("source",source).put("lastQuantity",quantity>=1&&quantity<=99?quantity:0);if(quantity>=1&&quantity<=99)prev.put("reportedQuantity",prev.optLong("reportedQuantity",0)+quantity);o.put(key(name),prev);
   p.edit().putString("history",o.toString()).apply();
  }catch(JSONException e){throw new IllegalStateException(e);}
 }
 static ArrayList<JSONObject> entries(SharedPreferences p,String name){JSONObject o=read(p,name);ArrayList<JSONObject> out=new ArrayList<>();Iterator<String> i=o.keys();while(i.hasNext()){JSONObject e=o.optJSONObject(i.next());if(e!=null)out.add(e);}out.sort((a,b)->name.equals("history")?Long.compare(b.optLong("last"),a.optLong("last")):a.optString("name").compareToIgnoreCase(b.optString("name")));return out;}
 private InventoryRules(){}
}
