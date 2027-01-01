/* Exact, bounded Euclidean k-nearest lookup, no libc or platform calls. */
typedef struct {double *x; int *id; int dim;} Tree;
typedef struct {double *q,*dist; long long *index; int k;} Search;
static int less(Tree t,int a,int b,int axis){
    double x=t.x[a*t.dim+axis],y=t.x[b*t.dim+axis];
    return x<y || (x==y && a<b);
}
static void swap(int *a,int *b){int x=*a; *a=*b; *b=x;}
static void heap(Tree t,int *a,int i,int n,int axis){
    for(;;){int c=i*2+1; if(c>=n)return;
        if(c+1<n && less(t,a[c],a[c+1],axis))++c;
        if(!less(t,a[i],a[c],axis))return;
        swap(a+i,a+c);i=c;}
}
static void split(Tree t,int l,int r,int axis){
    int n=r-l,m=(l+r)/2,*a=t.id+l;
    if(n<=16)return;
    for(int i=n/2-1;i>=0;i--)heap(t,a,i,n,axis);
    for(int i=n-1;i>0;i--){swap(a,a+i);heap(t,a,0,i,axis);}
    axis=(axis+1)%t.dim;split(t,l,m,axis);split(t,m+1,r,axis);
}
void init_tree(double *x,int *id,int dim,int n){Tree t={x,id,dim};split(t,0,n,0);}
static inline void add(Tree t,int p,Search s){
    double d=0;int i=s.k-1;
    for(int a=0;a<t.dim;a++){double v=t.x[t.dim*p+a]-s.q[a];d+=v*v;}
    if(d>=s.dist[i])return;
    while(i>0 && d<s.dist[i-1]){s.dist[i]=s.dist[i-1];s.index[i]=s.index[i-1];i--;}
    s.dist[i]=d;s.index[i]=p;
}
static void visit(Tree t,int l,int r,int a,Search s){
    if(r-l<=16){for(int i=l;i<r;i++)add(t,t.id[i],s);return;}
    int m=(l+r)/2,p=t.id[m],b=(a+1)%t.dim;
    double dx=s.q[a]-t.x[t.dim*p+a];add(t,p,s);
    if(dx<0){visit(t,l,m,b,s);if(dx*dx<s.dist[s.k-1])visit(t,m+1,r,b,s);}
    else{visit(t,m+1,r,b,s);if(dx*dx<s.dist[s.k-1])visit(t,l,m,b,s);}
}
void nearest(double*x,int*id,int dim,int n,double*q,int count,int k,double*d,long long*idx){
    Tree t={x,id,dim};
    for(int i=0;i<count;i++){
        Search s={q+i*dim,d+i*k,idx+i*k,k};visit(t,0,n,0,s);
    }
}
