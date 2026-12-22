"""Create two local ZIPs from verified release inputs. No uploads."""
import hashlib
import re
from io import BytesIO
import sys
import tempfile
from pathlib import Path
from zipfile import ZipFile, ZIP_DEFLATED, ZipInfo, ZIP_STORED

ROOT = Path(__file__).resolve().parents[1]
JAR = "backend/target/travel-archive-1.0.0.jar"
BASE = [
    "Dockerfile", "compose.yaml", "Caddyfile", ".dockerignore", ".env.example",
    "package.json", "package-lock.json", "vite.config.ts", "tsconfig.json",
    "index.html", "backend/pom.xml", "scripts/configure-deploy.sh", "docs/deploy.md",
    "docs/assets.md", "docs/atlas.md", "compose.prebuilt.yaml",
]
COURSE = [
    "README.md", ".gitignore", ".prettierrc", "启动旅迹.command", "prebuilt.Dockerfile",
    "playwright.config.ts", "backend/README.md", "tests/README.md", "tests/flows.spec.ts",
    "scripts/env.sh", "scripts/mysql-local.sh", "scripts/seed.mjs", "scripts/verify.sh",
    "scripts/service.sh", "scripts/start.sh", "scripts/persistence.mjs", "scripts/preview.mjs",
    "scripts/release.py", JAR,
]
REQUIRED = ["project.md","project.docx","member-a.docx","member-b.docx","member-a.md",
            "member-b.md","verification.md","ACU.md","ADR.md","review.md","requirements.md","demo.md"]
CHECKS = ['format.txt','build.txt','e2e.txt','restart.txt','demo.txt','compose.txt','seed.txt','routes.txt']
SCREENS = ['login','globe','destinations','archive','timeline','mobile-entry','mobile-archive']
def files(folder, suffixes):
    for p in sorted((ROOT/folder).rglob('*')):
        if not p.is_file() or p.suffix not in suffixes or p.name.startswith(('.', '~')): continue
        if p.is_symlink() or not p.resolve().is_relative_to(ROOT): raise ValueError(p)
        yield p.relative_to(ROOT).as_posix()

def verify_build():
    with ZipFile(BytesIO((ROOT/JAR).read_bytes())) as jar:
        assert jar.testzip() is None
        prefix='BOOT-INF/classes/static/'
        data={n[len(prefix):] for n in jar.namelist() if n.startswith(prefix) and not n.endswith('/')}
        expected={p.relative_to(ROOT/'dist').as_posix() for p in (ROOT/'dist').rglob('*') if p.is_file() and p.name!='.DS_Store'}
        assert data==expected, data ^ expected
        for name in data:
            assert jar.read(prefix+name)==(ROOT/'dist'/name).read_bytes(), name
        for p in files('backend/src/main/resources',{'.sql','.properties'}):
            resource=Path(p).relative_to('backend/src/main/resources').as_posix()
            assert jar.read('BOOT-INF/classes/'+resource)==(ROOT/p).read_bytes(), resource
        assert b'jdbc' in jar.read('BOOT-INF/classes/cn/travelarchive/common/Rows.class')
        assert not any('.local/' in n or n.endswith('.env') or 'test-uploads' in n for n in jar.namelist())
        for p in (ROOT/'backend/target/classes/cn').rglob('*.class'):
            assert p.read_bytes()==jar.read('BOOT-INF/classes/'+p.relative_to(ROOT/'backend/target/classes').as_posix())
        print('JAR matches compiled classes and',len(data),'static assets')
    for f, phrase in [('format','All matched'),('build','BUILD SUCCESS'),('e2e','passed'),('demo','PASS'),('restart','PASS'),('compose','PASS')]:
        s=(ROOT/'docs/evidence'/(f+'.txt')).read_text()
        assert phrase in s and ' failed' not in s and 'BUILD FAILURE' not in s,f
        if f=='build':
            assert re.search(r'Tests run: [1-9]\d*, Failures: 0, Errors: 0, Skipped: 0\s*$', s, re.M), f
            assert 'tsc --noEmit' in s and 'built in' in s, f
        if f=='e2e':
            count=len(re.findall(r"^test\(", (ROOT/'tests/flows.spec.ts').read_text(), re.M))
            assert count >= 7 and re.search(r'\b'+str(count)+r' passed\b',s),f
    for kind in SCREENS:
        jpeg=(ROOT/'docs/evidence'/(kind+'.jpg')).read_bytes()
        assert jpeg.startswith(bytes.fromhex('ffd8')) and jpeg.endswith(bytes.fromhex('ffd9')),kind
    for doc in [f for f in REQUIRED if f.endswith('.docx')]:
        with ZipFile(BytesIO((ROOT/'docs'/doc).read_bytes())) as word:
            assert word.testzip() is None and 'word/document.xml' in word.namelist(), doc

