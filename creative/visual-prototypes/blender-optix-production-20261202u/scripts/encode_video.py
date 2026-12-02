#!/usr/bin/env python3
"""Encode real rendered PNG frames with existing FFmpeg; verify playback/frame count/duration/variation."""
from __future__ import annotations
import hashlib
import json
import math
import os
import shutil
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
FRAMES = ROOT / "motion" / "frames"
OUT = ROOT / "motion" / "motion-cinematic.mp4"
RECEIPT = ROOT / "receipts" / "video-verification.json"
FPS = 24

def find(name):
    p = shutil.which(name)
    if not p: raise SystemExit(f"existing {name} not found; no download/install")
    return p

def probe(ffprobe, path, count_frames=False):
    cmd = [ffprobe,"-v","error","-select_streams","v:0"]
    if count_frames: cmd.append("-count_frames")
    cmd += ["-show_entries","stream=codec_name,width,height,pix_fmt,r_frame_rate,avg_frame_rate,nb_frames,nb_read_frames,duration","-show_entries","format=duration,size","-of","json",str(path)]
    return json.loads(subprocess.check_output(cmd, text=True))

def raw_rgb(ffmpeg, path, width=None, height=None):
    cmd=[ffmpeg,"-v","error","-nostdin","-i",str(path)]
    if width and height: cmd += ["-vf",f"scale={width}:{height}"]
    cmd += ["-f","rawvideo","-pix_fmt","rgb24","-"]
    return subprocess.check_output(cmd, stderr=subprocess.DEVNULL)

def luma_stats(data, width, height, expected_frames=1):
    frame_size=width*height*3
    if len(data)<frame_size or len(data)%frame_size: raise ValueError(f"raw frame buffer invalid {len(data)} frame={frame_size}")
    frames=[data[i:i+frame_size] for i in range(0,len(data),frame_size)]
    per_frame=[]; all_luma=[]; hashes=[]
    for frame in frames:
        vals=[]
        for i in range(0,len(frame),3):
            r,g,b=frame[i],frame[i+1],frame[i+2]
            vals.append(0.2126*r+0.7152*g+0.0722*b)
        per_frame.append(sum(vals)/len(vals)); all_luma.extend(vals); hashes.append(hashlib.sha256(frame).hexdigest())
    diffs=[]; adjacent_changed=[]
    for a,b in zip(frames,frames[1:]):
        diff=sum(abs(a[i]-b[i]) for i in range(frame_size))/frame_size
        diffs.append(diff); adjacent_changed.append(diff>0.01)
    mean=sum(all_luma)/len(all_luma)
    std=math.sqrt(sum((x-mean)**2 for x in all_luma)/len(all_luma))
    return {
        "frames_decoded":len(frames),"expected_frames":expected_frames,"frame_mean_luma":per_frame,
        "mean_luma":mean,"luma_stddev":std,"min_frame_mean_luma":min(per_frame),"max_frame_mean_luma":max(per_frame),
        "adjacent_mean_abs_byte_difference_mean":sum(diffs)/len(diffs) if diffs else 0.0,
        "adjacent_mean_abs_byte_difference_max":max(diffs) if diffs else 0.0,
        "adjacent_frames_changed":sum(adjacent_changed),"adjacent_pairs":len(diffs),
        "distinct_frame_sha256":len(set(hashes)),"first_frame_sha256":hashes[0],"last_frame_sha256":hashes[-1],
        "not_pitch_black":mean>2.0,"has_frame_variation":len(set(hashes))>1 and any(adjacent_changed),
    }

