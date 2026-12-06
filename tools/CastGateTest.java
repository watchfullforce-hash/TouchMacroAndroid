package com.iruna.assistant;
public class CastGateTest {
 static void eq(int expected,int actual){if(expected!=actual)throw new AssertionError("Expected "+expected+", got "+actual);}
 public static void main(String[] args){
 CastGate g=new CastGate();
 eq(CastGate.WAIT,g.poll(1000,1000,false,true));
 eq(CastGate.WAIT,g.poll(1100,1000,false,true));
 eq(CastGate.READY,g.poll(1250,1250,false,true));
 g.begin(1250,2);
 eq(CastGate.WAIT,g.poll(1500,1500,true,true));
 eq(CastGate.WAIT,g.poll(2000,2000,true,true));
 eq(CastGate.WAIT,g.poll(2250,2250,false,true));
 eq(CastGate.WAIT,g.poll(2300,2250,false,true));
 eq(CastGate.COMPLETE,g.poll(2500,2500,false,true));
 eq(CastGate.READY,g.poll(2550,2500,false,true));
 g.begin(2550,2);
 eq(CastGate.WAIT,g.poll(2800,2800,false,true));
 eq(CastGate.SECOND_TAP,g.poll(3250,3250,false,true));g.secondTap(3250);
 eq(CastGate.WAIT,g.poll(3500,3500,true,true));
 eq(CastGate.WAIT,g.poll(3750,3750,false,true));
 eq(CastGate.COMPLETE,g.poll(4000,4000,false,true));
 g.begin(4050,1);
 eq(CastGate.WAIT,g.poll(4300,4300,false,true));
 eq(CastGate.FAILED,g.poll(7300,7300,false,true));
 g.reset();
 eq(CastGate.WAIT,g.poll(7500,7500,false,true));
 eq(CastGate.WAIT,g.poll(7750,0,false,false));
 eq(CastGate.WAIT,g.poll(8000,8000,false,true));
 eq(CastGate.READY,g.poll(8250,8250,false,true));
 g.begin(8250,1);
 eq(CastGate.WAIT,g.poll(8500,8500,true,true));
 eq(CastGate.WAIT,g.poll(8750,8750,false,true));
 eq(CastGate.WAIT,g.poll(8900,0,false,false));
 eq(CastGate.WAIT,g.poll(9000,9000,false,true));
 eq(CastGate.COMPLETE,g.poll(9250,9250,false,true));
 System.out.println("CastGate tests passed");
 }
}
