package com.iruna.assistant;
import java.util.*;
import java.util.regex.*;
final class ChatSession {
 private static final Pattern XP=Pattern.compile("^Received\\s+([0-9][0-9,]*)\\s+experience[.!]?$",Pattern.CASE_INSENSITIVE);
 private static final Pattern DROP=Pattern.compile("^You got\\s*[<〈]([^<>〈〉]+)[>〉][.!]?$",Pattern.CASE_INSENSITIVE);
 private List<String> previous;
 final LinkedHashMap<String,Long> drops=new LinkedHashMap<>();
 long xp,started,skipped;
 void reset(){previous=null;drops.clear();xp=started=skipped=0;}
 void rebaseline(){previous=null;}
 private static String key(String s){return s.trim().replaceAll("\\s+"," ").toLowerCase(Locale.ROOT);}
 void observe(List<String> lines,long now){
  ArrayList<String> current=new ArrayList<>();
  for(String line:lines){String s=line.trim().replaceAll("\\s+"," ");if(!s.isEmpty())current.add(s);}
  if(current.isEmpty())return;
  if(started==0)started=now;
  if(previous==null){previous=current;return;}
  int overlap=0;
  for(int n=Math.min(previous.size(),current.size());n>0;n--){
   boolean match=true;
   for(int i=0;i<n;i++)if(!key(previous.get(previous.size()-n+i)).equals(key(current.get(i)))){match=false;break;}
   if(match){overlap=n;break;}
  }
  if(overlap==0){skipped++;previous=current;return;}
  for(int i=overlap;i<current.size();i++)record(current.get(i));
  previous=current;
 }
 private void record(String line){
  Matcher e=XP.matcher(line);
  if(e.matches()){try{long n=Long.parseLong(e.group(1).replace(",",""));if(n>0&&n<=1000000000L)xp+=n;}catch(NumberFormatException ignored){}return;}
  Matcher d=DROP.matcher(line);
  if(d.matches()){
   String name=d.group(1).trim();if(name.isEmpty()||name.length()>100||!name.matches(".*[\\p{L}\\p{N}].*"))return;
   for(String k:drops.keySet())if(k.equalsIgnoreCase(name)){name=k;break;}
   if(drops.size()<2000||drops.containsKey(name))drops.put(name,drops.getOrDefault(name,0L)+1L);
  }
 }
 long seconds(long now){return started==0?0:Math.max(0,(now-started)/1000);}
 long perHour(long now){long sec=seconds(now);return sec<10?0:Math.round(xp*3600.0/sec);}
 long totalDrops(){long n=0;for(long q:drops.values())n+=q;return n;}
}
