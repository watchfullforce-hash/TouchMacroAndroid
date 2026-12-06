package com.iruna.assistant;

/** Observed cast cycles; one two-tap activation per attempt. Main thread only. */
final class CastGate {
 static final int WAIT=0,READY=1,RETRY=2,COMPLETE=3;
 static final long RETRY_MS=450,HEAL_RETRY_MS=500;
 private long seenFrame=-1,startedAt,lastPresent,firstClear;
 private int clearFrames;
 private boolean pending,sawBar;
 void reset(){seenFrame=-1;startedAt=lastPresent=firstClear=0;clearFrames=0;pending=sawBar=false;}
 boolean pending(){return pending;}
 boolean sawBar(){return sawBar;}
 void begin(long now){pending=true;sawBar=false;startedAt=now;clearFrames=0;firstClear=0;}
 int poll(long now,long frameTime,boolean present,boolean valid){
  if(!valid||frameTime<=0||now-frameTime>600){clearFrames=0;firstClear=0;return WAIT;}
  if(frameTime!=seenFrame){
   seenFrame=frameTime;
   if(present){lastPresent=frameTime;clearFrames=0;firstClear=0;if(pending&&frameTime>startedAt)sawBar=true;}
   else if(!pending||frameTime>startedAt){if(clearFrames==0)firstClear=frameTime;clearFrames++;}
  }
  if(present)return WAIT;
  boolean clear=clearFrames>=2&&frameTime-firstClear>=80&&frameTime-lastPresent>=100;
  if(!pending)return clear?READY:WAIT;
  if(sawBar&&clear){pending=false;return COMPLETE;}
  if(clear&&now-startedAt>=RETRY_MS)return RETRY;
  return WAIT;
 }
}
