import json,re,sys
D='/home/claude/bpsrc/hr_v2/'
src,dst=sys.argv[1],sys.argv[2]
h=open(src,encoding='utf-8',newline='').read()
s=h.index("const HRV1_TYPES=");e=h.index("window.BPONE_LOGISTICS_V191=")
t=h[s:e]
starts=[(m.start(),m.group(2)) for m in re.finditer(r'^(async function |function )(\w+)',t,re.M)]
chunks={};order=[]
for i,(pos,name) in enumerate(starts):
    end=starts[i+1][0] if i+1<len(starts) else len(t)
    chunks[name]=t[pos:end];order.append(name)
head=t[:starts[0][0]]
def fns(path):
    txt=open(D+path,encoding='utf-8').read()
    st=[(m.start(),m.group(2)) for m in re.finditer(r'^(async function |function )(\w+)',txt,re.M)]
    return txt,[n for _,n in st]
new_files=['hrv1Unexclude.js','core.js','tabs.js','attendance.js','cost.js','employees.js']
replaced={}
for f in new_files:
    txt,names=fns(f)
    replaced[names[0]]=txt  # whole file goes where its first function was
    for n in names[1:]:
        if n in chunks: replaced.setdefault('__drop__',set()) if False else None
    for n in names[1:]:
        if n in chunks: replaced[n]=''   # drop old copy (new one lives in the file)
missing=[n for f in new_files for n in [fns(f)[1][0]] if n not in chunks]
assert not missing,missing
out=head
for n in order:
    out+=replaced.get(n,chunks[n])
out=out.replace("hrv1Dirty=true;\n}\nfunction hrv1Unexclude","hrv1MarkDirty();\n}\nfunction hrv1Unexclude")
h2=h[:s]+out+h[e:]
open(dst,'w',encoding='utf-8',newline='').write(h2)
print('built',len(h2),'fns replaced',[k for k in replaced])
