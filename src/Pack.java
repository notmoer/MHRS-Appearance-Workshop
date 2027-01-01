package studio.zhapi.atelier;

import java.io.*;
import java.nio.charset.*;
import java.util.*;
import java.util.zip.*;

/** No extraction to shared storage. Only copy the selected mesh and linked textures. */
final class Pack {
    static final long MB=1048576L, MAX=512*MB;
    final File file;
    final List<String> models=new ArrayList<>();
    final Map<String,String> paths=new HashMap<>(), leaves=new HashMap<>();
    final List<String> refs=new ArrayList<>(), linked=new ArrayList<>();
    final LinkedHashMap<String,String> dest=new LinkedHashMap<>();
    String model; long modelSize; float pmxVersion;
    int images,vertices,missing,offset,tail;
    int nativeMatched,nativeParts,nativeTextures;
    String preferredNative="";
    final Map<String,int[]> nativeStats=new HashMap<>();
    Charset encoding;
    static String leaf(String name){return name.substring(name.lastIndexOf('/')+1);}
    static String id(String name){return name.toLowerCase(Locale.ROOT);}
    static void require(boolean ok,String why)throws IOException{if(!ok)throw new IOException(why);}
    static long copy(InputStream in,OutputStream out,long limit)throws IOException{
        byte[] buf=new byte[65536]; long count=0; int n;
        while((n=in.read(buf))!=-1){
            if(Thread.currentThread().isInterrupted())throw new InterruptedIOException();
            count+=n;require(count<=limit,"文件超出容量限制");out.write(buf,0,n);
        } return count;
    }
    Pack(File f)throws IOException{
        file=f; long total=0;
        try(ZipFile z=new ZipFile(f)){
            require(z.size()<=6000,"ZIP 条目过多，最多 6000 项");
            Enumeration<? extends ZipEntry> all=z.entries();
            Set<String> names=new HashSet<>();
            while(all.hasMoreElements()){
                ZipEntry e=all.nextElement();String raw=e.getName(),s=raw.replace('\\','/');
                require(s.length()<1024&&!s.startsWith("/")&&!s.contains(":")&&!s.contains("\0")&&!('/'+s+'/').contains("/../"),"压缩包路径不安全");
                if(e.isDirectory()||s.startsWith("__MACOSX/")||leaf(s).startsWith("._"))continue;
                require(e.getSize()>=0&&e.getSize()<=MAX&& (total+=e.getSize())<=1024*MB,"解压后单文件上限 512 MB，总计 1 GB");
                s=normalize(s);String k=id(s);require(names.add(k),"ZIP 内存在重名路径，请整理后重试");
                if(k.endsWith(".pmx"))models.add(raw);
                if(k.equals("native-stats.tsv")&&e.getSize()<=16384&&z.getEntry("mesh-preview.json")!=null){
                    int best=-1;
                    try(BufferedReader in=new BufferedReader(new InputStreamReader(z.getInputStream(e),StandardCharsets.UTF_8))){
                        String line;
                        while((line=in.readLine())!=null){
                            if(!line.matches("mesh_[0-9]{3}\\.pmx(\\t[0-9]{1,8}){4}"))continue;
                            String[] v=line.split("\\t");int faces=Integer.parseInt(v[1]);
                            nativeStats.put(v[0],new int[]{Integer.parseInt(v[2]),Integer.parseInt(v[3]),Integer.parseInt(v[4])});
                            if(faces>best){best=faces;preferredNative=v[0];}
                        }
                    }
                }
                if(k.matches(".*\\.(png|jpe?g|bmp|dds|tga|webp|spa|sph|tiff?|gif)")){
                    images++; paths.put(k,raw); String base=leaf(k);
                    leaves.put(base,leaves.containsKey(base)?"":raw);
                }
            }
        }
        require(!models.isEmpty(),"没找到 PMX 模型。请把模型和贴图一起打成 ZIP。");
        Collections.sort(models);
    }
    static String normalize(String s){
        ArrayList<String> parts=new ArrayList<>();
        for(String p:s.replace('\\','/').split("/")){
            if(p.isEmpty()||p.equals("."))continue;
            if(p.equals("..")){if(parts.isEmpty())return "";parts.remove(parts.size()-1);}else parts.add(p);
        }
        StringBuilder b=new StringBuilder();for(String p:parts){if(b.length()>0)b.append('/');b.append(p);}return b.toString();
    }
    static class Reader extends DataInputStream {
        int pos;
        Reader(InputStream s){super(new BufferedInputStream(s,65536));}
        int u()throws IOException{pos++;return readUnsignedByte();}
        int i()throws IOException{pos+=4;return Integer.reverseBytes(readInt());}
        void jump(int n)throws IOException{require(n>=0&&pos+n<=192*MB,"PMX 数据超出限制");pos+=n;while(n>0){int m=skipBytes(n);if(m==0)throw new EOFException();n-=m;}}
        String text(Charset c)throws IOException{int n=i();require(n>=0&&n<=4096,"贴图路径长度异常");byte[] bytes=new byte[n];readFully(bytes);pos+=n;return new String(bytes,c);}
    }
    void select(String key)throws IOException{
        model=null;require(models.contains(key),"模型不存在");
        refs.clear();linked.clear();dest.clear();missing=0;
        String folder=normalize(key);folder=folder.substring(0,folder.lastIndexOf('/')+1);
        try(ZipFile z=new ZipFile(file);Reader r=new Reader(z.getInputStream(z.getEntry(key)))){
            ZipEntry settings=z.getEntry(folder+"atelier-edits.json");recipe="";
            if(settings!=null&&settings.getSize()>0&&settings.getSize()<=4500000){
                ByteArrayOutputStream buf=new ByteArrayOutputStream();
                try(InputStream in=z.getInputStream(settings)){copy(in,buf,4500000);}
                recipe=buf.toString("UTF-8");
            }
            require(r.i()==0x20584d50,"PMX 文件头不正确");float version=Float.intBitsToFloat(r.i());
            require((version==2f||version==2.1f)&&r.u()==8,"仅支持 PMX 2.0 / 2.1");
            int enc=r.u(),uv=r.u(),vi=r.u();r.jump(2);int bi=r.u();r.jump(2);
            require(enc<=1&&uv<=4&&(vi==1||vi==2||vi==4)&&(bi==1||bi==2||bi==4),"PMX 索引异常");
            encoding=enc==0?StandardCharsets.UTF_16LE:StandardCharsets.UTF_8;
            for(int t=0;t<4;t++){int n=r.i();require(n<=MB,"PMX 说明过长");r.jump(n);}
            vertices=r.i();require(vertices>=0&&vertices<=2000000,"PMX 顶点数量超出限制");
            int[] weights={bi,2*bi+4,4*bi+16,2*bi+40,4*bi+16};
            for(int t=0;t<vertices;t++){
                if((t&4095)==0&&Thread.currentThread().isInterrupted())throw new InterruptedIOException();
                r.jump(32+16*uv);int type=r.u();require(type<5,"PMX 权重类型不受支持");r.jump(weights[type]+4);
            }
            int faces=r.i();require(faces>=0&&faces<=30000000,"面数异常");r.jump(faces*vi);
            int size=r.i();require(size>=0&&size<=2048,"贴图表超过 2048 项");offset=r.pos;
            for(int t=0;t<size;t++){
                String ref=r.text(encoding).replace('\\','/');refs.add(ref);
                String found=paths.get(id(normalize(folder+ref)));
                if(found==null)found=leaves.get(id(leaf(ref)));
                if(found==null||found.isEmpty()){missing++;linked.add(null);continue;}
                if(!dest.containsKey(found)){
                    String ext=id(found.substring(found.lastIndexOf('.')));
                    dest.put(found,String.format(Locale.ROOT,"textures/t%04d%s",dest.size()+1,ext));
                }
                linked.add(found);
            }
            tail=r.pos;
            long remaining=z.getEntry(key).getSize()-tail;
            require(remaining>=4,"模型不完整，未找到材质表");
            int materials=r.i();
            int[] stats=nativeStats.get(key);
            nativeParts=materials;nativeMatched=stats==null?0:stats[1];nativeTextures=stats==null?0:stats[2];
            require(materials>=0&&materials<=65536&&remaining>=4L+materials*84L,"材质表长度异常");
            modelSize=z.getEntry(key).getSize();pmxVersion=version;model=key;
        }catch(EOFException e){throw new IOException("PMX 数据不完整，请重新打包");}
    }
    String profile(boolean ns){return ns?"NSW / BC7-GOB":"STM / BC7-linear";}
    String recipe="";
    void export(OutputStream output,boolean ns)throws IOException{
        require(model!=null&&missing==0,"请先补齐贴图");
        String p=ns?"NS":"PC", root="pl279_"+p+"/";
        try(ZipFile z=new ZipFile(file);ZipOutputStream out=new ZipOutputStream(new BufferedOutputStream(output))){
            out.setLevel(2);
            out.putNextEntry(new ZipEntry(root+"model.pmx"));
            try(DataInputStream in=new DataInputStream(new BufferedInputStream(z.getInputStream(z.getEntry(model))))){
                byte[] b=new byte[65536];int n=offset;
                while(n>0){int part=Math.min(n,b.length);in.readFully(b,0,part);out.write(b,0,part);n-=part;}
                n=tail-offset;while(n>0){int part=Math.min(n,b.length);in.readFully(b,0,part);n-=part;}
                DataOutputStream w=new DataOutputStream(out);
                for(String raw:linked){byte[] text=dest.get(raw).getBytes(encoding);w.writeInt(Integer.reverseBytes(text.length));w.write(text);}
                copy(in,out,MAX-tail);
            }out.closeEntry();
            for(Map.Entry<String,String> e:dest.entrySet()){
                ZipEntry src=z.getEntry(e.getKey());out.putNextEntry(new ZipEntry(root+e.getValue()));
                CRC32 crc=new CRC32();
                try(CheckedInputStream stream=new CheckedInputStream(z.getInputStream(src),crc)){
                    require(copy(stream,out,src.getSize())==src.getSize()&&crc.getValue()==src.getCrc(),"贴图损坏");
                }out.closeEntry();
            }
            out.putNextEntry(new ZipEntry(root+"project.json"));
            String json="{\"format\":\"atelier-project-v1\",\"slot\":\"pl279\",\"platform\":\""+p+"\",\"target\":\""+profile(ns)+"\",\"model\":\"model.pmx\",\"textures\":"+dest.size()+",\"gameReady\":false}";
            out.write(json.getBytes(StandardCharsets.UTF_8));out.closeEntry();
            if(!recipe.isEmpty()){
                out.putNextEntry(new ZipEntry(root+"atelier-edits.json"));out.write(recipe.getBytes(StandardCharsets.UTF_8));out.closeEntry();
            }
        }
    }
}
