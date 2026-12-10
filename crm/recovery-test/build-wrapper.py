"""Generate the standalone PowerShell owner runner from reviewed, non-secret SQL/bash."""
import base64
import json
from pathlib import Path
ROOT=Path(__file__).resolve().parent
assets={name:base64.b64encode((ROOT/name).read_bytes()).decode() for name in ['run.sh','roles.sql','verify.sql']}
template=(ROOT/'wrapper-template.ps1').read_text()
(ROOT/'Test-Foods-Recovery.ps1').write_text(template.replace('__EMBEDDED_FILES__',json.dumps(assets,separators=(',',':'))))