def add(zipfile, name, data, mode=0o644):
    inf=ZipInfo(name)
    inf.date_time=__import__('time').localtime()[:6]
    inf.external_attr=(0o100000|mode)<<16
    inf.create_system=3
    inf.compress_type=ZIP_STORED if name.endswith(('.jpg','.docx','.jar')) else ZIP_DEFLATED
    zipfile.writestr(inf,data)

def pack(out, deployment):
    folder='travelarchive/' if deployment else 'TravelArchive/'
    inputs=BASE+list(files('src',{'.css','.ts','.tsx'}))+list(files('public',{'.jpg','.svg','.txt'}))
    inputs+=list(files('backend/src/main',{'.sql','.java','.properties'}))
    paths={n:n for n in inputs}
    if deployment:
        paths.update({'prebuilt/app.jar':JAR,'prebuilt/Dockerfile':'prebuilt.Dockerfile','README.md':'docs/deploy.md'})
    else:
        extra=COURSE+list(files('scripts/sample',{'.jpg'}))+list(files('backend/src/test',{'.java','.properties','.factories'}))
        extra+=['docs/'+f for f in REQUIRED]+['docs/evidence/'+f for f in CHECKS+[s+'.jpg' for s in SCREENS]]
        paths.update({n:n for n in extra})
    manifest=[]
    with ZipFile(out,'x') as z:
        for name, original in sorted(paths.items()):
            f=ROOT/original
            assert f.resolve().is_relative_to(ROOT) and not f.is_symlink() and f.is_file(),f
            assert not set(Path(name).parts) & {'.env','.local','.git','node_modules','secrets','uploads','mysql','test-uploads'}
            data=f.read_bytes()
            if name.startswith('docs/evidence/') and name.endswith('.txt'):
                assert not re.search(rb'JSESSIONID=|XSRF-TOKEN=|DB_PASSWORD=|Cookie:|[A-Za-z0-9]{10}@',data,re.I),name
            add(z,folder+name,data,0o755 if name.endswith(('.sh','.command')) else 0o644)
            manifest.append(hashlib.sha256(data).hexdigest()+'  '+name+'\n')
        add(z,folder+'SHA256SUMS',''.join(manifest).encode())
    with ZipFile(BytesIO(out.read_bytes())) as z:
        assert z.testzip() is None
        for line in z.read(folder+'SHA256SUMS').decode().splitlines():
            checksum,path=line.split('  ',1)
            assert hashlib.sha256(z.read(folder+path)).hexdigest()==checksum
        assert len(z.namelist())==len(paths)+1
        if deployment:
            assert not any('/evidence/' in n or '/sample/' in n or n.endswith('.docx') or '/test/' in n for n in z.namelist())
        else:
            assert folder+'backend/src/test/resources/META-INF/spring.factories' in z.namelist()
        print(out.name,len(z.namelist()),'files, SHA-256 verified')

if __name__=='__main__':
    if not __debug__: raise SystemExit('Run without -O')
    verify_build()
    dest=Path(sys.argv[1]).expanduser().resolve() if len(sys.argv)>1 else ROOT.parent/'outputs'/'TravelArchive'
    dest.mkdir(parents=True,exist_ok=True)
    with tempfile.TemporaryDirectory(dir=dest) as tmp:
        sums=[]
        for name,deployment in [('TravelArchive-deploy.zip',True), ('TravelArchive-course.zip',False)]:
            path=Path(tmp)/name
            pack(path,deployment)
            sums.append(hashlib.sha256(path.read_bytes()).hexdigest()+'  '+name+'\n')
        for z in Path(tmp).glob('*.zip'): z.replace(dest/z.name)
        (dest/'SHA256SUMS').write_text(''.join(sums))
    print(dest)
