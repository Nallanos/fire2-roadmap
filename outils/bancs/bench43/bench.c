// Micro-benchmark: cost of serving first-touch page faults for N "clones" of one
// 256 MiB memory file, with (a) MAP_PRIVATE of the file, (b) a userfaultfd handler
// copying 4 KiB, (c) idem 64 KiB chunks, (d) eager read() copy, (e) MAP_POPULATE.
// No KVM: faults come from user mode (UFFD_USER_MODE_ONLY). See notes in the report.
#define _GNU_SOURCE
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <stdint.h>
#include <fcntl.h>
#include <unistd.h>
#include <errno.h>
#include <time.h>
#include <pthread.h>
#include <sys/mman.h>
#include <sys/syscall.h>
#include <sys/ioctl.h>
#include <sys/wait.h>
#include <linux/userfaultfd.h>

#define PG 4096UL
static size_t MEM = 256UL << 20;
static size_t NPAGES;
static double now(void){struct timespec t;clock_gettime(CLOCK_MONOTONIC,&t);return t.tv_sec*1e3+t.tv_nsec/1e6;}
static uint64_t pat(size_t i){return i*0x9E3779B97F4A7C15ULL+1;}

struct uctx {pthread_t th; int uffd; char *dst; const char *src; size_t chunk; volatile long faults;};
static void *handler(void *a){
  struct uctx *c=a; struct uffd_msg m;
  for(;;){
    ssize_t n=read(c->uffd,&m,sizeof m);
    if(n!=sizeof m){ if(n<0&&errno==EINTR)continue; return NULL;}
    if(m.event!=UFFD_EVENT_PAGEFAULT) continue;
    c->faults++;
    uintptr_t addr=m.arg.pagefault.address & ~(PG-1);
    size_t base=(uintptr_t)c->dst;
    size_t off=addr-base;
    size_t len=PG;
    if(c->chunk>PG){ size_t o2=off&~(c->chunk-1); /* try whole aligned chunk */
      struct uffdio_copy cp={.dst=base+o2,.src=(uintptr_t)c->src+o2,.len=c->chunk,.mode=0};
      if(ioctl(c->uffd,UFFDIO_COPY,&cp)==0) continue;
      /* partial (some pages already present): fall back to page by page */
    }
    struct uffdio_copy cp={.dst=addr,.src=(uintptr_t)c->src+off,.len=len,.mode=0};
    if(ioctl(c->uffd,UFFDIO_COPY,&cp)<0 && errno!=EEXIST){perror("copy");_exit(3);}
  }
}

