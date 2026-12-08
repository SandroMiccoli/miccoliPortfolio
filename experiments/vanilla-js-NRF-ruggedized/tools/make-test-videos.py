"""
Generates the 8 placeholder loops in ../videos with ffmpeg.

    python tools/make-test-videos.py

Every loop is 6 s at 30 fps, 1920x1080, H.264, no audio. All motion has a
period that divides 6 s, so frame 180 equals frame 0 and the loop is seamless.
The placeholder device sits in the same spot in all 8 videos, where the real
device sits in the final footage (centred, lower half).
"""
import os
import random
import shutil
import subprocess
import tempfile

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.normpath(os.path.join(HERE, "..", "videos"))
FONT = "C\\:/Windows/Fonts/arialbd.ttf"

W, H, FPS, DUR = 1920, 1080, 30, 6
LW, LH = 480, 270  # gradient layer is rendered small and scaled up

# Device placeholder (same rect in every video)
DEV = dict(x=800, y=330, w=320, h=500)


def hexrgb(h):
    h = h.lstrip("#")
    return tuple(int(h[i:i + 2], 16) for i in (0, 2, 4))


def gradient(top, bottom, blob1, blob2, extra=""):
    """geq expression per channel: vertical gradient + two orbiting blobs."""
    t, b, c1, c2 = map(hexrgb, (top, bottom, blob1, blob2))
    # blob centres orbit with periods 6 s and 3 s
    cx1 = f"({LW}*0.5+{LW}*0.32*sin(2*PI*T/6))"
    cy1 = f"({LH}*0.45+{LH}*0.22*cos(2*PI*T/3))"
    cx2 = f"({LW}*0.5+{LW}*0.30*cos(2*PI*T/6))"
    cy2 = f"({LH}*0.55+{LH}*0.25*sin(2*PI*T/6))"
    g1 = f"exp(-(pow(X-{cx1},2)+pow(Y-{cy1},2))/(2*pow({LW}*0.16,2)))"
    g2 = f"exp(-(pow(X-{cx2},2)+pow(Y-{cy2},2))/(2*pow({LW}*0.12,2)))"
    out = []
    for i in range(3):
        base = f"({t[i]}+({b[i]}-{t[i]})*Y/{LH})"
        e = f"{base}+({c1[i]}-{base})*{g1}*0.85+({c2[i]}-{base})*{g2}*0.7{extra}"
        out.append(f"clip({e},0,255)")
    return out


def particles(rng, n, kind, color, k):
    """drawbox particles with motion periodic over DUR."""
    boxes = []
    for _ in range(n):
        x0, y0 = rng.uniform(0, W), rng.uniform(0, H)
        kk = rng.choice(k)
        if kind == "rain":
            w, h = 3, rng.randint(30, 70)
            x = f"{x0:.0f}"
            y = f"mod({y0:.0f}+t*{(H + h) * kk / DUR:.3f},{H + h})-{h}"
        elif kind == "snow":
            s = rng.randint(6, 14)
            w = h = s
            amp = rng.uniform(20, 60)
            x = f"{x0:.0f}+{amp:.0f}*sin(2*PI*t/{DUR / kk:.3f}+{x0:.0f})"
            y = f"mod({y0:.0f}+t*{H * kk / DUR:.3f},{H})"
        elif kind == "blizzard":
            s = rng.randint(5, 12)
            w = h = s
            x = f"mod({x0:.0f}+t*{W * kk / DUR:.3f},{W})"
            y = f"mod({y0:.0f}+t*{H * kk / DUR:.3f},{H})"
        elif kind == "bubbles":
            s = rng.randint(8, 22)
            w = h = s
            x = f"{x0:.0f}+12*sin(2*PI*t/{DUR / kk:.3f}+{y0:.0f})"
            y = f"{H}-mod({y0:.0f}+t*{H * kk / DUR:.3f},{H})"
        elif kind == "heat":
            w, h = rng.randint(200, 600), rng.randint(4, 10)
            x = f"{x0:.0f}+40*sin(2*PI*t/{DUR / kk:.3f})"
            y = f"{H}-mod({y0:.0f}+t*{H * kk / DUR:.3f},{H})"
        elif kind == "dust":
            w = h = rng.randint(4, 8)
            x = f"mod({x0:.0f}+t*{W * kk / DUR:.3f},{W})"
            y = f"{y0:.0f}+30*sin(2*PI*t/{DUR:.0f}+{x0:.0f})"
        boxes.append(f"drawbox=x='{x}':y='{y}':w={w}:h={h}:color={color}:t=fill")
    return boxes


