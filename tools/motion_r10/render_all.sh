#!/usr/bin/env bash
BL="C:/Users/tld/DevOS/environment/DevOS-Next/tools/portable/blender/blender.exe"
: > var/motion/render.log
for s in a01 a03 a05; do
  echo "START $s" >> var/motion/render.log
  "$BL" -b --factory-startup --python tools/motion_r10/build2.py -- --scene $s --mode seq --width 960 --height 540 --samples 56 2>&1 | grep -E "^preview |Traceback|Error:" >> var/motion/render.log
done
echo DONE >> var/motion/render.log
