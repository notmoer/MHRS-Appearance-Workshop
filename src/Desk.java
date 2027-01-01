package studio.zhapi.atelier;

import android.widget.*;
import android.webkit.*;
import android.view.*;
import android.graphics.*;
import android.net.Uri;
import java.io.*;
import java.util.zip.*;
import java.util.*;

final class Desk extends LinearLayout {
    static final String ORIGIN="https://appassets.androidplatform.net/";
    final WebView web;
    final Pack data;
    volatile boolean closed;
    final Main host;
    final ArrayList<String> images = new ArrayList<>();
    boolean ready;
    String meta() throws IOException {
        try {
            org.json.JSONObject j=new org.json.JSONObject();
            j.put("resume",data==null&&host.studio.canResume());
            if(data!=null){
                j.put("file",data.model);j.put("size",data.modelSize);j.put("version",String.format(Locale.US,"%.1f",data.pmxVersion));
                j.put("models",new org.json.JSONArray(data.models));j.put("images",new org.json.JSONArray(images));
                j.put("refs",new org.json.JSONArray(data.refs));j.put("linked",new org.json.JSONArray(data.linked));
                j.put("missing",data.missing);j.put("vertices",data.vertices);
                j.put("edit",new org.json.JSONObject(host.studio.edits(data)));j.put("nativeMesh",new File(data.file.getParentFile(),"origin.bin").isFile());
            }
            return j.toString();
        }catch(org.json.JSONException e){throw new IOException(e);}
    }
    void update(){
        if(closed||!ready)return;
        web.evaluateJavascript("window.statusDesk&&window.statusDesk("+host.ns+","+host.busy+","+host.done+","+org.json.JSONObject.quote(host.progress==null?"":host.progress)+","+host.compact+","+org.json.JSONObject.quote(host.order)+","+host.banner+")",null);
        updateStudio();
    }
    void updateStudio(){
        if(closed||!ready)return;
        web.evaluateJavascript("window.statusStudio&&window.statusStudio("+host.studio.state()+")",null);
    }
    void progress(String s){
        if(ready&&!closed)web.evaluateJavascript("window.showWork&&window.showWork("+org.json.JSONObject.quote(s)+")",null);
    }
    void dispatch(String id){
        if(closed||host.busy||host.desk!=this||id==null)return;
        switch(id){
          case "open":host.open();break;
          case "resume":if(data==null&&host.studio.canResume())host.studio.restore();break;
          case "export":host.export();break;
          case "ns":case "pc":host.ns=id.equals("ns");host.done=false;host.pref.edit().putBoolean("ns",host.ns).apply();update();break;
          case "clear":if(data!=null)host.clear();break;
          case "links":if(data!=null)host.details();break;
          case "layout":break;
          case "help":host.dialog("外观工坊 · 7.0","骨骼编辑 → 原生编辑：查看带权顶点、调整绑定点和父级、用笔刷修改权重。先另存工程 ZIP 保留编辑记录。\n\n原生另存：PMX 保留原贴图引用；MESH 保持原骨数和调色板。独立新链只保存在工程，未生成游戏物理。\n\n外观制作：仍按 pl279 重新适配，与原格式另存不同。只给带权骨设置物理。");break;
          case "make":host.studio.start();break;
          case "weights":case "lua":case "mesh":case "pmx":if(data!=null)host.studio.tool(id);break;
          default:if(id.matches("file-[0-3]"))host.studio.export(id.charAt(5)-'0');
          else if(id.startsWith("mode-")||id.startsWith("quality-"))host.studio.configure(id);
          else if(id.matches("layout-(012|021|102|120|201|210)-[01]-[01]-(base|dusk|milk)")){
              String[] mode=id.split("-");host.order=mode[1];host.compact="1".equals(mode[2]);host.banner="1".equals(mode[3]);
              host.pref.edit().putString("order",host.order).putBoolean("compact",host.compact).putBoolean("banner",host.banner).putString("palette",mode[4]).apply();
              update();host.note("横屏排版已保存");
          }else if(data!=null&&id.matches("model-[0-9]{1,4}")){
              int i=Integer.parseInt(id.substring(6));if(i<data.models.size()&&!data.models.get(i).equals(data.model))host.readModel(data.file,data.models.get(i));
          }
        }
    }
    Desk(Main m,Pack p){
        super(m);host=m;data=p;setOrientation(VERTICAL);setBackgroundColor(0xff10141a);
        if(p!=null){images.addAll(p.paths.values());Collections.sort(images);}

        web=new WebView(m);web.setBackgroundColor(0xff10242c);addView(web,new LayoutParams(-1,0,1));
        WebSettings s=web.getSettings();s.setJavaScriptEnabled(true);s.setAllowFileAccess(false);s.setAllowContentAccess(false);s.setCacheMode(WebSettings.LOAD_NO_CACHE);s.setSupportZoom(false);s.setTextZoom(100);s.setDomStorageEnabled(false);
        web.addJavascriptInterface(new Object(){
            @JavascriptInterface public int widthTenths(){return host.pref.getInt("outlineWidthTenths",140);}
            @JavascriptInterface public String palette(){return host.pref.getString("palette","base");}
            @JavascriptInterface public void saveWidth(int value){
                if(!closed&&value>=120&&value<=220)host.pref.edit().putInt("outlineWidthTenths",value).apply();
            }
        },"DirectoryLayout");
        if(data!=null)web.addJavascriptInterface(new Object(){
            @JavascriptInterface public void groups(String json,int request){
                if(closed||json==null||json.length()>1500000||request<1)return;
                host.runOnUiThread(()->{
                    if(closed||host.pack!=data||host.busy)return;
                    final String platform=host.studio.platform();
                    host.worker.execute(()->{
                        String answer;
                        try{
                            String result=app.zhapi.skin.Engine.edit(host.getApplicationContext(),data.file,platform,data.model,json,"groupcheck",data.file);
                            answer=new org.json.JSONArray(result).toString();
                        }catch(Exception|LinkageError|OutOfMemoryError ex){answer=org.json.JSONObject.quote("无法检查共用链："+ex.getMessage());}
                        final String value=answer;
                        host.runOnUiThread(()->{if(!closed&&host.pack==data)web.evaluateJavascript("window.chainAnswer7("+request+","+value+")",null);});
                    });
                });
            }
            @JavascriptInterface public void mapcheck(String json,int request){
                if(closed||json==null||json.length()>2200000||request<1)return;
                host.runOnUiThread(()->{
                    if(closed||host.pack!=data)return;
                    final String platform=host.studio.platform(),model=data.model;
                    host.worker.execute(()->{
                        String answer;
                        try{
                            String result=app.zhapi.skin.Engine.edit(host.getApplicationContext(),data.file,platform,model,json,"mapcheck",data.file);
                            answer=new org.json.JSONObject(result).toString();
                        }catch(Exception|LinkageError|OutOfMemoryError ex){answer=org.json.JSONObject.quote("权重检查失败："+ex.getMessage());}
                        final String value=answer;
                        host.runOnUiThread(()->{
                            if(!closed&&host.pack==data&&model.equals(data.model)&&platform.equals(host.studio.platform()))
                                web.evaluateJavascript("window.mapAnswer279("+request+","+value+")",null);
                        });
                    });
                });
            }
            @JavascriptInterface public boolean store(String s){
                if(closed||s==null||s.length()>1500000)return false;
                try{new org.json.JSONObject(s);host.studio.setEdits(data,s);return true;}catch(Exception e){return false;}
            }
        },"Project279");
        web.setWebViewClient(new WebViewClient(){
            @Override public void onPageFinished(WebView w,String url){if(!closed&&url.equals(ORIGIN+"view.html")){ready=true;update();}}
            @Override public boolean shouldOverrideUrlLoading(WebView w,WebResourceRequest r){
                if(!closed&&r.isForMainFrame()&&r.hasGesture()&&r.getUrl().toString().startsWith(ORIGIN+"action/"))dispatch(r.getUrl().getLastPathSegment());return true;}
            @Override public WebResourceResponse shouldInterceptRequest(WebView w,WebResourceRequest r){
                String url=r.getUrl().toString();
                if(!closed&&url.startsWith(ORIGIN))try{return serve(url.substring(ORIGIN.length()));}catch(Exception ignored){}
                return new WebResourceResponse("text/plain","UTF-8",404,"Not Found",null,new ByteArrayInputStream(new byte[0]));
            }
            @Override public boolean onRenderProcessGone(WebView w,RenderProcessGoneDetail d){if(!closed){m.fallback=true;m.releaseDesk();m.render();m.note("预览进程已停止，请尝试更小的模型");}return true;}
        });
        web.loadUrl(ORIGIN+"view.html");
    }
    WebResourceResponse response(String mime,InputStream stream){return new WebResourceResponse(mime,mime.equals("application/octet-stream")||mime.startsWith("image/")?null:"UTF-8",200,"OK",Collections.singletonMap("Cache-Control","no-store"),stream);}
    WebResourceResponse serve(String path)throws IOException{
        if(path.equals("studio.js")||path.equals("chain7.js")||path.equals("region2.js")||path.equals("compare2.js"))return response("application/javascript",getContext().getAssets().open(path));
        if(path.matches("motion/job-[a-f0-9]{32}/(before|after)-(bend|squat|roll)\\.png")){
            File report=host.studio.artifact("report");String[] parts=path.split("/");
            if(report!=null&&report.getParentFile().getName().equals(parts[1])){
                File f=new File(report.getParentFile(),parts[2]);
                if(f.isFile()&&f.getCanonicalFile().equals(f))return response("image/png",new FileInputStream(f));
            }
            throw new IOException();
        }
        if(path.equals("bones.js")||path.equals("fx.js")||path.equals("material.js")||path.equals("brush7.js")||path.equals("rig7.js")||path.equals("skin7.js"))return response("application/javascript",getContext().getAssets().open(path));
        if(path.equals("empty279.json"))return response("application/json",getContext().getAssets().open(path));
        if(path.equals("studio.css")||path.equals("palette.css")||path.equals("finder.css"))return response("text/css",getContext().getAssets().open(path));
        if(path.equals("finder.js"))return response("application/javascript",getContext().getAssets().open(path));
        if(path.matches("picture/job-[a-f0-9]{32}")){
            File f=host.studio.artifact("preview");
            if(f!=null&&path.equals("picture/"+f.getParentFile().getName()))return response("image/png",new FileInputStream(f));
            throw new IOException();
        }
        if(path.equals("desk.css"))return response("text/css",getContext().getAssets().open(path));
        if(path.equals("desk.js")||path.equals("view.html")||path.equals("three.js")||path.equals("stage.js")||path.equals("pmx.js"))return response(path.endsWith("js")?"application/javascript":"text/html",getContext().getAssets().open(path));
        if(path.equals("meta"))return response("application/json",new ByteArrayInputStream(meta().getBytes("UTF-8")));
        if(data==null)throw new IOException();
        if(path.equals("bone-protection")){
            try{
                String result=app.zhapi.skin.Engine.edit(host.getApplicationContext(),data.file,"switch",data.model,"{}","protected",data.file);
                return response("application/json",new ByteArrayInputStream(result.getBytes("UTF-8")));
            }catch(Exception|LinkageError|OutOfMemoryError err){throw new IOException("骨骼依赖检查失败",err);}
        }
        if(path.matches("image/[0-9]{1,4}"))return texture(images.get(Integer.parseInt(path.substring(6))));
        if(path.equals("model")||path.equals("skin-meta")||path.equals("skin-map")||path.equals("skin-weights")){
            final ZipFile z=new ZipFile(data.file);
            try{String name=data.model;
                if(!path.equals("model")){
                    Pack.require(name.matches("mesh_[0-9]{3,5}\\.pmx")&&new File(data.file.getParentFile(),"origin.bin").isFile(),"非游戏网格");
                    name=path.equals("skin-meta")?"mesh-preview.json":"original/"+name.substring(0,name.length()-4)+".skin8"+(path.equals("skin-map")?".indices":"");
                }
                ZipEntry e=z.getEntry(name);Pack.require(e!=null&&e.getSize()<=96*Pack.MB,"预览文件过大或缺失");
                return response("application/octet-stream",new FilterInputStream(z.getInputStream(e)){
                    public void close()throws IOException{try{super.close();}finally{z.close();}}
                });
            }catch(Exception e){z.close();throw e;}
        }
        if(!path.matches("tex/[0-9]{1,4}"))throw new IOException();
        int index=Integer.parseInt(path.substring(4));String raw=data.linked.get(index);Pack.require(raw!=null,"缺图");
        return texture(raw);
    }
    synchronized WebResourceResponse texture(String raw)throws IOException{
        try(ZipFile zip=new ZipFile(data.file)){
            ZipEntry e=zip.getEntry(raw);Pack.require(!closed&&e.getSize()<=64*Pack.MB,"贴图超限");
            BitmapFactory.Options opt=new BitmapFactory.Options();opt.inJustDecodeBounds=true;
            try(InputStream in=zip.getInputStream(e)){BitmapFactory.decodeStream(in,null,opt);}
            int size=Math.max(opt.outHeight,opt.outWidth);Pack.require(opt.outHeight>0&&opt.outWidth>0&&size<=16384,"格式不支持");
            int max=data.dest.size()<=10?1536:data.dest.size()<=45?1024:512;
            opt.inJustDecodeBounds=false;opt.inSampleSize=1;while(size/opt.inSampleSize>max)opt.inSampleSize*=2;
            Bitmap bmp;try(InputStream in=zip.getInputStream(e)){bmp=BitmapFactory.decodeStream(in,null,opt);}
            Pack.require(bmp!=null,"解码失败");
            try{ByteArrayOutputStream out=new ByteArrayOutputStream();bmp.compress(Bitmap.CompressFormat.PNG,100,out);return response("image/png",new ByteArrayInputStream(out.toByteArray()));}finally{bmp.recycle();}
        }
    }
    void dispose(){closed=true;removeView(web);web.stopLoading();web.destroy();}
}
