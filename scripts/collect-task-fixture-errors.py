"""Collect only the bounded error keys from the disposable CE log."""
import json
from pathlib import Path
import sys

errors = []
for line in sys.stdin:
    try:
        row = json.loads(line)
    except ValueError:
        continue
    if not isinstance(row, dict) or not isinstance(row.get('err'), dict):
        continue
    error = row['err']
    info = {key: str(error.get(key,''))[:280] for key in ('type','name','message','code')}
    for key, value in list(info.items()):
        if any(s in value.lower() for s in ('bearer','authorization','token','secret','password')):
            info[key] = '[redacted]'
    errors.append(info)
Path('artifacts/ce-intake-engine-errors.json').write_text(json.dumps(errors[-30:],indent=2)+'\n')
