package com.iruna.assistant;
import java.util.*;
public final class ChatSessionTest{
 static void check(boolean ok,String reason){if(!ok)throw new AssertionError(reason);}
 static List<String> l(String... a){return Arrays.asList(a);}
 public static void main(String[] args){
  ChatSession s=new ChatSession();
  s.observe(l("Defeated Spike Feet","Received 22495 experience","You got <Small Icicle>"),1000);
  check(s.xp==0&&s.totalDrops()==0,"Initial baseline");
  s.observe(l("Received 22495 experience","You got <Small Icicle>","You got <Small Drill>"),2000);
  check(s.totalDrops()==1&&s.drops.get("Small Drill")==1,"One new drop");
  s.observe(l("Received 22495 experience","You got <Small Icicle>","You got <Small Drill>"),3000);
  check(s.totalDrops()==1,"Repeated frame");
  s.observe(l("You got <Small Drill>","Defeated Spike Feet","Received 22,495 experience","You got <Small Icicle>"),4000);
  check(s.xp==22495&&s.totalDrops()==2,"New XP and drop");
  s.observe(l("Defeated Spike Feet","Received 22,495 experience","You got <Small Icicle>","You got <Small Icicle>"),5000);
  check(s.totalDrops()==3&&s.drops.get("Small Icicle")==2,"Identical consecutive drop");
  s.observe(l("Received 999999 experience","You got <Unknown>"),6000);
  check(s.xp==22495&&s.totalDrops()==3&&s.skipped==1,"No overlap");
  s.rebaseline();s.observe(l("You got <Old>"),7000);check(s.totalDrops()==3,"Resume baseline");
  check(s.perHour(61000)==1349700,"Rate");
  s.reset();check(s.xp==0&&s.totalDrops()==0&&s.started==0,"Reset");
  ChatSession noisy=new ChatSession();
  noisy.observe(l("You dealt 123 damage","Defeated Spike Feet","Received 22495 experience","You got <Small Icicle>"),1000);
  noisy.observe(l("Defeated Spike Feet","Received 22,495 experience","You got Small Icicle","You got <Small Drill"),2000);
  check(noisy.totalDrops()==1&&noisy.drops.containsKey("Small Drill"),"Missing brackets and commas");
  noisy.observe(l("Received 22,495 experience","You got <Small Icicle>","You got Small Drill","You got Small Drill>"),3000);
  check(noisy.drops.get("Small Drill")==2,"Repeated identical drop");
  noisy.observe(l("You got Small Icicle","You got Small Dril","You got Small Drill","You got <Glossy Fur>"),4000);
  check(noisy.drops.containsKey("Glossy Fur")&&noisy.totalDrops()==3,"One noisy row");
  noisy.observe(l("Duo Celas is paralyzed","Defeated Duo Celas","Received 21828 experience","You got <Deformed Horn>","You got <Ice Crystal>"),5000);
  check(noisy.xp==21828&&noisy.totalDrops()==5,"Full window turnover");
  noisy.observe(l("Duo Celas is paralyzed.","Defeated Duo Celas","Received 21,828 experience","You got Deformed Horn","You got Ice Crystal"),6000);
  check(noisy.totalDrops()==5&&noisy.xp==21828,"Do not recount normalized window");
  System.out.println("ChatSessionTest passed");
 }
}
