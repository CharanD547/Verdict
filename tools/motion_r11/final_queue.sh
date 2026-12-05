#!/usr/bin/env bash
cd /c/Users/tld/DevOS/projects/Verdict || exit 1
B="C:/Users/tld/DevOS/environment/DevOS-Next/tools/portable/blender/blender.exe"
LOG="var/motion/r11/render.log"
run() {
  echo "=== $(date -u +%Y-%m-%dT%H:%M:%SZ) $*" >> "$LOG"
  "$B" -b --factory-startup --python tools/motion_r11/build.py -- "$@" >> "$LOG" 2>&1
  echo "exit:$? $*" >> "$LOG"
}
run --scene a02 --stage preview --samples 24 --crf 21
run --scene a02 --stage web
run --scene a05v2 --stage portrait --portrait --samples 16 --crf 20
run --scene a05v2 --stage master --samples 16 --crf 19
run --scene a05v2 --stage web
run --scene a01v2 --stage portrait --portrait --samples 14 --crf 20
run --scene a01v2 --stage master --width 1440 --height 810 --samples 14 --crf 19
run --scene a01v2 --stage web
run --scene a06 --stage preview --samples 12 --crf 22
echo "=== FINAL QUEUE COMPLETE $(date -u +%Y-%m-%dT%H:%M:%SZ)" >> "$LOG"
