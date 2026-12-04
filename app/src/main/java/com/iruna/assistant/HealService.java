package com.iruna.assistant;
import android.accessibilityservice.*;import android.view.accessibility.AccessibilityEvent;import android.graphics.Path;
public class HealService extends AccessibilityService {
 static volatile HealService instance; static volatile String foreground="";
 protected void onServiceConnected(){instance=this;}
 public void onAccessibilityEvent(AccessibilityEvent e){if(e.getEventType()==AccessibilityEvent.TYPE_WINDOW_STATE_CHANGED&&e.getPackageName()!=null){String p=e.getPackageName().toString();if(!p.equals(getPackageName()))foreground=p;}}
 public void onInterrupt(){foreground="";}
 public void onDestroy(){instance=null;foreground="";super.onDestroy();}
 String gamePackage(){try{for(android.view.accessibility.AccessibilityWindowInfo w:getWindows()){if(w.getType()!=android.view.accessibility.AccessibilityWindowInfo.TYPE_APPLICATION)continue;android.view.accessibility.AccessibilityNodeInfo root=w.getRoot();if(root==null)continue;String p=String.valueOf(root.getPackageName());root.recycle();if(p.equals(getPackageName()))continue;if(w.isActive()||w.isFocused())return p;}}catch(Exception ignored){}return "";}
 String gestureResult="No taps yet"; boolean tap(float x,float y){Path p=new Path();p.moveTo(x,y);return dispatchGesture(new GestureDescription.Builder().addStroke(new GestureDescription.StrokeDescription(p,0,60)).build(),new GestureResultCallback(){public void onCompleted(GestureDescription g){gestureResult="Tap completed";}public void onCancelled(GestureDescription g){gestureResult="Tap cancelled by Android";}},null);}
}