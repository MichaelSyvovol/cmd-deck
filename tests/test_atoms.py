"""Every file that declares an atom must use the same initial value and shape for a key."""
import re
from pathlib import Path

HOOKS = Path(__file__).resolve().parent.parent / "plugin" / "hooks"
DECL = re.compile(r"atom\(\{ plugin: 'cmd-deck', key: '([^']+)' \} as const, (.+?), \{ shape: '([^']+)' \}\)")


def test_atom_declarations_agree_across_files():
    seen: dict[str, dict[tuple[str, str], list[str]]] = {}
    for f in [*HOOKS.rglob("*.ts"), *HOOKS.rglob("*.tsx")]:
        for key, initial, shape in DECL.findall(f.read_text(encoding="utf-8")):
            seen.setdefault(key, {}).setdefault((initial, shape), []).append(f.name)
    assert seen, "no atom declarations found"
    bad = {k: v for k, v in seen.items() if len(v) > 1}
    assert not bad, bad
