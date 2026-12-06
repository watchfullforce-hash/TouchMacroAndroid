package com.iruna.assistant;
public class CastGateTest {
 static void eq(int expected,int actual){if(expected!=actual)throw new AssertionError("Expected "+expected+", got "+actual);}
 public static void main(String[] args){
 CastGate g=new CastGate();
 eq(CastGate.WAIT,g.poll(1000,1000,false,true));
 eq(CastGate.WAIT,g.poll(1050,1000,false,true));
 eq(CastGate.READY,g.poll(1150,1150,false,true));
 g.begin(1150);
 eq(CastGate.WAIT,g.poll(1300,1300,true,true));
 eq(CastGate.WAIT,g.poll(1450,1450,true,true));
 eq(CastGate.WAIT,g.poll(1600,1600,false,true));
 eq(CastGate.COMPLETE,g.poll(1750,1750,false,true));
 g.begin(1800);
 eq(CastGate.WAIT,g.poll(1950,1950,false,true));
 eq(CastGate.WAIT,g.poll(2100,2100,false,true));
 eq(CastGate.RETRY,g.poll(2250,2250,false,true));
 g.begin(2250);
 eq(CastGate.WAIT,g.poll(2400,2400,true,true));
 eq(CastGate.WAIT,g.poll(2700,2700,false,true));
 eq(CastGate.WAIT,g.poll(2750,0,false,false));
 eq(CastGate.WAIT,g.poll(2850,2850,false,true));
 eq(CastGate.COMPLETE,g.poll(3000,3000,false,true));
 g.reset();
 eq(CastGate.WAIT,g.poll(4000,3100,false,true));
 eq(CastGate.WAIT,g.poll(4150,4150,false,true));
 eq(CastGate.READY,g.poll(4300,4300,false,true));
 // Brief bar appeared and disappeared between main-thread polls.
 g.reset();
 eq(CastGate.WAIT,g.poll(5000,5000,false,true));
 eq(CastGate.READY,g.poll(5150,5150,false,true));
 g.begin(5150);
 eq(CastGate.WAIT,g.poll(5300,5300,false,true,5250));
 eq(CastGate.COMPLETE,g.poll(5400,5400,false,true,5250));
 // Repeated stale samples cannot advance a cycle.
 g.begin(5400);
 eq(CastGate.WAIT,g.poll(5500,5500,true,true,5500));
 eq(CastGate.WAIT,g.poll(5600,5600,false,true,5500));
 eq(CastGate.WAIT,g.poll(5700,5600,false,true,5500));
 eq(CastGate.COMPLETE,g.poll(5800,5800,false,true,5500));
 // A long capture gap must not turn one clear frame into a completed cycle.
 g.reset();
 eq(CastGate.WAIT,g.poll(6000,6000,false,true));
 eq(CastGate.WAIT,g.poll(6500,6500,false,true));
 eq(CastGate.READY,g.poll(6650,6650,false,true));
 eq(CastGate.WAIT,g.poll(6700,6500,false,true));
 // Exercise a prolonged session including short and interrupted observations.
 g.reset();
 long t=10000;
 eq(CastGate.WAIT,g.poll(t,t,false,true));
 eq(CastGate.READY,g.poll(t+150,t+150,false,true));
 t+=150;
 for(int i=0;i<10000;i++){
  g.begin(t);
  eq(CastGate.WAIT,g.poll(t+100,t+100,true,true));
  eq(CastGate.WAIT,g.poll(t+150,t+150,false,true));
  eq(CastGate.WAIT,g.poll(t+200,t+200,true,true));
  eq(CastGate.WAIT,g.poll(t+300,t+300,false,true));
  eq(CastGate.COMPLETE,g.poll(t+450,t+450,false,true));
  t+=450;
 }
 System.out.println("CastGate tests passed");
 }
}
