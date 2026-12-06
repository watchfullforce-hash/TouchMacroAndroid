package com.iruna.assistant;

/** Single-flight cast controller. All methods are called by the main-thread scheduler. */
final class CastGate {
 static final int WAIT=0,READY=1,SECOND_TAP=2,COMPLETE=3,FAILED=4;
 private long seenFrame=-1,startedAt,lastTap,lastPresent,firstClear;
 private int clearFrames,taps,maxTaps;
 private boolean pending,sawBar,secondOffered;
 void reset(){seenFrame=-1;startedAt=lastTap=lastPresent=firstClear=0;clearFrames=taps=maxTaps=0;pending=sawBar=secondOffered=false;}
 boolean pending(){return pending;}
 boolean sawBar(){return sawBar;}
 void begin(long now,int allowedTaps){pending=true;sawBar=false;secondOffered=false;startedAt=lastTap=now;lastPresent=firstClear=0;clearFrames=0;taps=1;maxTaps=Math.max(1,Math.min(2,allowedTaps));}
 void secondTap(long now){taps++;lastTap=now;clearFrames=0;firstClear=0;}
 int poll(long now,long frameTime,boolean present,boolean valid){
  if(!valid||frameTime<=0||now-frameTime>1000){clearFrames=0;firstClear=0;return WAIT;}
  if(frameTime!=seenFrame){
   seenFrame=frameTime;
   if(present){lastPresent=frameTime;clearFrames=0;firstClear=0;if(pending&&frameTime>startedAt)sawBar=true;}
   else if(!pending||frameTime>lastTap){if(clearFrames==0)firstClear=frameTime;clearFrames++;}
  }
  if(present)return WAIT;
  boolean clear=clearFrames>=2&&frameTime-firstClear>=120&&frameTime-lastPresent>=200;
  if(!pending)return clear?READY:WAIT;
  if(sawBar){if(clear){pending=false;return COMPLETE;}return WAIT;}
  if(clear&&taps<maxTaps&&!secondOffered&&now-lastTap>=650){secondOffered=true;return SECOND_TAP;}
  if(clear&&now-lastTap>=3000)return FAILED;
  return WAIT;
 }
}
