import os, ctypes as ct
import numpy as np

lib=ct.CDLL(os.environ['MHRS_SPATIAL_LIB'])
Ptr=ct.c_void_p
Int=ct.c_int
lib.init_tree.argtypes=[Ptr,Ptr,Int,Int]
lib.nearest.argtypes=[Ptr,Ptr,Int,Int,Ptr,Int,Int,Ptr,Ptr]
lib.init_tree.restype=lib.nearest.restype=None

class cKDTree:
    def __init__(self,x):
        self.x=x=np.array(x,dtype=np.float64,order='C',copy=True)
        if x.ndim!=2 or not 0<x.shape[1]<=8 or x.size>100000000 or not np.isfinite(x).all():
            raise ValueError('无效的空间索引数据')
        self.order=np.arange(len(x),dtype='i4')
        self.args=x.ctypes.data,self.order.ctypes.data,x.shape[1],len(x)
        lib.init_tree(*self.args)

    def query(self,q,k=1,distance_upper_bound=np.inf):
        q=np.ascontiguousarray(q,dtype=np.float64)
        if q.ndim!=2 or q.shape[1]!=self.x.shape[1] or q.size>100000000 or not np.isfinite(q).all():
            raise ValueError('无效的查询坐标')
        single=isinstance(k,(int,np.integer)) and k==1
        count=int(max(k)) if isinstance(k,list) else int(k)
        if not 1<=count<=32 or count*len(q)>50000000: raise ValueError('查询规模超限')
        n=len(self.x);d=np.full((len(q),count),float(distance_upper_bound)**2);idx=np.full(d.shape,n,dtype=np.int64)
        lib.nearest(*self.args,q.ctypes.data,len(q),count,d.ctypes.data,idx.ctypes.data)
        d[idx==n]=np.inf;np.sqrt(d,out=d)
        if single:return d[:,0],idx[:,0]
        if isinstance(k,list) and k!=list(range(1,count+1)):
            cols=np.asarray(k)-1;return d[:,cols],idx[:,cols]
        return d,idx
