package app.zhapi.skin;

import android.content.Context;
import com.chaquo.python.Python;
import com.chaquo.python.android.AndroidPlatform;
import java.io.*;
import java.util.UUID;
import java.util.function.Consumer;
import java.util.zip.ZipEntry;
import java.util.zip.ZipInputStream;
import org.json.JSONObject;

public final class Engine {
    public static final class Listener {
        private final Consumer<String> callback;
        Listener(Consumer<String> callback) {this.callback=callback;}
        public void accept(String message) {callback.accept(message);}
    }
    private static File extract(Context c) throws Exception {
        File home=new File(c.getFilesDir(),"studio-"+c.getPackageManager().getPackageInfo(c.getPackageName(),0).lastUpdateTime);
        File dest=new File(home,"engine_data");
        if(dest.isDirectory())return home;
        File temp=new File(home,"unpacking-"+UUID.randomUUID());
        if(!temp.mkdirs())throw new IOException("无法准备内部目录");
        String prefix=temp.getCanonicalPath()+File.separator;
        try(ZipInputStream in=new ZipInputStream(new BufferedInputStream(c.getAssets().open("engine.zip")))) {
            byte[] b=new byte[131072];ZipEntry e;
            while((e=in.getNextEntry())!=null){
                File f=new File(temp,e.getName());
                if(!f.getCanonicalPath().startsWith(prefix))throw new IOException("引擎文件路径异常");
                if(e.isDirectory())continue;
                f.getParentFile().mkdirs();
                if(!f.createNewFile())throw new IOException("重复引擎文件");
                try(FileOutputStream os=new FileOutputStream(f)){
                    int n;while((n=in.read(b))!=-1)os.write(b,0,n);
                }
            }
        }
        for(String edition:new String[]{"pc","switch"}){
            if(!new File(temp,edition+"/template/pl279.inventory.json").isFile())throw new IOException("内置模板不完整");
        }
        if(!temp.renameTo(dest))throw new IOException("无法就绪，请检查剩余空间");
        return home;
    }
    /** Both Java and Python must read the same canonical UTF-8 directory. */
    public static synchronized boolean prepareZip(Context c,File input,File output) {
        if(!Python.isStarted())Python.start(new AndroidPlatform(c));
        return Python.getInstance().getModule("zipnames").callAttr("normalize_archive",
            input.getAbsolutePath(),output.getAbsolutePath()).toBoolean();
    }
    public static synchronized String edit(Context c,File input,String platform,String selection,String edits,String kind,File output) throws Exception {
        File home=extract(c);
        if(!Python.isStarted())Python.start(new AndroidPlatform(c));
        String so=new File(c.getApplicationInfo().nativeLibraryDir,"libspatial.so").getAbsolutePath();
        return Python.getInstance().getModule("edit279").callAttr("process",home.getAbsolutePath(),so,input.getAbsolutePath(),platform,selection,edits,kind,output.getAbsolutePath()).toString();
    }
    public static synchronized JSONObject run(Context c,File input,String platform,String mode,String quality,String selection,String effects,Consumer<String> progress) throws Exception {
        File home=extract(c);
        if(!Python.isStarted()){
            progress.accept("启动本地转换引擎…");
            Python.start(new AndroidPlatform(c));
        }
        String so=new File(c.getApplicationInfo().nativeLibraryDir,"libspatial.so").getAbsolutePath();
        return new JSONObject(Python.getInstance().getModule("mobile").callAttr("run",home.getAbsolutePath(),so,input.getAbsolutePath(),platform,mode,quality,selection,effects,new Listener(progress)).toString());
    }
}