int main(int argc,char**argv){
  if(argc<8){fprintf(stderr,"usage: mode n touch_pct seq|rand write cold file\n");return 1;}
  const char*mode=argv[1]; int N=atoi(argv[2]); double pct=atof(argv[3]);
  int seq=!strcmp(argv[4],"seq"); int wr=atoi(argv[5]); int cold=atoi(argv[6]); const char*path=argv[7];
  NPAGES=MEM/PG;
  // build file once
  int fd=open(path,O_RDWR|O_CREAT,0600);
  if(fd<0){perror("open");return 1;}
  struct stat_dummy {int x;};
  if(lseek(fd,0,SEEK_END)!=(off_t)MEM){
    ftruncate(fd,MEM); char*b=malloc(PG);
    for(size_t i=0;i<NPAGES;i++){ memset(b,(int)i,PG); *(uint64_t*)b=pat(i); pwrite(fd,b,PG,i*PG);} free(b); fsync(fd);
  }
  if(cold) posix_fadvise(fd,0,0,POSIX_FADV_DONTNEED);
  else { char*b=malloc(1<<20); for(size_t o=0;o<MEM;o+=1<<20) pread(fd,b,1<<20,o); free(b);} 
  size_t K=(size_t)(NPAGES*pct/100.0);
  size_t *list=malloc(K*sizeof *list);
  if(seq) for(size_t i=0;i<K;i++)list[i]=i;
  else { srand48(42); /* distinct random pages */
    char*seen=calloc(NPAGES,1); for(size_t i=0;i<K;){size_t p=(size_t)(drand48()*NPAGES); if(!seen[p]){seen[p]=1;list[i++]=p;}} free(seen);}
  // shared barrier + results
  double *res=mmap(NULL,PG*4,PROT_READ|PROT_WRITE,MAP_SHARED|MAP_ANONYMOUS,-1,0); double *mem_anon=res+1024;
  volatile int *go=(volatile int*)((char*)res+PG*4-8);
  for(int c=0;c<N;c++){
    if(fork()==0){
      double t0=now(); char*mem; struct uctx ctx={0};
      int usef=0;
      if(!strcmp(mode,"private")){
        mem=mmap(NULL,MEM,PROT_READ|PROT_WRITE,MAP_PRIVATE,fd,0);
      } else if(!strcmp(mode,"populate")){
        mem=mmap(NULL,MEM,PROT_READ|PROT_WRITE,MAP_PRIVATE|MAP_POPULATE,fd,0);
      } else if(!strcmp(mode,"copy")){
        mem=mmap(NULL,MEM,PROT_READ|PROT_WRITE,MAP_PRIVATE|MAP_ANONYMOUS,-1,0);
        for(size_t o=0;o<MEM;o+=1<<20) if(pread(fd,mem+o,1<<20,o)!=(1<<20)){perror("pread");_exit(2);} 
      } else { // uffd4k / uffd64k
        usef=1;
        mem=mmap(NULL,MEM,PROT_READ|PROT_WRITE,MAP_PRIVATE|MAP_ANONYMOUS,-1,0);
        int u=syscall(SYS_userfaultfd,O_CLOEXEC|UFFD_USER_MODE_ONLY);
        if(u<0){perror("userfaultfd");_exit(2);}
        struct uffdio_api api={.api=UFFD_API,.features=0};
        if(ioctl(u,UFFDIO_API,&api)<0){perror("api");_exit(2);}
        struct uffdio_register reg={.range={.start=(uintptr_t)mem,.len=MEM},.mode=UFFDIO_REGISTER_MODE_MISSING};
        if(ioctl(u,UFFDIO_REGISTER,&reg)<0){perror("register");_exit(2);}
        // like Firecracker's example handler: its own private mapping of the file as the copy source
        const char*src=mmap(NULL,MEM,PROT_READ,MAP_PRIVATE,fd,0);
        ctx.uffd=u;ctx.dst=mem;ctx.src=src;ctx.chunk=strcmp(mode,"uffd64k")==0?65536:PG;
        pthread_create(&ctx.th,NULL,handler,&ctx);
      }
      double setup=now()-t0;
      __sync_fetch_and_add((int*)go,1);
      while(*go<N) ;
      double t1=now(); struct timespec c0,c1; clock_gettime(CLOCK_THREAD_CPUTIME_ID,&c0); uint64_t sum=0; int bad=0;
      for(size_t k=0;k<K;k++){
        size_t p=list[k];
        volatile uint64_t *w=(volatile uint64_t*)(mem+p*PG);
        uint64_t v=*w; if(v!=pat(p)) bad++; sum+=v;
        if(wr) *w=v+1;
      }
      double touch=now()-t1; clock_gettime(CLOCK_THREAD_CPUTIME_ID,&c1); double cpu_main=(c1.tv_sec-c0.tv_sec)*1e3+(c1.tv_nsec-c0.tv_nsec)/1e6; double cpu_h=0; if(usef){clockid_t cid; struct timespec h; pthread_getcpuclockid(ctx.th,&cid); clock_gettime(cid,&h); cpu_h=h.tv_sec*1e3+h.tv_nsec/1e6;}
      {FILE*f=fopen("/proc/self/smaps_rollup","r");char ln[256];double pa=0,anon=0;while(f&&fgets(ln,sizeof ln,f)){long v;if(sscanf(ln,"Pss_Anon: %ld",&v)==1)pa=v;if(sscanf(ln,"Anonymous: %ld",&v)==1)anon=v;} if(f)fclose(f); res[c*6+0]=setup; mem_anon[c]=anon;}
      res[c*6+0]=setup; res[c*6+1]=touch; res[c*6+2]=bad; res[c*6+3]=usef?ctx.faults:0; res[c*6+4]=cpu_main; res[c*6+5]=cpu_h;
      _exit(0);
    }
  }
  for(int c=0;c<N;c++) wait(NULL);
  // stats
  double ts[256],ss[256],bad=0,fl=0,cm=0,ch=0,anm=0; for(int c=0;c<N;c++){ss[c]=res[c*6];ts[c]=res[c*6+1];bad+=res[c*6+2];fl+=res[c*6+3];cm+=res[c*6+4];ch+=res[c*6+5];anm+=mem_anon[c];}
  for(int i=0;i<N;i++)for(int j=i+1;j<N;j++) if(ts[j]<ts[i]){double x=ts[i];ts[i]=ts[j];ts[j]=x;}
  double ssum=0; for(int c=0;c<N;c++) ssum+=ss[c];
  printf("%s n=%d touch=%.0f%% %s write=%d cold=%d | setup_avg=%.1fms touch_med=%.1fms touch_max=%.1fms per_page_us=%.2f faults/clone=%.0f cpu_main=%.1fms cpu_handler=%.1fms cpu_us_per_page=%.2f anon_MiB/clone=%.1f bad=%.0f\n",
    mode,N,pct,seq?"seq":"rand",wr,cold,ssum/N,ts[N/2],ts[N-1],ts[N/2]*1000.0/K,fl/N,cm/N,ch/N,(cm+ch)/N*1000.0/K,anm/N/1024.0,bad);
  return 0;
}
