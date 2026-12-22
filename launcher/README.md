# 稳定启动器

`launcher/start-pet.ps1` 是桌宠、对话窗和便携演示目录共用的启动入口。
桌面快捷方式和所有 `启动*.cmd` 都调用它，不再依赖 `npx` / `npx.ps1`。

## 文件

| 文件 | 用途 |
| --- | --- |
| `launcher/start-pet.ps1` | 主启动器（UTF-8 with BOM，兼容 Windows PowerShell 5.1） |
| `启动桌宠.cmd` | 普通启动（非管理员优先） |
| `启动桌宠-管理员.cmd` | 强制 UAC 提权后启动 |
| `dist/eri-pet-demo-20261121/启动演示.cmd` | 便携演示普通启动 |
| `dist/eri-pet-demo-20261121/启动演示-管理员.cmd` | 便携演示强制提权 |
| `dist/eri-pet-demo-20261121/launcher/start-pet.ps1` | 便携目录自带一份启动器 |

## 启动流程

1. 解析应用目录，打开 `startup.log`。
2. 清除 `ELECTRON_RUN_AS_NODE`（某些终端/IDE 会把它设为 1，导致 electron.exe
   以 Node 模式运行并报 `bad option: --no-sandbox`）。
3. 检查 ACL 链：应用目录、`node_modules\electron\dist`、`resources\app` 及父目录
   （最多到 `Documents`，不碰用户目录根和盘符根）。缺失时尝试以当前用户权限补
   `ALL APPLICATION PACKAGES:(RX)`；补失败才触发 UAC。
4. 结束本应用的旧实例（包括旧 USB 便携版），避免“新版本没启动”的错觉。
5. 用 `electron.exe`（源码）或 `绘梨衣桌宠.exe`（便携）直接启动，参数：
   `--no-sandbox --chat`，需要视频通话时额外传 `--call`。
6. 轮询窗口，必须同时看到 `桌宠` 和 `绘梨衣 · 桌宠对话` 才返回成功。

## 常用命令

```powershell
# 普通启动（源码）
powershell -NoProfile -ExecutionPolicy Bypass -File launcher\start-pet.ps1 -Mode Repo -AppRoot .

# 只做 ACL / 旧实例检查，不启动
powershell -NoProfile -ExecutionPolicy Bypass -File launcher\start-pet.ps1 -Mode Repo -AppRoot . -NoStart

# 管理员启动（触发 UAC）
powershell -NoProfile -ExecutionPolicy Bypass -File launcher\start-pet.ps1 -Mode Repo -AppRoot . -ForceElevate

# 只结束本应用实例（可用 -ForceElevate 结束提权实例）
powershell -NoProfile -ExecutionPolicy Bypass -File launcher\start-pet.ps1 -Mode Repo -AppRoot . -StopOnly -ForceElevate
```

便携目录把 `-Mode Repo -AppRoot .` 换成 `-Mode Demo -AppRoot <便携目录>`。

## 参数

| 参数 | 说明 |
| --- | --- |
| `-Mode Desktop/Repo/Demo` | 仅用于日志和路径语义 |
| `-AppRoot` | 应用根目录；桌面快捷方式显式传入 |
| `-ExtraArgs` | 追加给 Electron 的参数数组，如 `--call`、`--remote-debugging-port=9333` |
| `-ForceElevate` | 非管理员时自动 UAC，然后由提权实例启动 |
| `-RepairAcl` | 提权实例执行 ACL 修复 |
| `-StopOnly` | 结束旧实例后退出，不启动应用 |
| `-NoStart` | 只做 ACL/旧实例检查 |
| `-NoDialog` | 失败时不弹 MessageBox，只写日志（适合自动化） |

## 日志与退出码

日志：`<应用根目录>\startup.log`。目录不可写时退回
`%TEMP%\eri-pet-startup.log`。

| 退出码 | 含义 |
| --- | --- |
| 0 | 成功，或已派发 UAC 提权 |
| 2 | 应用进程启动后立即退出 |
| 3 | 进程存活但没有同时检测到桌宠/对话窗口 |
| 4 | ACL 修复失败（管理员下仍然失败） |
| 5 | UAC 被取消 |
| 6 | 找不到可执行文件或启动器 |

启动失败时（未加 `-NoDialog`）会弹出“绘梨衣桌宠启动失败”对话框，并显示日志路径。

## 注意

- `%APP_DIR%` 以反斜杠结尾。`.cmd` 里必须写 `-AppRoot "%APP_DIR%."`，
  不能写 `-AppRoot "%APP_DIR%"`，否则末尾 `\"` 会转义引号，PowerShell 收到错误参数。
- 本机 ACL 已由目录所有者修复，普通启动不需要管理员；只有换电脑/换目录导致 ACL
  缺失且当前用户补不了时才弹 UAC。
- 旧版本进程按进程名 `绘梨衣桌宠`、或 `electron.exe` 路径/窗口标题匹配后结束，
  不会误杀 VS Code 等其它 Electron 应用。
