package com.iruna.assistant;
import java.util.*;
import java.util.regex.*;
/** Align scrolling chat snapshots. Count new occurrences, not unique item names. */
final class ChatSession {
 private static final Pattern XP=Pattern.compile("^Received\\s+([0-9][0-9,]*)\\s+experience[.!]?$",Pattern.CASE_INSENSITIVE);
 private static final Pattern DROP=Pattern.compile("^You\\s+got\\s+(.+)$",Pattern.CASE_INSENSITIVE);
 private List<String> previous;
 final LinkedHashMap<String,Long> drops=new LinkedHashMap<>();
 long xp,started,skipped,recovered;
 void reset(){previous=null;drops.clear();xp=started=skipped=recovered=0;}
 void rebaseline(){previous=null;}
 private static String clean(String s){return s.trim().replaceAll("\\s+"," ");}
 private static String item(String s){
  Matcher m=DROP.matcher(clean(s));if(!m.matches())return null;
  String n=m.group(1).trim().replaceAll("^[<〈«\\[({]+\\s*","").replaceAll("\\s*[>〉»\\])}.!]+$","").trim();
  if(n.isEmpty()||n.length()>100||!n.matches(".*[\\p{L}].*")||!n.matches("[\\p{L}\\p{N}][\\p{L}\\p{N} '\\-+.:&/]*"))return null;
  return n;
 }
 private static String key(String s){
  String n=item(s);if(n!=null)return "drop:"+n.toLowerCase(Locale.ROOT);
  return clean(s).toLowerCase(Locale.ROOT).replaceAll("(?<=\\d),(?=\\d)","").replaceAll("[.!]+$","");
 }
 private static boolean near(String a,String b){
  if(a.equals(b))return true;
  // Never blur different numbers or two distinct, successfully read item names.
  if(a.startsWith("drop:")||b.startsWith("drop:")||a.matches(".*\\d.*")||b.matches(".*\\d.*"))return false;
  if(Math.min(a.length(),b.length())<10||Math.abs(a.length()-b.length())>1)return false;
  int i=0,j=0,errors=0;while(i<a.length()&&j<b.length()){
   if(a.charAt(i)==b.charAt(j)){i++;j++;continue;}
   if(++errors>1)return false;
   if(a.length()>=b.length())i++;if(b.length()>=a.length())j++;
  }
  return errors+(a.length()-i)+(b.length()-j)<=1;
 }
 void observe(List<String> lines,long now){
  ArrayList<String> current=new ArrayList<>();
  for(String line:lines){String s=clean(line);if(!s.isEmpty())current.add(s);}
  if(current.isEmpty())return;
  if(started==0)started=now;
  if(previous==null){previous=current;return;}
  List<String> p=new ArrayList<>(),c=new ArrayList<>();for(String s:previous)p.add(key(s));for(String s:current)c.add(key(s));
  int overlap=0;boolean rescued=false;
  // Prefer the longest credible suffix-prefix alignment. One noisy OCR row is allowed
  // only with at least two independent exact anchors and no more than one mismatch.
  for(int n=Math.min(p.size(),c.size());n>0;n--){
   int exact=0,approx=0,bad=0;Set<String> anchors=new HashSet<>();
   for(int i=0;i<n;i++){String x=p.get(p.size()-n+i),y=c.get(i);if(x.equals(y)){exact++;anchors.add(x);}else if(near(x,y))approx++;else bad++;}
   if(exact==n||(bad==0&&exact>=1&&exact+approx==n)||(bad==1&&n>=3&&anchors.size()>=2)){
    overlap=n;rescued=exact!=n;break;
   }
  }
  if(overlap==0){
   // If a whole readable chat window was replaced between samples and shares no
   // recognizable row, recover it rather than throw every new item away.
   boolean shared=false;for(String x:p)for(String y:c)if(near(x,y))shared=true;
   int events=0,context=0;for(String s:current){if(item(s)!=null||XP.matcher(s).matches())events++;else if(s.matches("(?i)^(Defeated|You dealt|.+ is paralyzed).*"))context++;}
   if(!shared&&current.size()>=4&&events>=2&&context>=1){for(String s:current)record(s);recovered++;}
   else{skipped++;}
   previous=current;return;
  }
  if(rescued)recovered++;
  for(int i=overlap;i<current.size();i++)record(current.get(i));
  previous=current;
 }
 private void record(String line){
  Matcher e=XP.matcher(line);
  if(e.matches()){try{long n=Long.parseLong(e.group(1).replace(",",""));if(n>0&&n<=1000000000L)xp+=n;}catch(NumberFormatException ignored){}return;}
  String name=item(line);if(name==null)return;
  for(String k:drops.keySet())if(k.equalsIgnoreCase(name)){name=k;break;}
  if(drops.size()<2000||drops.containsKey(name))drops.put(name,drops.getOrDefault(name,0L)+1L);
 }
 long seconds(long now){return started==0?0:Math.max(0,(now-started)/1000);}
 long perHour(long now){long sec=seconds(now);return sec<10?0:Math.round(xp*3600.0/sec);}
 long totalDrops(){long n=0;for(long q:drops.values())n+=q;return n;}
}