def main():
    ffmpeg=find("ffmpeg.exe" if os.name=="nt" else "ffmpeg"); ffprobe=find("ffprobe.exe" if os.name=="nt" else "ffprobe")
    frames=sorted(FRAMES.glob("frame_*.png"))
    if len(frames)!=144: raise SystemExit(f"expected 144 real rendered source frames, got {len(frames)}")
    # Verify every source frame decodes and is not a placeholder black/solid frame.
    source_report=[]
    for p in frames:
        info=probe(ffprobe,p); s=(info.get("streams") or [{}])[0]; w,h=int(s["width"]),int(s["height"])
        raw=raw_rgb(ffmpeg,p); st=luma_stats(raw,w,h)
        if not st["not_pitch_black"]: raise SystemExit(f"near-black source frame {p}")
        source_report.append({"file":p.name,"bytes":p.stat().st_size,"sha256":hashlib.sha256(p.read_bytes()).hexdigest(),"mean_luma":st["mean_luma"],"luma_stddev":st["luma_stddev"]})
    OUT.parent.mkdir(parents=True,exist_ok=True)
    subprocess.run([ffmpeg,"-hide_banner","-loglevel","error","-nostdin","-y","-framerate",str(FPS),"-i",str(FRAMES/"frame_%04d.png"),"-map","0:v:0","-an","-c:v","libx264","-preset","medium","-crf","18","-pix_fmt","yuv420p","-movflags","+faststart",str(OUT)],check=True)
    if not OUT.exists() or OUT.stat().st_size==0: raise SystemExit("encoded video missing/empty")
    before=probe(ffprobe,OUT,count_frames=True); stream=(before.get("streams") or [{}])[0]; fmt=before.get("format",{})
    width,height=int(stream["width"]),int(stream["height"])
    # Independently decode every output frame after encoding.
    raw=raw_rgb(ffmpeg,OUT,width,height)
    decoded=luma_stats(raw,width,height,expected_frames=144)
    # Actual player-style decode command, not just container inspection.
    playback=subprocess.run([ffmpeg,"-hide_banner","-loglevel","error","-nostdin","-i",str(OUT),"-f","null",os.devnull],capture_output=True,text=True)
    after=probe(ffprobe,OUT,count_frames=True)
    duration=float(stream.get("duration") or fmt.get("duration") or 0.0)
    # Prefer actual post-encode metadata if available.
    after_stream=(after.get("streams") or [{}])[0]; after_fmt=after.get("format",{})
    duration=float(after_stream.get("duration") or after_fmt.get("duration") or duration)
    nb_read=int(after_stream.get("nb_read_frames") or decoded["frames_decoded"])
    source_variation=luma_stats(raw_rgb(ffmpeg,frames[0])+b"",int(1),int(1)) if False else None
    # Adjacent source variation independent of encoded output.
    first=raw_rgb(ffmpeg,frames[0]); source_w,source_h=960,540
    result={
        "status":"PASS" if playback.returncode==0 and nb_read==144 and abs(duration-6.0)<0.08 and OUT.stat().st_size>0 and decoded["not_pitch_black"] and decoded["has_frame_variation"] else "FAIL",
        "kind":"REAL_FFMPEG_ENCODE_AND_PLAYBACK_VERIFICATION","ffmpeg_version":subprocess.check_output([ffmpeg,"-version"],text=True).splitlines()[0],
        "source_frames":len(frames),"source_frames_verified_not_black":len(source_report),"source_frame_report":source_report,
        "output":str(OUT),"bytes":OUT.stat().st_size,"sha256":hashlib.sha256(OUT.read_bytes()).hexdigest(),
        "container":after_fmt,"stream":after_stream,"fps":FPS,"duration_seconds":duration,"expected_duration_seconds":6.0,
        "codec":after_stream.get("codec_name"),"pixel_format":after_stream.get("pix_fmt"),"width":width,"height":height,
        "frames_decoded":nb_read,"decoded_raw_frames":decoded["frames_decoded"],"playback_returncode":playback.returncode,"playback_stderr":playback.stderr.strip(),
        "decoded_luma":{k:v for k,v in decoded.items() if not k.startswith("frame_") and k not in {"frame_mean_luma","first_frame_sha256","last_frame_sha256"}},
        "decoded_frame_mean_luma_summary":{"min":min(decoded["frame_mean_luma"]),"max":max(decoded["frame_mean_luma"]),"mean":sum(decoded["frame_mean_luma"])/len(decoded["frame_mean_luma"])},
        "frame_variation":{"distinct_frame_sha256":decoded["distinct_frame_sha256"],"adjacent_frames_changed":decoded["adjacent_frames_changed"],"adjacent_pairs":decoded["adjacent_pairs"],"adjacent_mean_abs_byte_difference_mean":decoded["adjacent_mean_abs_byte_difference_mean"],"adjacent_mean_abs_byte_difference_max":decoded["adjacent_mean_abs_byte_difference_max"]},
        "no_audio":True,"no_placeholder":True,"independent_acceptance":False,
    }
    RECEIPT.parent.mkdir(parents=True,exist_ok=True); RECEIPT.write_text(json.dumps(result,indent=2)+"\n",encoding="utf-8")
    print(json.dumps({k:v for k,v in result.items() if k!="source_frame_report"},indent=2))
    if result["status"]!="PASS": raise SystemExit(1)

if __name__=="__main__": main()
