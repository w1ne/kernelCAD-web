#!/usr/bin/env bash
set -euo pipefail

# Record the real local export command and its resulting isolated indicator view.
# This uses a private X display, never the user's browser or desktop.
if [[ ${KCAD_DEMO_DISPLAY:-} != 1 ]]; then
  exec timeout 180s xvfb-run -a -s '-screen 0 1280x720x24' env KCAD_DEMO_DISPLAY=1 bash "$0"
fi

demo_dir=$(cd "$(dirname "$0")" && pwd)
repo_dir=$(cd "$demo_dir/../../.." && pwd)
temp_dir=$(mktemp -d)
terminal_pid=''
viewer_pid=''
recorder_pid=''
cleanup() {
  for pid in "$viewer_pid" "$terminal_pid" "$recorder_pid"; do
    if [[ -n "$pid" ]]; then
      kill "$pid" 2>/dev/null || true
      wait "$pid" 2>/dev/null || true
    fi
  done
  rm -rf "$temp_dir"
}
trap cleanup EXIT

cd "$repo_dir"
node_bin=$(command -v node)
xfce4-terminal --disable-server --hide-menubar --title='kernelCAD local export' --geometry=130x32 &
terminal_pid=$!
window=$(xdotool search --sync --onlyvisible --name 'kernelCAD local export' | head -1)
xdotool windowsize "$window" 1280 720
xdotool windowmove "$window" 0 0
xdotool windowfocus "$window"
ffmpeg -y -hide_banner -loglevel error -f x11grab -framerate 24 -video_size 1280x720 \
  -i "$DISPLAY" -c:v libx264 -preset ultrafast -threads 2 -pix_fmt yuv420p "$temp_dir/recording.mp4" &
recorder_pid=$!
sleep 2
xdotool type --clearmodifiers --delay 1 "$node_bin --import tsx artifacts/catalog-demos/industrial-plant-control-cabinet-indicators-20261204/capture.ts && touch '$temp_dir/finished'"
xdotool key Return
for _ in $(seq 1 120); do
  [[ -f "$temp_dir/finished" ]] && break
  sleep 1
done
[[ -f "$temp_dir/finished" ]]
sleep 3
display -geometry 512x512+380+80 "$demo_dir/variant.png" &
viewer_pid=$!
sleep 5
kill "$viewer_pid" 2>/dev/null || true
wait "$viewer_pid" 2>/dev/null || true
display -geometry 1024x512+100+80 "$demo_dir/indicator-closeup.png" &
viewer_pid=$!
sleep 7
kill -INT "$recorder_pid"
wait "$recorder_pid" || [[ $? == 255 ]]
recorder_pid=''
# Keep the command and results readable while shortening the export wait.
duration=$(ffprobe -v error -show_entries format=duration -of default=nw=1:nk=1 "$temp_dir/recording.mp4")
wait_end=$(awk -v d="$duration" 'BEGIN { print (d - 18 > 4 ? d - 18 : 4.1) }')
ffmpeg -y -hide_banner -loglevel error -i "$temp_dir/recording.mp4" \
  -filter_complex "[0:v]trim=end=4,setpts=PTS-STARTPTS[a];[0:v]trim=start=4:end=$wait_end,setpts=(PTS-STARTPTS)/6[b];[0:v]trim=start=$wait_end,setpts=PTS-STARTPTS[c];[a][b][c]concat=n=3:v=1:a=0,drawtext=font=DejaVu\ Sans:text='Local export - wait accelerated - software render':fontsize=20:fontcolor=white:box=1:boxcolor=black@0.8:x=20:y=h-th-15[v]" \
  -map '[v]' -c:v libx264 -pix_fmt yuv420p -movflags +faststart "$demo_dir/demo.mp4"