def device():
    d = DEV
    sx, sy, sw, sh = d["x"] + 18, d["y"] + 22, d["w"] - 36, d["h"] - 130
    return [
        # cradle
        f"drawbox=x={d['x'] - 14}:y={d['y'] + d['h'] - 70}:w={d['w'] + 28}:h=110:color=0x1b1d20:t=fill",
        f"drawbox=x={d['x'] + 20}:y={d['y'] + d['h'] - 20}:w={d['w'] - 40}:h=22:color=0x2b2e33:t=fill",
        # body
        f"drawbox=x={d['x']}:y={d['y']}:w={d['w']}:h={d['h'] - 60}:color=0x2a2d31:t=fill",
        f"drawbox=x={d['x']}:y={d['y']}:w={d['w']}:h={d['h'] - 60}:color=0x44484e:t=6",
        # screen
        f"drawbox=x={sx}:y={sy}:w={sw}:h={sh}:color=0x101418:t=fill",
        f"drawtext=fontfile='{FONT}':text='$38.47':fontsize=52:fontcolor=white:"
        f"x={sx}+({sw}-text_w)/2:y={sy + 150}",
        f"drawtext=fontfile='{FONT}':text='Tap, insert or swipe':fontsize=20:fontcolor=0x6ff0c8:"
        f"x={sx}+({sw}-text_w)/2:y={sy + 230}",
        f"drawtext=fontfile='{FONT}':text='DEVICE':fontsize=18:fontcolor=white@0.4:"
        f"x={sx}+({sw}-text_w)/2:y={sy + 40}",
    ]


def label(env, state):
    # Right of the device, clear of the countdown (top centre) and the
    # intro text (left). Two lines: "RAIN –" / "DEFAULT".
    style = "fontsize=104:fontcolor=white:borderw=5:bordercolor=black@0.45"
    return [
        f"drawtext=fontfile='{FONT}':text='{env.upper()} –':{style}:x=1190:y=400",
        f"drawtext=fontfile='{FONT}':text='{state.upper()}':{style}:x=1190:y=520",
        # loop progress bar along the top edge (shows where the loop is)
        f"drawbox=x=0:y=0:w='max(2,{W}*mod(t,{DUR})/{DUR})':h=8:color=white@0.7:t=fill",
    ]


VIDEOS = {
    ("rain", "default"): dict(grad=("#0d1f33", "#1d4b5c", "#c98b3a", "#2f6f8a"),
                             fx=[("rain", 30, "0x9fd3ff@0.35", [1])]),
    ("rain", "extreme"): dict(grad=("#03070f", "#0c2236", "#2fd0ff", "#4a5bd6"),
                             fx=[("rain", 140, "0xcfefff@0.55", [2, 3])]),
    ("heat", "default"): dict(grad=("#64b9de", "#f2d59c", "#fff3c0", "#ff9e5e"),
                             fx=[("dust", 25, "0xfff6dd@0.6", [1])]),
    ("heat", "extreme"): dict(grad=("#ffb02e", "#a3170b", "#fff7d6", "#ff4a1c"),
                             extra="+28*sin(2*PI*(Y/22-T/2)+3*sin(X/35))",
                             fx=[("heat", 40, "0xffffff@0.18", [1, 2])]),
    ("ice", "default"): dict(grad=("#d6e8f5", "#8aaecb", "#ffffff", "#b9d3ec"),
                            fx=[("snow", 40, "white@0.8", [1])]),
    ("ice", "extreme"): dict(grad=("#141c52", "#5d82cf", "#c8e4ff", "#7b5cd6"),
                            fx=[("blizzard", 160, "white@0.85", [2, 3, 4])]),
    ("beer", "default"): dict(grad=("#24120a", "#6b3a12", "#ff5fa2", "#e0a030"),
                             fx=[("bubbles", 18, "0xffe9b0@0.35", [1])]),
    ("beer", "extreme"): dict(grad=("#c98a12", "#f6cf4a", "#fff6d8", "#ff9f1a"),
                             fx=[("bubbles", 120, "white@0.6", [1, 2, 3])]),
}


def build(env, state, spec, tmp):
    rng = random.Random(f"{env}-{state}")
    r, g, b = gradient(*spec["grad"], extra=spec.get("extra", ""))
    chain = [
        f"color=c=black:s={LW}x{LH}:r={FPS}:d={DUR}",
        f"format=rgb24",
        f"geq=r='{r}':g='{g}':b='{b}'",
        f"scale={W}:{H}:flags=bicubic",
        "format=yuv420p",
    ]
    for kind, n, color, k in spec["fx"]:
        chain += particles(rng, n, kind, color, k)
    chain += device()
    chain += label(env, state)
    graph = ",".join(chain)
    script = os.path.join(tmp, f"{env}-{state}.txt")
    with open(script, "w", encoding="utf-8") as f:
        f.write(graph)
    out = os.path.join(OUT, f"{env}-{state}.mp4")
    cmd = ["ffmpeg", "-y", "-hide_banner", "-loglevel", "error",
           "-filter_complex_script", script,
           "-t", str(DUR), "-an",
           "-c:v", "libx264", "-preset", "slow", "-crf", "30",
           "-pix_fmt", "yuv420p", "-g", str(FPS), "-movflags", "+faststart",
           out]
    print("->", os.path.basename(out), flush=True)
    subprocess.run(cmd, check=True)


def main():
    os.makedirs(OUT, exist_ok=True)
    tmp = tempfile.mkdtemp()
    try:
        for (env, state), spec in VIDEOS.items():
            build(env, state, spec, tmp)
    finally:
        shutil.rmtree(tmp, ignore_errors=True)


if __name__ == "__main__":
    main()
