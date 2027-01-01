# Capabilities

The fourteen methods include five preview and commit pairs. See [sound design](guides/editing.md) and [quality checks](guides/quality.md).

<!-- generated:capabilities -->
### Methods

| Method | Class | Accounts | Operations |
|---|---|---|---|
| `status` | read | none | `bloodsound.status` |
| `catalog` | read | none | `bloodsound.read` |
| `inspect` | read | none | `bloodsound.read`, `file.read` |
| `compare` | read | none | `bloodsound.read`, `file.read` |
| `plan_sfx` | read | none | `bloodsound.read` |
| `sfx` | write | none | `bloodsound.sfx`, `file.write` |
| `plan_render` | read | none | `bloodsound.read` |
| `render` | write | none | `bloodsound.render`, `file.write` |
| `plan_mix` | read | none | `bloodsound.read`, `file.read` |
| `mix` | write | none | `bloodsound.mix`, `file.read`, `file.write` |
| `plan_clean` | read | none | `bloodsound.read`, `file.read` |
| `clean` | write | none | `bloodsound.clean`, `file.read`, `file.write` |
| `plan_sheet` | read | none | `bloodsound.read`, `file.read` |
| `sheet` | write | none | `bloodsound.sheet`, `file.read`, `file.write` |

### Sources

| Source | Kind | Reads or output | Method | Category | Private | Operations | Cost |
|---|---|---|---|---|---|---|---|

### Actions

| Action | Effects | Preview | Commit |
|---|---|---|---|
| `bloodsound.sfx` | local | `plan_sfx` | `sfx` |
| `bloodsound.render` | local | `plan_render` | `render` |
| `bloodsound.mix` | local | `plan_mix` | `mix` |
| `bloodsound.clean` | local | `plan_clean` | `clean` |
| `bloodsound.sheet` | local | `plan_sheet` | `sheet` |

### Bus events

None.
<!-- /generated:capabilities -->
