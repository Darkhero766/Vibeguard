"""Check local reconstruction against the recorded GitHub file manifest.
Use --exact from a clone with the actual upstream commit to require tree parity.
"""
from pathlib import Path
import json,subprocess,sys
def git(*args):
    return subprocess.check_output(['git',*args],text=True).strip()
manifest=json.loads(Path(__file__).with_name('upstream.json').read_text())
base=manifest['base']
main=manifest['main']
local='3854d2b7873b7454256e4f8b80c0116b0cb3e6f8'
paths=git('diff','--no-renames','--name-only',base,local).splitlines()
if sorted(paths)!=sorted(x[0] for x in manifest['files']):
    raise SystemExit('Delta does not agree with manifest')
for file,kind,digest in manifest['files']:
    if kind not in ('added','modified') or git('rev-parse',local+':'+file)!=digest:
        raise SystemExit('Unverified file '+file)
print('Changed path and content match:',len(paths))
if '--exact' in sys.argv:
    if git('rev-parse',main+'^{tree}')!=git('rev-parse',local+'^{tree}'):
        raise SystemExit('Tree differs. Inspect file modes, renames and metadata.')
    print('Exact tree match')
else:
    print('Not a check of actual main tree modes or commit identity')
