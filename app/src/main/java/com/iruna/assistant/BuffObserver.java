package com.iruna.assistant;
import android.content.*;
import android.graphics.*;
import java.util.*;
/** Read-only status-icon observation. Absence of a learned image is not proof of expiry. */
final class BuffObserver {
 private final SharedPreferences learned,profile;
 private final String[] previous={"","",""};private final int[] runs={0,0,0};private final String[] keys={"","",""};
 BuffObserver(Context c){learned=c.getSharedPreferences("recognition",0);profile=c.getSharedPreferences("smart_battle_profile",0);}
 String[] observe(Bitmap frame){
 String job=profile.getString("class","Adventurer");String[] out=new String[3];
 for(int i=0;i<3;i++){String name=profile.getString(job+":"+(i+1),"Not selected"),key=profile.getInt("profile",0)+":"+job+":"+name;String data=learned.getString(name,null);String dims=learned.getString("dimensions:"+name,"");
 if(!key.equals(keys[i])){keys[i]=key;runs[i]=0;previous[i]="";}
 if(data==null||!dims.equals(frame.getWidth()+"x"+frame.getHeight())){out[i]="Status icon not trained for this resolution";runs[i]=0;continue;}
 try{String[] parts=data.split(";"),r=parts[0].split(","),colors=parts[1].split(",");if(r.length!=4||colors.length!=256)throw new IllegalArgumentException("Bad template");
 float l=Float.parseFloat(r[0]),t=Float.parseFloat(r[1]),right=Float.parseFloat(r[2]),bottom=Float.parseFloat(r[3]);if(!(l>=0&&t>=0&&right<=1&&bottom<=1&&right>l&&bottom>t))throw new IllegalArgumentException("Bad region");
 long delta=0;for(int y=0;y<16;y++)for(int x=0;x<16;x++){int px=Math.min(frame.getWidth()-1,(int)((l+(right-l)*(x+.5f)/16)*frame.getWidth())),py=Math.min(frame.getHeight()-1,(int)((t+(bottom-t)*(y+.5f)/16)*frame.getHeight()));int a=Integer.parseInt(colors[y*16+x]),b=frame.getPixel(px,py);delta+=Math.abs(Color.red(a)-Color.red(b))+Math.abs(Color.green(a)-Color.green(b))+Math.abs(Color.blue(a)-Color.blue(b));}
 double score=100*(1-delta/(765.0*256));String state=score>=90?"Status icon visible":score<=72?"Status icon not seen":"Status uncertain";if(!state.equals(previous[i])){previous[i]=state;runs[i]=1;}else runs[i]=Math.min(3,runs[i]+1);out[i]=runs[i]>=2?state:"Checking status icon";
 }catch(Exception e){out[i]="Invalid status template — relearn";runs[i]=0;}}
 return out;
 }
}
