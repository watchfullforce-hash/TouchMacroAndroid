package com.iruna.assistant;
import android.content.*;
import android.database.*;
import android.net.Uri;
import android.os.*;
import android.provider.OpenableColumns;
import java.io.*;

public final class DiagnosticProvider extends ContentProvider {
 public boolean onCreate(){return true;}
 private File file(Uri u){
  String name=u.getLastPathSegment();
  if(name==null||u.getPathSegments().size()!=1||!name.matches("Iruna-(screenshot|cast-trace)-[0-9]+\\.(jpg|zip)"))throw new IllegalArgumentException("Invalid diagnostic filename");
  return new File(new File(getContext().getCacheDir(),"diagnostic-exports"),name);
 }
 public String getType(Uri u){return file(u).getName().endsWith(".zip")?"application/zip":"image/jpeg";}
 public Cursor query(Uri u,String[] projection,String selection,String[] args,String sort){
  File f=file(u);String[] columns=projection==null?new String[]{OpenableColumns.DISPLAY_NAME,OpenableColumns.SIZE}:projection;
  MatrixCursor c=new MatrixCursor(columns);Object[] row=new Object[columns.length];for(int i=0;i<columns.length;i++){if(OpenableColumns.DISPLAY_NAME.equals(columns[i]))row[i]=f.getName();else if(OpenableColumns.SIZE.equals(columns[i]))row[i]=f.length();}c.addRow(row);return c;
 }
 public ParcelFileDescriptor openFile(Uri u,String mode)throws FileNotFoundException{if(!"r".equals(mode))throw new FileNotFoundException("Read only");return ParcelFileDescriptor.open(file(u),ParcelFileDescriptor.MODE_READ_ONLY);}
 public Uri insert(Uri u,ContentValues v){throw new UnsupportedOperationException();}
 public int delete(Uri u,String s,String[] a){throw new UnsupportedOperationException();}
 public int update(Uri u,ContentValues v,String s,String[] a){throw new UnsupportedOperationException();}
}
