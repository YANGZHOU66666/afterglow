#!/bin/bash
# 双击更新网站（M0 质检问题 15，用户 Q9 选的 a）：在「访达」里双击这个文件，就会打开「终端」运行 npm run release。
# 放在哪都行：
#   - 网站代码的文件夹（photos/）里；
#   - 或者它的上一层（挨着 originals/ 和 photos/），复制一份或者做一个替身都可以。
# 它会先找到网站代码的文件夹，再运行发布；跑完停住，按任意键再关窗口。

REPO_NAME="afterglow-photos" # package.json 里的 name，用来认出网站代码的文件夹

# 双击打开时，终端可能没有加载平常的设置：把 Node.js 常见的安装位置加进来
export PATH="$PATH:/usr/local/bin:/opt/homebrew/bin"
# 不显示 npm 自己的英文更新提示（npm notice New major version…）：用户会以为是要处理的错误（M1 质检问题 7）
export npm_config_update_notifier=false

finish() {
  echo
  printf '%s' "按任意键关闭这个窗口……"
  read -n 1 -s -r
  echo
  exit "$1"
}

is_repo() {
  [ -f "$1/package.json" ] && grep -q "\"name\": \"$REPO_NAME\"" "$1/package.json"
}

here="$(cd "$(dirname "$0")" && pwd)"
if is_repo "$here"; then
  repo="$here"
elif is_repo "$here/photos"; then
  repo="$here/photos"
else
  echo "✗ 没找到网站代码的文件夹（photos）。"
  echo "  这个文件要放在 photos 文件夹里，或者放在 photos 文件夹的上一层。现在它在：$here"
  finish 1
fi

if ! command -v npm >/dev/null 2>&1; then
  echo "✗ 没找到 Node.js。请到 https://nodejs.org 下载 LTS 版本的安装包，双击安装，然后再双击一次这个文件。"
  finish 1
fi

cd "$repo" || finish 1
echo "── 更新网站 ──"
echo "网站代码：$repo"
echo

# 双击运行的人没法加 --allow-delete：删除保险拦下时，在窗口里列出要删哪几张，问「确定吗？」，输入 y 才继续
export AFTERGLOW_ASK_DELETE=1
npm run release
status=$?

# 3：删除保险问的时候选了不删。上面已经说了「没有删除……也没有发布」，不算出错，这里不再多说
# 4：另一个窗口正在更新。没有要改的，只要等
echo
if [ "$status" -eq 0 ]; then
  echo "✓ 做完了。"
elif [ "$status" -eq 3 ]; then
  :
elif [ "$status" -eq 4 ]; then
  echo "等上一个窗口跑完，再双击一次这个文件。"
else
  echo "✗ 没有做完。请看上面带 ✗ 的提示，照着改好以后，再双击一次这个文件。"
fi
finish "$status"
