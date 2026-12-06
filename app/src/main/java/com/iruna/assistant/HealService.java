package com.iruna.assistant;
import android.accessibilityservice.*;import android.view.accessibility.AccessibilityEvent;import android.graphics.Path;
public class HealService extends AccessibilityService {
 static volatile HealService instance; static volatile String foreground="";
 protected void onServiceConnected(){instance=this;}
 public void onAccessibilityEvent(AccessibilityEvent e){if(e.getEventType()==AccessibilityEvent.TYPE_WINDOW_STATE_CHANGED&&e.getPackageName()!=null){String p=e.getPackageName().toString();if(!p.equals(getPackageName()))foreground=p;}}
 public void onInterrupt(){foreground="";}
 public void onDestroy(){instance=null;foreground="";super.onDestroy();}
 String gamePackage(){
 try{
 java.util.List<android.view.accessibility.AccessibilityWindowInfo> windows=getWindows();
 boolean hasActiveApp=false;
 for(android.view.accessibility.AccessibilityWindowInfo w:windows){
 if(w.getType()!=android.view.accessibility.AccessibilityWindowInfo.TYPE_APPLICATION||(!w.isActive()&&!w.isFocused()))continue;
 android.view.accessibility.AccessibilityNodeInfo root=w.getRoot();if(root==null)continue;
 String p=root.getPackageName()==null?"":root.getPackageName().toString();root.recycle();
 if(p.equals(getPackageName())){hasActiveApp=true;continue;}
 if(!p.isEmpty())return p;
 }
 if(hasActiveApp)return "";
 // Some manufacturers omit the interactive window list. Use a live active root, never a cached package.
 android.view.accessibility.AccessibilityNodeInfo root=getRootInActiveWindow();if(root!=null){String p=root.getPackageName()==null?"":root.getPackageName().toString();root.recycle();if(!p.equals(getPackageName()))return p;}
 }catch(Exception ignored){}return "";
 }
 boolean tapPair(float x,float y){
 Path p=new Path();p.moveTo(x,y);
 GestureDescription g=new GestureDescription.Builder().addStroke(new GestureDescription.StrokeDescription(p,0,50)).addStroke(new GestureDescription.StrokeDescription(p,90,50)).build();
 return dispatchGesture(g,new GestureResultCallback(){public void onCompleted(GestureDescription g){gestureResult="Two taps completed";}public void onCancelled(GestureDescription g){gestureResult="Tap pair cancelled by Android";}},null);
 }
 String gestureResult="No taps yet"; boolean tap(float x,float y){Path p=new Path();p.moveTo(x,y);return dispatchGesture(new GestureDescription.Builder().addStroke(new GestureDescription.StrokeDescription(p,0,60)).build(),new GestureResultCallback(){public void onCompleted(GestureDescription g){gestureResult="Tap completed";}public void onCancelled(GestureDescription g){gestureResult="Tap cancelled by Android";}},null);}
}