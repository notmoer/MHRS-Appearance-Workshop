package studio.zhapi.atelier;

import android.app.*;
import android.content.*;
import android.graphics.*;
import android.graphics.drawable.*;
import android.net.Uri;
import android.os.*;
import android.text.TextUtils;
import android.view.*;
import android.widget.*;
import java.io.*;
import java.util.*;
import java.util.concurrent.*;
import static android.view.ViewGroup.LayoutParams.*;

public final class Main extends Activity {
    static final int BG=0xfff4f5ef,INK=0xff143638,GREEN=0xff12695e,MUTED=0xff5c716e,
        SOFT=0xffe1f1e9,LINE=0xffdce5df,WHITE=0xffffffff,ORANGE=0xff995215,GOLD=0xffffdda1;
    static final int OPEN=41,SAVE=42;
    LinearLayout screen,body; ScrollView scroll;
    Bitmap sky; SharedPreferences pref; Pack pack;
    boolean ns,compact,banner,edit,busy,done; String order,progress;
    File prepared; int space;
    Desk desk; boolean fallback;
    final ExecutorService worker=Executors.newSingleThreadExecutor();
    final String[] names={"素材文件","制作平台","素材检查"};
    int dp(int n){return Math.round(n*getResources().getDisplayMetrics().density);}
    LinearLayout box(boolean row){LinearLayout v=new LinearLayout(this);v.setOrientation(row?LinearLayout.HORIZONTAL:LinearLayout.VERTICAL);v.setGravity(Gravity.CENTER_VERTICAL);return v;}
    void pad(View v,int x,int y){v.setPadding(dp(x),dp(y),dp(x),dp(y));}
    GradientDrawable shape(int color,int rad,int edge){
        GradientDrawable d=new GradientDrawable();d.setColor(color);d.setCornerRadius(dp(rad));
        if(edge!=0)d.setStroke(dp(1),edge);return d;
    }
    void put(LinearLayout p,View v,int top){LinearLayout.LayoutParams l=new LinearLayout.LayoutParams(MATCH_PARENT,WRAP_CONTENT);l.topMargin=dp(top);p.addView(v,l);}
    void flex(LinearLayout p,View v,int left){LinearLayout.LayoutParams l=new LinearLayout.LayoutParams(0,WRAP_CONTENT,1);l.leftMargin=dp(left);p.addView(v,l);}
    TextView txt(String s,int size,int color,boolean bold){
        TextView t=new TextView(this);t.setText(s);t.setTextColor(color);t.setTextSize(size);t.setGravity(Gravity.CENTER_VERTICAL);t.setIncludeFontPadding(false);
        if(bold)t.setTypeface(Typeface.DEFAULT_BOLD);return t;
    }
    void click(View v,Runnable fn){
        v.setFocusable(true);v.setOnClickListener(w->{if(!busy)fn.run();});
        v.setForeground(new RippleDrawable(android.content.res.ColorStateList.valueOf(0x2680b9a9),null,shape(WHITE,14,0)));
    }
    TextView btn(String s,int fg,int bg,Runnable fn){
        TextView t=txt(s,14,fg,true);t.setGravity(Gravity.CENTER);t.setMinHeight(dp(48));pad(t,10,9);
        t.setBackground(shape(bg,14,bg==WHITE?LINE:0));click(t,fn);return t;
    }
    TextView badge(String s,int color,int bg){TextView t=txt(s,12,color,true);t.setBackground(shape(bg,9,0));pad(t,9,5);return t;}
    void load(){ns=pref.getBoolean("ns",true);order=pref.getString("order","012");banner=pref.getBoolean("banner",true);compact=pref.getBoolean("compact",false);}
    Studio studio;
    @Override public void onCreate(Bundle state){
        super.onCreate(state);pref=getSharedPreferences("layout",MODE_PRIVATE);load();studio=new Studio(this);
        try(InputStream f=getAssets().open("sky.png")){sky=BitmapFactory.decodeStream(f);}catch(IOException ignored){}
        screen=box(false);screen.setBackgroundColor(0xff10141a);screen.setGravity(Gravity.TOP|Gravity.CENTER_HORIZONTAL);
        if(Build.VERSION.SDK_INT>=30){
            getWindow().setDecorFitsSystemWindows(false);
            screen.setOnApplyWindowInsetsListener((v,in)->{
                Insets i=in.getInsets(WindowInsets.Type.systemBars()|WindowInsets.Type.displayCutout());
                v.setPadding(i.left,i.top,i.right,i.bottom);return in;});
            screen.post(()->{if(screen.getWindowInsetsController()!=null)screen.getWindowInsetsController().setSystemBarsAppearance(0,24);});
            getWindow().setNavigationBarColor(Color.TRANSPARENT);
        }
        getWindow().setStatusBarColor(0xff171d25);
        setContentView(screen);
        if(state!=null){
            String tmp=state.getString("waiting","");
            if(tmp.matches("out[0-9]+\\.zip"))prepared=new File(getCacheDir(),tmp);
        }
        if(state!=null&&state.containsKey("source"))studio.restore();else render();
    }
    @Override protected void onSaveInstanceState(Bundle b){super.onSaveInstanceState(b);if(prepared!=null)b.putString("waiting",prepared.getName());if(pack!=null){b.putString("source",pack.file.getName());b.putString("model",pack.model);}}
    void releaseDesk(){if(desk!=null){Desk prev=desk;desk=null;screen.removeView(prev);prev.dispose();}}
    @Override protected void onDestroy(){releaseDesk();worker.shutdownNow();super.onDestroy();}
    @Override public void onBackPressed(){
        if(busy){note("正在处理，请稍候");return;}
        if(desk!=null){Desk d=desk;d.web.evaluateJavascript("!!(window.deskBack && window.deskBack())",r->{if(desk==d&&!"true".equals(r))finish();});return;}
        if(edit){edit=false;load();render();return;}super.onBackPressed();
    }
    void show3D(){if(fallback)note("3D 预览需启用 Android 系统 WebView");}
    void render(){
        if(!fallback&&!edit){
            if(desk!=null&&desk.data!=pack)releaseDesk();
            if(desk==null){
                screen.removeAllViews();
                try{desk=new Desk(this,pack);screen.addView(desk,MATCH_PARENT,MATCH_PARENT);}
                catch(RuntimeException e){fallback=true;note("WebView 无法启动，已切换基础模式");render();return;}
            }
            desk.update();return;
        }
        releaseDesk();
        int old=scroll==null?0:scroll.getScrollY();screen.removeAllViews();space=compact?8:14;
        LinearLayout page=box(false);page.setBackgroundColor(BG);page.setGravity(Gravity.TOP);
        int width=getResources().getConfiguration().screenWidthDp;
        screen.addView(page,new LinearLayout.LayoutParams(width>600?dp(580):MATCH_PARENT,MATCH_PARENT));
        LinearLayout top=box(true);pad(top,18,6);
        ImageView mark=new ImageView(this);mark.setImageDrawable(getApplicationInfo().loadIcon(getPackageManager()));
        mark.setBackground(shape(INK,11,0));mark.setClipToOutline(true);top.addView(mark,dp(34),dp(34));
        flex(top,txt(edit?"编辑排版":"外观工坊",21,INK,true),10);
        top.addView(btn(edit?"取消":"编辑排版",GREEN,SOFT,()->{if(edit)load();edit=!edit;render();scroll.scrollTo(0,0);}));put(page,top,0);
        scroll=new ScrollView(this);scroll.setVerticalScrollBarEnabled(false);body=box(false);pad(body,16,8);scroll.addView(body,new ScrollView.LayoutParams(MATCH_PARENT,WRAP_CONTENT));
        page.addView(scroll,new LinearLayout.LayoutParams(MATCH_PARENT,0,1));
        if(edit)options();
        if(banner)hero();
        for(int i=0;i<order.length();i++)section(order.charAt(i)-'0',i);
        TextView cache=txt(pack==null?"仅在应用内缓存  ·  导出时选择保存位置":"私有缓存  ·  "+String.format(Locale.ROOT,"%.2f MB",pack.file.length()/(double)Pack.MB)+"    清除缓存",12,MUTED,false);
        cache.setGravity(Gravity.CENTER);cache.setMinHeight(dp(48));if(pack!=null&&!edit)click(cache,this::clear);put(body,cache,0);
        LinearLayout foot=box(false);foot.setBackground(shape(WHITE,20,LINE));pad(foot,16,12);
        if(busy){ProgressBar bar=new ProgressBar(this,null,android.R.attr.progressBarStyleHorizontal);bar.setIndeterminate(true);put(foot,bar,0);}
        else if(!edit){TextView hint=txt(done?"已保存到所选位置":"基础模式 · 请启用系统 WebView 使用制作与预览",12,MUTED,false);hint.setGravity(Gravity.CENTER);put(foot,hint,0);}
        String action=edit?"保存排版":pack==null?"导入素材":pack.missing>0?"查看缺失贴图":"一键制作 "+platform()+" 工程包";
        TextView primary=btn(busy?progress:action,WHITE,busy?MUTED:GREEN,()->{
            if(edit){pref.edit().putString("order",order).putBoolean("compact",compact).putBoolean("banner",banner).apply();edit=false;render();note("已保存排版");}
            else if(pack==null)open();else if(pack.missing>0)details();else export();});
        primary.setTextSize(16);primary.setMinHeight(dp(52));put(foot,primary,edit?0:9);put(page,foot,0);
        ScrollView current=scroll;current.post(()->current.scrollTo(0,old));
    }
    void hero(){
        FrameLayout f=new FrameLayout(this);f.setBackground(shape(INK,22,0));f.setClipToOutline(true);
        ImageView image=new ImageView(this);image.setImageBitmap(sky);image.setScaleType(ImageView.ScaleType.FIT_XY);f.addView(image,MATCH_PARENT,MATCH_PARENT);
        LinearLayout words=box(false);pad(words,18,compact?13:19);words.setMinimumHeight(dp(compact?96:123));
        TextView small=txt("MHRS   /   PL279",11,GOLD,true);small.setLetterSpacing(.13f);put(words,small,0);
        put(words,txt(pack==null?"新建外观":Studio.nativeMesh(pack)?"游戏 MESH":pack.missing>0?"待补贴图":"素材已就绪",compact?21:24,WHITE,true),8);
        put(words,txt(pack==null?"PMX / MESH / PAK / ZIP":platform()+"  ·  "+pack.vertices+" 顶点",12,0xffc3e3da,false),5);
        f.addView(words,new FrameLayout.LayoutParams(WRAP_CONTENT,WRAP_CONTENT));put(body,f,edit?space:0);
    }
    void options(){
        LinearLayout row=box(true);
        flex(row,btn(compact?"紧凑间距":"标准间距",GREEN,WHITE,()->{compact=!compact;render();}),0);
        flex(row,btn(banner?"隐藏封面":"显示封面",GREEN,WHITE,()->{banner=!banner;render();}),6);
        flex(row,btn("恢复默认",GREEN,WHITE,()->{order="012";compact=false;banner=true;render();}),6);
        put(body,row,0);put(body,txt("用上下箭头调整分区，保存后生效。",13,MUTED,false),10);
    }
    void move(int pos,int by){char[] ar=order.toCharArray();int to=pos+by;if(to<0||to>=3)return;char c=ar[to];ar[to]=ar[pos];ar[pos]=c;order=new String(ar);render();}
    void section(int id,int pos){
        LinearLayout panel=box(false);panel.setBackground(shape(WHITE,19,LINE));pad(panel,compact?12:16,compact?10:15);
        LinearLayout head=box(true);head.addView(badge("0"+(pos+1),GREEN,SOFT));flex(head,txt(names[id],16,INK,true),9);
        if(edit){for(int by:new int[]{-1,1}){boolean ok=pos+by>=0&&pos+by<3;TextView arrow=btn(by<0?"↑":"↓",ok?GREEN:0xffc4cfce,WHITE,()->move(pos,by));arrow.setTextSize(20);arrow.setEnabled(ok);arrow.setContentDescription(names[id]+(by<0?"上移":"下移"));head.addView(arrow,dp(46),dp(48));}}
        else if(id==1)head.addView(txt(ns?"Switch":"Steam",13,MUTED,false));
        else if(id==2)head.addView(badge(pack==null?"待导入":pack.missing>0?"缺 "+pack.missing+" 项":Studio.nativeMesh(pack)?"贴图 "+pack.nativeTextures+" 张":pack.refs.isEmpty()?"无贴图引用":"已关联",pack!=null&&pack.missing>0?ORANGE:GREEN,pack!=null&&pack.missing>0?0xffffefda:SOFT));
        put(panel,head,0);LinearLayout row=box(true);
        if(id==0){
            flex(row,btn(pack==null?"↓  导入素材":"↓  更换素材",WHITE,INK,()->{if(!edit)open();}),0);
            TextView out=btn("↑  导出 ZIP",pack==null?MUTED:GREEN,pack==null?BG:SOFT,()->{if(!edit)export();});
            flex(row,out,10);put(panel,row,space);
            if(pack!=null)put(panel,btn("查看 3D 模型    ›",GREEN,SOFT,this::show3D),8);
            if(pack!=null){TextView name=txt(Pack.leaf(pack.model.replace('\\','/'))+(pack.models.size()>1?"   ·   切换模型  ›":""),13,GREEN,false);name.setMaxLines(2);name.setEllipsize(TextUtils.TruncateAt.MIDDLE);name.setMinHeight(dp(40));if(!edit)click(name,()->choose(pack));put(panel,name,5);}
        }else if(id==1){
            for(boolean pick:new boolean[]{true,false}){
                boolean selected=ns==pick;TextView t=btn((selected?"✓   ":"")+(pick?"NS":"PC"),selected?GREEN:INK,selected?SOFT:BG,()->{if(edit||ns==pick)return;ns=pick;done=false;pref.edit().putBoolean("ns",ns).apply();render();});
                t.setBackground(shape(selected?SOFT:BG,13,selected?GREEN:0));t.setSelected(selected);t.setTextSize(16);flex(row,t,pick?0:10);
            }put(panel,row,space);
            if(!edit&&Studio.nativeMesh(pack))put(panel,btn("外观制作 · 计算骨骼",WHITE,GREEN,this::nativeBones),8);
        }else{
            if(pack==null)put(panel,txt("导入后自动查找模型，匹配贴图路径。",13,MUTED,false),space);
            else{
                flex(row,txt(Studio.nativeMesh(pack)?nativeTextures():"模型  "+pack.models.size()+"     贴图  "+pack.images+"     关联  "+(pack.refs.size()-pack.missing)+"/"+pack.refs.size(),13,MUTED,false),0);
                row.addView(txt("明细  ›",13,GREEN,true));row.setMinimumHeight(dp(44));if(!edit)click(row,this::details);put(panel,row,6);
            }
        }
        put(body,panel,pos==0&&!banner&&!edit?0:space);
    }
    String platform(){return ns?"NS":"PC";}
    void note(String s){Toast.makeText(this,s,Toast.LENGTH_SHORT).show();}
    void dialog(String title,String message){new AlertDialog.Builder(this).setTitle(title).setMessage(message).setPositiveButton("知道了",null).show();}
    void clear(){new AlertDialog.Builder(this).setTitle("清除当前缓存？").setMessage("清除当前素材副本和未导出的制作结果。原始文件与已导出文件不受影响。").setPositiveButton("清除",(d,i)->studio.clear()).setNegativeButton("保留",null).show();}
    void nativeBones(){
        new AlertDialog.Builder(this).setTitle("计算骨骼 · 原始模型，不含编辑，不回写")
            .setSingleChoiceItems(new String[]{"当前模型 · "+pack.model,"全部模型 · "+pack.models.size()+" 个"},0,null)
            .setNegativeButton("取消",null).setPositiveButton("导出骨骼与权重 ZIP",(d,i)->studio.tool(((AlertDialog)d).getListView().getCheckedItemPosition()==1?"nativeall":"nativebones")).show();
    }
    String nativeTextures(){return "当前 MESH · "+pack.nativeMatched+"/"+pack.nativeParts+" 个部件匹配贴图，共使用 "+pack.nativeTextures+" 张";}
    void details(){
        StringBuilder info=new StringBuilder(pack.model+"\n\n");
        if(Studio.nativeMesh(pack)){
            info.append(nativeTextures()).append("。\n");
            if(pack.nativeMatched<pack.nativeParts)info.append("未匹配部件使用材质色。可将对应的 MESH、MDF2 和 TEX 保留原目录打包后再导入。\n");
        }
        if(pack.missing>0)info.append("请补齐缺图或处理同名冲突，再重新导入。\n\n");
        if(pack.refs.isEmpty()&&!Studio.nativeMesh(pack))info.append("PMX 中没有外部贴图引用。\n");
        for(int pass=0;pass<2;pass++)for(int i=0;i<pack.refs.size();i++){
            String found=pack.linked.get(i);if((found==null)!=(pass==0))continue;
            if(info.length()>16000){info.append("\n仅显示部分路径");pass=2;break;}
            info.append(found==null?"未匹配：":"✓  ").append(pack.refs.get(i)).append("\n");
            if(found!=null)info.append("→ ").append(found).append("\n");
        }dialog("贴图关联明细",info.toString());
    }
    void open(){
        if(pack==null&&!studio.canResume()){pick();return;}
        new AlertDialog.Builder(this).setTitle("更换素材？").setMessage("新素材导入成功后会替换当前缓存和制作结果，请先导出需要的文件。").setNegativeButton("取消",null).setPositiveButton("选择文件",(d,i)->pick()).show();
    }
    void pick(){
        Intent it=new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("*/*").putExtra(Intent.EXTRA_LOCAL_ONLY,true);
        try{startActivityForResult(it,OPEN);}catch(ActivityNotFoundException e){dialog("无法打开文件","请启用系统文件管理器。");}
    }
    interface Work{Runnable run()throws Exception;}
    void work(String title,Work w){
        busy=true;progress=title;screen.setKeepScreenOn(true);render();worker.execute(()->{
            try{Runnable then=w.run();runOnUiThread(()->{if(isDestroyed()||isFinishing())return;busy=false;screen.setKeepScreenOn(false);then.run();render();});}
            catch(Exception|LinkageError|OutOfMemoryError e){runOnUiThread(()->{if(isDestroyed()||isFinishing())return;busy=false;screen.setKeepScreenOn(false);render();dialog("未能完成",e instanceof OutOfMemoryError?"内存不足，请尝试快速画质或较小的模型。":e instanceof java.util.zip.ZipException?"请使用未加密的 UTF-8 标准 ZIP 文件。":e.getMessage()==null?"请检查文件格式和可用空间。":e.getMessage());});}
        });
    }
    void choose(Pack p){
        if(p.models.size()==1){dialog("当前模型",p.model);return;}
        new AlertDialog.Builder(this).setTitle(Studio.nativeMesh(p)?"选择游戏 MESH 模型":"选择一个 PMX 模型").setItems(p.models.toArray(new String[0]),(d,i)->readModel(p.file,p.models.get(i)))
            .setOnCancelListener(d->studio.discardUnselected(p)).setNegativeButton("取消",(d,i)->studio.discardUnselected(p)).show();
    }
    void readModel(File file,String name){
        boolean current=pack!=null&&pack.file.equals(file);
        work("正在匹配模型与贴图…",()->{
            try{Pack p=new Pack(file);p.select(name);return ()->use(p);}
            catch(Exception e){if(!current)studio.discard(file);throw e;}
        });
    }
    void use(Pack p){studio.select(p);}
    void ingest(Uri uri){
        work("正在检查 ZIP / PMX / MESH / PAK…",()->{
            File file=studio.importFile(uri);
            try{
                Pack p=new Pack(file);
                if(Studio.nativeMesh(p)&&p.preferredNative!=null&&p.models.contains(p.preferredNative)){
                    p.select(p.preferredNative);return ()->use(p);
                }
                if(p.models.size()>1)return ()->choose(p);
                p.select(p.models.get(0));return ()->use(p);
            }catch(Exception e){studio.discard(file);throw e;}
        });
    }
    void export(){
        if(pack==null){note("请先导入模型 ZIP");return;}if(pack.missing>0){details();return;}
        done=false;work("正在制作 "+platform()+" 工程包…",()->{
            File file=File.createTempFile("out",".zip",getCacheDir());
            try{
                pack.recipe=studio.edits(pack);
                if(Studio.nativeMesh(pack)){
                    app.zhapi.skin.Engine.edit(getApplicationContext(),pack.file,studio.platform(),pack.model,pack.recipe,"meshproject",file);
                }else try(OutputStream out=new FileOutputStream(file)){pack.export(out,ns);}
            }
            catch(Exception e){file.delete();throw e;}
            return ()->{prepared=file;Intent it=new Intent(Intent.ACTION_CREATE_DOCUMENT).setType("application/zip").addCategory(Intent.CATEGORY_OPENABLE).putExtra(Intent.EXTRA_TITLE,"pl279_"+platform()+"_工程.zip");
                try{startActivityForResult(it,SAVE);}catch(ActivityNotFoundException e){file.delete();prepared=null;dialog("无法保存","请启用系统文件管理器。");}};
        });
    }
    @Override public void onActivityResult(int request,int result,Intent it){
        super.onActivityResult(request,result,it);Uri uri=result==RESULT_OK&&it!=null?it.getData():null;
        if(uri!=null&&!"content".equals(uri.getScheme())){note("请使用系统文件选择器");return;}
        if(request>=Studio.SAVE&&request<Studio.SAVE+4){if(uri!=null)studio.save(uri,request-Studio.SAVE);return;}
        if(request==Studio.SAVE+4){studio.saveTool(uri);return;}
        if(request==OPEN&&uri!=null)ingest(uri);
        if(request==SAVE){File file=prepared;prepared=null;
            if(uri==null){if(file!=null)file.delete();return;}
            if(file==null||!file.isFile()){dialog("缓存已失效","请重新制作工程包。");return;}
            work("正在保存…",()->{
                try(InputStream in=new FileInputStream(file);OutputStream out=getContentResolver().openOutputStream(uri,"wt")){
                    Pack.require(out!=null,"无法写入所选位置");Pack.copy(in,out,file.length());
                }finally{file.delete();}
                return ()->{done=true;render();note("已保存 "+platform()+" 工程 ZIP");};
            });
        }
    }
}
