#!/usr/bin/env bash
# Adds a spoken voiceover to demo/AarogyaVoice-demo.mp4 on a Mac, using the built-in `say` voice.
# Needs ffmpeg: brew install ffmpeg.  Output: demo/AarogyaVoice-demo-voiceover.mp4
# Lines come from demo/voiceover.txt as "start-seconds|text". Pick a voice with VOICE=Rishi (see: say -v '?').
set -euo pipefail
cd "$(dirname "$0")/.."
command -v ffmpeg >/dev/null || { echo "ffmpeg not found. Install it with: brew install ffmpeg"; exit 1; }
VOICE="${VOICE:-$(say -v '?' | grep -q '^Rishi ' && echo Rishi || echo Samantha)}"
TMP=$(mktemp -d)
trap 'rm -rf "$TMP"' EXIT
starts=(); inputs=(); filters=""; mix=""; n=0
while IFS='|' read -r start text; do
  [ -z "${start:-}" ] && continue
  say -v "$VOICE" -r 170 -o "$TMP/$n.aiff" "$text" < /dev/null
  starts+=("$start"); inputs+=(-i "$TMP/$n.aiff")
  ms=$(awk "BEGIN{print int($start*1000)}")
  filters+="[$((n+1)):a]adelay=${ms}|${ms}[a$n];"
  mix+="[a$n]"
  n=$((n+1))
done < demo/voiceover.txt
# Warn when a line runs into the next one, so it can be shortened in demo/voiceover.txt.
for ((i = 0; i < n - 1; i++)); do
  len=$(ffprobe -v error -show_entries format=duration -of csv=p=0 "$TMP/$i.aiff")
  awk "BEGIN{ if (${starts[$i]} + $len > ${starts[$((i+1))]}) printf \"warning: line %d runs %.1fs into the next one\n\", $((i+1)), ${starts[$i]} + $len - ${starts[$((i+1))]} }"
done
ffmpeg -nostdin -y -loglevel error -i demo/AarogyaVoice-demo.mp4 "${inputs[@]}" \
  -filter_complex "${filters}${mix}amix=inputs=$n:normalize=0,apad[a]" \
  -map 0:v -map "[a]" -c:v copy -c:a aac -b:a 160k -shortest demo/AarogyaVoice-demo-voiceover.mp4
echo "Done (voice: $VOICE): demo/AarogyaVoice-demo-voiceover.mp4"
