package studio.zhapi.atelier;

import android.app.AlertDialog;
import android.content.*;
import android.net.Uri;
import app.zhapi.skin.Engine;
import org.json.*;
import java.io.*;
import java.util.*;
import java.util.zip.*;
import java.nio.file.*;
import java.nio.file.attribute.BasicFileAttributes;

/** Only the selected project owns the working folder and its most recent job. */
final class Studio {
    static final int SAVE=70;
    static final String[] KEYS={"pak","zip","bundle","report"};
    static final String[] QUALITY={"high","balanced","low"};
    static final String[] NAMES={"高清","均衡","快速"};
    final Main a;
    final SharedPreferences prefs;
    final File root;
    volatile JSONObject result;
    volatile File current;
    int mode,quality;
    String recipe="",lastModel="";
    boolean reveal;
    private String editKey(Pack p){return "edit:"+p.file.getParentFile().getName()+":"+p.model;}
    String edits(Pack p){
        String text=prefs.getString(editKey(p),p.recipe);
        if(text==null||text.isEmpty()||text.length()>1500000)return "{}";
        try{JSONObject o=new JSONObject(text);if(o.has("materials")&&o.optJSONObject("materials")==null||o.has("bones")&&o.optJSONObject("bones")==null)return "{}";return text;}catch(Exception e){return "{}";}
    }
    void setEdits(Pack p,String s){prefs.edit().putString(editKey(p),s).apply();a.runOnUiThread(()->{if(a.pack==p){a.done=false;if(a.desk!=null)a.desk.updateStudio();}});}
    JSONObject effects(String changes)throws JSONException{
        JSONObject out=new JSONObject(),bones=new JSONObject(changes).optJSONObject("bones");
        if(bones==null)return out;
        JSONObject fx=bones.optJSONObject("physics");if(fx==null)return out;
        JSONArray removed=bones.optJSONArray("deleted");TreeSet<Integer> deleted=new TreeSet<>();
        if(removed!=null)for(int i=0;i<removed.length();i++)deleted.add(removed.getInt(i));
        for(Iterator<String> keys=fx.keys();keys.hasNext();){
            String key=keys.next(),kind=fx.optString(key);if(!kind.matches("hair|skirt|breast")||!key.matches("[0-9]{1,7}"))continue;
            int old=Integer.parseInt(key);if(deleted.contains(old))continue;
            JSONObject custom=bones.optJSONObject("custom"),params=custom==null?null:custom.optJSONObject(key);
            out.put(String.valueOf(old-deleted.headSet(old).size()),params==null?kind:new JSONObject().put("part",kind).put("params",params));
        }
        return out;
    }
    String platform(){return a.ns?"switch":"pc";}
    static boolean nativeMesh(Pack p){return p!=null&&new File(p.file.getParentFile(),"origin.bin").isFile();}
    static void nativeInfo(JSONObject out,Pack p)throws JSONException{
        boolean game=nativeMesh(p);out.put("nativeMesh",game);
        if(game)out.put("nativeMatched",p.nativeMatched).put("nativeParts",p.nativeParts).put("nativeTextures",p.nativeTextures).put("nativeModelCount",p.models.size());
    }
    void tool(String id){
        Pack p=a.pack;if(p==null)return;
        boolean calc=id.equals("nativebones")||id.equals("nativeall");
        if(calc&&!nativeMesh(p)){a.note("请先导入游戏 MESH、PAK 或散件 ZIP");return;}
        String v=calc?"{}":edits(p),target=platform();
        String filename=calc?(id.equals("nativeall")?"MESH_全部":"MESH_当前")+"_骨骼与权重.zip":id.equals("pmx")?"edited.pmx":id.equals("mesh")?"model.mesh.2109148288":id.equals("lua")?"pl279_LuaBoneSystem.zip":"pl279_weights.zip";
        a.work(calc?"正在计算原始游戏模型的骨骼和权重…":id.equals("pmx")?"写入原生 PMX 并重新校验…":id.equals("mesh")?"写入原生 MESH 并回读…":"计算骨骼映射和权重…",()->{
            File tmp=File.createTempFile("standalone", ".part",p.file.getParentFile());String msg;
            try{msg=Engine.edit(a.getApplicationContext(),p.file,target,p.model,v,id,tmp);Pack.require(tmp.length()>0,"未生成文件");}
            catch(Exception|LinkageError|OutOfMemoryError ex){tmp.delete();throw ex;}
            return ()->new AlertDialog.Builder(a).setTitle(filename).setMessage(msg).setNegativeButton("取消",(d,i)->tmp.delete()).setOnCancelListener(d->tmp.delete()).setPositiveButton("另存为",(d,i)->{
                prefs.edit().putString("standalone",tmp.getName()).apply();
                Intent it=new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType(filename.endsWith(".zip")?"application/zip":"application/octet-stream").putExtra(Intent.EXTRA_TITLE,filename).putExtra(Intent.EXTRA_LOCAL_ONLY,true);
                try{a.startActivityForResult(it,SAVE+4);}catch(RuntimeException e){tmp.delete();a.note("请启用系统文件管理器");}
            }).show();
        });
    }
    void saveTool(Uri uri){
        String name=prefs.getString("standalone",""),key=prefs.getString("id","");
        if(!name.matches("standalone[0-9]+\\.part")||!key.matches("[0-9a-f]{32}"))return;
        File f=new File(new File(root,key),name);
        if(uri==null){f.delete();return;}
        a.work("正在导出…",()->{
            try(InputStream in=new FileInputStream(f);OutputStream out=a.getContentResolver().openOutputStream(uri,"wt")){
                Pack.require(out!=null&&Pack.copy(in,out,f.length())==f.length(),"写入不完整");
            }finally{f.delete();}
            return ()->a.note("已导出到所选位置");
        });
    }
    Studio(Main a){
        this.a=a;prefs=a.getSharedPreferences("conversion",0);root=new File(a.getFilesDir(),"projects");
        mode=prefs.getInt("mode",0);quality=prefs.getInt("quality",1);
    }
    boolean canResume(){
        String id=prefs.getString("id","");
        return id.matches("[a-f0-9]{32}")&&new File(new File(root,id),"source.zip").isFile();
    }
    void restore(){
        String id=prefs.getString("id","");
        if(!id.matches("[a-f0-9]{32}")){a.render();return;}
        File file=new File(new File(root,id),"source.zip");
        a.work("恢复上次素材…",()->{
            String selected=prefs.getString("model","");
            File cache=prepareZip(file);
            Pack p=new Pack(cache);
            Pack.require(p.models.contains(selected),"上次工程的模型路径已改变。请重新导入原 ZIP 并选择模型，旧编辑记录未套用。");
            p.select(selected);
            return ()->{
                a.pack=p;current=cache;recipe=prefs.getString("recipe","");lastModel=prefs.getString("lastModel","");
                try{result=new JSONObject(prefs.getString("result",""));}catch(JSONException ignored){}
            };
        });
    }
    void remember(){
        SharedPreferences.Editor e=prefs.edit().putInt("mode",mode).putInt("quality",quality);
        if(a.pack!=null)e.putString("id",a.pack.file.getParentFile().getName()).putString("model",a.pack.model);
        else e.remove("id").remove("model");
        e.putString("result",result==null?"":result.toString()).putString("recipe",recipe).putString("lastModel",lastModel).apply();
    }
    void discard(File source){
        if(source==null)return;
        File dir=source.getParentFile();
        if(!root.equals(dir.getParentFile())||!dir.getName().matches("[a-f0-9]{32}"))return;
        SharedPreferences.Editor editor=prefs.edit();for(String k:prefs.getAll().keySet())if(k.startsWith("edit:"+dir.getName()+":"))editor.remove(k);editor.apply();
        try{
            if(!dir.getCanonicalFile().equals(dir.getAbsoluteFile()))return;
            Files.walkFileTree(dir.toPath(),new SimpleFileVisitor<Path>(){
                public FileVisitResult visitFile(Path p,BasicFileAttributes attrs)throws IOException{Files.delete(p);return FileVisitResult.CONTINUE;}
                public FileVisitResult postVisitDirectory(Path p,IOException error)throws IOException{if(error!=null)throw error;Files.delete(p);return FileVisitResult.CONTINUE;}
            });
        }catch(IOException ignored){}
    }
    void discardUnselected(Pack p){if(!p.file.equals(current))a.worker.execute(()->discard(p.file));}
    void clear(){
        File old=current;a.pack=null;current=null;result=null;lastModel=recipe="";a.done=false;remember();a.render();a.worker.execute(()->discard(old));
    }
    // Work only on the app-private copy, never the URI chosen by the user.
    private File prepareZip(File file)throws Exception{
        File temp=new File(file.getParentFile(),"utf8-"+UUID.randomUUID()+".zip");
        try{
            if(Engine.prepareZip(a.getApplicationContext(),file,temp)){
                Files.move(temp.toPath(),file.toPath(),StandardCopyOption.ATOMIC_MOVE,StandardCopyOption.REPLACE_EXISTING);
            }
            return file;
        }finally{Files.deleteIfExists(temp.toPath());}
    }
    File importFile(Uri uri)throws Exception{
        File dir=new File(root,UUID.randomUUID().toString().replace("-",""));
        Pack.require(dir.mkdirs(),"无法创建素材目录");File file=new File(dir,"source.zip");
        try(InputStream stream=a.getContentResolver().openInputStream(uri)){
            Pack.require(stream!=null,"文件不可读");BufferedInputStream in=new BufferedInputStream(stream,65536);
            in.mark(8);boolean pmx=in.read()=='P'&&in.read()=='M'&&in.read()=='X'&&in.read()==' ';in.reset();
            try(OutputStream out=new BufferedOutputStream(new FileOutputStream(file))){
                if(pmx){
                    String name="model.pmx";
                    try(android.database.Cursor c=a.getContentResolver().query(uri,new String[]{android.provider.OpenableColumns.DISPLAY_NAME},null,null,null)){
                        if(c!=null&&c.moveToFirst()){String n=c.getString(0);if(n!=null&&n.matches("(?i)[^/\\\\:\\p{Cntrl}]{1,180}\\.pmx"))name=n;}
                    }catch(RuntimeException ignored){}
                    try(ZipOutputStream zip=new ZipOutputStream(out)){zip.setLevel(1);zip.putNextEntry(new ZipEntry(name));Pack.copy(in,zip,Pack.MAX);zip.closeEntry();}
                }else Pack.copy(in,out,Pack.MAX);
            }
            if(!pmx){
                boolean nativeMesh=false;String nativeEdits=null;
                try(DataInputStream check=new DataInputStream(new FileInputStream(file))){int header=check.readInt();nativeMesh=header==0x4d455348||header==0x4b504b41;}
                if(!nativeMesh)prepareZip(file);
                if(!nativeMesh)try(ZipFile zip=new ZipFile(file)){
                    // Keep PMX priority. Otherwise the native reader checks MESH/KPKA signatures,
                    // including loose files and PAK entries without conventional extensions.
                    Pack.require(zip.size()<=6000,"ZIP 条目过多，最多 6000 项");
                    nativeMesh=true;Enumeration<? extends ZipEntry> list=zip.entries();
                    while(list.hasMoreElements()){
                        ZipEntry entry=list.nextElement();String n=entry.getName().replace('\\','/');
                        if(entry.isDirectory()||n.startsWith("__MACOSX/")||Pack.leaf(n).startsWith("._"))continue;
                        if(Pack.id(Pack.normalize(n)).endsWith(".pmx")){nativeMesh=false;break;}
                    }
                    ZipEntry project=zip.getEntry("atelier7/atelier-edits.json"),mesh=zip.getEntry("atelier7/source.mesh");
                    if(nativeMesh&&project!=null&&mesh!=null){
                        Pack.require(project.getSize()>0&&project.getSize()<=4500000&&mesh.getSize()>0&&mesh.getSize()<=Pack.MAX&&zip.size()==2,"原生网格工程不完整");
                        ByteArrayOutputStream bytes=new ByteArrayOutputStream();try(InputStream input=zip.getInputStream(project)){Pack.copy(input,bytes,4500000);}
                        nativeEdits=bytes.toString("UTF-8");Pack.require(nativeEdits.length()<=1500000,"编辑记录超限");new JSONObject(nativeEdits);
                    }
                }
                if(nativeMesh){
                    File old=new File(dir,"origin.bin");Pack.require(file.renameTo(old),"无法保留网格原件");
                    Engine.edit(a.getApplicationContext(),old,platform(),"","{}","import",file);
                    if(nativeEdits!=null){
                        Pack nativePack=new Pack(file);Pack.require(nativePack.models.size()==1,"原生工程网格数量异常");
                        nativePack.select(nativePack.models.get(0));prefs.edit().putString(editKey(nativePack),nativeEdits).apply();
                    }
                }
            }
            return file;
        }catch(Exception ex){discard(file);throw ex;}
    }
    void select(Pack p){
        if(current==null&&canResume())current=new File(new File(root,prefs.getString("id","")),"source.zip");
        File old=current;
        if(!p.file.equals(old)){result=null;recipe=lastModel="";a.worker.execute(()->discard(old));}
        a.pack=p;current=p.file;a.done=false;remember();
    }
    void configure(String command){
        if(command.matches("mode-[13]"))mode=command.charAt(5)-'0';
        else if(command.matches("quality-[0-2]"))quality=command.charAt(8)-'0';
        else return;
        remember();a.render();
    }
    String description(){return a.platform()+"  /  "+(mode==1?"工作台物理":mode==3?"静态":"未选择")+"  /  "+NAMES[quality];}
    void start(){
        if(a.pack==null){a.open();return;}
        if(mode!=1&&mode!=3){a.note("先选择工作台物理或静态");return;}
        final Pack p=a.pack;final String model=Pack.normalize(p.model),platform=a.ns?"switch":"pc",choice=""+mode,q=QUALITY[quality],label=description();
        final String changes=edits(p);
        a.work("准备离线制作 · 请保持前台",()->{
            JSONObject response;File input=p.file;
            try{
            if(!changes.equals("{}")){
                input=File.createTempFile("edited", ".zip",p.file.getParentFile());
                Engine.edit(a.getApplicationContext(),p.file,platform,p.model,changes,"apply",input);
            }
            JSONObject fx=effects(changes),bones=new JSONObject(changes).optJSONObject("bones");
            if(bones!=null&&bones.has("region"))fx.put("_region",bones.getJSONObject("region"));
            response=Engine.run(a.getApplicationContext(),input,platform,choice,q,model,fx.toString(),msg->a.runOnUiThread(()->{
                if(!a.busy||a.isDestroyed()||a.isFinishing())return;
                a.progress=msg;if(a.desk!=null)a.desk.progress(msg);
            }));
            }catch(Exception|LinkageError|OutOfMemoryError error){
                String msg=error instanceof OutOfMemoryError?"内存不足，请改用快速画质或减少贴图。":String.valueOf(error.getMessage());
                response=new JSONObject().put("status","error").put("message","制作中断："+msg.substring(0,Math.min(msg.length(),540)));
            }finally{if(!input.equals(p.file))input.delete();}
            final JSONObject r=response.put("editVersion",changes.hashCode());
            if(p.missing>0){JSONArray risks=r.optJSONArray("risks");if(risks==null)risks=new JSONArray();r.put("risks",risks.put(p.missing+" 项贴图未匹配，游戏内可能出现缺色或材质异常。"));}
            return ()->{
                recipe=label;lastModel=p.model;result=r;reveal=true;remember();
                if(a.fallback)a.note(r.optString("message"));
            };
        });
    }
    File artifact(String key){
        JSONObject r=result;File f=current;
        if(f==null||r==null||(!"ok".equals(r.optString("status"))&&!"risk".equals(r.optString("status"))&&!"report".equals(key)&&!"preview".equals(key)))return null;
        try{
            File target=new File(r.optString(key,"")).getCanonicalFile();
            String prefix=f.getParentFile().getCanonicalPath()+File.separator;
            if(!target.getPath().startsWith(prefix)||!target.getPath().substring(prefix.length()).matches("job-[a-f0-9]{32}/.+"))return null;
            return target.isFile()&&target.length()>0?target:null;
        }catch(IOException e){return null;}
    }
    String state(){
        JSONObject obj=new JSONObject();
        try{
            obj.put("ready",a.pack!=null).put("model",a.pack==null?"":a.pack.model).put("missing",a.pack==null?0:a.pack.missing);
            nativeInfo(obj,a.pack);
            obj.put("platform",a.platform()).put("mode",mode).put("quality",quality).put("recipe",recipe).put("lastModel",lastModel);
            obj.put("status",result==null?"":result.optString("status","error")).put("message",result==null?"":result.optString("message",""));
            obj.put("risks",result==null?new JSONArray():result.optJSONArray("risks"));
            obj.put("previewOnly",result!=null&&result.optBoolean("previewOnly"));
            obj.put("draft",result!=null&&result.optBoolean("draft"));
            if(result!=null&&result.has("motion"))obj.put("motion",result.optJSONObject("motion"));
            obj.put("fxCount",a.pack==null?0:effects(edits(a.pack)).length());
            obj.put("changed",result!=null&&(!recipe.equals(description())||!lastModel.equals(obj.optString("model"))||a.pack!=null&&result.optInt("editVersion","{}".hashCode())!=edits(a.pack).hashCode()));
            if(a.pack!=null&&mode==1&&result!=null&&!obj.optBoolean("changed")&&
               ("ok".equals(result.optString("status"))||"risk".equals(result.optString("status")))&&artifact("report")!=null)
                obj.put("physicsHits",result.optJSONArray("physicsHits"));
            obj.put("reveal",reveal);reveal=false;
            File preview=artifact("preview");if(preview!=null)obj.put("picture",preview.getParentFile().getName());
            JSONArray files=new JSONArray();for(String k:KEYS){File f=artifact(k);files.put(f==null?0:f.length());}obj.put("files",files);
        }catch(JSONException ignored){}
        return obj.toString();
    }
    void export(int i){
        File f=artifact(KEYS[i]);if(f==null){a.note("文件不可用，请重新制作");return;}
        String mime=f.getName().endsWith(".zip")?"application/zip":f.getName().endsWith(".json")?"application/json":"application/octet-stream";
        String name=f.getName();
        if(result!=null&&"risk".equals(result.optString("status")))name="未通过_"+name.replace("_MOTION_RISK","");
        Intent it=new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType(mime).putExtra(Intent.EXTRA_TITLE,name).putExtra(Intent.EXTRA_LOCAL_ONLY,true);
        try{a.startActivityForResult(it,SAVE+i);}catch(RuntimeException ex){a.note("无法启动系统文件选择器");}
    }
    void save(Uri uri,int i){
        File f=artifact(KEYS[i]);if(f==null){a.note("结果文件不可用");return;}
        a.work("正在保存 "+f.getName(),()->{
            try(InputStream in=new FileInputStream(f);OutputStream out=a.getContentResolver().openOutputStream(uri,"wt")){
                Pack.require(out!=null,"无法写入");Pack.require(Pack.copy(in,out,f.length())==f.length(),"文件写入不完整");
            }return ()->a.note("已保存到所选位置");
        });
    }
}
