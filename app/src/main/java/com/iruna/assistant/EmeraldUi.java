package com.iruna.assistant;

import android.content.Context;
import android.content.res.ColorStateList;
import android.graphics.*;
import android.graphics.drawable.*;
import android.view.View;
import android.widget.Button;

/** Shared, native AMOLED emerald design. No bitmap textures or animated effects. */
final class EmeraldUi {
 static final int BLACK=0xff000000, ACCENT=0xff39ff88, TEXT=0xfff2f7f4, MUTED=0xffa5bcb0;
 static int dp(Context c,float n){return Math.round(n*c.getResources().getDisplayMetrics().density);}
 static GradientDrawable glass(Context c,int color,int edge,float radius){
  int light=blend(color,0xff37ba79,.12f);
  GradientDrawable d=new GradientDrawable(GradientDrawable.Orientation.TL_BR,new int[]{light,color,blend(color,0xff000000,.45f)});
  d.setCornerRadius(dp(c,radius));d.setStroke(dp(c,1),edge);return d;
 }
 static int blend(int a,int b,float t){return Color.rgb(Math.round(Color.red(a)*(1-t)+Color.red(b)*t),Math.round(Color.green(a)*(1-t)+Color.green(b)*t),Math.round(Color.blue(a)*(1-t)+Color.blue(b)*t));}
 static GradientDrawable capsule(Context c,boolean active){
  return glass(c,active?0xff063722:0xff080f0c,active?0xff23e889:0xff234b39,30);
 }
 static Drawable primary(Context c){
  GradientDrawable base=new GradientDrawable(GradientDrawable.Orientation.TOP_BOTTOM,new int[]{0xff82ffb6,0xff25f98a,0xff04d86a});
  base.setCornerRadius(dp(c,30));base.setStroke(dp(c,1),0xffa8ffc9);
  GradientDrawable disabled=new GradientDrawable();disabled.setColor(0xff1a3427);disabled.setCornerRadius(dp(c,30));disabled.setStroke(dp(c,1),0xff315840);
  StateListDrawable states=new StateListDrawable();states.addState(new int[]{-android.R.attr.state_enabled},disabled);states.addState(new int[]{},base);
  return new RippleDrawable(ColorStateList.valueOf(0x44002211),states,null);
 }
 static void primaryButton(Button button){
  button.setBackgroundTintList(null);button.setBackground(primary(button.getContext()));
  button.setTextColor(new ColorStateList(new int[][]{new int[]{-android.R.attr.state_enabled},new int[]{}},new int[]{0xffa6c5b3,0xff03140b}));
  button.setElevation(dp(button.getContext(),4));if(android.os.Build.VERSION.SDK_INT>=28){button.setOutlineAmbientShadowColor(0xff16ff83);button.setOutlineSpotShadowColor(0xff16ff83);}
 }
 static Drawable hero(Context c){return new Hero(c);}
 private static final class Hero extends Drawable{
  final Paint p=new Paint(Paint.ANTI_ALIAS_FLAG);final Path clip=new Path(),wave=new Path();final RectF rect=new RectF();final float radius,stroke;
  Hero(Context c){radius=dp(c,24);stroke=dp(c,1);}
  @Override public void draw(Canvas canvas){
   Rect b=getBounds();if(b.isEmpty())return;rect.set(b.left+stroke/2,b.top+stroke/2,b.right-stroke/2,b.bottom-stroke/2);float w=rect.width(),h=rect.height(),x=rect.left,y=rect.top;
   clip.reset();clip.addRoundRect(rect,radius,radius,Path.Direction.CW);canvas.save();canvas.clipPath(clip);
   p.setStyle(Paint.Style.FILL);p.setShader(new LinearGradient(x,y,x+w,y+h,new int[]{0xff0b3021,0xff061b12,0xff020b07},null,Shader.TileMode.CLAMP));canvas.drawRect(rect,p);
   p.setShader(new RadialGradient(x+w*.98f,y+h*.02f,Math.max(1,w*.62f),new int[]{0x8816ff82,0x0022ff85},null,Shader.TileMode.CLAMP));canvas.drawRect(rect,p);
   wave.reset();wave.moveTo(x+w*.57f,y+h*.52f);wave.cubicTo(x+w*.83f,y+h*.48f,x+w*.82f,y+h*.20f,x+w,y+h*.08f);wave.lineTo(x+w,y);wave.lineTo(x+w*.57f,y);wave.close();
   p.setShader(new LinearGradient(x+w*.57f,y+h*.48f,x+w,y,new int[]{0x0014ff83,0x5524ee81},null,Shader.TileMode.CLAMP));canvas.drawPath(wave,p);canvas.restore();
   p.setStyle(Paint.Style.STROKE);p.setStrokeWidth(stroke);p.setShader(new LinearGradient(x,y,x+w,y+h,new int[]{0xff46ac7c,0xff0a5234,0xff267650},null,Shader.TileMode.CLAMP));canvas.drawRoundRect(rect,radius,radius,p);p.setShader(null);p.setStyle(Paint.Style.FILL);
  }
  @Override public void setAlpha(int alpha){p.setAlpha(alpha);invalidateSelf();}
  @Override public void setColorFilter(ColorFilter f){p.setColorFilter(f);invalidateSelf();}
  @Override public int getOpacity(){return PixelFormat.TRANSLUCENT;}
 }
}
